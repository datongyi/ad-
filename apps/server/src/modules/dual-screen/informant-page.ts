/**
 * 内置家属独立填写页（Apple 极简移动/平板端，零外链、严格 CSP、零 innerHTML）
 * - GET /informant           -> HTML 外壳
 * - GET /informant/styles.css -> 浅色高可读适手样式
 * - GET /informant/app.js     -> 纯原生 DOM API 脚本（支持 ?session=...&code=... 自动配对或手输 6 位码）
 */

export const INFORMANT_HTML = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>家属日常观察填写</title>
    <link rel="stylesheet" href="/informant/styles.css" />
    <script defer src="/informant/app.js"></script>
  </head>
  <body>
    <header class="privacy-banner" role="status" aria-live="polite">
      <div class="privacy-inner">
        <span class="privacy-dot" aria-hidden="true"></span>
        <span>您填写的内容只会发给医生参考，不会出现在老人的屏幕上</span>
      </div>
    </header>
    <main id="app-root" class="page-shell">
      <section class="card loading-card">
        <h1 class="page-title">家属日常观察填写</h1>
        <p class="subtitle">正在连接诊室安全通道，请稍候…</p>
      </section>
    </main>
  </body>
</html>
`;

export const INFORMANT_CSS = `:root {
  --bg: #f5f5f7;
  --surface: #ffffff;
  --border: rgba(0, 0, 0, 0.08);
  --text-main: #1d1d1f;
  --text-sub: #6e6e73;
  --accent: #0071e3;
  --accent-hover: #0077ed;
  --accent-soft: rgba(0, 113, 227, 0.08);
  --green: #248a3d;
  --green-soft: #eaf7ee;
  --amber: #b25000;
  --amber-soft: #fff4e5;
  --red: #d70015;
  --red-soft: #ffebea;
}

* {
  box-sizing: border-box;
}

html,
body {
  margin: 0;
  padding: 0;
  background: var(--bg);
  color: var(--text-main);
  font-family: 'Segoe UI Variable', 'PingFang SC', 'HarmonyOS Sans SC', 'Microsoft YaHei UI', -apple-system, BlinkMacSystemFont, sans-serif;
  font-size: 18px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}

.privacy-banner {
  position: sticky;
  top: 0;
  z-index: 20;
  background: var(--green-soft);
  border-bottom: 1px solid rgba(36, 138, 61, 0.18);
  color: #155c27;
  padding: 12px 16px;
}

.privacy-inner {
  max-width: 720px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 16px;
  font-weight: 600;
}

.privacy-dot {
  width: 10px;
  height: 10px;
  border-radius: 9999px;
  background: var(--green);
  flex: 0 0 auto;
}

.page-shell {
  max-width: 720px;
  margin: 0 auto;
  padding: 20px 16px 48px;
}

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 24px 20px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04), 0 6px 16px rgba(0, 0, 0, 0.04);
  margin-bottom: 16px;
}

.page-title {
  margin: 0 0 8px;
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.subtitle {
  margin: 0 0 16px;
  font-size: 16px;
  color: var(--text-sub);
}

.code-input {
  width: 100%;
  font-size: 28px;
  font-weight: 600;
  letter-spacing: 0.35em;
  text-align: center;
  padding: 16px;
  border: 1px solid rgba(0, 0, 0, 0.16);
  border-radius: 12px;
  background: #fafafa;
  color: var(--text-main);
  font-variant-numeric: tabular-nums;
  margin-bottom: 16px;
}

.code-input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 4px rgba(0, 113, 227, 0.15);
  background: #ffffff;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 54px;
  padding: 12px 22px;
  border-radius: 12px;
  border: 1px solid transparent;
  font-size: 18px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease, transform 120ms ease;
}

.btn:active {
  transform: scale(0.99);
}

.btn-primary {
  width: 100%;
  background: var(--accent);
  color: #ffffff;
}

.btn-primary:hover {
  background: var(--accent-hover);
}

.btn-primary:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.btn-secondary {
  background: #ffffff;
  color: var(--text-main);
  border-color: rgba(0, 0, 0, 0.14);
}

.alert {
  padding: 12px 14px;
  border-radius: 10px;
  font-size: 15px;
  margin-bottom: 14px;
}

.alert-error {
  background: var(--red-soft);
  color: var(--red);
}

.alert-info {
  background: var(--accent-soft);
  color: #004b99;
}

.scale-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}

