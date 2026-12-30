"""Run: python -m unittest -v server_tests (temporary databases and keys)."""
import json, tempfile, threading, unittest, urllib.request, urllib.error
from contextlib import closing
from pathlib import Path
from server import *
from local_client import LocalClient
from test_answers import scd_answers, moca_answers, cdr_answers, adas_answers

def event(id='v1',key='fluency',value=1,base=None,**kwargs):
    return dict(dict(id=id,site='A',patient='test-patient-100',visit='visit.1',assessment='assessment.1',kind='MoCA-B',key=key,value=value,base=base,device='tablet.1',time='2026-11-24T06:00:00.000Z'),**kwargs)
def submission(versions,score=None):
    return dict(versions=versions,score=score,review=dict(by='course',detail=str(score)))


def moca_events(**kwargs):
    return registered([event('v1' if k == 'fluency' else 'm-' + k, k, v, **kwargs)
                       for k, v in moca_answers().items()])


def registered(events):
    first = events[0]
    profile = dict(patient=dict(id=first['patient'], code='007'),
                   assessment=dict(id=first['assessment'], patient=first['patient'],
                                   visit=first['visit'], kind=first['kind']))
    return [dict(first, key='@assessment', id='meta-'+first['assessment'], value=profile), *events]


def versions_of(events):
    return {e['key']: e['id'] for e in events}


