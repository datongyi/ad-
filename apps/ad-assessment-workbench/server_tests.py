"""Run: python -m unittest -v server_tests (temporary databases and keys)."""
import json, tempfile, threading, unittest, urllib.request, urllib.error
from contextlib import closing
from pathlib import Path
from server import *

def event(id='v1',key='fluency',value=1,base=None,**kwargs):
    return dict(dict(id=id,site='A',patient='test-patient-100',visit='visit.1',assessment='assessment.1',kind='MoCA-B',key=key,value=value,base=base,device='tablet.1',time='2026-11-24T06:00:00.000Z'),**kwargs)
class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.path=Path(self.temp.name)/'test.db';init(self.path);self.c=db(self.path);self.keys=self.path.parent/'keys'
    def tearDown(self):self.c.close();self.temp.cleanup()
    def push(self,*es):
        with self.c:return sync(self.c,{'site':es[0]['site'],'events':list(es)})
    def test_replay_quarantine_and_partial_ack(self):
        e=event();self.push(e);out=self.push(event(value=99),event('v2','pay',0))
        self.assertEqual(out['acked'],['v2']);self.assertEqual(len(out['rejected']),1);self.push(e)
        self.assertEqual(gethead(self.c,'A',e['assessment'],'fluency')['v'],'1')
        self.assertEqual(len(pull(self.c,{'site':'A'})['events']),2)
    def test_concurrent_equal_then_descendant_and_different(self):
        self.push(event(),event('same'),event('next',value=2,base='same'),event('fork',value=3,base='v1',device='tablet.2'))
        rows=conflicts(self.c,{'site':'A'})['rows'];self.assertEqual(len(rows),1);self.assertEqual((rows[0]['head_value'],rows[0]['candidate_value']),(2,3))
        with self.assertRaises(ValueError):resolve(self.c,dict(site='B',id=rows[0]['id'],choice='candidate',reviewer='r',reason='test'))
        r=resolve(self.c,dict(site='A',id=rows[0]['id'],choice='candidate',reviewer='r',reason='compare records'))
        self.assertEqual(r['value'],3);self.assertEqual(r['status'],'resolved');self.assertFalse(conflicts(self.c,{'site':'A'})['rows'])
    def test_signed_revision(self):
        self.push(event(),event('sign','__status','signed'));snapshot=self.c.execute('select hash from signatures').fetchone()[0]
        self.push(event('late',value=7,base='v1'));self.assertEqual(gethead(self.c,'A','assessment.1','fluency')['v'],'1')
        row=conflicts(self.c,{'site':'A'})['rows'][0]
        resolve(self.c,dict(site='A',id=row['id'],choice='candidate',reviewer='r',reason='verified'))
        self.assertEqual(self.c.execute('select status from assessments').fetchone()[0],'draft')
        self.assertEqual(gethead(self.c,'A','assessment.1','fluency')['v'],'7')
        self.assertEqual(self.c.execute('select hash from signatures').fetchone()[0],snapshot)
    def test_scope_and_visit_identity(self):
        self.push(event());self.push(event(site='B'));self.assertEqual(len(query(self.c,{'site':'B'})['rows']),1)
        with self.assertRaises(ValueError):self.push(event('wrong','pay',2,patient='other'))
        self.assertEqual(len(pull(self.c,{'site':'A','cursor':1})['events']),0)
    def test_cursor_ties(self):
        for i in range(60):self.push(event(str(i),assessment='a'+str(i)))
        x=query(self.c,{'site':'A'});y=query(self.c,{'site':'A','cursor':x['next']})
        self.assertEqual((len(x['rows']),len(y['rows'])),(50,10))
        self.assertFalse(set(r['id'] for r in x['rows'])&set(r['id'] for r in y['rows']))
    def test_exchange_consent_idempotency_tamper_revocation(self):
        self.push(event(key='pay.note',value='private transcript'),event('score','__score',3),event('consent','__researchConsent',True))
        self.push(event('other','pay',1,assessment='not-allowed'))
        grant=dict(site='A',authorized=True,assessments=['assessment.1','not-allowed']);p1=export(self.c,grant,self.keys)
        raw=crypt(self.keys,'open','A','course',p1);self.assertEqual(raw['manifest']['count'],1)
        self.assertFalse(any(v in pack(raw) for v in ('private transcript','test-patient','assessment.1','not-allowed')))
        self.assertEqual(set(json.loads(raw['ndjson'])),{'id','patient','kind','status','score','withdrawn'})
        tampered={**p1,'ciphertext':'xxxx'+p1['ciphertext'][4:]}
        with self.assertRaises(ValueError):ingest(self.c,{'package':tampered},self.keys)
        ingest(self.c,{'package':p1},self.keys);self.assertTrue(ingest(self.c,{'package':p1},self.keys)['duplicate'])
        previous=export(self.c,grant,self.keys)
        withdraw(self.c,{'site':'A','assessment':'assessment.1'})
        last=export(self.c,grant,self.keys);ingest(self.c,{'package':last},self.keys);ingest(self.c,{'package':previous},self.keys)
        self.assertFalse(stats(self.c,{})['rows'])
    def test_http_and_static_boundary(self):
        with Server(('127.0.0.1',0),self.path) as srv:
            t=threading.Thread(target=srv.serve_forever,daemon=True);t.start()
            try:
                url='http://127.0.0.1:'+str(srv.server_port)
                b=pack({'site':'A','events':[event()]}).encode()
                def req(path,body=None):return urllib.request.urlopen(urllib.request.Request(url+path,data=body,headers={'Content-Type':'application/json'}))
                with req('/api/sync',b) as res:self.assertEqual(json.load(res)['acked'],['v1'])
                with req('/api/query?site=A') as res:self.assertEqual(json.load(res)['rows'][0]['id'],'assessment.1')
                for path in ('/data/demo.sqlite3','/server.py','/assets/../keys/key.png'):
                    with self.assertRaises(urllib.error.HTTPError) as exc:req(path)
                    self.assertEqual(exc.exception.code,404)
                    exc.exception.close()
            finally:srv.shutdown();t.join()
    def test_two_sites_same_codes_are_distinct_in_research(self):
        aliases=[]
        for site in ('A','B'):
            self.push(event(site=site),event('consent','__researchConsent',True,site=site))
            p=export(self.c,dict(site=site,authorized=True),self.keys)
            aliases.append(json.loads(crypt(self.keys,'open',site,'course',p)['ndjson'])['patient'])
            ingest(self.c,{'package':p},self.keys)
        self.assertNotEqual(*aliases)
        self.assertEqual([(r['site'],r['patients'],r['assessments']) for r in stats(self.c,{})['rows']],[('A',1,1),('B',1,1)])

    def test_query_filters_by_kind_status_score_and_inclusive_date(self):
        self.push(event('e1',assessment='a1',kind='MoCA-B',key='__score',value=22,time='2026-11-20T08:00:00.000Z'),event('e2',assessment='a1',kind='MoCA-B',key='__status',value='signed',base=None,time='2026-11-20T08:01:00.000Z'))
        self.push(event('e3',assessment='a2',kind='MoCA-B',key='__score',value=15,time='2026-11-24T23:30:00.000Z'))
        self.push(event('e4',assessment='a3',kind='CDR',key='__score',value=4,time='2026-11-25T00:05:00.000Z'))
        self.assertEqual([r['id'] for r in query(self.c,{'site':'A','kind':'MoCA-B','min':'20','max':'25'})['rows']],['a1'])
        self.assertEqual([r['id'] for r in query(self.c,{'site':'A','status':'signed'})['rows']],['a1'])
        self.assertEqual({r['id'] for r in query(self.c,{'site':'A','from':'2026-11-20','to':'2026-11-24'})['rows']},{'a1','a2'})
        self.assertEqual([r['id'] for r in query(self.c,{'site':'A','from':'2026-11-25'})['rows']],['a3'])

    def test_resolve_head_preserves_signed_state_and_enforces_expected_head(self):
        self.push(event(),event('sign','__status','signed'))
        self.push(event('late',value=9,base='v1'))
        row=conflicts(self.c,{'site':'A'})['rows'][0]
        with self.assertRaises(ValueError):
            resolve(self.c,dict(site='A',id=row['id'],choice='head',expectedHead='stale-id',reviewer='r',reason='mismatch'))
        res=resolve(self.c,dict(site='A',id=row['id'],choice='head',expectedHead=row['head'],reviewer='r',reason='keep signed value'))
        self.assertEqual(res['value'],1)
        self.assertEqual(self.c.execute('select status from assessments where id=?',('assessment.1',)).fetchone()[0],'signed')

    def test_signing_blocked_while_open_conflicts_exist(self):
        self.push(event('v1','fluency',1),event('v2','fluency',2,base=None,device='tablet.2'))
        out=self.push(event('sign','__status','signed'))
        self.assertEqual(len(out['conflicts']),1)
        self.assertEqual(self.c.execute('select status from assessments where id=?',('assessment.1',)).fetchone()[0],'draft')
        rows=conflicts(self.c,{'site':'A'})['rows']
        status_row=next(r for r in rows if r['key']=='__status')
        item_row=next(r for r in rows if r['key']=='fluency')
        with self.assertRaises(ValueError):
            resolve(self.c,dict(site='A',id=status_row['id'],choice='candidate',reviewer='r',reason='too early'))
        resolve(self.c,dict(site='A',id=item_row['id'],choice='candidate',reviewer='r',reason='pick v2'))
        resolve(self.c,dict(site='A',id=status_row['id'],choice='candidate',reviewer='r',reason='now ready'))
        self.assertEqual(self.c.execute('select status from assessments where id=?',('assessment.1',)).fetchone()[0],'signed')

    def test_sync_validation_rejects_malformed_events_and_oversized_batches(self):
        with self.assertRaises(ValueError):self.push(event(time='2026-11-24T06:00:00'))
        with self.assertRaises(ValueError):self.push(event(key='__score',value=float('nan')))
        with self.assertRaises(ValueError):self.push(event(key='__status',value='approved'))
        with self.assertRaises(ValueError):self.push(event(key='__researchConsent',value='yes'))
        with self.assertRaises(ValueError):self.push(event(kind='MMSE'))
        with self.assertRaises(ValueError):sync(self.c,{'site':'A','events':[event(id=f'e{i}') for i in range(1001)]})

    def test_export_withholds_score_and_marks_draft_when_conflict_open(self):
        self.push(event('v1','fluency',1),event('s1','__score',26),event('st1','__status','completed'),event('c1','__researchConsent',True))
        self.push(event('v2','fluency',2,base=None,device='tablet.2'))
        pkg=export(self.c,dict(site='A',authorized=True),self.keys)
        row=json.loads(crypt(self.keys,'open','A','course',pkg)['ndjson'])
        self.assertEqual(row['status'],'draft')
        self.assertIsNone(row['score'])

    def test_audit_trail_and_signature_tamper_detection(self):
        self.push(event('e1','fluency',1),event('e2','fluency',2,base=None,device='tablet.2'))
        c_row=conflicts(self.c,{'site':'A'})['rows'][0]
        resolve(self.c,dict(site='A',id=c_row['id'],choice='candidate',reviewer='审校员A',reason='核对原卷'))
        self.push(event('e3','__score',24),event('e4','__status','signed'))
        rep=audit(self.c,{'site':'A','assessment':'assessment.1'})
        self.assertEqual(rep['assessment']['status'],'signed')
        self.assertEqual(rep['summary']['conflict_count'],1)
        self.assertEqual(rep['summary']['open_conflicts'],0)
        self.assertEqual(rep['summary']['signature_count'],1)
        self.assertTrue(rep['summary']['all_signatures_verified'])
        self.assertTrue(rep['signatures'][0]['verified'])
        self.assertEqual(rep['conflicts'][0]['reviewer'],'审校员A')
        with self.c:
            self.c.execute("update signatures set snapshot='[]' where site='A' and assessment='assessment.1'")
        tampered=audit(self.c,{'site':'A','assessment':'assessment.1'})
        self.assertFalse(tampered['summary']['all_signatures_verified'])
        self.assertFalse(tampered['signatures'][0]['verified'])
        with self.assertRaises(ValueError):
            audit(self.c,{'site':'B','assessment':'assessment.1'})

    def test_http_audit_route(self):
        with Server(('127.0.0.1',0),self.path) as srv:
            t=threading.Thread(target=srv.serve_forever,daemon=True);t.start()
            try:
                url='http://127.0.0.1:'+str(srv.server_port)
                b=pack({'site':'A','events':[event('e1','fluency',1),event('e2','__status','signed')]}).encode()
                urllib.request.urlopen(urllib.request.Request(url+'/api/sync',data=b,headers={'Content-Type':'application/json'})).close()
                with urllib.request.urlopen(url+'/api/audit?site=A&assessment=assessment.1') as res:
                    data=json.load(res)
                self.assertEqual(data['summary']['event_count'],2)
                self.assertTrue(data['summary']['all_signatures_verified'])
            finally:srv.shutdown();t.join()

    def test_documented_sql_schema_and_seed_match_runtime(self):
        repo=Path(__file__).resolve().parents[2]
        schema_sql=(repo/'docs'/'database'/'sql'/'schema.sql').read_text(encoding='utf-8')
        seed_sql=(repo/'docs'/'database'/'sql'/'seed_demo.sql').read_text(encoding='utf-8')
        shared.ensure_tables(self.c)
        runtime_tables={r[0] for r in self.c.execute("select name from sqlite_master where type='table' and name not like 'sqlite_%'")}
        doc_path=Path(self.temp.name)/'doc.db'
        with closing(db(doc_path)) as dc:
            dc.executescript(schema_sql)
            doc_tables={r[0] for r in dc.execute("select name from sqlite_master where type='table' and name not like 'sqlite_%'")}
            self.assertEqual(doc_tables,runtime_tables)
            dc.executescript(seed_sql)
            aud=audit(dc,{'site':'A','assessment':'A-SYN-MOCA-1'})
            self.assertTrue(aud['summary']['all_signatures_verified'])
            self.assertEqual(len(conflicts(dc,{'site':'B'})['rows']),1)
            self.assertEqual(shared.summary(dc)['total_records'],2)
if __name__=='__main__':unittest.main()