.scale-tab {
  min-height: 44px;
  padding: 8px 14px;
  border-radius: 9999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-main);
  font-size: 15px;
  font-weight: 500;
  cursor: pointer;
}

.scale-tab.active {
  background: var(--accent);
  color: #ffffff;
  border-color: var(--accent);
}

.question-card {
  padding: 20px;
  border-radius: 14px;
  border: 1px solid var(--border);
  background: var(--surface);
  margin-bottom: 14px;
}

.question-index {
  font-size: 14px;
  color: var(--text-sub);
  margin-bottom: 6px;
  font-variant-numeric: tabular-nums;
}

.question-label {
  font-size: 20px;
  font-weight: 600;
  margin: 0 0 14px;
  color: var(--text-main);
}

.options-stack {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.option-btn {
  width: 100%;
  min-height: 56px;
  padding: 12px 16px;
  border-radius: 12px;
  border: 1.5px solid rgba(0, 0, 0, 0.12);
  background: #ffffff;
  color: var(--text-main);
  font-size: 18px;
  text-align: left;
  cursor: pointer;
}

.option-btn.selected {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: #004b99;
  font-weight: 600;
}

.text-answer {
  width: 100%;
  min-height: 88px;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid rgba(0, 0, 0, 0.15);
  font-size: 17px;
  font-family: inherit;
  resize: vertical;
}

.missing-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed rgba(0, 0, 0, 0.08);
}

.missing-chip {
  min-height: 38px;
  padding: 6px 12px;
  border-radius: 9999px;
  border: 1px solid rgba(0, 0, 0, 0.12);
  background: #fafafa;
  color: var(--text-sub);
  font-size: 14px;
  cursor: pointer;
}

.missing-chip.selected {
  background: var(--amber-soft);
  border-color: var(--amber);
  color: var(--amber);
  font-weight: 600;
}

.footer-bar {
  position: sticky;
  bottom: 0;
  background: rgba(245, 245, 247, 0.92);
  backdrop-filter: blur(8px);
  padding: 12px 0 8px;
  margin-top: 20px;
}

