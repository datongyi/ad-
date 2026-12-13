"""Run: python -m unittest -v server_tests (temporary databases and keys)."""
import json, tempfile, threading, unittest, urllib.request, urllib.error
from contextlib import closing
from pathlib import Path
from server import *

def event(id='v1',key='q1',value=1,base=None,**kwargs):
    return dict(dict(id=id,site='A',patient='test-patient-100',visit='visit.1',assessment='assessment.1',kind='SCD',key=key,value=value,base=base,device='tablet.1',time='2026-11-24T06:00:00.000Z'),**kwargs)
class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.path=Path(self.temp.name)/'test.db';init(self.path);self.c=db(self.path);self.keys=self.path.parent/'keys'
    def tearDown(self):self.c.close();self.temp.cleanup()
    def push(self,*es):
        with self.c:return sync(self.c,{'site':es[0]['site'],'events':list(es)})
    def test_replay_quarantine_and_partial_ack(self):
        e=event();self.push(e);out=self.push(event(value=99),event('v2','q2',0))
        self.assertEqual(out['acked'],['v2']);self.assertEqual(len(out['rejected']),1);self.push(e)
        self.assertEqual(gethead(self.c,'A',e['assessment'],'q1')['v'],'1')
        self.assertEqual(len(pull(self.c,{'site':'A'})['events']),2)
    def test_concurrent_equal_then_descendant_and_different(self):
        self.push(event(),event('same'),event('next',value=2,base='same'),event('fork',value=3,base='v1',device='tablet.2'))
        rows=conflicts(self.c,{'site':'A'})['rows'];self.assertEqual(len(rows),1);self.assertEqual((rows[0]['head_value'],rows[0]['candidate_value']),(2,3))
        with self.assertRaises(ValueError):resolve(self.c,dict(site='B',id=rows[0]['id'],choice='candidate',reviewer='r',reason='test'))
        r=resolve(self.c,dict(site='A',id=rows[0]['id'],choice='candidate',reviewer='r',reason='compare records'))
        self.assertEqual(r['value'],3);self.assertEqual(r['status'],'resolved');self.assertFalse(conflicts(self.c,{'site':'A'})['rows'])
    def test_signed_revision(self):
        self.push(event(),event('sign','__status','signed'));snapshot=self.c.execute('select hash from signatures').fetchone()[0]
        self.push(event('late',value=7,base='v1'));self.assertEqual(gethead(self.c,'A','assessment.1','q1')['v'],'1')
        row=conflicts(self.c,{'site':'A'})['rows'][0]
        resolve(self.c,dict(site='A',id=row['id'],choice='candidate',reviewer='r',reason='verified'))
        self.assertEqual(self.c.execute('select status from assessments').fetchone()[0],'draft')
        self.assertEqual(gethead(self.c,'A','assessment.1','q1')['v'],'7')
        self.assertEqual(self.c.execute('select hash from signatures').fetchone()[0],snapshot)
    def test_scope_and_visit_identity(self):
        self.push(event());self.push(event(site='B'));self.assertEqual(len(query(self.c,{'site':'B'})['rows']),1)
        with self.assertRaises(ValueError):self.push(event('wrong','q2',2,patient='other'))
        self.assertEqual(len(pull(self.c,{'site':'A','cursor':1})['events']),0)
    def test_cursor_ties(self):
        for i in range(60):self.push(event(str(i),assessment='a'+str(i)))
        x=query(self.c,{'site':'A'});y=query(self.c,{'site':'A','cursor':x['next']})
        self.assertEqual((len(x['rows']),len(y['rows'])),(50,10))
        self.assertFalse(set(r['id'] for r in x['rows'])&set(r['id'] for r in y['rows']))
    def test_exchange_consent_idempotency_tamper_revocation(self):
        self.push(event(key='text',value='private transcript'),event('score','__score',3),event('consent','__researchConsent',True))
        self.push(event('other','q',1,assessment='not-allowed'))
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
if __name__=='__main__':unittest.main()

