"""Run: python shared_dataset_tests.py."""
import csv
import io
import json
import tempfile
import json
import threading
import unittest
import urllib.request
from pathlib import Path

import shared_dataset as shared
from server import db, init, sync, Server

class SharedDatasetTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.path=Path(self.temp.name)/'shared.db';init(self.path);self.c=db(self.path)
    def tearDown(self): self.c.close();self.temp.cleanup()

    def test_standard_json_import_export_roundtrip_and_privacy(self):
        package={'schema':shared.SCHEMA,'package_id':'roundtrip-1','records':[{'patient_code':'P-001','visit_date':'2026-12-01','scale':'MoCA-B','score':21,'status':'completed','details':{'delay.桃花':'自由找回','姓名':'张三','photo':'secret.jpg'}}]}
        result=shared.import_data(self.c,package,'json');self.assertEqual(result['imported_count'],1)
        exported=shared.export_data(self.c,'json');self.assertEqual(exported['schema'],shared.SCHEMA)
        self.assertEqual(len(exported['records']),1)
        self.assertNotIn('姓名',json.dumps(exported,ensure_ascii=False));self.assertNotIn('secret.jpg',json.dumps(exported))
        self.assertEqual(shared.parse(exported)['valid_count'],1)
        self.assertEqual(self.c.execute('select count(*) from assessments').fetchone()[0],0)

    def test_bom_alias_csv_bad_rows_unknown_columns_and_status_warning(self):
        raw='\ufeff患者编号,访视日期,量表,总分,状态,备注\nP-1,2026-01-02,CDR,4,已完成,ok\n,2026-01-03,MoCA-B,2,draft,bad\nP-2,2026-01-04,SCD,1,mystery,extra\n'
        preview=shared.import_data(self.c,raw,'csv',True,'site-X')
        self.assertEqual(preview['detected_format'],'csv');self.assertEqual(preview['valid_count'],2)
        self.assertEqual(len(preview['rejected_rows']),1);self.assertIn('备注',preview['unknown_columns'])
        self.assertTrue(any('unknown' in w for w in preview['warnings']))
        imported=shared.import_data(self.c,raw,'csv',False,'site-X')
        self.assertEqual(imported['imported_count'],2);self.assertEqual(imported['status'],'partial')

    def test_import_is_idempotent_by_package_and_payload(self):
        package={'schema':shared.SCHEMA,'package_id':'same-package','records':[{'patient':'P','visit_date':'2026-01-01','scale':'SCD','score':2}]}
        one=shared.import_data(self.c,package);two=shared.import_data(self.c,package)
        self.assertFalse(one['duplicate']);self.assertTrue(two['duplicate'])
        self.assertEqual(self.c.execute('select count(*) from shared_dataset_records').fetchone()[0],1)

    def test_report_contains_items_sources_and_signoff_boundary(self):
        with self.c:
            self.c.execute("insert into assessments(site,id,patient,visit,kind,at,status,score) values('A','a1','private-p','v1','MoCA-B','2026-11-01T10:00:00Z','completed',21)")
            self.c.execute("insert into heads values('A','a1','delay.桃花','e1','\"分类提示后找回\"')")
            self.c.execute("insert into heads values('A','a1','__score','e2','21')")
        report=shared.report(self.c,assessment_id='a1')
        self.assertEqual(report['total_score'],21);self.assertTrue(report['clinical_signoff']['required'])
        item=next(x for x in report['subscale_details'] if x['key']=='delay.桃花')
        self.assertIn('提示后找回',item['explanation']);self.assertIn('F1 p30',item['source'])
        self.assertNotIn('private-p',json.dumps(report))

    def test_sandbox_seeds_three_cases_and_resets_cleanly(self):
        first=shared.seed(self.c,sync);self.assertEqual(len(first['cases']),3)
        self.assertGreaterEqual(self.c.execute('select count(*) from assessments').fetchone()[0],3)
        self.assertGreaterEqual(self.c.execute('select count(*) from conflicts where closed is null').fetchone()[0],2)
        second=shared.seed(self.c,sync);self.assertEqual(len(second['cases']),3)
        self.assertEqual(self.c.execute("select count(*) from assessments where id like 'sandbox-%'").fetchone()[0],3)
        self.assertEqual(self.c.execute("select count(*) from conflicts where closed is null and assessment like 'sandbox-%'").fetchone()[0],2)

    def test_http_contract_for_new_routes(self):
        with Server(('127.0.0.1',0),self.path) as srv:
            thread=threading.Thread(target=srv.serve_forever,daemon=True);thread.start()
            try:
                base='http://127.0.0.1:'+str(srv.server_port)
                def request(path,body=None):
                    data=None if body is None else json.dumps(body,ensure_ascii=False).encode()
                    req=urllib.request.Request(base+path,data=data,headers={'Content-Type':'application/json'})
                    with urllib.request.urlopen(req) as res:return json.load(res)
                record={'patient':'P-HTTP','visit_date':'2026-12-01','scale':'SCD','score':3}
                preview=request('/api/shared-dataset/import',{'format':'json','content':json.dumps([record]),'dry_run':True})
                self.assertEqual(preview['valid_count'],1)
                imported=request('/api/shared-dataset/import',{'format':'json','content':json.dumps([record]),'source_group':'http-test'})
                self.assertEqual(imported['imported_count'],1)
                self.assertEqual(request('/api/shared-dataset/imports')['rows'][0]['source_group'],'http-test')
                self.assertEqual(request('/api/shared-dataset/export?format=json')['schema'],shared.SCHEMA)
                request('/api/sandbox/seed',{})
                report=request('/api/reports/assessment?assessment_id=sandbox-demo-moca')
                self.assertEqual(report['scale'],'MoCA-B')
            finally:srv.shutdown();thread.join()

if __name__=='__main__': unittest.main(verbosity=2)