.done-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 9999px;
  background: var(--green-soft);
  color: var(--green);
  font-size: 28px;
  font-weight: 700;
  margin-bottom: 14px;
}
`;

export const INFORMANT_JS = `(function () {
  'use strict';

  var root = document.getElementById('app-root');
  if (!root) return;

  var state = {
    sessionToken: null,
    scales: [],
    activeScaleIndex: 0,
    answersByScale: {},
    submitting: false,
    error: ''
  };

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'className') node.className = attrs[k];
        else if (k === 'type') node.type = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function clearUrlCredentials() {
    try {
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, document.title, '/informant');
      }
    } catch (_) {
      // 忽略浏览器历史 API 限制
    }
  }

  function renderErrorBanner(msg) {
    if (!msg) return null;
    return el('div', { className: 'alert alert-error', role: 'alert' }, msg);
  }

  function renderPairScreen(initialCode) {
    root.replaceChildren();
    var card = el('section', { className: 'card' });
    card.appendChild(el('h1', { className: 'page-title' }, '家属日常观察填写'));
    card.appendChild(
      el(
        'p',
        { className: 'subtitle' },
        '请输入医生屏幕上的 6 位配对码。无需注册账号，填写完成后页面会自动清空。'
      )
    );

    var errNode = renderErrorBanner(state.error);
    if (errNode) card.appendChild(errNode);

    var input = el('input', {
      className: 'code-input',
      type: 'text',
      inputmode: 'numeric',
      maxlength: '6',
      autocomplete: 'one-time-code',
      placeholder: '输入 6 位数字码',
      'aria-label': '6 位配对码'
    });
    input.value = initialCode || '';

    var btn = el('button', { className: 'btn btn-primary', type: 'button' }, '进入填写');
    btn.addEventListener('click', function () {
      var code = input.value.replace(/\\D/g, '').slice(0, 6);
      if (code.length !== 6) {
        state.error = '请输入完整的 6 位数字配对码';
        renderPairScreen(input.value);
        return;
      }
      state.error = '';
      void pairAndLoad(code);
    });

    card.appendChild(input);
    card.appendChild(btn);
    root.appendChild(card);
  }

  function renderCompletedScreen(savedSummary) {
    state.sessionToken = null;
    state.scales = [];
    state.answersByScale = {};
    clearUrlCredentials();
    root.replaceChildren();

    var card = el('section', { className: 'card' });
    card.appendChild(el('div', { className: 'done-badge', 'aria-hidden': 'true' }, '✓'));
    card.appendChild(el('h1', { className: 'page-title' }, '感谢您的配合，已安全发给医生'));
    card.appendChild(
      el(
        'p',
        { className: 'subtitle' },
        '本次共提交 ' +
          savedSummary.totalAnswers +
          ' 条观察记录。为保护隐私，本页内容已自动清除，本次填写链接已立即失效。'
      )
    );
    card.appendChild(
      el(
        'div',
        { className: 'alert alert-info' },
        '您现在可以直接关闭此浏览器页面，回到候诊区或陪护老人。'
      )
    );
    root.appendChild(card);
  }

  function getScaleAnswerMap(scaleCode) {
    if (!state.answersByScale[scaleCode]) {
      state.answersByScale[scaleCode] = {};
    }
    return state.answersByScale[scaleCode];
  }

  function countAnsweredInScale(scale) {
    var map = getScaleAnswerMap(scale.scaleCode);
    return Object.keys(map).length;
  }

  function renderQuestionnaire() {
    root.replaceChildren();

    var headerCard = el('section', { className: 'card' });
    headerCard.appendChild(el('h1', { className: 'page-title' }, '请按平时观察如实选择'));
    headerCard.appendChild(
      el(
        'p',
        { className: 'subtitle' },
        '不必担心选错，哪一项拿不准可以点下方「不太清楚」或「不适用」。全部填完后点底部按钮一次发给医生。'
      )
    );

    var errNode = renderErrorBanner(state.error);
    if (errNode) headerCard.appendChild(errNode);

    if (state.scales.length > 1) {
      var tabs = el('div', { className: 'scale-tabs', role: 'tablist' });
      state.scales.forEach(function (sc, idx) {
        var count = countAnsweredInScale(sc);
        var label = sc.displayTitle + '（' + count + '/' + sc.items.length + '）';
        var tabBtn = el(
          'button',
          {
            className: 'scale-tab' + (idx === state.activeScaleIndex ? ' active' : ''),
            type: 'button',
            role: 'tab',
            'aria-selected': idx === state.activeScaleIndex ? 'true' : 'false'
          },
          label
        );
        tabBtn.addEventListener('click', function () {
          state.activeScaleIndex = idx;
          renderQuestionnaire();
        });
        tabs.appendChild(tabBtn);
      });
      headerCard.appendChild(tabs);
    }
    root.appendChild(headerCard);

    var activeScale = state.scales[state.activeScaleIndex];
    if (!activeScale) return;

    var scaleAnswers = getScaleAnswerMap(activeScale.scaleCode);

    activeScale.items.forEach(function (item, idx) {
      var qCard = el('article', { className: 'question-card' });
      qCard.appendChild(
        el(
          'div',
          { className: 'question-index' },
          activeScale.displayTitle + ' · 第 ' + (idx + 1) + ' 题 / 共 ' + activeScale.items.length + ' 题'
        )
      );
      qCard.appendChild(el('h2', { className: 'question-label' }, item.label));

      var currentAns = scaleAnswers[item.code];

      if (item.options && item.options.length > 0) {
        var optBox = el('div', { className: 'options-stack' });
        item.options.forEach(function (opt) {
          var isSelected =
            currentAns &&
            currentAns.answerStatus === 'answered' &&
            String(currentAns.rawValue) === String(opt.value);
          var btn = el(
            'button',
            {
              className: 'option-btn' + (isSelected ? ' selected' : ''),
              type: 'button',
              'aria-pressed': isSelected ? 'true' : 'false'
            },
            opt.label
          );
          btn.addEventListener('click', function () {
            scaleAnswers[item.code] = {
              itemCode: item.code,
              answerStatus: 'answered',
              rawValue: opt.value
            };
            renderQuestionnaire();
          });
          optBox.appendChild(btn);
        });
        qCard.appendChild(optBox);
      } else {
        var textarea = el('textarea', {
          className: 'text-answer',
          placeholder: '请简单填写您平时观察到的情况…'
        });
        if (currentAns && currentAns.answerStatus === 'answered' && currentAns.rawValue !== null) {
          textarea.value = String(currentAns.rawValue);
        }
        textarea.addEventListener('input', function () {
          var val = textarea.value.trim();
          if (val.length > 0) {
            scaleAnswers[item.code] = {
              itemCode: item.code,
              answerStatus: 'answered',
              rawValue: val
            };
          } else {
            delete scaleAnswers[item.code];
          }
        });
        qCard.appendChild(textarea);
      }

      var missingRow = el('div', { className: 'missing-row' });
      var missingOptions = [
        { status: 'not_applicable', label: '不适用' },
        { status: 'unknown', label: '不太清楚' },
        { status: 'informant_refused', label: '不便回答' }
      ];
      missingOptions.forEach(function (m) {
        var isSel = currentAns && currentAns.answerStatus === m.status;
        var chip = el(
          'button',
          {
            className: 'missing-chip' + (isSel ? ' selected' : ''),
            type: 'button'
          },
          m.label
        );
        chip.addEventListener('click', function () {
          scaleAnswers[item.code] = {
            itemCode: item.code,
            answerStatus: m.status,
            rawValue: null
          };
          renderQuestionnaire();
        });
        missingRow.appendChild(chip);
      });
      qCard.appendChild(missingRow);
      root.appendChild(qCard);
    });

    var footer = el('div', { className: 'footer-bar' });
    var totalCount = state.scales.reduce(function (sum, sc) {
      return sum + countAnsweredInScale(sc);
    }, 0);

    var submitBtn = el(
      'button',
      { className: 'btn btn-primary', type: 'button' },
      state.submitting
        ? '正在安全发送给医生…'
        : '确认提交给医生（已填写 ' + totalCount + ' 题）'
    );
    submitBtn.disabled = state.submitting || totalCount === 0;
    submitBtn.addEventListener('click', function () {
      void submitAll();
    });
    footer.appendChild(submitBtn);
    root.appendChild(footer);
  }

  async function pairAndLoad(pairCode) {
    try {
      var pairResp = await fetch('/api/v1/dual-screen/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pairCode: pairCode, deviceLabel: '家属手机/平板浏览器' })
      });
      var pairJson = await pairResp.json();
      if (!pairResp.ok || pairJson.code !== 'OK') {
        state.error = (pairJson && pairJson.message) || '配对码无效或已过期，请向医生重新获取';
        renderPairScreen('');
        return;
      }

      if (pairJson.data.role !== 'informant') {
        state.error = '该配对码不是家属填写通道，请向医生核对二维码';
        renderPairScreen('');
        return;
      }

      state.sessionToken = pairJson.data.sessionToken;
      clearUrlCredentials();

      var formResp = await fetch(
        '/api/v1/dual-screen/informant-form?token=' + encodeURIComponent(state.sessionToken)
      );
      var formJson = await formResp.json();
      if (!formResp.ok || formJson.code !== 'OK') {
        state.error = (formJson && formJson.message) || '加载填写问卷失败，请重新扫码';
        renderPairScreen('');
        return;
      }

      state.scales = formJson.data.scales || [];
      state.activeScaleIndex = 0;
      state.error = '';
      renderQuestionnaire();
    } catch (_) {
      state.error = '暂时无法连接院内服务，请确认已连上医院诊室网络后重试';
      renderPairScreen(pairCode);
    }
  }

  async function submitAll() {
    if (!state.sessionToken || state.submitting) return;
    var submissions = [];
    state.scales.forEach(function (sc) {
      var map = getScaleAnswerMap(sc.scaleCode);
      var answers = Object.keys(map).map(function (k) {
        return map[k];
      });
      if (answers.length > 0) {
        submissions.push({ scaleCode: sc.scaleCode, answers: answers });
      }
    });
    if (submissions.length === 0) {
      state.error = '请至少填写 1 道题后再提交';
      renderQuestionnaire();
      return;
    }

    state.submitting = true;
    state.error = '';
    renderQuestionnaire();

    try {
      var resp = await fetch('/api/v1/dual-screen/informant-submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionToken: state.sessionToken,
          submissions: submissions
        })
      });
      var json = await resp.json();
      if (!resp.ok || json.code !== 'OK') {
        state.submitting = false;
        state.error = (json && json.message) || '提交失败，请重试或联系诊室医生';
        renderQuestionnaire();
        return;
      }
      renderCompletedScreen({ totalAnswers: json.data.savedCount || 0 });
    } catch (_) {
      state.submitting = false;
      state.error = '网络中断，未能发送成功，请保持页面稍后点击重试';
      renderQuestionnaire();
    }
  }

  var params = new URLSearchParams(window.location.search);
  var urlCode = (params.get('code') || '').replace(/\\D/g, '').slice(0, 6);
  if (urlCode.length === 6) {
    void pairAndLoad(urlCode);
  } else {
    renderPairScreen(urlCode);
  }
})();
`;
