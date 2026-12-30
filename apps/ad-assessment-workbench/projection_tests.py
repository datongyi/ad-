"""Integration tests exercise the ledger, never INSERT public test answers directly."""
import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import server
from result_adapters import sheets
from result_checks import verify_database, CHECKS
from result_dictionary import SCALES, result
from test_answers import scd_answers, moca_answers, cdr_answers, adas_answers


class ProjectionTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / 'workbench.sqlite3'
        server.init(self.path)
        self.c = server.db(self.path)
        self.addCleanup(self.c.close)
        self.serial = 0

    def event(self, key, value, kind='SCD', assessment='a', site='A', base=None):
        self.serial += 1
        return dict(id=f'e{self.serial}', site=site, patient='synthetic', assessment=assessment,
                    visit='v', kind=kind, key=key, value=value, base=base, device='course',
                    time='2026-12-17T18:30:00Z')

    def push(self, *events):
        with self.c:
            self.c.execute('BEGIN IMMEDIATE')
            return server.sync(self.c, {'site': events[0]['site'], 'events': list(events)})

    def rows(self, table='scale_response'):
        return [tuple(row) for row in self.c.execute(f'SELECT * FROM {table} ORDER BY 1,2,3')]

    def submit(self, kind, assessment, score, status='signed', **updates):
        versions = dict(self.c.execute("SELECT k,id FROM heads WHERE site='A' AND assessment=?", (assessment,)))
        versions.update(updates)
        e = self.event('__status', status, kind, assessment, base=versions.get('__status'))
        return {**e, 'submission': dict(score=score, versions=versions, review=dict(by='course'))}

    def answers(self, sheet):
        return {k: json.loads(v) if v is not None else None for k, v in self.c.execute(
            'SELECT field_code,value FROM scale_result WHERE response_id=?', (sheet,))}

    def registration(self, kind, assessment='a', consent=False):
        return self.event('@assessment', {'patient': {'id': 'synthetic', 'code': '007'}, 'assessment': {
            'id': assessment, 'kind': kind, 'patient': 'synthetic', 'visit': 'v',
            'researchConsent': consent}}, kind, assessment)

    def test_registered_to_signed_exported_and_verified(self):
        cases = {
            'SCD': {**{f's{i}': '偶尔' if i in (3, 4, 6) else '否' for i in range(9)},
                    'initial0': '是', 'inter0': '是', 'inter0.e': 'NA', '__score': 1.5},
            'MoCA-B': {**moca_answers(), 'exec': '未完全按顺序', 'abstract.1': '未命中',
                       'pay': 1, '__score': 20},
            'CDR': {**cdr_answers(), '__score': 1.5},
            'ADAS': {**adas_answers(), '__score': None},
        }
        for kind, values in cases.items():
            def event(key, value):
                return self.event(key, value, kind, kind)
            self.push(self.registration(kind, kind, True))
            self.assertFalse(self.answers(kind))
            score = values.pop('__score')
            self.push(*(event(k, v) for k, v in values.items()))
            self.push(self.submit(kind, kind, score, 'completed'))
            self.push(self.submit(kind, kind, score))
            self.assertTrue(server.audit(self.c, dict(site='A', assessment=kind))['summary']['all_signatures_verified'])
        with self.c:
            package = server.export(self.c, dict(site='A', authorized=True), self.path.parent / 'keys')
        self.assertEqual(server.crypt(self.path.parent / 'keys', 'open', 'A', 'course', package)['manifest']['count'], 4)
        self.assertEqual({row[3] for row in self.rows()}, {'scd_q9', 'structured_interview', 'cdr', 'mocab', 'adas_cog'})
        self.assertEqual({row[4] for row in self.rows()}, {'2026-12-18'})
        self.assertNotIn('synthetic', str(self.rows()))
        self.assertEqual(self.answers('SCD')['q4'], '2')
        self.assertEqual(self.answers('SCD')['total'], 1.5)
        self.assertEqual(self.answers('MoCA-B')['abstraction_correct'], ['transport', 'direction'])
        self.assertEqual(self.answers('MoCA-B')['executive_score'], 0)
        self.assertEqual(self.answers('CDR')['cdr_sb'], 1.5)
        self.assertNotIn('global_cdr', self.answers('CDR'))
        self.assertEqual(self.answers('ADAS')['q7_r1[w02].seen'], '0')
        self.assertNotIn('total_score', self.answers('ADAS'))
        self.assertEqual(verify_database(self.path), dict.fromkeys(CHECKS, 0))

    def test_replay_correction_conflict_and_cli_repair(self):
        events = [self.event(k, v) for k, v in scd_answers().items()]
        first = events[0]
        events.append(self.registration('SCD'))
        self.push(*events, self.submit('SCD', 'a', 9, **{e['key']:e['id'] for e in events}))
        self.push(first)
        fork = self.push(self.event('s0', '否', base=first['id']))
        self.assertEqual(self.rows()[0][-1], 1)
        self.assertEqual(self.answers('a'), {**{f'q{i}': '1' for i in range(1, 10)}, 'total': 9})
        with self.c:
            server.resolve(self.c, dict(site='A', id=fork['conflicts'][0]['id'], choice='candidate',
                                        reviewer='course', reason='check', expectedHead=first['id']))
        self.assertEqual(self.answers('a'), {**{f'q{i}': '1' for i in range(2, 10)}, 'q1': '2'})
        self.assertIsNone(server.query(self.c, {'site': 'A'})['rows'][0]['score'])
        self.assertIsNone(server.shared.report(self.c, 'a', site_id='A')['total_score'])
        self.assertEqual(self.rows()[0][-1], 2)
        self.push(self.event('s0', '否', assessment='repeat'))
        self.push(self.event('s0', '否', site='B'))
        sheets, rows = self.rows(), self.rows('scale_result')
        self.assertEqual(len(sheets), 3)
        with self.c:
            self.c.execute('DELETE FROM scale_response')
        self.assertEqual(self.rows('scale_result'), [])
        with self.assertRaises(ValueError):
            verify_database(self.path)
        for _ in range(2):
            subprocess.run([sys.executable, '-B', server.__file__, '--db', str(self.path),
                            '--rebuild-results'], check=True)
            self.assertEqual(self.rows(), sheets)
            self.assertEqual(self.rows('scale_result'), rows)
        with self.c:
            self.c.execute("UPDATE scale_result SET value='\"invalid\"'")
        with self.assertRaisesRegex(ValueError, "'invalid_option': 11"):
            verify_database(self.path)

    def test_adas_fragment_rejects_public_total_and_omits_legacy_total_on_rebuild(self):
        events = [self.event(k,v,'ADAS') for k,v in adas_answers().items()]
        events.append(self.registration('ADAS'))
        total = self.event('total_score',38,'ADAS')
        with self.assertRaisesRegex(server.InvalidEvent, '整表总分') as error:
            self.push(*events, total, self.submit('ADAS','a',None))
        self.assertEqual(error.exception.event_id,total['id'])
        self.assertFalse(self.rows('events'))
        self.push(*events)
        with self.c:
            server.persist(self.c,total,'apply',total['id'])
            server.apply(self.c,total)
            self.c.execute("update assessments set score=38")
            server.rebuild(self.c)
        self.assertNotIn('total_score',self.answers('a'))
        self.assertIn('q1_score',self.answers('a'))
        self.assertIsNone(server.shared.report(self.c,'a')['total_score'])
        for status in ('completed','signed'):
            with self.assertRaisesRegex(server.InvalidEvent, '整表总分'):
                self.push(self.submit('ADAS','a',None,status))
        self.assertFalse(self.rows('signatures'))
        self.assertEqual(result('adas_cog','total_score',38)[4],'38')

    def test_each_wrapped_control_has_identical_public_rows(self):
        scd = scd_answers()
        for i in range(5):
            scd[f'initial{i}']='否'
            for suffix, value in zip(('', '.a', '.b', '.c', '.d', '.e'),
                                     ('是','是','近 6 个月内','否','是','3')):
                scd[f'inter{i}'+suffix]=value
        scd.update(informant='配偶', extra0='否', extra1='否', extra2='慢性的', extra3='缓慢')
        for i in range(6):
            scd[f'family{i}']='是'
            scd[f'family{i}.a']='超过 5 年'
        moca={**moca_answers(), 'fluency.note':'原话', 'pay.note':'模拟付款'}
        for kind, answers in [('SCD',scd),('MoCA-B',moca),('CDR',cdr_answers()),('ADAS',adas_answers())]:
            expected=list(sheets(kind,answers))
            for key,value in answers.items():
                with self.subTest(kind=kind,key=key):
                    wrapped={**answers,key:dict(answer_state='answered',value=value)}
                    self.assertEqual(list(sheets(kind,wrapped)),expected)

    def test_missing_group_members_do_not_contribute_to_subtotals(self):
        refused=dict(answer_state='refused',value=None)
        for kind,values,missing,excluded in [
            ('MoCA-B',moca_answers(),['ori.0','delay.1'],['orientation_score','delayed_score']),
            ('ADAS',adas_answers(),['q1.0.0','q7.1.1','remind.0'],['q1_score','q7_score','q8_score'])]:
            values.update(dict.fromkeys(missing,refused))
            self.push(self.registration(kind,kind),*(self.event(k,v,kind,kind) for k,v in values.items()))
            fields=self.answers(kind)
            self.assertTrue(fields)
            self.assertFalse(set(excluded).intersection(fields))
            self.assertCountEqual(server.shared.report(self.c,kind)['reminders']['refused_items'],missing)
            with self.assertRaises(server.InvalidEvent):
                self.push(self.submit(kind,kind,None))

    def test_explicit_moca_states_and_cdr_reminders(self):
        missing = dict(answer_state='not_checked', value=None)
        refused = dict(answer_state='refused', value=None)
        values = {**moca_answers(), 'pay':refused}
        keys = ['fluency','att.white','att.black']
        for key in keys:
            values[key] = missing
        self.push(self.registration('MoCA-B'),
                  *(self.event(k,v,'MoCA-B') for k,v in values.items()))
        fields = self.answers('a')
        for field in ('fruit_count','attention_white_errors','attention_black_errors'):
            self.assertIsNone(fields[field])
        for field in ('fluency_score','attention_white_score','attention_black_score'):
            self.assertNotIn(field, fields)
        report = server.shared.report(self.c,'a')['reminders']
        self.assertCountEqual(report['missing_items'],[*keys,'pay'])
        self.assertEqual(report['refused_items'],['pay'])
        with self.assertRaises(server.InvalidEvent):
            self.push(self.submit('MoCA-B','a',None,'completed'))
        for key in [*keys, 'pay']:
            base=server.gethead(self.c,'A','a',key)['id']
            self.push(self.event(key,dict(answer_state='answered',value=moca_answers()[key]),'MoCA-B',base=base))
        self.push(self.submit('MoCA-B','a',23))
        self.assertEqual(self.answers('a')['fluency_score'],0)
        self.assertEqual(self.answers('a')['attention_black_score'],2)
        self.assertEqual(self.answers('a')['attention_white_score'],1)
        self.push(*(self.event(k,v,'CDR','b') for k,v in {**cdr_answers(),'cdr.1':refused}.items()))
        self.assertEqual(server.shared.report(self.c,'b')['reminders']['refused_items'],['cdr.1'])
        base=server.gethead(self.c,'A','b','cdr.1')['id']
        self.push(self.event('cdr.1',dict(answer_state='interrupted',value=None),'CDR','b',base=base))
        report=server.shared.report(self.c,'b')['reminders']
        self.assertEqual(report['interrupted_items'],['cdr.1'])
        self.assertEqual(report['missing_items'],['cdr.1'])

    def test_interruption_withdraws_old_detail_subtotal_and_total_until_reanswered(self):
        kind = 'MoCA-B'
        events = [self.event(k,v,kind) for k,v in moca_answers().items()]
        self.push(self.registration(kind), *events, self.event('__score',23,kind))
        affected = {'attention_white_errors','attention_white_score','total_score'}
        self.assertTrue(affected.issubset(self.answers('a')))
        missing = dict(answer_state='interrupted',value=None)
        for key, value in [('attention_white_errors',missing), ('unknown.key',missing),
                           ('att.white',dict(missing,value=1)), ('att.white',dict(missing,option_code='1'))]:
            with self.assertRaises(server.InvalidEvent):
                self.push(self.event(key,value,kind))
        base = server.gethead(self.c,'A','a','att.white')['id']
        interrupted = self.event('att.white',missing,kind,base=base)
        self.push(interrupted)
        for status in ('completed','signed'):
            with self.assertRaisesRegex(server.InvalidEvent,'att.white'):
                self.push(self.submit(kind,'a',23,status))
        for repair in (False,True):
            if repair:
                with self.c:
                    server.rebuild(self.c)
            self.assertFalse(affected.intersection(self.answers('a')))
            report = server.shared.report(self.c,'a')
            self.assertEqual((report['status'],report['total_score']),('draft',None))
            self.assertEqual(report['reminders']['interrupted_items'],['att.white'])
            self.assertEqual(report['reminders']['missing_items'],['att.white'])
            self.assertEqual(verify_database(self.path),dict.fromkeys(CHECKS,0))
        self.push(self.event('att.white',1,kind,base=interrupted['id']))
        self.push(self.submit(kind,'a',23))
        self.assertTrue(affected.issubset(self.answers('a')))
        self.assertEqual(server.shared.report(self.c,'a')['status'],'signed')

    def test_failed_projection_rolls_back_event_heads_signature_and_public_rows(self):
        self.push(*(self.event(k, v) for k, v in scd_answers().items()), self.registration('SCD'))
        self.c.execute("""CREATE TRIGGER inject_failure BEFORE INSERT ON scale_result
                          BEGIN SELECT RAISE(ABORT, 'write failed'); END""")
        tables = ('events', 'heads', 'assessments', 'signatures', 'scale_response', 'scale_result', 'result_projection')
        before = [self.rows(t) for t in tables]
        with self.assertRaisesRegex(sqlite3.IntegrityError, 'write failed'):
            edit = self.event('s0', '否', base='e1')
            self.push(edit, self.submit('SCD', 'a', 8, s0=edit['id']))
        self.assertEqual([self.rows(t) for t in tables], before)

    def test_core_withdrawal_and_conditional_fields(self):
        self.push(self.event('initial0', '是'), self.event('inter0', '是'), self.event('inter0.a', '是'))
        self.push(self.event('inter0', '否', base='e2'))
        self.assertFalse(any(row[2] == 'patient_memory.worry' for row in self.rows('scale_result')))
        self.push(self.event('__score', 4))
        self.push(self.event('__score', None, base='e5'))
        self.assertEqual([r[3] for r in self.rows()], ['structured_interview'])
        self.push(self.event('__score', 3, base='e6'))
        self.assertEqual(next(r[-1] for r in self.rows() if r[3] == 'scd_q9'), 3)

    def test_rebuild_protects_external_sheets_even_after_withdrawal(self):
        self.push(self.event('__score', 3))
        with self.c:
            self.c.execute("UPDATE scale_response SET patient_id='other'")
        with self.assertRaisesRegex(ValueError,'冲突'), self.c:
            server.rebuild(self.c)
        with self.c:
            self.c.execute("UPDATE scale_response SET patient_id=?", (server.shared.fingerprint(['A','synthetic']),))
        self.push(self.event('__score', None, base='e1'))
        with self.c:
            self.c.execute("INSERT INTO scale_response VALUES('A','a','other','scd_q9','2026-12-18',7)")
            self.c.execute("INSERT INTO scale_result VALUES('A','a','total','default','derived','number','5','answered',NULL)")
        before = self.rows(), self.rows('scale_result')
        with self.assertRaisesRegex(ValueError,'冲突'), self.c:
            server.rebuild(self.c)
        self.assertEqual((self.rows(), self.rows('scale_result')), before)

    def test_independent_interview_and_corrected_score_export(self):
        self.push(self.event('s0', '是'), self.event('__score', 4), self.event('__researchConsent', True))
        self.push(self.event('initial0', '否'))
        self.assertEqual(self.answers('a')['total'], 4)
        self.push(self.event('s0', '否', base='e1'))
        self.assertNotIn('total', self.answers('a'))
        with self.c:
            package = server.export(self.c, dict(site='A', authorized=True), self.path.parent / 'keys')
        payload = server.crypt(self.path.parent / 'keys', 'open', 'A', 'course', package)
        self.assertIsNone(json.loads(payload['ndjson'])['score'])
        self.push(self.event('__score', 3, base='e2'))
        self.assertEqual(self.answers('a')['total'], 3)
        self.assertEqual(server.shared.report(self.c, 'a', site_id='A')['total_score'], 3)

    def test_field_dictionary_and_invalid_batch(self):
        self.assertEqual((len(SCALES), sum(map(len, SCALES.values()))), (26, 943))
        for scale, fields in SCALES.items():
            for key in fields:
                self.assertIsNone(result(scale, key, {'answer_state': 'blank', 'value': None})[4])
        self.assertEqual(result('ecog', 'q1', {'answer_state': 'na', 'option_code': 'NA', 'value': None})[-1], 'NA')
        for kind, key, value in [
            ('SCD', 's0', True), ('SCD', 'total', 9.5), ('SCD', 'q4', 1),
            ('MoCA-B', 'q1', '1'), ('MoCA-B', 'exec', False), ('MoCA-B', 'total_score', 0.5),
            ('MoCA-B', 'orientation_correct', ['city', 'time']), ('MoCA-B', 'naming_correct', ['tiger'] * 2),
            ('MoCA-B', 'fruits[fruit_1].words', [' ']), ('MoCA-B', 'timing.started_at', '29:00:00'),
            ('CDR', 'cdr.0', 1.5), ('CDR', 'global_cdr', True),
            ('ADAS', 'q7.3.1', '回答正确'), ('ADAS', 'q1_score', 2.111),
            ('SCD', 'q1', {'answer_state': 'absent', 'value': None}),
            ('SCD', 'q1', {'answer_state': 'blank', 'value': '1'}),
            ('SCD', 'q1', {'answer_state': 'na', 'value': None, 'option_code': '1'}),
        ]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.push(self.event('s0', '是'), self.event(key, value, kind, 'b'))
        self.assertEqual(self.rows('events'), [])

    def test_unified_export_json_csv_and_site_filter(self):
        self.push(self.event('s0', '是', site='A', assessment='a1'))
        self.push(self.event('s0', '否', site='B', assessment='b1'))
        all_json = server.unified_export(self.c, {})
        self.assertEqual(all_json['schema'], 'ad-unified-results/1.0.0')
        self.assertEqual(all_json['site'], 'ALL')
        self.assertEqual(all_json['summary']['response_count'], 2)
        self.assertEqual(all_json['summary']['scales'], {'scd_q9': 2})
        site_a = server.unified_export(self.c, {'site': 'A', 'format': 'json'})
        self.assertEqual([r['hospital_id'] for r in site_a['responses']], ['A'])
        self.assertEqual(site_a['summary']['response_count'], 1)
        site_b_csv = server.unified_export(self.c, {'site': 'B', 'format': 'csv'})
        self.assertEqual(set(site_b_csv['files']), {'scale_response.csv', 'scale_result.csv'})
        self.assertIn('B,b1,', site_b_csv['files']['scale_response.csv'])
        self.assertNotIn('A,a1,', site_b_csv['files']['scale_response.csv'])
        with self.assertRaises(ValueError):
            server.unified_export(self.c, {'site': 'C'})
        with self.assertRaises(ValueError):
            server.unified_export(self.c, {'format': 'xml'})

    def test_offline_v1_catalog_parity_and_extended_scales_projection(self):
        catalog_path = Path(__file__).resolve().parent / 'assets' / 'v1_catalog.json'
        catalog = json.loads(catalog_path.read_text(encoding='utf-8'))
        self.assertEqual(catalog['scale_count'], 26)
        self.assertEqual(catalog['field_count'], 943)
        self.assertEqual(set(catalog['scales']), set(SCALES))
        for code, fields in SCALES.items():
            cat_codes = [f['field_code'] for f in catalog['scales'][code]['fields']]
            self.assertEqual(cat_codes, list(fields.keys()))
        samples = [
            ('mmse', 'a-mmse', [('score_01', 1)]),
            ('gds15', 'a-gds', [('q1', '0'), ('q1_score', 1)]),
            ('baseline_profile', 'a-base', [('a1', '1'), ('a2', 68)]),
            ('psqi', 'a-psqi', [('q1', '22:30:00'), ('q2', 20)]),
            ('bnt', 'a-bnt', [('cards[item_01].spontaneous', '蘑菇')]),
            ('CDR', 'a-cdr-ext', [('cdr.0', 0.5), ('im_1', '2')]),
            ('ADAS', 'a-adas-ext', [('q1.0.0', '能回忆'), ('q2_objects[n01].judgment', '1')]),
        ]
        for kind, aid, pairs in samples:
            evs = [self.registration(kind, aid)]
            for k, v in pairs:
                evs.append(self.event(k, v, kind, aid))
            self.push(*evs)
        self.assertEqual(verify_database(self.path), dict.fromkeys(CHECKS, 0))
        projected_scales = {r[3] for r in self.rows('scale_response')}
        self.assertTrue({'mmse', 'gds15', 'baseline_profile', 'psqi', 'bnt', 'cdr', 'adas_cog'}.issubset(projected_scales))


if __name__ == '__main__':
    unittest.main()
