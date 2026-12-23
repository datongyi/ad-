"""Process-local course accounts, expiring sessions and API authorization."""
from dataclasses import dataclass
from http.cookies import CookieError, SimpleCookie
import json
import secrets
import threading
import time


class Denied(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


@dataclass(frozen=True)
class Account:
    name: str
    role: str
    site: str | None


@dataclass(frozen=True)
class Session:
    sid: str
    csrf: str
    expires: int
    account: Account | None


class Sessions:
    def __init__(self, demo):
        self.demo = demo
        self.lock = threading.Lock()
        self.sessions = {}
        self.accounts = {}
        if demo:
            self.accounts['demo'] = (Account('demo', 'demo', None), '')
        else:
            for role in ('clinician', 'reviewer', 'researcher', 'admin'):
                for site in (('A', 'B') if role in ('clinician', 'reviewer') else (None,)):
                    name = f'{role}-{site}' if site else role
                    self.accounts[name] = (Account(name, role, site), secrets.token_urlsafe(16))

    def lookup(self, headers, port):
        cookie = SimpleCookie()
        try:
            cookie.load(headers.get('Cookie', ''))
        except CookieError:
            return None
        name = f'ad_session_{port}'
        with self.lock:
            session = self.sessions.get(cookie[name].value) if name in cookie else None
            if session and session.expires <= time.time():
                self.sessions.pop(session.sid)
                return None
            return session

    def rotate(self, previous=None, account=None):
        now = int(time.time())
        session = Session(secrets.token_urlsafe(32), secrets.token_urlsafe(32),
                          now + (8 * 3600 if account else 600), account)
        with self.lock:
            if previous and not self.sessions.pop(previous.sid, None):
                raise Denied(401, '会话已失效')
            self.sessions = {k: v for k, v in self.sessions.items() if v.expires > now}
            self.sessions[session.sid] = session
        return session

    def login(self, session, data):
        name = data.get('account')
        entry = self.accounts.get(name) if isinstance(name, str) else None
        code = data.get('code', '')
        if not entry or not isinstance(code, str) or not secrets.compare_digest(code.encode(), entry[1].encode()):
            raise Denied(401, '账号或登录码无效')
        return self.rotate(session, entry[0])

    def describe(self, session):
        return {'account': session.account.name if session.account else None,
                'role': session.account.role if session.account else None,
                'site': session.account.site if session.account else None,
                'csrf': session.csrf, 'expires': session.expires, 'demo': self.demo}


CLINICAL = {'query', 'pull', 'conflicts', 'audit', 'reports/assessment', 'sync', 'unified-results/export'}
GRANTS = {
    'clinician': CLINICAL | {'withdraw', 'export'},
    'reviewer': CLINICAL | {'resolve', 'return-for-correction'},
    'researcher': {'stats', 'import'},
}
SENSITIVE_READS = {'audit', 'reports/assessment', 'shared-dataset/export', 'unified-results/export', 'unified-results/verify', 'access-audit'}


def authorize(session, action, data, headers, host, post):
    if not session or (not session.account and action != 'login'):
        raise Denied(401, '请先登录，或重新建立已过期的会话')
    if post:
        if headers.get('Origin') not in (None, 'http://' + host):
            raise Denied(403, '请求来源不符')
        if not secrets.compare_digest(session.csrf.encode(), headers.get('X-CSRF-Token', '').encode()):
            raise Denied(403, 'CSRF 令牌缺失或不正确')
    if action in ('login', 'logout'):
        return
    account = session.account
    role = account.role
    if role not in ('admin', 'demo') and action not in GRANTS[role]:
        raise Denied(403, '当前角色无权执行该操作')
    if account.site:
        key = 'site_id' if action == 'reports/assessment' else 'site'
        if data.setdefault(key, account.site) != account.site:
            raise Denied(403, '无权访问其他院区')
    if action in ('resolve', 'return-for-correction'):
        data['reviewer'] = account.name


def authorize_events(c, account, data):
    events = data.get('events')
    if not isinstance(events, list) or len(events) > 1000:
        raise ValueError('每批最多 1000 条')
    for event in events:
        if not isinstance(event, dict):
            raise ValueError('事件格式无效')
        if event.get('site') != data.get('site'):
            raise Denied(403, '事件院区与授权范围不符')
        key = event.get('key')
        review = key == '__review' or (key == '__status' and event.get('value') == 'signed')
        if account.role == 'clinician' and review:
            raise Denied(403, '录入人员无复核权限')
        if account.role == 'reviewer':
            if not review and key != '__score':
                raise Denied(403, '复核人不能修改原答')
            if not c.execute('SELECT 1 FROM assessments WHERE site=? AND id=?',
                             (account.site, event.get('assessment'))).fetchone():
                raise Denied(403, '复核人只能处理本院已有记录')
        if key == '__review':
            if not isinstance(event.get('value'), dict):
                raise ValueError('复核记录无效')
            event['value']['by'] = account.name
        if key == '__status' and isinstance(event.get('submission'), dict):
            review_data = event['submission'].get('review')
            if isinstance(review_data, dict):
                review_data['by'] = account.name
        # These attributes can only originate from a server-side resolution.
        for name in ('reviewer', 'reason', 'candidate', 'parent', 'resetSize'):
            event.pop(name, None)


def log(c, session, action, status, data):
    actor = session.account if session else None
    site = (actor.site if actor else None) or data.get('site') or data.get('site_id')
    target = data.get('assessment') or data.get('assessment_id') or data.get('id')
    if action == 'sync' and status == 200:
        target = json.dumps([e['id'] for e in data['events']], ensure_ascii=False)
    c.execute('''INSERT INTO access_audit(actor,role,site,action,status,target)
                 VALUES(?,?,?,?,?,?)''',
              (actor.name if actor else None, actor.role if actor else None,
               site if site in ('A', 'B') else None, action, status,
               target if status == 200 and isinstance(target, str) else None))
