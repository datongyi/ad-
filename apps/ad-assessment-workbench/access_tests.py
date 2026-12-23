"""Exercise the same HTTP entry point used by the browser against a private DB."""
from contextlib import closing
from dataclasses import replace
import json
from pathlib import Path
import tempfile
import threading
import unittest
from urllib.error import HTTPError

from local_client import LocalClient
from server import Server, db
from server_tests import event, moca_events, versions_of
from result_checks import verify_database


class AccessTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.server = Server(('127.0.0.1', 0), Path(tmp.name) / 'http.sqlite3')
        self.addCleanup(self.server.server_close)
        thread = threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.shutdown)

    def denied(self, status, client, path, body=None, headers=None):
        with self.assertRaises(HTTPError) as caught:
            client.request('/api/' + path, body, headers)
        with caught.exception as error:
            self.assertEqual(error.code, status)
            self.assertIn('error', json.load(error))

    def test_session_login_logout_rotation_and_expiry(self):
        client = LocalClient(self.server)
        self.denied(401, client, 'query?site=A')
        self.denied(401, client, 'sync', {'site': 'A', 'events': []})
        with client.open('/api/session') as res:
            self.assertIn('HttpOnly', res.getheader('Set-Cookie'))
            self.assertIn('SameSite=Strict', res.getheader('Set-Cookie'))
        info = client.request('/api/session')
        self.assertIsNone(info['account'])
        self.assertFalse(info['demo'])
        self.denied(401, client, 'login', {'account': 'demo'})
        self.denied(401, client, 'login', {'account': 'admin', 'code': 'invalid'})
        self.denied(403, client, 'login', {'account': 'admin'}, {**client.headers, 'X-CSRF-Token': ''})
        anon = client.headers.copy()
        client.login(self.server, 'clinician-A')
        self.assertNotEqual(anon['Cookie'], client.headers['Cookie'])
        self.assertNotEqual(anon['X-CSRF-Token'], client.headers['X-CSRF-Token'])
        old = client.headers.copy()
        client.request('/api/logout', {})
        self.denied(401, client, 'query?site=A', headers=old)
        client.login(self.server, 'reviewer-A')
        sessions = self.server.sessions.sessions
        sid = client.headers['Cookie'].partition('=')[2]
        sessions[sid] = replace(sessions[sid], expires=0)
        self.denied(401, client, 'audit?site=A&assessment=a')

    def test_csrf_and_audit_are_enforced_before_any_write(self):
        client = LocalClient(self.server, 'admin')
        missing = client.headers.copy()
        del missing['X-CSRF-Token']
        for path in ('logout', 'sync', 'resolve', 'return-for-correction', 'withdraw', 'export', 'import',
                     'shared-dataset/import', 'sandbox/seed'):
            self.denied(403, client, path, {}, missing)
        for extra in ({'X-CSRF-Token': 'wrong'}, {'Origin': 'http://example.invalid'}):
            self.denied(403, client, 'sandbox/seed', {}, {**client.headers, **extra})
        other = LocalClient(self.server, 'admin')
        self.denied(403, client, 'sandbox/seed', {}, {**client.headers, 'X-CSRF-Token': other.headers['X-CSRF-Token']})
        with closing(db(self.server.path)) as c:
            self.assertEqual(c.execute('select count(*) from events').fetchone()[0], 0)
            self.assertEqual(c.execute('select count(*) from access_audit where status=403').fetchone()[0], 12)
        client.request('/api/sandbox/seed', {})
        client.request('/api/logout', {})
        with closing(db(self.server.path)) as c:
            logs = [tuple(row) for row in c.execute('select actor,action,status,target from access_audit')]
            self.assertIn(('admin', 'sandbox/seed', 200, None), logs)
            self.assertIn(('admin', 'logout', 200, None), logs)
            self.assertNotIn(other.headers['X-CSRF-Token'], str(logs))
            self.assertNotIn(self.server.sessions.accounts['admin'][1], str(logs))

    def test_roles_sites_reports_and_atomic_batch_denial(self):
        doctor = LocalClient(self.server, 'clinician-A')
        reviewer = LocalClient(self.server, 'reviewer-A')
        researcher = LocalClient(self.server, 'researcher')
        self.assertEqual(researcher.request('/api/stats')['rows'], [])
        for path in ('query?site=A', 'pull?site=A', 'audit?site=A', 'reports/assessment?site_id=A',
                     'conflicts?site=A', 'shared-dataset/export', 'shared-dataset/imports',
                     'unified-results/export?site=A', 'unified-results/verify', 'access-audit'):
            self.denied(403, researcher, path)
        for path in ('sync', 'resolve', 'return-for-correction', 'withdraw', 'export', 'sandbox/seed', 'shared-dataset/import'):
            self.denied(403, researcher, path, {'role': 'admin', 'site': 'A'})
        self.denied(403, doctor, 'query?site=B')
        self.denied(403, doctor, 'unified-results/export?site=B')
        self.denied(403, doctor, 'unified-results/verify')
        self.denied(403, reviewer, 'unified-results/verify')
        self.denied(403, doctor, 'access-audit')
        self.denied(403, reviewer, 'access-audit')
        self.denied(403, doctor, 'reports/assessment?site_id=B&assessment_id=a')
        self.denied(403, doctor, 'sync', {'site': 'A', 'events': [event(site='B')]})
        self.denied(403, doctor, 'resolve', {'site': 'A', 'reviewer': 'admin'})
        self.denied(403, doctor, 'sync', {'site': 'A', 'events': [event(), event('e2', '__status', 'signed')]})
        self.denied(403, reviewer, 'sync', {'site': 'A', 'events': [event()]})
        self.denied(403, reviewer, 'sync', {'site': 'A', 'events': [event('s', '__status', 'signed')]})
        self.assertEqual(doctor.request('/api/query')['rows'], [])

    def test_return_requires_local_reviewer_current_completion_and_reason(self):
        doctor = LocalClient(self.server, 'clinician-A')
        reviewer = LocalClient(self.server, 'reviewer-A')
        path = 'return-for-correction'
        events = moca_events()
        done = event('done', '__status', 'completed', submission=dict(versions=versions_of(events), score=23))
        doctor.request('/api/sync', dict(site='A', events=[*events, done]))
        audit = '/api/audit?site=A&assessment=assessment.1'
        versions = versions_of(doctor.request(audit)['events'])
        request = dict(site='A', assessment='assessment.1', versions=versions, reason='核对原答', reviewer='forged')
        self.denied(403, doctor, path, request)
        self.denied(403, reviewer, path, dict(request, site='B'))
        self.denied(400, reviewer, path, dict(request, reason='  '))
        self.denied(400, reviewer, path, dict(request, versions=dict(versions, pay='stale')))
        result = reviewer.request('/api/'+path, request)
        self.assertEqual((result['base'], result['value']), ('done','draft'))
        self.denied(400, reviewer, path, request)
        report = doctor.request(audit)
        self.assertEqual((report['assessment']['status'], report['assessment']['score']), ('draft', None))
        self.assertEqual((report['events'][-1]['reviewer'],report['events'][-1]['reason']), ('reviewer-A','核对原答'))
        self.assertEqual([e['value'] for e in report['events'] if e['key']=='pay'], [2])
        with closing(db(self.server.path)) as c:
            log = c.execute("SELECT actor,site,target FROM access_audit WHERE action='return-for-correction' AND status=200")
            self.assertEqual([tuple(r) for r in log],[('reviewer-A','A','assessment.1')])
            self.assertFalse(c.execute("select 1 from scale_result where field_code='total_score'").fetchone())

    def test_authenticated_entry_review_resolution_export_and_original_sql(self):
        doctor = LocalClient(self.server, 'clinician-A')
        reviewer = LocalClient(self.server, 'reviewer-A')
        profile = {'patient': {'id': 'test-patient-100', 'code':'007'}, 'assessment': {
            'patient': 'test-patient-100', 'id': 'assessment.1', 'visit': 'visit.1',
            'kind': 'MoCA-B', 'researchConsent': True}}
        def send(client, *events):
            return client.request('/api/sync', {'site': 'A', 'events': events})
        send(doctor, event('meta', '@assessment', profile), event('one', 'exec', '完全按顺序'))
        send(doctor, event('two', 'exec', '未完全按顺序', device='tablet.2'))
        conflict = reviewer.request('/api/conflicts?site=A')['rows'][0]
        answer = reviewer.request('/api/resolve', {'site': 'A', 'id': conflict['id'], 'choice': 'candidate',
                         'expectedHead': 'one', 'reason': 'checked', 'reviewer': 'forged'})
        versions = {'@assessment': 'meta', 'exec': answer['id']}
        incomplete = event('bad', '__status', 'signed',
                           submission=dict(versions=versions, score=22, review={'by': 'reviewer-A'}))
        self.denied(400, reviewer, 'sync', {'site': 'A', 'events': [incomplete]})
        remaining = [e for e in moca_events() if e['key'] not in ('exec','@assessment')]
        send(doctor, *remaining)
        versions.update(versions_of(remaining))
        send(doctor, event('done', '__status', 'completed', submission=dict(versions=versions,score=22)))
        score_id = reviewer.request('/api/audit?site=A&assessment=assessment.1')['events'][-2]['id']
        versions.update(__status='done', __score=score_id)
        send(reviewer, event('sign', '__status', 'signed', base='done',
             submission=dict(versions=versions, score=22, review={'by': 'forged'})))
        report = reviewer.request('/api/audit?site=A&assessment=assessment.1')
        self.denied(400, reviewer, 'return-for-correction', dict(site='A',assessment='assessment.1',
                    versions=versions_of(report['events']),reason='签核后不可退回'))
        self.assertEqual(report['conflicts'][0]['reviewer'], 'reviewer-A')
        self.assertEqual(report['events'][-2]['value']['by'], 'reviewer-A')
        self.assertTrue(report['summary']['all_signatures_verified'])
        self.assertEqual(doctor.request('/api/export', {'site': 'A', 'authorized': True})['format'], 'ad-exchange/1')
        unified_json = doctor.request('/api/unified-results/export?site=A&format=json')
        self.assertEqual(unified_json['schema'], 'ad-unified-results/1.0.0')
        self.assertEqual(unified_json['summary']['response_count'], 1)
        self.assertGreaterEqual(unified_json['summary']['result_count'], 1)
        self.assertNotIn('test-patient-100', json.dumps(unified_json, ensure_ascii=False))
        unified_csv = reviewer.request('/api/unified-results/export?site=A&format=csv')
        self.assertIn('hospital_id,response_id,patient_id,scale_code,assessment_date,revision', unified_csv['files']['scale_response.csv'])
        self.assertIn('executive_score', unified_csv['files']['scale_result.csv'])
        admin = LocalClient(self.server, 'admin')
        verify_res = admin.request('/api/unified-results/verify')
        self.assertTrue(verify_res['ok'])
        self.assertFalse(verify_res['empty'])
        self.assertEqual(verify_res['response_count'], 1)
        self.assertTrue(all(v == 0 for v in verify_res['checks'].values()))
        audit_log = admin.request('/api/access-audit?limit=30')
        self.assertGreaterEqual(audit_log['summary']['total'], 5)
        self.assertTrue(any(row['action'] == 'unified-results/export' and row['actor'] == 'clinician-A' for row in audit_log['rows']))
        self.assertTrue(any(row['action'] == 'unified-results/verify' and row['actor'] == 'admin' for row in audit_log['rows']))
        with closing(db(self.server.path)) as c:
            self.assertEqual(c.execute("SELECT value FROM scale_result WHERE field_code='executive_score'").fetchone()[0], '0')
            self.assertEqual(c.execute("SELECT actor FROM access_audit WHERE action='export'").fetchone()[0], 'clinician-A')
            self.assertEqual(c.execute("SELECT actor FROM access_audit WHERE action='sync' AND target LIKE '%sign%'").fetchone()[0], 'reviewer-A')
        verify_database(self.server.path)


if __name__ == '__main__':
    unittest.main()
