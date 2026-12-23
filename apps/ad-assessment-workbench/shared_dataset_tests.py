"""Run: python shared_dataset_tests.py."""
import csv
import io
import json
import sys
import tempfile
import threading
import unittest
from contextlib import closing
from unittest.mock import patch
from local_client import LocalClient
from pathlib import Path

import shared_dataset as shared
from server import db, init, sync, unified_export, Server

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0,str(REPO_ROOT))

def normative_package():
    from scripts.validate_datasets import build_fixtures, SCHEMA_VERSION
    patients,visits,assessments=build_fixtures()
    return {'schema_version':SCHEMA_VERSION,'dataset_id':'golden-test','patients':patients,
            'visits':visits,'assessments':assessments}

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

    def test_report_missing_required_and_gated_items(self):
        with self.c:
            self.c.execute("insert into assessments(site,id,patient,visit,kind,at) values('A','a1','p','v','SCD','2026-12-01T00:00:00Z')")
            self.c.execute("insert into heads values('A','a1','s0','e1','\"是\"')")
        def missing():
            return shared.report(self.c,'a1')['reminders']['missing_items']
        self.assertEqual(missing(),[f's{i}' for i in range(1,9)])
        with self.c:
            self.c.execute("insert into heads values('A','a1','inter0','e2','\"否\"')")
            self.c.execute("insert into heads values('A','a1','informant','e3','\"无知情者\"')")
        self.assertNotIn('inter0.e',missing())
        self.assertNotIn('family0',missing())
        with self.c:
            self.c.execute("update heads set v='\"是\"' where k='inter0'")
        self.assertIn('inter0.e',missing())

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
                request=LocalClient(srv,'admin').request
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

    def test_non_finite_and_bool_scores_do_not_crash_import(self):
        records=[
            {'patient_code':'P-NAN','visit_date':'2026-12-01','scale':'MoCA-B','score':'NaN','status':'answered'},
            {'patient_code':'P-INF','visit_date':'2026-12-01','scale':'MoCA-B','score':'Infinity','status':'refused'},
            {'patient_code':'P-BOOL','visit_date':'2026-12-01','scale':'SCD','score':True,'status':'已答'},
        ]
        res=shared.import_data(self.c,{'schema':shared.SCHEMA,'records':records},'json',False,'edge-group')
        self.assertEqual(res['imported_count'],3)
        self.assertEqual(len(res['warnings']),3)
        exported=shared.export_data(self.c,'json')
        scores={r['patient_code']:r['score'] for r in exported['records']}
        statuses={r['patient_code']:r['status'] for r in exported['records']}
        self.assertEqual(scores,{'P-NAN':None,'P-INF':None,'P-BOOL':None})
        self.assertEqual(statuses,{'P-NAN':'answered','P-INF':'refused','P-BOOL':'answered'})

    def test_site_id_filters_both_clinical_and_shared_exports(self):
        with self.c:
            self.c.execute("insert into assessments(site,id,patient,visit,kind,at,status,score) values('A','a1','pa','v1','MoCA-B','2026-11-01T10:00:00Z','completed',25)")
            self.c.execute("insert into assessments(site,id,patient,visit,kind,at,status,score) values('B','b1','pb','v2','CDR','2026-11-02T10:00:00Z','draft',1.5)")
        shared.import_data(self.c,[
            {'patient_code':'SA-1','visit_date':'2026-11-01','scale':'SCD','score':2,'site_id':'A'},
            {'patient_code':'SB-1','visit_date':'2026-11-01','scale':'SCD','score':3,'site_id':'B'},
        ],'json')
        site_a=shared.export_data(self.c,'json',site_id='A')
        self.assertTrue(all(r.get('site_id')=='A' for r in site_a['records']))
        self.assertEqual(len(site_a['records']),2)
        self.assertNotIn('SB-1',json.dumps(site_a,ensure_ascii=False))

    def test_csv_bundle_deduplicates_visits_and_skips_blank_csv_lines(self):
        raw='\ufeff患者编号,访视日期,量表,总分,状态,院区\nP-1,2026-01-02,MoCA-B,24,已答,A\n\nP-1,2026-01-02,SCD,1,answered,A\n   , , , , ,\n'
        res=shared.import_data(self.c,raw,'csv',False,'multi')
        self.assertEqual(res['imported_count'],2)
        self.assertEqual(res['rejected_rows'],[])
        bundle=shared.export_data(self.c,'csv_bundle')
        visits=list(csv.DictReader(io.StringIO(bundle['files']['visits.csv'])))
        assessments=list(csv.DictReader(io.StringIO(bundle['files']['assessments.csv'])))
        self.assertEqual(len(visits),1)
        self.assertEqual(len(assessments),2)

    def test_repo_external_example_fixtures_import_accurately(self):
        messy=(REPO_ROOT/'datasets'/'examples'/'external_group_messy.csv').read_text(encoding='utf-8-sig')
        messy_res=shared.parse(messy,'csv')
        self.assertEqual(messy_res['valid_count'],2)
        self.assertEqual(len(messy_res['rejected_rows']),1)
        self.assertEqual([r['status'] for r in messy_res['records']],['answered','refused'])
        compact=(REPO_ROOT/'datasets'/'examples'/'external_group_compact.json').read_text(encoding='utf-8')
        compact_res=shared.parse(compact,'json')
        self.assertEqual(compact_res['valid_count'],1)
        self.assertEqual(compact_res['records'][0]['patient_code'],'EXT-01')
        self.assertEqual(compact_res['records'][0]['site_id'],'OTHER-X')
        self.assertEqual(compact_res['records'][0]['scale'],'MoCA-B')

    def test_report_respects_site_id_and_surfaces_refused_and_pending_items(self):
        with self.c:
            self.c.execute("insert into assessments(site,id,patient,visit,kind,at,status,score) values('A','same-id','p-a','v1','MoCA-B','2026-11-01T10:00:00Z','draft',null)")
            self.c.execute("insert into assessments(site,id,patient,visit,kind,at,status,score) values('B','same-id','p-b','v2','SCD','2026-11-02T10:00:00Z','completed',3)")
            self.c.execute("insert into heads values('A','same-id','ori.0','e1','\"待核对\"')")
            self.c.execute("insert into heads values('A','same-id','informant','e2','\"受访者不希望知情者提供信息\"')")
            self.c.execute("insert into heads values('A','same-id','姓名','e3','\"敏感姓名\"')")
        rep_a=shared.report(self.c,assessment_id='same-id',site_id='A')
        rep_b=shared.report(self.c,assessment_id='same-id',site_id='B')
        self.assertEqual(rep_a['deidentified_profile']['site_id'],'A')
        self.assertEqual(rep_b['deidentified_profile']['site_id'],'B')
        self.assertIn('ori.0',rep_a['reminders']['missing_items'])
        self.assertIn('informant',rep_a['reminders']['refused_items'])
        self.assertNotIn('敏感姓名',json.dumps(rep_a,ensure_ascii=False))
        by_code=shared.report(self.c,patient_code=rep_b['deidentified_profile']['patient_code'],site_id='B')
        self.assertEqual(by_code['assessment_id'],'same-id')
        self.assertEqual(by_code['scale'],'SCD')

    def test_shared_patient_codes_include_site_namespace(self):
        with self.c:
            for site, assessment in (('A','same-a'),('B','same-b')):
                self.c.execute("insert into assessments(site,id,patient,visit,kind,at,status) values(?,?, 'same-patient','v1','SCD','2026-11-01T10:00:00Z','draft')",(site,assessment))
        exported=shared.export_data(self.c,'json')['records']
        codes={r['site_id']:r['patient_code'] for r in exported}
        self.assertNotEqual(codes['A'],codes['B'])
        for site, assessment in (('A','same-a'),('B','same-b')):
            report=shared.report(self.c,patient_code=codes[site],site_id=site)
            self.assertEqual(report['assessment_id'],assessment)

    def test_unified_immediate_recall_survives_while_real_pii_is_reported(self):
        package={'responses':[{'hospital_id':'A','response_id':'r1','patient_id':'P1',
                               'scale_code':'mocab','assessment_date':'2026-12-01'}],
                 'results':[{'hospital_id':'A','response_id':'r1','field_code':field,
                             'occurrence_key':'default','answer_state':'answered','value':value}
                            for field,value in (
                                ('immediate[immediate_1].words',['桃花','萝卜']),
                                ('immediate[immediate_2].words',['桃花']),
                                ('patient_photo','private.jpg'),('voice_recording','private.wav'),
                                ('patient_id_number','private-id'),('surname','张三'),
                                ('用户姓名','张三'),('phone','13800138000'))]}
        parsed=shared.parse(package,'json')
        details=parsed['records'][0]['details']
        self.assertEqual(details['immediate[immediate_1].words'],['桃花','萝卜'])
        self.assertEqual(details['immediate[immediate_2].words'],['桃花'])
        self.assertEqual(set(parsed['pii_stripped_fields']),
                         {'patient_photo','voice_recording','patient_id_number','surname','用户姓名','phone'})

    def test_pii_stripping_transparency_and_summary_metrics(self):
        raw='patient_code,visit_date,scale,score,status,姓名,phone,site_id\nP-10,2026-12-01,MoCA-B,24,completed,王五,13800138000,A\nP-11,2026-12-02,CDR,2,draft,李四,13900139000,B\n'
        preview=shared.import_data(self.c,raw,'csv',True,'group-alpha')
        self.assertEqual(set(preview['pii_stripped_fields']),{'姓名','phone'})
        self.assertEqual(preview['pii_stripped_count'],2)
        self.assertTrue(any('敏感/媒体字段' in w for w in preview['warnings']))
        res=shared.import_data(self.c,raw,'csv',False,'group-alpha')
        self.assertEqual(res['imported_count'],2)
        metrics=shared.summary(self.c)
        self.assertEqual(metrics['total_imports'],1)
        self.assertEqual(metrics['total_records'],2)
        self.assertEqual(metrics['scored_records'],2)
        self.assertEqual(metrics['by_scale'],{'MoCA-B':1,'CDR':1})
        self.assertEqual(metrics['by_site'],{'A':1,'B':1})
        self.assertEqual(metrics['by_group']['group-alpha']['records'],2)

    def test_golden_package_and_http_summary_endpoints(self):
        golden=shared.golden_package()
        self.assertEqual(golden['schema'],shared.SCHEMA)
        self.assertEqual(len(golden['records']),10)
        parsed=shared.parse(golden,'json')
        self.assertEqual(parsed['valid_count'],10)
        self.assertEqual(parsed['rejected_rows'],[])
        normative=shared.parse(normative_package(),'json')
        fields=('patient_code','patient_id','site_id','visit_id','visit_date','scale',
                'assessment_id','version','rules_version','status','score')
        by_id={r['assessment_id']:r for r in normative['records']}
        self.assertEqual(set(by_id),{r['assessment_id'] for r in parsed['records']})
        for record in parsed['records']:
            with self.subTest(assessment=record['assessment_id']):
                self.assertEqual({k:record.get(k) for k in fields},
                                 {k:by_id[record['assessment_id']].get(k) for k in fields})
        with Server(('127.0.0.1',0),self.path) as srv:
            thread=threading.Thread(target=srv.serve_forever,daemon=True);thread.start()
            try:
                request=LocalClient(srv,'admin').request
                gdata=request('/api/shared-dataset/golden')
                self.assertEqual(gdata['records'],golden['records'])
                imp=request('/api/shared-dataset/import',{'format':'json','content':json.dumps(gdata),'source_group':'official-golden'})
                self.assertEqual(imp['imported_count'],10)
                exported=request('/api/shared-dataset/export?format=json')['records']
                self.assertEqual(exported,[{**r,'source':'共享导入'} for r in gdata['records']])
                sdata=request('/api/shared-dataset/summary')
                self.assertEqual(sdata['total_records'],10)
                self.assertGreaterEqual(sdata['by_scale'].get('MoCA-B',0),4)
            finally:srv.shutdown();thread.join()

    def test_typed_state_correction_changes_digest_and_survives_export(self):
        item={'fieldId':'moca.ori.0','value':None}
        package={'packageId':'PKG-PEER-A','records':[
            {'recordType':'scaleRecord','sourceRecordId':'HA-R1','sourcePatientId':'P1',
             'assessedAt':'2026-11-20T09:00:00+08:00','scaleCode':'MoCA-B','answers':[item]}]}
        states=['not_asked','not_checked','refused']
        for state in states:
            item['answerState']=state.upper()
            result=shared.import_data(self.c,package)
            row,=result['preview_records']
            self.assertEqual(row['visit_date'],'2026-11-20')
            self.assertEqual(row['details']['moca.ori.0'],dict(state=state,value=None))
            self.assertEqual((result['duplicate'],result['imported_count']),(False,1))
            replay=shared.import_data(self.c,package)
            self.assertEqual((replay['duplicate'],replay['imported_count']),(True,0))
        records=shared.export_data(self.c)['records']
        self.assertEqual([r['details']['moca.ori.0']['state'] for r in records],states)
        answers=shared.export_data(self.c,'csv_bundle')['files']['answers.csv']
        self.assertCountEqual([json.loads(r['value'])['state'] for r in csv.DictReader(io.StringIO(answers))],states)
        package['records'][0]['status']='NOT_CHECKED'
        preview=shared.parse(package)
        row,=preview['records']
        self.assertEqual((row['status'],row['original_status']),('unknown','not_checked'))
        self.assertIn('not_checked',' '.join(preview['warnings']))
        normative=normative_package()
        normative['assessments'][0]['answers'][0]['status']='not_checked'
        self.assertEqual(shared.parse(normative)['valid_count'],9)

    def test_cross_group_typed_records_and_multi_entity_envelopes(self):
        typed_pkg={
            'formatVersion':'0.1-draft',
            'packageId':'PKG-PEER-A',
            'sourceHospital':{'code':'HOSP-A','name':'模拟甲院'},
            'exportedAt':'2026-12-02T10:00:00+08:00',
            'records':[
                {'recordType':'patient','sourcePatientId':'HA-P1','patient':{'localNo':'HA-0001','name':'脱敏甲','birthDate':'1955-03-08'}},
                {'recordType':'assessment','sourceAssessmentId':'HA-E1','sourcePatientId':'HA-P1','assessedAt':'2026-11-20T09:00:00+08:00'},
                {'recordType':'scaleRecord','sourceRecordId':'HA-R1','sourceAssessmentId':'HA-E1','scaleCode':'MoCA-B','scaleVersion':'1','status':'APPROVED','answers':[{'fieldId':'moca.exec','occurrenceKey':'default','answerState':'ANSWERED','value':1},{'fieldId':'moca.ori.0','occurrenceKey':'default','answerState':'NOT_CHECKED','value':None}]},
            ],
        }
        r1=shared.import_data(self.c,typed_pkg,'json',False,'peer-typed')
        self.assertEqual(r1['detected_format'],'typed_records_json')
        self.assertEqual(r1['imported_count'],1)
        self.assertIn('name',r1['pii_stripped_fields'])
        self.assertIn('birthDate',r1['pii_stripped_fields'])
        self.assertEqual(r1['preview_records'][0]['patient_code'],'HA-0001')
        self.assertEqual(r1['preview_records'][0]['site_id'],'HOSP-A')
        self.assertEqual(r1['preview_records'][0]['status'],'signed')
        self.assertEqual(r1['preview_records'][0]['details']['moca.exec'],1)
        self.assertEqual(r1['preview_records'][0]['details']['moca.ori.0']['state'],'not_checked')
        invalid_typed={**typed_pkg,'packageId':'PKG-PEER-B','records':typed_pkg['records']+[
            {'recordType':'scaleRecord','sourceRecordId':'bad-row','sourceAssessmentId':'HA-E1','scaleCode':'CDR','status':'DRAFT','answers':[{'value':3}]}
        ]}
        invalid_preview=shared.import_data(self.c,invalid_typed,'json',True,'peer-typed')
        self.assertEqual((invalid_preview['valid_count'],len(invalid_preview['rejected_rows'])),(1,1))

        multi_pkg={
            'schemaVersion':1,
            'hospitals':[{'hospitalId':'DEMO-H001','name':'模拟院A'},{'hospitalId':'DEMO-H002','name':'模拟院B'}],
            'patients':[{'patientId':'p-uuid-1','hospitalId':'DEMO-H001','localPatientNo':'0001','name':'脱敏乙','birthDate':'1960-01-01'}],
            'assessments':[{'assessmentId':'a-uuid-1','patientId':'p-uuid-1','hospitalId':'DEMO-H001','scaleCode':'MOCAB','scaleVersion':'1.0','assessmentDate':None,'status':'Draft','answers':{'1':0},'createdAt':'2026-01-01T00:00:00.000Z'}],
        }
        r2=shared.import_data(self.c,multi_pkg,'json',False,'peer-multi')
        self.assertEqual(r2['detected_format'],'multi_entity_json')
        self.assertEqual(r2['imported_count'],1)
        self.assertIn('name',r2['pii_stripped_fields'])
        self.assertEqual(r2['preview_records'][0]['patient_code'],'0001')
        self.assertEqual(r2['preview_records'][0]['site_id'],'DEMO-H001')
        self.assertEqual(r2['preview_records'][0]['visit_date'],'2026-01-01')
        self.assertEqual(r2['preview_records'][0]['status'],'draft')
        exported=shared.export_data(self.c,'json')
        dumped=json.dumps(exported,ensure_ascii=False)
        self.assertNotIn('脱敏甲',dumped)
        self.assertNotIn('脱敏乙',dumped)

    def test_unified_results_v1_roundtrip_and_sandbox_reset_cleans_projections(self):
        with self.c:
            shared.seed(self.c, sync)
            first_revs = {r['response_id']: r['revision'] for r in self.c.execute('select response_id,revision from scale_response')}
            shared.seed(self.c, sync)
            second_revs = {r['response_id']: r['revision'] for r in self.c.execute('select response_id,revision from scale_response')}
        self.assertTrue(first_revs)
        self.assertEqual(first_revs, second_revs)
        self.assertTrue(all(rev == 1 for rev in second_revs.values()))
        unified_pkg = unified_export(self.c, {'site': 'A', 'format': 'json'})
        unified_pkg['responses'][0]['name'] = '不应保留的姓名'
        res = shared.import_data(self.c, unified_pkg, 'json', False, 'unified-v1')
        self.assertEqual(res['detected_format'], 'unified_results_json')
        self.assertEqual(res['imported_count'], unified_pkg['summary']['response_count'])
        self.assertIn('name', res['pii_stripped_fields'])
        scales = {r['scale'] for r in res['preview_records']}
        self.assertIn('MoCA-B', scales)
        self.assertIn('CDR', scales)
        moca = next(r for r in res['preview_records'] if r['scale'] == 'MoCA-B' and r['score'] == 24)
        self.assertEqual(moca['details']['executive_score'], 1)
        self.assertNotIn('不应保留的姓名', json.dumps(res, ensure_ascii=False))

    def test_unified_results_unknown_status_and_child_key_rejections(self):
        package={'responses':[{'hospital_id':'A','response_id':'r1','patient_id':'P1','scale_code':'scd_q9','assessment_date':'2026-12-02'}],
                 'results':[{'hospital_id':'A','response_id':'r1','field_code':'s1','occurrence_key':'default','answer_state':'answered','value':'是'},
                            {'hospital_id':'A','response_id':'missing','field_code':'s1','occurrence_key':'default','answer_state':'answered','value':'是'},
                            {'hospital_id':'A','response_id':'r1','field_code':'s1','occurrence_key':'default','answer_state':'answered','value':'否'}]}
        parsed=shared.parse(package,'json')
        self.assertEqual(parsed['valid_count'],1)
        self.assertEqual(parsed['records'][0]['status'],'unknown')
        self.assertEqual(len(parsed['rejected_rows']),2)
        self.assertTrue(any('孤儿' in row['reason'] for row in parsed['rejected_rows']))
        self.assertTrue(any('重复' in row['reason'] for row in parsed['rejected_rows']))

    def test_package_id_text_bom_and_object_share_idempotency(self):
        package={'schema':shared.SCHEMA,'package_id':'same-text-package','records':[{'patient_code':'P','visit_date':'2026-01-01','scale':'SCD','score':2}]}
        first=shared.import_data(self.c,package,'json')
        second=shared.import_data(self.c,json.dumps(package,ensure_ascii=False),'json')
        third=shared.import_data(self.c,'\ufeff'+json.dumps(package,ensure_ascii=False),'json')
        self.assertFalse(first['duplicate']);self.assertTrue(second['duplicate']);self.assertTrue(third['duplicate'])
        self.assertEqual(self.c.execute('select count(*) from shared_dataset_imports').fetchone()[0],1)
        self.assertEqual(shared.summary(self.c)['total_records'],1)

    def test_answer_arrays_are_normalized_and_unknown_rows_rejected_before_csv_export(self):
        package={'schema':shared.SCHEMA,'records':[
            {'patient_code':'ARRAY-1','visit_date':'2026-12-01','scale':'MoCA-B','answers':[{'item_id':'moca.name','round':2,'answerState':'ANSWERED','value':{'score':1}}]},
            {'patient_code':'ARRAY-2','visit_date':'2026-12-01','scale':'MoCA-B','answers':[{'value':1}]},
        ]}
        preview=shared.import_data(self.c,package,dry_run=True)
        self.assertEqual((preview['valid_count'],len(preview['rejected_rows'])),(1,1))
        result=shared.import_data(self.c,package)
        self.assertEqual(result['imported_count'],1);self.assertEqual(len(result['rejected_rows']),1)
        shared.ensure_tables(self.c)
        self.c.execute("insert into shared_dataset_imports values('legacy-array','legacy-array','legacy-hash',null,'old',1,'imported','2026-12-01T00:00:00Z')")
        self.c.execute("insert into shared_dataset_records(import_id,record_json) values('legacy-array',?)",(json.dumps({'patient_code':'ARRAY-OLD','visit_date':'2026-12-01','scale':'MoCA-B','details':[{'item_id':'old.item','value':{'active':True}}]}),))
        record=shared.export_data(self.c,'json')['records'][0]
        self.assertEqual(record['details'],{'moca.name#2':{'score':1}})
        bundle=shared.export_data(self.c,'csv_bundle')
        rows=list(csv.DictReader(io.StringIO(bundle['files']['answers.csv'])))
        row=next(r for r in rows if r['key']=='moca.name#2')
        self.assertEqual(json.loads(row['value']),{'score':1})
        legacy=next(r for r in rows if r['key']=='old.item')
        self.assertEqual(json.loads(legacy['value']),{'active':True})

    def test_compound_hospital_keys_survive_csv_export_and_source_is_truthful(self):
        package={'schema':shared.SCHEMA,'records':[
            {'patient_code':'007','patient_id':'same','site_id':'H1','visit_date':'2026-12-01','scale':'SCD','details':{'s0':{'value':'是','state':'answered'}}},
            {'patient_code':'007','patient_id':'same','site_id':'H2','visit_date':'2026-12-01','scale':'SCD','details':{'s0':'否'}},
        ]}
        shared.import_data(self.c,package)
        bundle=shared.export_data(self.c,'csv_bundle')['files']
        patients=list(csv.DictReader(io.StringIO(bundle['patients.csv'])))
        assessments=list(csv.DictReader(io.StringIO(bundle['assessments.csv'])))
        answers=list(csv.DictReader(io.StringIO(bundle['answers.csv'])))
        sources=list(csv.DictReader(io.StringIO(bundle['sources.csv'])))
        self.assertEqual({r['hospital_id'] for r in patients},{'H1','H2'})
        self.assertEqual(len({r['assessment_id'] for r in assessments}),2)
        self.assertEqual({r['hospital_id'] for r in answers},{'H1','H2'})
        self.assertTrue(all(r['source']=='共享导入' for r in sources))
        self.assertTrue(all({'hospital_id','patient_id'}.issubset(r) for r in patients+assessments+answers))

    def test_compact_visit_requires_unique_patient_in_both_orders(self):
        people = [dict(id='007', site=s) for s in ('SITE-A','SITE-B')] + [dict(id='008', site='SITE-C')]
        v = dict(patient='007', date='2026-02-01', form='MoCA-B', score=24)
        visits = [v, dict(v,site_id='SITE-B'), dict(v,site='SITE-A'), dict(v,site='SITE-C'), dict(v,patient='008')]
        for patients in (people, people[::-1]):
            parsed = shared.parse(dict(patients=patients, visits=visits))
            self.assertEqual([r['row'] for r in parsed['rejected_rows']], [1,4])
            self.assertEqual([r['site_id'] for r in parsed['records']], ['SITE-B','SITE-A','SITE-C'])

    def test_schema_visit_must_belong_to_declared_site(self):
        package = normative_package()
        package['visits'][0]['site_id'] = 'SITE-B'
        parsed = shared.parse(package)
        self.assertEqual(parsed['valid_count'], 9)
        self.assertEqual([r['assessment_id'] for r in parsed['rejected_rows']], ['A-G01'])
        self.assertIn('site_ids',parsed['rejected_rows'][0]['reason'])
        package['patients'][0]['site_ids'].append('SITE-B')
        self.assertEqual(shared.parse(package)['valid_count'], 10)

    def test_multi_entity_patient_ids_are_scoped_by_hospital(self):
        package={'schemaVersion':1,
            'patients':[{'patientId':'same','hospitalId':'H1','localNo':'001'},{'patientId':'same','hospitalId':'H2','localNo':'001'}],
            'assessments':[{'assessmentId':'ambiguous','patientId':'same','scale':'CDR','assessmentDate':'2026-12-01','answers':{}},
                           {'assessmentId':'h2','patientId':'same','hospitalId':'H2','scale':'CDR','assessmentDate':'2026-12-01','answers':{}},
                           {'assessmentId':'wrong','patientId':'same','hospitalId':'H3','scale':'CDR','assessmentDate':'2026-12-01','answers':{}}]}
        parsed=shared.parse(package,'json')
        self.assertEqual(parsed['detected_format'],'multi_entity_json')
        self.assertEqual(parsed['valid_count'],1)
        self.assertEqual(parsed['records'][0]['site_id'],'H2')
        self.assertEqual(len(parsed['rejected_rows']),2)

    def test_multi_entity_visits_use_site_patient_and_visit_composite_key(self):
        base={'schemaVersion':1,
              'patients':[{'patientId':'P1','hospitalId':'A'},{'patientId':'P1','hospitalId':'B'}],
              'visits':[{'visitId':'V1','patientId':'P1','hospitalId':'A','date':'2026-12-01'},
                        {'visitId':'V1','patientId':'P1','hospitalId':'B','date':'2026-12-02'}],
              'assessments':[{'assessmentId':'a','patientId':'P1','hospitalId':'A','visitId':'V1','scale':'SCD'},
                             {'assessmentId':'b','patientId':'P1','hospitalId':'B','visitId':'V1','scale':'SCD'},
                             {'assessmentId':'ambiguous','patientId':'P1','visitId':'V1','scale':'SCD'},
                             {'assessmentId':'wrong','patientId':'P2','hospitalId':'A','visitId':'V1','scale':'SCD'}]}
        for visits in (base['visits'], list(reversed(base['visits']))):
            parsed=shared.parse({**base,'visits':visits},'json')
            self.assertEqual({r['assessment_id']:r['visit_date'] for r in parsed['records']},
                             {'a':'2026-12-01','b':'2026-12-02'})
            self.assertEqual(len(parsed['rejected_rows']),2)

    def test_multi_entity_master_values_and_original_rows_over_http(self):
        owner = dict(hospital_id='A',patient_id='p')
        row = dict(owner,visit_id='ok',scale='SCD',score=3)
        package = {'patients':[dict(owner,patient_code='123')],
                   'visits':[dict(owner,visit_id='ok',visit_date='2026-01-01')],
                   'assessments':[dict(row,visit_id='X'),dict(row,visit_id='Y'),
                                  dict(row,assessment_id='a'),dict(row,scale=''),
                                  dict(row,patient_code='999'),dict(row,visit_date='2025-01-01'),
                                  dict(row,patient_code='999',visit_date='2025-01-01')]}
        with Server(('127.0.0.1',0),self.path) as srv:
            thread=threading.Thread(target=srv.serve_forever,daemon=True)
            thread.start()
            try:
                request=LocalClient(srv,'admin').request
                for dry_run in (True,False):
                    result=request('/api/shared-dataset/import',dict(format='json',content=json.dumps(package),dry_run=dry_run))
                    self.assertEqual([e['row'] for e in result['rejected_rows']],[1,2,4,5,6,7])
                    self.assertIn('patient_code',result['rejected_rows'][3]['reason'])
                    self.assertIn('visit_date',result['rejected_rows'][4]['reason'])
                    self.assertEqual(result['valid_count'],1)
                files=request('/api/shared-dataset/export?format=csv_bundle')['files']
            finally:
                srv.shutdown()
                thread.join()
        def single(name):
            item,=csv.DictReader(io.StringIO(files[name].lstrip('\ufeff')))
            return item
        patient,visit,assessment=map(single,('patients.csv','visits.csv','assessments.csv'))
        self.assertEqual((patient['patient_code'],visit['visit_date']),('123','2026-01-01'))
        self.assertEqual((assessment['patient_code'],assessment['visit_date']),('123','2026-01-01'))
        self.assertEqual((assessment['patient_id'],assessment['visit_id']),(patient['patient_id'],visit['visit_id']))
        package['visits'][0]['date']=package['visits'][0].pop('visit_date')
        self.assertEqual([e['row'] for e in shared.parse(package)['rejected_rows']],[1,2,4,5,6,7])

    def test_normative_answer_states_and_duplicate_assessment_ids(self):
        from scripts.validate_datasets import STATUSES
        self.assertEqual(shared.ANSWER_STATUSES,STATUSES)
        for status in ('invalid',None,[], 'Answered'):
            package=normative_package()
            package['assessments'][0]['answers'][0]['status']=status
            parsed=shared.parse(package)
            self.assertEqual(parsed['valid_count'],9)
            error,=parsed['rejected_rows']
            self.assertEqual((error['row'],error['assessment_id']),(1,'A-G01'))
            self.assertIn('answers[0].status',error['reason'])
        package=normative_package()
        package['assessments'][0]['assessment_id']='A-G02'
        result=shared.import_data(self.c,package)
        self.assertEqual(result['imported_count'],8)
        self.assertEqual([e['row'] for e in result['rejected_rows']],[1,2])
        self.assertTrue(all('assessment_id' in e['reason'] and '重复' in e['reason'] for e in result['rejected_rows']))
        self.assertEqual(shared.import_data(self.c,normative_package())['imported_count'],10)

    def test_normative_schema_package_links_visits_and_preserves_g07_details(self):
        parsed=shared.parse(normative_package(),'json')
        self.assertEqual(parsed['detected_format'],'ad_dataset_schema_json')
        self.assertEqual(parsed['valid_count'],10);self.assertEqual(parsed['rejected_rows'],[])
        g07=next(r for r in parsed['records'] if r['assessment_id']=='A-G07')
        self.assertIsNone(g07['score'])
        self.assertEqual(g07['details']['moca.delayed.score']['score']['denominator'],5)
        self.assertTrue(g07['details']['moca.delayed.word_1']['prompt_events'])
        with self.assertRaisesRegex(ValueError,'主版本'):
            shared.parse({'schema_version':'ad-shared-dataset/2.0.0','dataset_id':'bad','patients':[],'visits':[],'assessments':[]},'json')

    def test_normative_visit_uses_strict_calendar_date_and_original_row(self):
        package=normative_package()
        visit=next(v for v in package['visits'] if v['visit_id']=='V-G01')
        visit['date']='2024-02-29'
        self.assertEqual(shared.parse(package)['valid_count'],10)
        for value in ('20260228','2026-02-28T00:00:00Z',20260228,'2026-02-31'):
            visit['date']=value
            preview=shared.import_data(self.c,package,dry_run=True)
            self.assertEqual(preview['valid_count'],9)
            error,=preview['rejected_rows']
            self.assertEqual((error['row'],error['assessment_id']),(1,'A-G01'))
            self.assertIn('日期',error['reason'])
        result=shared.import_data(self.c,package)
        self.assertEqual((result['imported_count'],result['status']),(9,'partial'))
        self.assertEqual(result['rejected_rows'],[error])
        self.assertNotIn('A-G01',[r['assessment_id'] for r in shared.export_data(self.c)['records']])
        self.assertNotIn('2026-02-31',shared.export_data(self.c,'csv_bundle')['files']['visits.csv'])

    def test_normative_duplicate_keys_reject_only_affected_assessments_in_either_order(self):
        for duplicate in (('patients',), ('visits',), ('patients','visits')):
            for first in (True,False):
                with self.subTest(duplicate=duplicate,first=first):
                    package=normative_package()
                    for table in duplicate:
                        rows=package[table]
                        changes=({'local_identifier':'B-ALT','site_ids':['SITE-B']} if table=='patients'
                                 else {'site_id':'SITE-B','date':'2024-08-03'})
                        rows.insert(0 if first else len(rows),{**rows[0],**changes})
                    result=shared.parse(package)
                    self.assertEqual(result['valid_count'],9)
                    self.assertNotIn('A-G01',[r['assessment_id'] for r in result['records']])
                    error,=result['rejected_rows']
                    self.assertEqual((error['row'],error['assessment_id']),(1,'A-G01'))
                    for table in duplicate:
                        self.assertIn(table,error['reason'])
                        self.assertIn('重复',error['reason'])

    def test_normative_wrong_visit_and_bad_answers_keep_original_rows(self):
        package=normative_package()
        rows=package['assessments']
        rows[0]['answers'].append({'value':5})
        rows[1]['visit_id']=rows[0]['visit_id']
        rows[2]['answers']=5
        rows[3]['answers']=[{'item_id':'   '}]
        rows[4]['answers'].append(None)
        rows[5]['answers'].append(rows[5]['answers'][0])
        rows[6].pop('instrument')
        result=shared.import_data(self.c,package)
        self.assertEqual(result['imported_count'],3)
        errors={e['row']:e['reason'] for e in result['rejected_rows']}
        self.assertEqual(set(errors),set(range(1,8)))
        self.assertIn('answers[3]',errors[1])
        self.assertIn('item_id',errors[1])
        self.assertIn('访视',errors[2])
        self.assertIn('answers',errors[3])
        self.assertIn('重复',errors[6])

    def test_typed_scale_cannot_borrow_another_patients_date(self):
        scale={'recordType':'scaleRecord','sourceAssessmentId':'E1','scaleCode':'SCD','score':5}
        package={'records':[
            {'recordType':'patient','sourcePatientId':'P1','patient':{'localNo':'001'}},
            {'recordType':'patient','sourcePatientId':'P2','patient':{'localNo':'002'}},
            {'recordType':'assessment','sourceAssessmentId':'E1','sourcePatientId':'P1','assessedAt':'2026-01-01'},
            {**scale,'sourcePatientId':'P2','sourceRecordId':'wrong'},
            {**scale,'sourceRecordId':'broken','answers':5},
            {**scale,'sourceRecordId':'ok'},
        ]}
        parsed=shared.parse(package)
        self.assertEqual([(r['row'],r['assessment_id']) for r in parsed['rejected_rows']],[(4,'wrong'),(5,'broken')])
        self.assertIn('患者',parsed['rejected_rows'][0]['reason'])
        record,=parsed['records']
        self.assertEqual((record['patient_code'],record['visit_date']),('001','2026-01-01'))
        duplicate={**package['records'][2],'sourcePatientId':'P2','assessedAt':'2026-01-02'}
        for records in ([duplicate,*package['records']],[*package['records'],duplicate]):
            result=shared.parse({'records':records})
            self.assertEqual(result['valid_count'],0)
            self.assertEqual(len(result['rejected_rows']),3)
            self.assertTrue(all('重复' in e['reason'] for e in result['rejected_rows']))

    def test_missing_answers_are_optional_but_malformed_values_reject_whole_row(self):
        row={'patient_code':'p','visit_date':'2026-01-01','scale':'SCD'}
        bad=[5,False,None,'','broken','5',[{}],[{'item_id':' '}]]
        result=shared.parse([row,{**row,'answers':[]},{**row,'details':{}},
                             *({**row,'answers':value} for value in bad)])
        self.assertEqual([r['details'] for r in result['records']],[{},{},{}])
        self.assertEqual([r['row'] for r in result['rejected_rows']],list(range(4,4+len(bad))))
        self.assertEqual(shared.parse('patient_code,visit_date,scale,answers\np,2026-01-01,SCD,','csv')['valid_count'],1)

    def test_all_golden_sources_and_rules_survive_both_imports_and_reexport(self):
        package=normative_package()
        expected={a['assessment_id']:a for a in package['assessments']}
        for data in (package,shared.golden_package()):
            result=shared.import_data(self.c,data)
            self.assertEqual(result['imported_count'],10)
            self.assertNotIn('document_id',result['pii_stripped_fields'])
        exported=shared.export_data(self.c)
        self.assertEqual(shared.parse(exported)['records'],exported['records'])
        self.assertEqual(len(exported['records']),20)
        self.assertEqual(sum(len(a['source_refs']) for r in expected.values() for a in r['answers']),50)
        for row in exported['records']:
            original=expected[row['assessment_id']]
            self.assertEqual(row['rules_version'],original['rules_version'])
            self.assertEqual(row['source_refs'],original['source_refs'])
            answers=row['details'].get('items',row['details'])
            self.assertEqual({key:a['source_refs'] for key,a in answers.items()},
                             {a['item_id']:a['source_refs'] for a in original['answers']})
            if row['assessment_id']=='A-G07':
                refs=answers['moca.delayed.word_1']['source_refs']
                self.assertEqual([(s['document_id'],s['physical_pages']) for s in refs],[('F1','30'),('F4','11')])

    def test_document_id_exception_is_limited_to_valid_source_references(self):
        item={'status':'answered','value':{'document_id':'F1','source_refs':[{'document_id':'F4','physical_pages':'11'}]},
              'source_refs':[{'document_id':'F1','physical_pages':'30','phone':'private'},
                             {'document_id':'private','physical_pages':'30'},{'document_id':'F1'}]}
        row={'patient_code':'p','visit_date':'2026-01-01','scale':'MoCA-B','document_id':'private',
             'details':{'document_id':'F1','moca.raw':item,
                        'extra':{'document_id':'F4','source_refs':[{'document_id':'F1','physical_pages':'7'}]}}}
        result=shared.parse([row])
        self.assertEqual(set(result['pii_stripped_fields']),{'document_id','phone'})
        record=result['records'][0]
        self.assertNotIn('private',json.dumps(record))
        self.assertEqual(json.dumps(record).count('document_id'),1)
        self.assertEqual(record['details']['moca.raw']['source_refs'][0],{'document_id':'F1','physical_pages':'30'})

    def test_golden_total_uses_instrument_even_when_answers_are_reversed(self):
        package=normative_package()
        package['assessments'][0]['answers'].reverse()
        original=Path.read_text
        def read(path,*args,**kwargs):
            if path.name=='assessments.ndjson':
                return '\n'.join(json.dumps(a) for a in package['assessments'])
            return original(path,*args,**kwargs)
        with patch.object(Path,'read_text',read):
            online=shared.golden_package()
        for data in (package,online):
            rows={r['assessment_id']:r for r in shared.parse(data)['records']}
            self.assertEqual(rows['A-G01']['score'],27)
            self.assertIsNone(rows['A-G07']['score'])
            details=rows['A-G01']['details']
            self.assertEqual(details.get('items',details)['scd.q9']['value'],0)

    def test_csv_master_keys_are_stable_across_import_order(self):
        def export(order):
            path = Path(self.temp.name) / f'groups-{order[0]}.db'
            init(path)
            with closing(db(path)) as c:
                for i in order:
                    row = dict(site_id='H1',patient_id='P1',visit_id='V1',assessment_id='A1',
                               patient_code=f'CODE-{i}',visit_date=f'2026-01-0{i}',scale='SCD',
                               score=i,details={'s0':str(i)})
                    shared.import_data(c, dict(package_id=f'g{i}',records=[row]), source_group=f'group{i}')
                files = shared.export_data(c,'csv_bundle')['files']
            def rows(name):
                return list(csv.DictReader(io.StringIO(files[name+'.csv'])))
            def key(r):
                return tuple(r[k] for k in ('hospital_id','patient_id','visit_id','assessment_id'))
            patients = {key(r)[:2]:r['patient_code'] for r in rows('assessments')}
            self.assertEqual(len(patients),2)
            self.assertEqual(patients,{(r['hospital_id'],r['patient_id']):r['patient_code'] for r in rows('patients')})
            visits = {(r['hospital_id'],r['patient_id'],r['visit_id']):r['visit_date'] for r in rows('visits')}
            answers = {key(r):r['value'] for r in rows('answers')}
            sources = {key(r):r['source'] for r in rows('sources')}
            for r in rows('assessments'):
                i = int(float(r['score']))
                self.assertEqual(visits[key(r)[:3]], r['visit_date'])
                self.assertEqual((r['patient_code'],r['visit_date']), (f'CODE-{i}',f'2026-01-0{i}'))
                self.assertEqual((answers[key(r)],sources[key(r)]),(str(i),f'group{i}'))
                self.assertEqual([r['original_'+k+'_id'] for k in ('patient','visit','assessment')],['P1','V1','A1'])
            return sources
        self.assertEqual(export([1,2]), export([2,1]))

    def test_csv_date_conflict_splits_only_visit_and_deduplicates_identical_rows(self):
        row = dict(patient_id='p',patient_code='007',visit_id='v',site_id='A',scale='SCD')
        shared.import_data(self.c,dict(records=[dict(row,visit_date=f'2026-01-0{i}') for i in (1,1,2)]))
        files = shared.export_data(self.c,'csv_bundle')['files']
        self.assertEqual(len(list(csv.DictReader(io.StringIO(files['patients.csv'])))),1)
        visits = list(csv.DictReader(io.StringIO(files['visits.csv'])))
        self.assertEqual(len(visits),2)
        self.assertEqual(len({r['visit_id'] for r in visits}),2)
        self.assertTrue(all(r['original_visit_id']=='v' and r['patient_id']=='p' for r in visits))

    def test_csv_export_disambiguates_repeated_assessments_and_keeps_source_id(self):
        row={'patient_code':'p','site_id':'H','visit_date':'2026-01-01','visit_id':'v','assessment_id':'r','scale':'SCD'}
        for score,answer in ((1,'否'),(2,'是')):
            source=f'P{score}'
            shared.import_data(self.c,{'package_id':source,'records':[
                {**row,'score':score,'details':{'s0':answer},'source':source}]})
        shared.import_data(self.c,normative_package())
        shared.import_data(self.c,shared.golden_package())
        files=shared.export_data(self.c,'csv_bundle')['files']
        def table(name):
            return list(csv.DictReader(io.StringIO(files[name+'.csv'])))
        def key(r):
            return r['hospital_id'],r['patient_id'],r['assessment_id']
        parents={key(r):r for r in table('assessments')}
        self.assertEqual(len(parents),22)
        self.assertEqual(len(table('assessments')),22)
        self.assertEqual(sorted(key(r) for r in table('sources')),sorted(parents))
        sources={key(r):r['source'] for r in table('sources')}
        self.assertEqual(len(table('answers')),100)
        originals={a['assessment_id']:a for a in normative_package()['assessments']}
        for source in table('sources'):
            if source['hospital_id']!='H':
                original=originals[parents[key(source)]['original_assessment_id']]
                self.assertEqual(json.loads(source['source_refs']),original['source_refs'])
        pairs=[]
        for answer in table('answers'):
            parent=parents[key(answer)]
            if parent['hospital_id']=='H':
                self.assertEqual(parent['original_assessment_id'],'r')
                pairs.append((float(parent['score']),answer['value'],sources[key(answer)]))
            else:
                self.assertEqual(parent['rules_version'],'clinical-rules-pending-approval/1.0')
                original=originals[parent['original_assessment_id']]
                item=next(a for a in original['answers'] if a['item_id']==answer['key'])
                self.assertEqual(json.loads(answer['value'])['source_refs'],item['source_refs'])
        self.assertEqual(sorted(pairs),[(1,'否','P1'),(2,'是','P2')])
        again=shared.export_data(self.c,'csv_bundle')['files']
        for name in ('assessments.csv','answers.csv','sources.csv'):
            self.assertEqual(files[name],again[name])

    def test_schema_major_is_checked_before_format_dispatch(self):
        records=[{'patient_code':'P-1','visit_date':'2026-01-01','scale':'MoCA-B','score':25}]
        self.assertEqual(shared.parse({'schema':shared.SCHEMA,'records':records})['valid_count'],1)
        for package in (
            {'schema':'ad-shared-dataset/2.0.0','records':records},
            {'schema':'ad-unified-results/2.0.0','responses':[],'results':[]},
            {'schemaVersion':2,'records':records},
            {'schema_version':'2','records':records},
            {'schema_version':shared.SCHEMA,'schema':'ad-shared-dataset/2.0.0','records':records},
        ):
            with self.subTest(package=package), self.assertRaisesRegex(ValueError,'主版本'):
                shared.parse(package,'json')

    def test_export_and_report_keep_visit_id_date_and_registered_version_separate(self):
        with self.c:
            self.c.execute("insert into assessments(site,id,patient,visit,kind,at,status,score) values('A','date-assessment','p-date','visit-uuid','MoCA-B','2026-12-01T20:00:00.000Z','draft',null)")
            meta={'patient':{'id':'p-date'},'assessment':{'id':'date-assessment','created':'2026-12-01T20:00:00Z','version':'mocab-course-v7'}}
            self.c.execute("insert into heads values('A','date-assessment','@assessment','meta',?)",(json.dumps(meta),))
        exported=shared.export_data(self.c,'json')['records'][0]
        self.assertEqual((exported['visit_id'],exported['visit_date'],exported['version']),('visit-uuid','2026-12-02','mocab-course-v7'))
        report=shared.report(self.c,assessment_id='date-assessment')
        self.assertEqual((report['visit_id'],report['visit_date'],report['scale_version']),('visit-uuid','2026-12-02','mocab-course-v7'))

if __name__=='__main__': unittest.main(verbosity=2)
