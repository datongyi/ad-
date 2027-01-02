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
  --bg: #f5f6f8;
  --surface: #ffffff;
  --surface-subtle: #f3f5f8;
  --surface-chip: #eef0f4;
  --border: rgba(15, 23, 42, 0.08);
  --border-control: rgba(15, 23, 42, 0.12);
  --text-main: #16191f;
  --text-sub: #4e5563;
  --text-muted: #646c79;
  --accent: #0071e3;
  --accent-top: #0074e8;
  --accent-bottom: #006ad4;
  --accent-hover: #0066cc;
  --accent-active: #005bb5;
  --accent-text: #005ec4;
  --accent-soft: #eef5ff;
  --green: #16793b;
  --green-soft: #ecf8f0;
  --green-banner: #145c2e;
  --amber: #9a4800;
  --amber-soft: #fff5e6;
  --red: #c81020;
  --red-soft: #feecee;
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
  font-size: 16px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}

.privacy-banner {
  position: sticky;
  top: 0;
  z-index: 20;
  background: var(--green-soft);
  border-bottom: 1px solid rgba(22, 121, 59, 0.18);
  color: #145c2e;
  padding: 12px 16px;
}

.privacy-inner {
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 15px;
  font-weight: 600;
}

.privacy-dot {
  width: 8px;
  height: 8px;
  border-radius: 9999px;
  background: var(--green);
  flex: 0 0 auto;
}

.page-shell {
  max-width: 560px;
  margin: 0 auto;
  padding: 16px 16px 48px;
}

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 22px 20px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.92), 0 1px 2px rgba(15, 23, 42, 0.04), 0 6px 16px -4px rgba(15, 23, 42, 0.05);
  margin-bottom: 14px;
}

.page-title {
  margin: 0 0 8px;
  font-size: 22px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--text-main);
}

.subtitle {
  margin: 0 0 16px;
  font-size: 15px;
  color: var(--text-sub);
}

.code-input {
  width: 100%;
  font-size: 28px;
  font-weight: 600;
  letter-spacing: 0.35em;
  text-align: center;
  padding: 16px;
  border: 1px solid var(--border-control);
  border-radius: 10px;
  background: var(--surface-subtle);
  color: var(--text-main);
  font-variant-numeric: tabular-nums;
  margin-bottom: 16px;
}

.code-input::placeholder {
  color: var(--text-muted);
}

.code-input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(0, 113, 227, 0.18);
  background: var(--surface);
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 50px;
  padding: 12px 20px;
  border-radius: 10px;
  border: 1px solid transparent;
  font-size: 17px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease, transform 120ms ease;
}

.btn:active {
  transform: scale(0.99);
}

.btn-primary {
  width: 100%;
  background: linear-gradient(180deg, var(--accent-top) 0%, var(--accent-bottom) 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 1px 2px rgba(0, 113, 227, 0.24);
  color: #ffffff;
}

.btn-primary:hover {
  background: var(--accent-hover);
}

.btn-primary:active {
  background: var(--accent-active);
}

.btn-primary:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.btn-secondary {
  background: var(--surface);
  color: var(--text-main);
  border-color: var(--border-control);
}

.alert {
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid transparent;
  font-size: 14px;
  margin-bottom: 14px;
}

.alert-error {
  background: var(--red-soft);
  color: var(--red);
  border-color: rgba(200, 16, 32, 0.16);
}

.alert-info {
  background: var(--accent-soft);
  color: var(--accent-text);
  border-color: rgba(0, 113, 227, 0.14);
}

.scale-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 3px;
  border-radius: 10px;
  background: var(--surface-chip);
  margin-bottom: 4px;
}

.scale-tab {
  min-height: 40px;
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-sub);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, box-shadow 150ms ease;
}

.scale-tab:hover {
  color: var(--text-main);
}

.scale-tab.active {
  background: var(--surface);
  color: var(--accent-text);
  border-color: rgba(15, 23, 42, 0.06);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}

.question-card {
  padding: 18px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 1px 2px rgba(15, 23, 42, 0.03);
  margin-bottom: 12px;
}

.question-index {
  font-size: 13px;
  color: var(--text-sub);
  margin-bottom: 6px;
  font-variant-numeric: tabular-nums;
}

.question-label {
  font-size: 18px;
  font-weight: 600;
  line-height: 1.45;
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
  min-height: 50px;
  padding: 12px 16px;
  border-radius: 10px;
  border: 1.5px solid var(--border-control);
  background: var(--surface);
  color: var(--text-main);
  font-size: 16px;
  text-align: left;
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease, color 150ms ease;
}

.option-btn:hover {
  border-color: rgba(0, 113, 227, 0.35);
  background: #fafcff;
}

.option-btn.selected {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent-text);
  font-weight: 600;
}

.text-answer {
  width: 100%;
  min-height: 88px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--border-control);
  background: var(--surface);
  color: var(--text-main);
  font-size: 16px;
  font-family: inherit;
  resize: vertical;
}

.text-answer::placeholder {
  color: var(--text-muted);
}

.text-answer:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(0, 113, 227, 0.16);
}

.missing-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(15, 23, 42, 0.06);
}

.missing-chip {
  min-height: 36px;
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid var(--border-control);
  background: var(--surface);
  color: var(--text-sub);
  font-size: 13px;
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease, color 150ms ease;
}

.missing-chip.selected {
  background: var(--amber-soft);
  border-color: rgba(154, 72, 0, 0.32);
  color: var(--amber);
  font-weight: 600;
}

.footer-bar {
  position: sticky;
  bottom: 0;
  background: rgba(245, 246, 248, 0.92);
  backdrop-filter: blur(12px);
  border-top: 1px solid rgba(15, 23, 42, 0.06);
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

@media (prefers-reduced-transparency: reduce) {
  .footer-bar {
    background: var(--bg);
    backdrop-filter: none;
  }
}

@media (prefers-contrast: more) {
  :root {
    --border: rgba(15, 23, 42, 0.24);
    --border-control: rgba(15, 23, 42, 0.34);
    --text-main: #000000;
    --text-sub: #2e3440;
    --text-muted: #47505e;
    --accent-text: #004999;
  }

  .footer-bar {
    background: var(--bg);
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .btn,
  .scale-tab,
  .option-btn,
  .missing-chip {
    transition: none;
  }

  .btn:active {
    transform: none;
  }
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
