/* No credentials or CSRF tokens are written to browser storage or the offline shell. */
window.ADSession = (() => {
  'use strict';
  let current;
  const demoMarker = 'ad-course-demo';
  const changes = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ad-account') : null;
  if (changes) changes.onmessage = () => location.reload();
  const accounts = ['clinician-A', 'clinician-B', 'reviewer-A', 'reviewer-B', 'researcher', 'admin'];

  async function update(action, body) {
    const options = {cache: 'no-store', mode: 'same-origin'};
    if (body) {
      options.method = 'POST';
      options.headers = {'Content-Type': 'application/json', 'X-CSRF-Token': current.csrf};
      options.body = JSON.stringify(body);
    }
    const res = await fetch('/api/' + action, options);
    const data = await res.json();
    if (!res.ok) throw Error(data.error);
    current = data;
    if (!data.demo && action !== 'session') changes?.postMessage('changed');
    return current;
  }

  async function connect() {
    try {
      await update('session');
    } catch (error) {
      if (navigator.onLine || !localStorage.getItem(demoMarker)) throw error;
      current = {account: 'demo', role: 'demo', demo: true};
      return current;
    }
    if (current.demo && !current.account) await update('login', {account: 'demo'});
    if (current.demo) localStorage.setItem(demoMarker, '1');
    else localStorage.removeItem(demoMarker);
    return current;
  }

  async function request(url, options = {}) {
    if (!current?.csrf) {
      const account = current?.account;
      await connect();
      if (account && current.account !== account) throw Error('会话已变更，请刷新页面');
    }
    const headers = new Headers(options.headers);
    if (options.method === 'POST') headers.set('X-CSRF-Token', current.csrf);
    const response = await fetch(url, {...options, mode: 'same-origin', headers});
    if (response.status === 401) location.reload();
    return response;
  }

  function loginForm(root) {
    root.innerHTML = '<section class="panel"><h1>登录本机课程工作台</h1>' +
      '<p>从启动终端获取所选账号的临时登录码。仅使用合成病例。</p>' +
      '<form id="account-login"><label>课程账号<select name="account"></select></label>' +
      '<label>临时登录码<input name="code" type="password" required autocomplete="off"></label>' +
      '<button class="primary" type="submit">登录</button><p role="alert"></p></form></section>';
    const form = root.querySelector('form');
    for (const name of accounts) form.elements.account.add(new Option(name, name));
    form.onsubmit = async e => {
      e.preventDefault();
      try {
        await update('login', Object.fromEntries(new FormData(form)));
        location.reload();
      } catch (error) {
        form.querySelector('[role=alert]').textContent = error.message;
      }
    };
  }

  async function researchView(root) {
    root.innerHTML = '<h1>研究汇总</h1><section class="panel"><label>导入已授权的加密研究包' +
      '<input type="file" accept=".json"></label><p role="status"></p><div id="counts"></div></section>';
    const status = root.querySelector('[role=status]');
    async function refresh() {
      const res = await request('/api/stats');
      const data = await res.json();
      if (!res.ok) throw Error(data.error);
      const box = root.querySelector('#counts');
      if (!data.rows.length) {
        box.textContent = '暂无已导入的统计数据';
        return;
      }
      const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
      box.innerHTML = '<table><thead><tr><th>院区</th><th>量表</th><th>院内人数</th><th>评估数</th><th>已完成</th></tr></thead><tbody>' +
        data.rows.map(r => '<tr>' + [r.site, r.kind, r.patients, r.assessments, r.completed].map(v => '<td>' + esc(v) + '</td>').join('') + '</tr>').join('') +
        '</tbody></table><small>按院、按量表计数；同一受试者可参与多个量表，不可跨行相加解释为跨院独立人数。</small>';
    }
    root.querySelector('input').onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const res = await request('/api/import', {method: 'POST', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({package: JSON.parse(await file.text())})});
        const data = await res.json();
        if (!res.ok) throw Error(data.error);
        status.textContent = data.duplicate ? '重复研究包，未重复计数' : '研究包已导入';
        await refresh();
      } catch (error) { status.textContent = error.message; }
    };
    await refresh();
  }

  async function start() {
    const session = await connect();
    const main = document.querySelector('#main');
    const clinical = session.account && session.role !== 'researcher';
    document.querySelector('aside').hidden = !clinical;
    document.querySelector('#site').parentElement.hidden = !clinical;
    if (!clinical) main.style.gridColumn = '1 / -1';
    if (!session.account) {
      loginForm(main);
      return;
    }
    document.body.dataset.role = session.role;
    const control = document.createElement('button');
    control.type = 'button';
    control.id = 'account-control';
    control.textContent = session.demo ? '合成病例演示' : session.account + ' · 退出';
    control.disabled = session.demo;
    control.onclick = async () => {
      try {
        await update('logout', {});
        location.reload();
      } catch (error) { alert(error.message); }
    };
    document.querySelector('header').append(control);
    if (!session.demo) {
      const logoutAt = Math.max(0, session.expires * 1000 - Date.now());
      setTimeout(() => location.reload(), logoutAt + 1000);
    }
    if (!clinical) {
      await researchView(main);
      return;
    }
    return session;
  }

  return {connect, request, start, get user() { return current; }};
})();