def registration(kind, assessment, code='007', **kwargs):
    e = event('register-' + assessment, '@assessment', kind=kind, assessment=assessment,
              patient='patient-' + assessment, **kwargs)
    record = dict(id=assessment, patient=e['patient'], visit=e['visit'], kind=kind, created=e['time'])
    return dict(e, value=dict(patient=dict(id=e['patient'], code=code), assessment=record))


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
        with self.assertRaises(ValueError):resolve(self.c,dict(expectedHead=rows[0]['head'],site='B',id=rows[0]['id'],choice='candidate',reviewer='r',reason='test'))
        r=resolve(self.c,dict(expectedHead=rows[0]['head'],site='A',id=rows[0]['id'],choice='candidate',reviewer='r',reason='compare records'))
        self.assertEqual(r['value'],3);self.assertEqual(r['status'],'resolved');self.assertFalse(conflicts(self.c,{'site':'A'})['rows'])
    def test_answered_alias_keeps_original_and_accepts_its_descendant(self):
        self.push(*moca_events())
        wrapped = dict(answer_state='answered',value=3)
        second = event('b','pay',wrapped,'m-pay',device='tablet.2')
        result = self.push(event('a','pay',3,'m-pay'),second,event('c','pay',0,'b',device='tablet.2'))
        self.assertFalse(result['conflicts'])
        body, state, canonical = self.c.execute("SELECT body,state,canonical FROM events WHERE id='b'").fetchone()
        self.assertEqual((json.loads(body),state,canonical),(second,'same','a'))
        self.assertEqual(gethead(self.c,'A','assessment.1','pay')['v'],'0')
        self.assertFalse(self.push(event('d','pay',wrapped,'c'),event('e','pay',3,'c'))['conflicts'])
        for key,left,right in [('pay',dict(answer_state='refused',value=None),dict(answer_state='unknown',value=None)),
                               ('calculation_score',3,wrapped),('__review',3,wrapped)]:
            result=self.push(event(key+'-a',key,left,assessment=key),
                             event(key+'-b',key,right,assessment=key))
            self.assertEqual(len(result['conflicts']),1)

    def test_empty_registered_assessment_cannot_be_signed_or_scored(self):
        profile = {'patient': {'id': 'test-patient-100', 'code':'007'}, 'assessment': {
            'patient': 'test-patient-100', 'id': 'assessment.1', 'visit': 'visit.1', 'kind': 'SCD'}}
        self.push(event('meta', '@assessment', profile, kind='SCD'))
        for status in ('signed', 'completed'):
            with self.assertRaises(InvalidEvent):
                self.push(event(status, '__status', status, kind='SCD', submission=submission({'@assessment':'meta'}, 8)))
        self.assertEqual(tuple(self.c.execute('select status,score from assessments').fetchone()), ('draft', None))
        for table in ('signatures', 'scale_result'):
            self.assertFalse(self.c.execute(f'select 1 from {table}').fetchone())
        self.assertEqual(dict(self.c.execute('select k,id from heads')), {'@assessment':'meta'})

    def test_empty_null_score_and_whitespace_cannot_close_even_by_resolution(self):
        for kind in KINDS:
            meta = registration(kind, kind, kind)
            meta['value']['assessment']['researchConsent'] = kind == 'ADAS'
            self.push(meta)
            for status in ('completed', 'signed'):
                close = event(kind+status, '__status', status, kind=kind, assessment=kind,
                              patient=meta['patient'], submission=submission(versions_of([meta])))
                with self.subTest(kind=kind, status=status), self.assertRaises(InvalidEvent):
                    self.push(close)
                fork = self.push(dict(close, base='stale'))['conflicts'][0]
                args = dict(expectedHead=None,site='A', id=fork['id'], reviewer='r', reason='check')
                with self.assertRaises(ValueError):
                    resolve(self.c, dict(args, choice='candidate'))
                resolve(self.c, dict(args, choice='head'))
        for key in ('cdr.family', 'cdr.self', 'cdr.basis0'):
            answers = {**cdr_answers(), key: '   '}
            events = registered([event(key+k, k, v, kind='CDR', assessment=key) for k,v in answers.items()])
            self.push(*events)
            self.assertIn(key, shared.report(self.c, key)['reminders']['missing_items'])
            for status in ('completed', 'signed'):
                with self.assertRaises(InvalidEvent):
                    self.push(event(key+status, '__status', status, kind='CDR', assessment=key,
                                    submission=submission(versions_of(events), 1.5)))
        self.assertFalse(self.c.execute("select 1 from assessments where status <> 'draft'").fetchone())
        self.assertFalse(self.c.execute('select 1 from signatures').fetchone())
        package = export(self.c, dict(site='A', authorized=True), self.keys)
        ingest(self.c, {'package':package}, self.keys)
        self.assertEqual([(r['kind'],r['completed']) for r in stats(self.c,{})['rows']], [('ADAS',0)])

    def test_cdr_missing_evidence_blocks_closure_and_adoption(self):
        answers = cdr_answers()
        evidence = ['cdr.family', 'cdr.self', *(f'cdr.basis{i}' for i in range(6))]
        markers = [' 拒答 ', '中断', '未问', '待核对', '不适用', '不能完成', ' REFUSED ', 'interrupted']
        answers.update(zip(evidence, markers))
        events = registered([event(k,k,v,kind='CDR') for k,v in answers.items()])
        self.push(*events)
        reminders = shared.report(self.c, 'assessment.1')['reminders']
        self.assertCountEqual(reminders['missing_items'], evidence)
        self.assertCountEqual(reminders['refused_items'], ['cdr.family','cdr.basis4'])
        self.assertCountEqual(reminders['interrupted_items'], ['cdr.self','cdr.basis5'])
        for status in ('completed','signed'):
            close = event(status,'__status',status,kind='CDR',submission=submission(versions_of(events),1.5))
            with self.assertRaisesRegex(InvalidEvent, 'cdr.family'):
                self.push(close)
            fork = self.push(dict(close, base='stale'))['conflicts'][0]
            args = dict(site='A',id=fork['id'],expectedHead=None,reviewer='r',reason='核对')
            with self.assertRaisesRegex(ValueError, 'cdr.family'):
                resolve(self.c, dict(args, choice='candidate'))
            with self.c:
                resolve(self.c, dict(args, choice='head'))
        edits = [event('edit-'+k,k,'曾经拒答，现可独立描述日常安排',k,kind='CDR') for k in evidence]
        self.push(*edits, event('valid','__status','signed',kind='CDR',
                                submission=submission(versions_of(events+edits),1.5)))
        self.assertEqual(shared.report(self.c,'assessment.1')['status'], 'signed')

    def test_wrapped_controls_match_scalar_results_and_reports(self):
        scd = dict(scd_answers(), inter0='是', inter1='否', informant='配偶', family0='是')
        scd.update({'inter0.a':'是','inter0.b':'近 6 个月内','inter0.e':'0',
                    'inter1.a':'是','family0.a':'超过 5 年'})
        for kind, answers, score in [('SCD',scd,9), ('MoCA-B',moca_answers(),23),
                                     ('CDR',cdr_answers(),1.5), ('ADAS',adas_answers(),None)]:
            def results(aid):
                report = shared.report(self.c, aid)
                self.assertEqual((report['status'],report['total_score']), ('signed',score))
                rows = self.c.execute('SELECT field_code,value,answer_state FROM scale_result '
                                      'WHERE response_id IN (?,?) ORDER BY field_code',
                                      (aid,'interview-'+shared.fingerprint(aid)))
                return [tuple(row) for row in rows], report['subscale_details'], report['reminders']
            for wrapped in (False,True):
                aid = kind + str(wrapped)
                events = registered([event(aid+k,k,dict(answer_state='answered',value=v) if wrapped else v,
                                           kind=kind,assessment=aid) for k,v in answers.items()])
                self.push(*events, event(aid+'sign','__status','signed',kind=kind,assessment=aid,
                                         submission=submission(versions_of(events),score)))
                if not wrapped:
                    scalar = results(aid)
                    continue
                self.assertEqual(results(aid),scalar)
                for e in events[1:]:
                    self.assertEqual(json.loads(gethead(self.c,'A',aid,e['key'])['v']),e['value'])
                with self.c:
                    rebuild(self.c)
                self.assertEqual(results(aid),scalar)
        for obj in ({'answer_state':'answered'}, {'answer_state':'answered','value':'是','extra':0},
                    {'answer_state':'answered','value':'是','option_code':'1'},
                    {'answer_state':'refused','value':'是'}, {'answer_state':'bad','value':None}):
            with self.assertRaises(InvalidEvent):
                self.push(event('bad','s0',obj,kind='SCD'))

    def test_late_registration_reindexes_visit_on_apply_resolution_and_rebuild(self):
        for adopt in (False,True):
            aid = 'day'+str(adopt)
            meta = registration('SCD',aid)
            late = '2026-11-24T16:01:00Z'
            items = [event(aid+k,k,v,kind='SCD',assessment=aid,patient=meta['patient'],time=late)
                     for k,v in scd_answers().items()]
            self.push(*items)
            def by_day(day):
                return query(self.c,{'site':'A','patient':meta['patient'],'from':day,'to':day})['rows']
            self.assertEqual(len(by_day('2026-11-25')),1)
            out = self.push(meta)
            if adopt:
                self.assertEqual(len(by_day('2026-11-25')),1)
                with self.c:
                    meta = resolve(self.c,dict(site='A',id=out['conflicts'][0]['id'],expectedHead=None,
                                              reviewer='r',reason='核对',choice='candidate',patientCode='008'))
            self.push(event(aid+'done','__status','completed',kind='SCD',assessment=aid,patient=meta['patient'],
                            time=late,submission=submission(versions_of([meta,*items]),9)))
            for repair in (False,True):
                if repair:
                    with self.c:
                        self.c.execute('UPDATE assessments SET at=? WHERE id=?',(utc_stamp(late),aid))
                        rebuild(self.c)
                self.assertEqual(by_day('2026-11-25'),[])
                self.assertEqual(by_day('2026-11-24')[0]['at'],'2026-11-24T06:00:00.000Z')
                self.assertEqual(shared.report(self.c,aid)['visit_date'],'2026-11-24')

    def test_registration_requires_nonempty_string_code(self):
        for code in (None, '', '  ', 7, False):
            meta = registration('SCD', 'empty', code)
            if code is None:
                del meta['value']['patient']['code']
            with self.subTest(code=code), self.assertRaisesRegex(InvalidEvent, '编号'):
                self.push(meta)
        self.assertFalse(self.c.execute('select 1 from assessments').fetchone())

    def test_complete_answers_without_registration_cannot_close_even_by_resolution(self):
        answers = [event(k, k, v, kind='SCD') for k, v in scd_answers().items()]
        self.push(*answers)
        for status in ('completed', 'signed'):
            close = event(status, '__status', status, kind='SCD', submission=submission(versions_of(answers), 9))
            with self.assertRaisesRegex(InvalidEvent, '建档'):
                self.push(close)
            fork = self.push(dict(close, base='stale'))['conflicts'][0]
            args = dict(expectedHead=None,site='A', id=fork['id'], reviewer='r', reason='check')
            with self.assertRaisesRegex(ValueError, '建档'):
                resolve(self.c, dict(args, choice='candidate'))
            with self.c:
                resolve(self.c, dict(args, choice='head'))
        self.assertFalse(self.c.execute('select 1 from signatures').fetchone())
        self.assertEqual(tuple(self.c.execute('select status,score from assessments').fetchone()), ('draft', None))
        meta = registered(answers)[0]
        self.push(meta)
        with self.c:
            self.c.execute("update heads set v=json_set(v,'$.assessment.visit','other') where k='@assessment'")
        with self.assertRaisesRegex(InvalidEvent, '建档'):
            self.push(event('wrong', '__status', 'signed', kind='SCD', submission=submission(versions_of([meta,*answers]),9)))

    def test_unregistered_duplicate_must_be_adopted_before_closing(self):
        first, second = [registration('SCD', name) for name in ('a1','a2')]
        def item(key, value, **kwargs):
            return event('second-'+key, key, value, kind='SCD', assessment='a2',
                         patient=second['patient'], **kwargs)
        answers = [item(k,v) for k,v in scd_answers().items()]
        fork = self.push(first, second, *answers)['conflicts'][0]
        args = dict(site='A', id=fork['id'], expectedHead=None, reviewer='r', reason='check')
        with self.assertRaises(ValueError):
            resolve(self.c, dict(args, choice='head'))
        with self.assertRaises(ValueError):
            resolve(self.c, dict(args, choice='candidate'))
        # Older servers could close the conflict without accepting a registration.
        with self.c:
            self.c.execute("update conflicts set closed='old' where id=?", (fork['id'],))
        for status in ('completed', 'signed'):
            with self.assertRaises(InvalidEvent):
                self.push(item('__status', status, submission=submission(versions_of(answers), 9)))
        with self.c:
            self.c.execute("update conflicts set closed=null where id=?", (fork['id'],))
            adopted = resolve(self.c, dict(args, choice='candidate', patientCode='008'))
        self.push(item('__status','signed', submission=submission(versions_of([*answers, adopted]), 9)))
        snapshot=json.loads(self.c.execute('select snapshot from signatures').fetchone()[0])
        self.assertEqual(next(r['id'] for r in snapshot if r['k']=='@assessment'),adopted['id'])

    def test_incomplete_or_inconsistent_submissions_rejected_before_projection(self):
        cases = [
            ('SCD', scd_answers(), 's8', 9, 8),
            ('MoCA-B', moca_answers(), 'imm1.4', 23, 24),
            ('CDR', cdr_answers(), 'cdr.5', 1.5, 2),
            ('CDR', cdr_answers(), 'cdr.basis3', 1.5, 0),
            ('ADAS', adas_answers(), 'q1.2.9', None, 1),
            ('ADAS', adas_answers(), 'q7.2.23', None, 1),
            ('ADAS', adas_answers(), 'remind.2', None, 1),
        ]
        for i, (kind, answers, missing, score, wrong) in enumerate(cases):
            for phase, status in ((phase, status) for phase in ('missing', 'wrong')
                                  for status in ('completed', 'signed')):
                assessment = f'a{i}-{phase}-{status}'
                values = dict(answers)
                if phase == 'missing':
                    values.pop(missing)
                    supplied = score
                else:
                    supplied = wrong
                events = registered([event(f'{assessment}-{key}', key, value, kind=kind, assessment=assessment)
                                     for key, value in values.items()])
                self.push(*events)
                with self.subTest(kind=kind, field=missing, phase=phase, status=status):
                    with self.assertRaises(InvalidEvent):
                        self.push(event(f'{assessment}-status', '__status', status, kind=kind,
                                        assessment=assessment,
                                        submission=submission(versions_of(events), supplied)))
        self.assertFalse(self.c.execute("select 1 from heads where k glob '__*'").fetchone())
        self.assertFalse(self.c.execute("select 1 from signatures").fetchone())
        self.assertFalse(self.c.execute("select 1 from scale_result where field_code in ('total','total_score','cdr_sb')").fetchone())

    def test_deferred_scores_stay_pending_without_a_total(self):
        for kind, answers, key, label in [('SCD', scd_answers(), 's4', '从未'),
                                         ('MoCA-B', moca_answers(), 'ori.0', '待核对')]:
            answers[key] = label
            events = registered([event(kind+k, k, v, kind=kind, assessment=kind) for k, v in answers.items()])
            self.push(*events)
            versions = versions_of(events)
            for status, value in [('signed', 8), ('completed', 8), ('signed', None)]:
                with self.subTest(kind=kind, status=status, score=value), self.assertRaisesRegex(InvalidEvent, '暂缓'):
                    self.push(event(kind+status+str(value), '__status', status, kind=kind,
                                    assessment=kind, submission=submission(versions, value)))
            self.push(event(kind+'done', '__status', 'completed', kind=kind, assessment=kind,
                            submission=submission(versions)))
        self.assertEqual([tuple(r) for r in self.c.execute('select status,score from assessments')],
                         [('completed', None)] * 2)
        self.assertFalse(self.c.execute("select 1 from scale_result where field_code in ('total','total_score')").fetchone())

    def test_explicit_missing_answer_state_does_not_count_as_completed(self):
        answers = cdr_answers()
        answers['cdr.5'] = {'answer_state':'not_checked', 'value':None}
        events = registered([event(f'not-checked-{key}', key, value, kind='CDR', assessment='not-checked')
                             for key, value in answers.items()])
        self.push(*events)
        with self.assertRaises(InvalidEvent):
            self.push(event('not-checked-sign', '__status', 'signed', kind='CDR',
                            assessment='not-checked',
                            submission=submission(versions_of(events), 1.5)))

    def test_resolution_rechecks_submitted_score(self):
        events = moca_events()
        self.push(*events)
        out = self.push(event('fork', value=2), event('sign', '__status', 'signed',
                        submission=submission(versions_of(events), 24)))
        def close(index, choice):
            resolve(self.c, dict(expectedHead=('v1',None)[index],site='A', id=out['conflicts'][index]['id'], choice=choice,
                                 reviewer='r', reason='check'))
        close(0, 'head')
        with self.assertRaisesRegex(ValueError, '分值'):
            close(1, 'candidate')
        self.assertEqual(len(conflicts(self.c, {'site':'A'})['rows']), 1)
        self.assertFalse(self.c.execute('select 1 from signatures').fetchone())
        self.assertFalse(self.c.execute("select 1 from heads where k glob '__*'").fetchone())

    def test_signed_revision(self):
        events = moca_events()
        self.push(*events,event('sign','__status','signed',submission=submission(versions_of(events),23)))
        snapshot=self.c.execute('select hash from signatures').fetchone()[0]
        self.push(event('late',value=7,base='v1'));self.assertEqual(gethead(self.c,'A','assessment.1','fluency')['v'],'1')
        row=conflicts(self.c,{'site':'A'})['rows'][0]
        resolve(self.c,dict(expectedHead=row['head'],site='A',id=row['id'],choice='candidate',reviewer='r',reason='verified'))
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
                client=LocalClient(srv,'clinician-A')
                self.assertEqual(client.request('/api/sync',{'site':'A','events':[event()]})['acked'],['v1'])
                self.assertEqual(client.request('/api/query?site=A')['rows'][0]['id'],'assessment.1')
                for path in ('/data/demo.sqlite3','/server.py','/assets/../keys/key.png'):
                    with self.assertRaises(urllib.error.HTTPError) as exc:client.open(path)
                    self.assertEqual(exc.exception.code,404)
                    exc.exception.close()
            finally:srv.shutdown();t.join()
    def test_http_resolve_requires_observed_head_even_if_absent(self):
        self.push(event('pay1','pay',1),event('pay2','pay',2))
        fork = conflicts(self.c,{'site':'A'})['rows'][0]
        self.push(event('pay3','pay',3,'pay1'))
        self.push(registration('SCD','first'),registration('SCD','second'))
        unregistered = conflicts(self.c,{'site':'A'})['rows'][1]
        self.assertIsNone(unregistered['head'])
        with Server(('127.0.0.1',0),self.path) as srv:
            thread=threading.Thread(target=srv.serve_forever,daemon=True)
            thread.start()
            try:
                client=LocalClient(srv,'reviewer-A')
                request=dict(site='A',choice='candidate',reason='核对')
                for row, extra in [(fork,{}),(fork,{'expectedHead':fork['head']}),(unregistered,{})]:
                    with self.assertRaises(urllib.error.HTTPError) as error:
                        client.request('/api/resolve',dict(request,id=row['id'],**extra))
                    with error.exception as response:
                        self.assertEqual(response.code,400)
                self.assertEqual(gethead(self.c,'A','assessment.1','pay')['id'],'pay3')
                result = client.request('/api/resolve',dict(request,id=unregistered['id'],
                                        patientCode='008',expectedHead=None))
                self.assertEqual(result['status'],'resolved')
            finally:
                srv.shutdown()
                thread.join()

    def test_http_projection_error_names_event_and_rolls_back_batch(self):
        with Server(('127.0.0.1',0),self.path) as srv:
            t=threading.Thread(target=srv.serve_forever,daemon=True);t.start()
            try:
                client=LocalClient(srv,'clinician-A')
                for key in ('fluency','att.white','att.black'):
                    meta=registration('MoCA-B',key,key)
                    answer=event(key,key,dict(answer_state='not_checked',value=None),
                                 patient=meta['patient'],assessment=key)
                    out=client.request('/api/sync',dict(site='A',events=[meta,answer]))
                    self.assertEqual(out['acked'],[meta['id'],key])
                duplicate = event('bad','fruit_count',3)
                batch = [event(), duplicate, event('valid','pay',1), registration('CDR','other')]
                with self.assertRaises(urllib.error.HTTPError) as err:
                    client.request('/api/sync',dict(site='A',events=batch))
                with err.exception as response:
                    self.assertEqual(response.code,400)
                    self.assertEqual(json.load(response)['eventId'],'bad')
                self.assertEqual(self.c.execute('select count(*) from events').fetchone()[0],6)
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
        events = moca_events(assessment='a1', time='2026-11-20T08:00:00.000Z')
        self.push(*events, event('e2', '__status', 'signed', assessment='a1',
                                 time='2026-11-20T08:01:00.000Z', submission=submission(versions_of(events), 23)))
        self.push(event('e3',assessment='a2',kind='MoCA-B',key='__score',value=15,time='2026-11-24T15:30:00.000Z'))
        self.push(event('e4',assessment='a3',kind='CDR',key='__score',value=4,time='2026-11-24T16:05:00.000Z'))
        self.assertEqual([r['id'] for r in query(self.c,{'site':'A','kind':'MoCA-B','min':'20','max':'25'})['rows']],['a1'])
        self.assertEqual([r['id'] for r in query(self.c,{'site':'A','status':'signed'})['rows']],['a1'])
        self.assertEqual({r['id'] for r in query(self.c,{'site':'A','from':'2026-11-20','to':'2026-11-24'})['rows']},{'a1','a2'})
        self.assertEqual([r['id'] for r in query(self.c,{'site':'A','from':'2026-11-25'})['rows']],['a3'])

    def test_offset_times_are_normalized_in_index_and_filters_only(self):
        stamp='2026-12-10T23:30:00+08:00'
        meta=registration('SCD','offset',time=stamp)
        self.push(meta,event('first','s0','是',kind='SCD',assessment='offset',patient=meta['patient'],time=stamp))
        for boundary in ('2026-12-10',stamp,'2026-12-10T15:30:00Z'):
            rows=query(self.c,{'site':'A','from':boundary,'to':boundary})['rows']
            self.assertEqual([r['at'] for r in rows],['2026-12-10T15:30:00.000Z'])
        self.assertFalse(query(self.c,{'site':'A','from':'2026-12-11'})['rows'])
        self.assertEqual(shared.report(self.c,'offset')['visit_date'],'2026-12-10')
        with self.c:
            self.c.execute('update assessments set at=?',(stamp,))
        init(self.path)
        self.assertEqual(query(self.c,{'site':'A'})['rows'][0]['at'],'2026-12-10T15:30:00.000Z')
        self.assertEqual(json.loads(self.c.execute('select body from events where id=?',(meta['id'],)).fetchone()[0]),meta)

    def test_query_date_filters_use_course_utc_plus_eight_boundaries(self):
        self.push(event('cross-midnight','s0','是',assessment='utc-edge',kind='SCD',time='2026-12-01T20:00:00.000Z'))
        self.assertEqual(query(self.c,{'site':'A','from':'2026-12-02','to':'2026-12-02'})['rows'][0]['id'],'utc-edge')
        self.assertFalse(query(self.c,{'site':'A','from':'2026-12-01','to':'2026-12-01'})['rows'])
        sql,params=query_sql({'site':'A','from':'2026-12-02','to':'2026-12-02'})
        self.assertIn('2026-12-01T16:00:00.000Z',params)
        self.assertIn('2026-12-02T16:00:00.000Z',params)

    def test_resolve_head_preserves_signed_state_and_enforces_expected_head(self):
        events = moca_events()
        self.push(*events,event('sign','__status','signed',submission=submission(versions_of(events),23)))
        self.push(event('late',value=9,base='v1'))
        row=conflicts(self.c,{'site':'A'})['rows'][0]
        with self.assertRaises(ValueError):
            resolve(self.c,dict(site='A',id=row['id'],choice='head',expectedHead='stale-id',reviewer='r',reason='mismatch'))
        res=resolve(self.c,dict(site='A',id=row['id'],choice='head',expectedHead=row['head'],reviewer='r',reason='keep signed value'))
        self.assertEqual(res['value'],1)
        self.assertEqual(self.c.execute('select status from assessments where id=?',('assessment.1',)).fetchone()[0],'signed')

    def test_signing_blocked_while_open_conflicts_exist(self):
        events = moca_events()
        self.push(*events,event('v2','fluency',2,base=None,device='tablet.2'))
        out=self.push(event('sign','__status','signed',submission=submission(versions_of(events),23)))
        self.assertEqual(len(out['conflicts']),1)
        self.assertEqual(self.c.execute('select status from assessments where id=?',('assessment.1',)).fetchone()[0],'draft')
        rows=conflicts(self.c,{'site':'A'})['rows']
        status_row=next(r for r in rows if r['key']=='__status')
        item_row=next(r for r in rows if r['key']=='fluency')
        with self.assertRaises(ValueError):
            resolve(self.c,dict(expectedHead=status_row['head'],site='A',id=status_row['id'],choice='candidate',reviewer='r',reason='too early'))
        resolve(self.c,dict(expectedHead=item_row['head'],site='A',id=item_row['id'],choice='head',reviewer='r',reason='keep v1'))
        resolve(self.c,dict(expectedHead=status_row['head'],site='A',id=status_row['id'],choice='candidate',reviewer='r',reason='now ready'))
        self.assertEqual(self.c.execute('select status from assessments where id=?',('assessment.1',)).fetchone()[0],'signed')

    def test_sync_validation_rejects_malformed_events_and_oversized_batches(self):
        with self.assertRaises(ValueError):self.push(event(time='2026-11-24T06:00:00'))
        with self.assertRaises(ValueError):self.push(event(key='__score',value=float('nan')))
        with self.assertRaises(ValueError):self.push(event(key='__status',value='approved'))
        with self.assertRaises(ValueError):self.push(event(key='__researchConsent',value='yes'))
        with self.assertRaises(ValueError):self.push(event(kind='UNKNOWN_SCALE'))
        with self.assertRaises(ValueError):sync(self.c,{'site':'A','events':[event(id=f'e{i}') for i in range(1001)]})

    def test_extended_v1_scale_submission_and_signoff_validation(self):
        meta = registration('mmse', 'mmse-1', 'MMSE-01')
        core_ev = event('mmse-e1', 'score_01', 1, kind='mmse', assessment='mmse-1', patient=meta['patient'])
        self.push(meta, core_ev)
        with self.assertRaises(InvalidEvent):
            self.push(event('mmse-bad-score', '__status', 'signed', kind='mmse', assessment='mmse-1',
                            patient=meta['patient'], submission=submission(versions_of([meta, core_ev]), 30)))
        self.push(event('mmse-sign', '__status', 'signed', kind='mmse', assessment='mmse-1',
                        patient=meta['patient'], submission=submission(versions_of([meta, core_ev]), None)))
        aud = audit(self.c, {'site': 'A', 'assessment': 'mmse-1'})
        self.assertEqual(aud['assessment']['status'], 'signed')
        self.assertTrue(aud['summary']['all_signatures_verified'])
        self.assertEqual(self.c.execute("select scale_code from scale_response where response_id='mmse-1'").fetchone()[0], 'mmse')

    def test_export_withholds_score_and_marks_draft_when_conflict_open(self):
        events = moca_events()
        self.push(*events,event('st1','__status','completed',submission=submission(versions_of(events),23)),event('c1','__researchConsent',True))
        self.push(event('v2','fluency',2,base=None,device='tablet.2'))
        pkg=export(self.c,dict(site='A',authorized=True),self.keys)
        row=json.loads(crypt(self.keys,'open','A','course',pkg)['ndjson'])
        self.assertEqual(row['status'],'draft')
        self.assertIsNone(row['score'])

    def test_audit_trail_and_signature_tamper_detection(self):
        events = moca_events()
        self.push(*events,event('e2','fluency',8,base=None,device='tablet.2'))
        c_row=conflicts(self.c,{'site':'A'})['rows'][0]
        rep_id=resolve(self.c,dict(expectedHead=c_row['head'],site='A',id=c_row['id'],choice='candidate',reviewer='审校员A',reason='核对原卷'))['id']
        self.push(event('e4','__status','signed',submission=submission(dict(versions_of(events),fluency=rep_id),24)))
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

    def test_stale_review_cannot_be_signed_even_by_resolution(self):
        answers=registered([event('a'+str(i),'s'+str(i),'经常' if i in (3,4,6) else '是',kind='SCD') for i in range(9)])
        self.push(*answers)
        versions={e['key']:e['id'] for e in answers}
        self.push(event('changed','s0','否','a0',kind='SCD'))
        for status in ('completed','signed'):
            out=self.push(event(status,'__status',status,kind='SCD',submission=submission(versions,9)))
            args=dict(expectedHead=None,site='A',id=out['conflicts'][0]['id'],reviewer='a',reason='check')
            with self.assertRaisesRegex(ValueError,'版本'):resolve(self.c,dict(args,choice='candidate'))
            resolve(self.c,dict(args,choice='head'))
        self.assertEqual(tuple(self.c.execute('select status,score from assessments').fetchone()),('draft',None))
        self.assertFalse(self.c.execute("select 1 from heads where k glob '__*'").fetchone())
        self.assertFalse(self.c.execute("select 1 from signatures").fetchone())
        self.assertFalse(self.c.execute("select 1 from scale_result where field_code='total'").fetchone())
        versions['s0']='changed'
        sign=event('retry','__status','signed',kind='SCD',submission=submission(versions,8))
        self.push(sign);self.push(sign)
        snapshot,=self.c.execute('select snapshot from signatures').fetchall()
        values={r['k']:json.loads(r['v']) for r in json.loads(snapshot[0])}
        self.assertEqual((values['s0'],values['__score'],values['__review']['detail'],values['__status']),('否',8,'8','signed'))
        self.assertEqual(self.c.execute("select value from scale_result where field_code='total'").fetchone()[0],'8')

    def test_repeated_status_conflicts_after_late_completed_edit(self):
        events = moca_events()
        self.push(*events,event('done','__status','completed',submission=submission(versions_of(events),23)))
        late=self.push(event('late',value=2,base='v1'))
        self.assertEqual(tuple(self.c.execute('select status,score from assessments').fetchone()),('completed',23))
        versions=dict(self.c.execute('select k,id from heads'))
        def close(row,choice):
            return resolve(self.c,dict(expectedHead=versions[row['key']],site='A',id=row['id'],choice=choice,reviewer='r',reason='verified'))
        rows=[self.push(event(k,'__status','signed','done',submission=submission(versions,23)))['conflicts'][0] for k in ('s1','s2')]
        close(late['conflicts'][0],'head')
        with self.assertRaisesRegex(ValueError,'其他分歧'):close(rows[0],'candidate')
        close(rows[0],'head');close(rows[1],'candidate')
        self.assertFalse(conflicts(self.c,{'site':'A'})['rows'])
        self.assertEqual(tuple(self.c.execute('select status,score from assessments').fetchone()),('signed',23))

    def test_pull_keeps_reset_and_signature_groups_together(self):
        events = registered([event('a'+k,k,v,assessment='group',kind='SCD') for k,v in scd_answers().items()])
        for i in range(199 - len(events)):
            self.push(event(f'plain-{i}',assessment=f'plain-{i}'))
        self.push(*events)
        self.push(event('group-sign','__status','signed',assessment='group',kind='SCD',
                        submission=submission(versions_of(events),9)))
        self.push(event('after-group'))
        first=pull(self.c,{'site':'A','cursor':0})
        self.assertEqual(first['events'][-1]['id'],'group-sign')
        self.assertGreaterEqual(len(first['events']),202)
        self.assertTrue(first['more'])
        second=pull(self.c,{'site':'A','cursor':first['next']})
        self.assertFalse(any(item.get('parent')=='group-sign' for item in second['events']))

    def test_revision_and_adoption_share_page_at_200(self):
        events = registered([event('a'+k,k,v,kind='SCD') for k,v in scd_answers().items()])
        self.push(*events,event('sign','__status','signed',kind='SCD',
                                submission=submission(versions_of(events),9)))
        fork=self.push(event('late','s0','否','as0',kind='SCD'))['conflicts'][0]
        self.push(*(event(f'fill-{i}',assessment='fill') for i in range(199-len(events)-4)))
        adopted=resolve(self.c,dict(expectedHead='as0',site='A',id=fork['id'],choice='candidate',reviewer='r',reason='check'))
        self.push(event('after',assessment='after'))
        page=pull(self.c,dict(site='A'))
        self.assertTrue(page['more'])
        self.assertEqual(page['next'],201)
        rev,change=page['events'][-2:]
        self.assertEqual((rev['value'],rev['parent'],change['id'],change['value']),
                         ('draft',adopted['id'],adopted['id'],'否'))
        self.assertEqual([e['id'] for e in pull(self.c,dict(site='A',cursor=201))['events']],['after'])

    def test_sandbox_reset_pull_group_crossing_page_boundary(self):
        for i in range(199):
            self.push(event(f'plain-{i}',assessment=f'plain-{i}'))
        shared.seed(self.c,sync)
        page=pull(self.c,{'site':'A','cursor':0})
        i=next(i for i,e in enumerate(page['events']) if e['key']=='@assessment' and e.get('resetSize'))
        self.assertEqual(len(page['events'])-i,page['events'][i]['resetSize'])

    def test_adopted_registration_is_not_a_second_reset_even_on_legacy_pages(self):
        self.push(registration('SCD','other','DEMO-MOCA'))
        shared.seed(self.c,sync)
        aid='sandbox-demo-moca'
        row=next(r for r in conflicts(self.c,dict(site='A'))['rows'] if r['assessment']==aid)
        size=self.c.execute('SELECT count(*) FROM events').fetchone()[0]
        self.push(*(event(f'f{i}',assessment=f'f{i}') for i in range(199-size)))
        adopted=resolve(self.c,dict(site='A',id=row['id'],expectedHead=None,choice='candidate',
                                    patientCode='DEMO-MOCA-02',reviewer='r',reason='确认同号'))
        self.assertNotIn('resetSize',adopted)
        self.assertEqual(adopted['generation'],row['candidate_value']['assessment']['generation'])
        self.assertEqual(shared.report(self.c,aid)['total_score'],24)
        self.push(event('next',assessment='next'))
        self.c.execute("UPDATE events SET body=json_set(body,'$.resetSize',45) WHERE id=?",(adopted['id'],))
        page=pull(self.c,dict(site='A',cursor=0))
        self.assertEqual((page['events'][-1]['id'],page['next'],page['more']),(adopted['id'],200,True))

    def test_http_audit_route(self):
        with Server(('127.0.0.1',0),self.path) as srv:
            t=threading.Thread(target=srv.serve_forever,daemon=True);t.start()
            try:
                client=LocalClient(srv,'admin')
                events = moca_events()
                sign = event('e2','__status','signed',submission=submission(versions_of(events),23))
                client.request('/api/sync',{'site':'A','events':[*events,sign]})
                data=client.request('/api/audit?site=A&assessment=assessment.1')
                self.assertEqual(data['summary']['event_count'],len(events)+3)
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
            def definition(conn, table):
                def pragma(name, target):
                    return [tuple(row) for row in conn.execute(f'PRAGMA {name}("{target}")')]
                indexes = sorted((row[1:], pragma('index_xinfo',row[1])) for row in pragma('index_list',table))
                return pragma('table_info',table), pragma('foreign_key_list',table), indexes
            for table in sorted(doc_tables):
                with self.subTest(table=table):
                    self.assertEqual(definition(dc,table),definition(self.c,table))
            dc.executescript(seed_sql)
            aud=audit(dc,{'site':'A','assessment':'A-SYN-MOCA-1'})
            self.assertEqual(aud['summary']['signature_count'],0)
            self.assertEqual(aud['assessment']['status'],'draft')
            self.assertIsNone(aud['assessment']['score'])
            self.assertEqual(len(shared.report(dc,'A-SYN-MOCA-1')['reminders']['missing_items']),40)
            self.assertFalse(dc.execute("select 1 from heads where k in ('__score','__status')").fetchone())
            rebuild(dc)
            self.assertFalse(dc.execute("select 1 from scale_result where field_code='total_score'").fetchone())
            self.assertEqual(len(conflicts(dc,{'site':'B'})['rows']),1)
            self.assertEqual(shared.summary(dc)['total_records'],2)
if __name__=='__main__':unittest.main()

