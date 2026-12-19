"""HTTP client used by the local tests and benchmark against their own Server."""
import json
import urllib.request


class LocalClient:
    def __init__(self, server, account=None):
        self.base = f'http://127.0.0.1:{server.server_port}'
        self.headers = {'Content-Type': 'application/json'}
        if account:
            self.login(server, account)

    def open(self, path, body=None, headers=None):
        data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
        return urllib.request.urlopen(urllib.request.Request(
            self.base + path, data=data, headers=headers if headers is not None else self.headers))

    def request(self, path, body=None, headers=None):
        with self.open(path, body, headers) as res:
            data = json.load(res)
            if res.getheader('Set-Cookie'):
                self.headers['Cookie'] = res.getheader('Set-Cookie').split(';')[0]
                self.headers['X-CSRF-Token'] = data['csrf']
            return data

    def login(self, server, name):
        self.request('/api/session')
        return self.request('/api/login', {'account': name, 'code': server.sessions.accounts[name][1]})
