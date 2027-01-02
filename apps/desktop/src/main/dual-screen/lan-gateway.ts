import crypto from 'node:crypto';
import os from 'node:os';
import Fastify, { type FastifyInstance } from 'fastify';
import QRCode from 'qrcode';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  DualScreenStepPayloadSchema,
  InformantSubmitRequestSchema,
  type AnswerInput,
  type DualScreenStepPayload,
  type IpcPatientEvent,
} from '@ad/shared-types';

interface LanSessionTokenRecord {
  token: string;
  visitId: string;
  role: 'patient' | 'informant';
  expiresAt: number;
  used: boolean;
}

export interface InformantSubmissionEvent {
  visitId: string;
  scaleCode: string;
  answers: AnswerInput[];
  submittedAt: string;
}

export interface LanStartResult {
  url: string;
  informantUrl: string;
  pairCode: string;
  qrDataUrl: string;
}

const TOKEN_TTL_MS = 30 * 60 * 1000;

function detectClinicLanIpv4(): string {
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        return info.address;
      }
    }
  }
  return '127.0.0.1';
}

/**
 * 强净化推送至患者端的题目负载：
 * 仅保留患者可见题干、无分值选项、刺激图 ID 与画布配置，绝不透传分值、标准答案与家属记录。
 */
export function sanitizePatientStepPayload(payload: DualScreenStepPayload): DualScreenStepPayload {
  const parsed = DualScreenStepPayloadSchema.parse(payload);
  return {
    assessmentId: parsed.assessmentId,
    scaleCode: parsed.scaleCode,
    itemCode: parsed.itemCode,
    promptText: parsed.promptText,
    inputType: parsed.inputType,
    options: parsed.options?.map((o) => ({ value: o.value, label: o.label })),
    stimulusAssetId: parsed.stimulusAssetId,
    allowCanvasUndo: parsed.allowCanvasUndo,
    paused: parsed.paused,
  };
}

/**
 * 离线本机 Fastify 托管的家属独立填写页（Apple 极简风、大字适配手机/平板、免装 App、零内联 HTML 拼接）：
 * 顶部醒目展示单向隔离说明，交卷自动销毁令牌并清屏，绝不暴露患者历史病历或老人屏内容。
 */
function buildInformantPageHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
  <title>家属独立填写 · 知衡记忆门诊</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0 0 36px;
      background: #F5F6F8;
      color: #16191F;
      font-family: "Segoe UI Variable", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei UI", sans-serif;
      line-height: 1.6;
    }
    .banner {
      position: sticky;
      top: 0;
      z-index: 20;
      background: #ECF8F0;
      border-bottom: 1px solid rgba(22, 121, 59, 0.18);
      color: #145C2E;
      padding: 12px 16px;
      font-size: 14px;
      font-weight: 600;
      text-align: center;
    }
    .wrap { max-width: 520px; margin: 0 auto; padding: 14px 16px 32px; display: flex; flex-direction: column; gap: 16px; }
    .card {
      background: #FFFFFF;
      border: 1px solid rgba(15, 23, 42, 0.08);
      border-radius: 12px;
      padding: 20px;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.92), 0 1px 3px rgba(15, 23, 42, 0.04);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    h1 { margin: 0; font-size: 20px; font-weight: 600; color: #16191F; letter-spacing: -0.015em; }
    h2 { margin: 0; font-size: 16px; font-weight: 600; color: #16191F; }
    p { margin: 0; color: #4E5563; font-size: 14px; }
    label { display: block; font-size: 15px; font-weight: 500; color: #16191F; margin-bottom: 6px; }
    input, select, textarea {
      width: 100%;
      border: 1px solid rgba(15, 23, 42, 0.14);
      border-radius: 10px;
      padding: 12px 14px;
      font-size: 16px;
      color: #16191F;
      background: #FFFFFF;
    }
    input::placeholder, textarea::placeholder { color: #646C79; }
    .code-input { letter-spacing: 0.28em; font-size: 22px; text-align: center; font-variant-numeric: tabular-nums; }
    .btn {
      width: 100%;
      min-height: 50px;
      border: none;
      border-radius: 10px;
      padding: 13px 18px;
      font-size: 16px;
      font-weight: 600;
      color: #FFFFFF;
      background: linear-gradient(180deg, #0074E8 0%, #006AD4 100%);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 1px 3px rgba(0, 113, 227, 0.24);
      cursor: pointer;
    }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px;
      background: #EEF0F4;
      padding: 3px;
      border-radius: 10px;
    }
    .tab-btn {
      border: none;
      border-radius: 8px;
      padding: 10px 8px;
      font-size: 14px;
      font-weight: 600;
      background: transparent;
      color: #4E5563;
      cursor: pointer;
    }
    .tab-btn.active {
      background: #FFFFFF;
      color: #005EC4;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
    }
    .q-block { border-top: 1px solid rgba(15, 23, 42, 0.07); padding-top: 18px; display: flex; flex-direction: column; gap: 10px; }
    .opt-row { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
    @media (max-width: 359px) { .opt-row { grid-template-columns: 1fr; } }
    .opt-btn {
      min-height: 48px;
      border: 1px solid rgba(15, 23, 42, 0.14);
      border-radius: 10px;
      padding: 11px 10px;
      font-size: 15px;
      background: #FFFFFF;
      color: #16191F;
      cursor: pointer;
    }
    .opt-btn.selected { border-color: #0071E3; background: #0071E3; color: #FFFFFF; font-weight: 600; }
    .error { color: #C81020; font-size: 14px; background: #FEECEE; border: 1px solid rgba(200, 16, 32, 0.18); padding: 10px 12px; border-radius: 8px; display: none; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <div class="banner">安心提示：您填写的内容只会发给医生参考，不会出现在老人的屏幕上。</div>
  <div class="wrap">

    <section id="step-pair" class="card">
      <h1>家属独立填写入口</h1>
      <p>无需下载 App，也无需注册账号。请输入诊室医生提供的 6 位配对码即可开始。</p>
      <div>
        <label for="pair-code">6 位配对码</label>
        <input id="pair-code" class="code-input" inputmode="numeric" maxlength="6" placeholder="请输入 6 位数字" />
      </div>
      <div id="pair-error" class="error"></div>
      <button id="btn-pair" type="button" class="btn">进入填写</button>
    </section>

    <section id="step-form" class="card hidden">
      <h1>请按您日常观察如实填写</h1>
      <p>可选择填写日常功能观察（FAQ）或记忆与生活情况（CDR 知情者访谈），提交后链接立即失效。</p>
      <div class="tabs">
        <button id="tab-cdr" type="button" class="tab-btn active">CDR 知情者访谈</button>
        <button id="tab-faq" type="button" class="tab-btn">FAQ 日常活动能力</button>
      </div>
      <div id="questions-root"></div>
      <div id="submit-error" class="error"></div>
      <button id="btn-submit" type="button" class="btn">提交给主治医生</button>
    </section>

    <section id="step-done" class="card hidden">
      <h1>提交成功，感谢配合</h1>
      <p>您填写的信息已安全送达主治医生电脑，本次填写链接已自动失效，您现在可以关闭此页面。</p>
    </section>
  </div>

  <script>
    (function () {
      var sessionToken = '';
      var activeScale = 'cdr';
      var formState = {};

      var CDR_QUESTIONS = [
        { code: 'im_1', label: '1. 老人近期是否经常忘记刚发生的事或重复问同一件事？', type: 'choice', options: [{ v: '0', l: '没有明显问题' }, { v: '0.5', l: '偶尔轻度遗忘' }, { v: '1', l: '经常忘记近期事情' }, { v: '2', l: '严重影响日常生活' }] },
        { code: 'im_9_week', label: '2. 请简述一件老人最近一周亲身经历的事情（供医生稍后核对记忆，绝不展示给老人）：', type: 'text', placeholder: '例如：上周日和儿子去公园散步并一起吃午饭' },
        { code: 'io_1', label: '3. 老人对日期、时间或熟悉路线的方向感如何？', type: 'choice', options: [{ v: '0', l: '完全清楚' }, { v: '0.5', l: '偶有记错日期' }, { v: '1', l: '常弄混时间或地点' }, { v: '2', l: '容易迷路需人陪同' }] },
        { code: 'ih_1a', label: '4. 老人做家务、使用家电或原有爱好是否有退步？', type: 'choice', options: [{ v: '0', l: '与以往一样' }, { v: '0.5', l: '稍显吃力但能做' }, { v: '1', l: '复杂家务已放弃' }, { v: '2', l: '仅能做最简单家务' }] },
        { code: 'ic_1', label: '5. 老人独立买菜、算账、走亲访友等社交活动情况：', type: 'choice', options: [{ v: '0', l: '完全独立正常' }, { v: '0.5', l: '稍有困难需提醒' }, { v: '1', l: '无法完全独立处理' }, { v: '2', l: '外出必须有人照看' }] },
        { code: 'care_dressing', label: '6. 老人穿衣、洗漱、如厕等个人照料情况：', type: 'choice', options: [{ v: '0', l: '完全自理' }, { v: '1', l: '偶需口头提醒' }, { v: '2', l: '穿衣洗漱需协助' }, { v: '3', l: '大部分需专人照料' }] }
      ];

      var FAQ_QUESTIONS = [
        { code: 'q1', label: '1. 管理个人财务、核对账单或收据', type: 'choice', options: [{ v: '0', l: '正常独立完成' }, { v: '1', l: '有困难但能自理' }, { v: '2', l: '需要他人协助' }, { v: '3', l: '完全依赖他人' }] },
        { code: 'q2', label: '2. 独自去超市或菜场买菜、购置日用品', type: 'choice', options: [{ v: '0', l: '正常独立完成' }, { v: '1', l: '有困难但能自理' }, { v: '2', l: '需要他人协助' }, { v: '3', l: '完全依赖他人' }] },
        { code: 'q3', label: '3. 自己烧水、做一顿简单的家常饭', type: 'choice', options: [{ v: '0', l: '正常独立完成' }, { v: '1', l: '有困难但能自理' }, { v: '2', l: '需要他人协助' }, { v: '3', l: '完全依赖他人' }] },
        { code: 'q4', label: '4. 记住家里的约定、节日或按时服药', type: 'choice', options: [{ v: '0', l: '正常独立完成' }, { v: '1', l: '有困难但能自理' }, { v: '2', l: '需要他人协助' }, { v: '3', l: '完全依赖他人' }] },
        { code: 'q5', label: '5. 独自乘坐公交或到熟悉的地方办事', type: 'choice', options: [{ v: '0', l: '正常独立完成' }, { v: '1', l: '有困难但能自理' }, { v: '2', l: '需要他人协助' }, { v: '3', l: '完全依赖他人' }] }
      ];

      function showError(id, msg) {
        var el = document.getElementById(id);
        if (!el) return;
        el.textContent = msg;
        el.style.display = msg ? 'block' : 'none';
      }

      function renderQuestions() {
        var root = document.getElementById('questions-root');
        while (root.firstChild) root.removeChild(root.firstChild);
        var list = activeScale === 'cdr' ? CDR_QUESTIONS : FAQ_QUESTIONS;

        list.forEach(function (q) {
          var block = document.createElement('div');
          block.className = 'q-block';

          var lbl = document.createElement('label');
          lbl.textContent = q.label;
          block.appendChild(lbl);

          if (q.type === 'text') {
            var ta = document.createElement('textarea');
            ta.rows = 3;
            ta.placeholder = q.placeholder || '请输入观察情况';
            ta.value = formState[q.code] || '';
            ta.addEventListener('input', function (e) {
              formState[q.code] = e.target.value;
            });
            block.appendChild(ta);
          } else {
            var row = document.createElement('div');
            row.className = 'opt-row';
            q.options.forEach(function (opt) {
              var b = document.createElement('button');
              b.type = 'button';
              b.className = 'opt-btn' + (formState[q.code] === opt.v ? ' selected' : '');
              b.textContent = opt.l;
              b.addEventListener('click', function () {
                formState[q.code] = opt.v;
                renderQuestions();
              });
              row.appendChild(b);
            });
            block.appendChild(row);
          }
          root.appendChild(block);
        });
      }

      async function doPair(code) {
        showError('pair-error', '');
        if (!/^\\d{6}$/.test(code)) {
          showError('pair-error', '请输入 6 位数字配对码');
          return;
        }
        try {
          var res = await fetch('/lan/pair', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pairCode: code, role: 'informant' })
          });
          var data = await res.json();
          if (!res.ok || !data.token) {
            showError('pair-error', data.message || '配对码不正确或已过期');
            return;
          }
          sessionToken = data.token;
          document.getElementById('step-pair').classList.add('hidden');
          document.getElementById('step-form').classList.remove('hidden');
          renderQuestions();
        } catch (e) {
          showError('pair-error', '无法连接诊室电脑，请确认与诊室在同一网络');
        }
      }

      document.getElementById('btn-pair').addEventListener('click', function () {
        var code = (document.getElementById('pair-code').value || '').trim();
        doPair(code);
      });

      document.getElementById('tab-cdr').addEventListener('click', function () {
        activeScale = 'cdr';
        document.getElementById('tab-cdr').classList.add('active');
        document.getElementById('tab-faq').classList.remove('active');
        renderQuestions();
      });

      document.getElementById('tab-faq').addEventListener('click', function () {
        activeScale = 'faq';
        document.getElementById('tab-faq').classList.add('active');
        document.getElementById('tab-cdr').classList.remove('active');
        renderQuestions();
      });

      document.getElementById('btn-submit').addEventListener('click', async function () {
        showError('submit-error', '');
        var list = activeScale === 'cdr' ? CDR_QUESTIONS : FAQ_QUESTIONS;
        var answers = [];
        list.forEach(function (q) {
          var val = formState[q.code];
          if (val !== undefined && String(val).trim() !== '') {
            answers.push({ itemCode: q.code, answerStatus: 'answered', rawValue: val });
          }
        });
        if (answers.length === 0) {
          showError('submit-error', '请至少填写 1 项后再提交');
          return;
        }
        try {
          var res = await fetch('/lan/informant-submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sessionToken: sessionToken,
              scaleCode: activeScale,
              answers: answers
            })
          });
          var data = await res.json();
          if (!res.ok) {
            showError('submit-error', data.message || '提交失败，请重试');
            return;
          }
          sessionToken = '';
          formState = {};
          document.getElementById('step-form').classList.add('hidden');
          document.getElementById('step-done').classList.remove('hidden');
        } catch (e) {
          showError('submit-error', '网络中断，请稍后重试');
        }
      });

      var params = new URLSearchParams(window.location.search);
      var prefillCode = params.get('code');
      if (prefillCode && /^\\d{6}$/.test(prefillCode)) {
        document.getElementById('pair-code').value = prefillCode;
        doPair(prefillCode);
      }
    })();
  </script>
</body>
</html>`;
}

/**
 * 档位 3：纯断网单机 / 外出义诊局域网兜底网关（Fastify 5 + ws + QR）
 * 提供患者平板 WebSocket 与家属独立填写网页 GET /informant（免装 App、提交即作废、绝不回显患者屏）。
 */
export class OfflineLanDualScreenGateway {
  private server: FastifyInstance | null = null;
  private wss: WebSocketServer | null = null;
  private readonly tokens = new Map<string, LanSessionTokenRecord>();
  private activePairCode: string | null = null;
  private activeVisitId: string | null = null;
  private currentStep: DualScreenStepPayload | null = null;
  private readonly patientSockets = new Set<WebSocket>();
  private readonly onPatientEvent: (event: IpcPatientEvent) => void;
  private readonly onInformantSubmitted?: (event: InformantSubmissionEvent) => void;

  constructor(
    onPatientEvent: (event: IpcPatientEvent) => void,
    onInformantSubmitted?: (event: InformantSubmissionEvent) => void,
  ) {
    this.onPatientEvent = onPatientEvent;
    this.onInformantSubmitted = onInformantSubmitted;
  }

  async start(visitId: string): Promise<LanStartResult> {
    if (this.server) {
      await this.stop();
    }

    const pairCode = String(crypto.randomInt(100000, 999999));
    this.activePairCode = pairCode;
    this.activeVisitId = visitId;

    const app = Fastify({ logger: false });

    app.get('/informant', async (_request, reply) => {
      return reply
        .header('Content-Type', 'text/html; charset=utf-8')
        .header('Cache-Control', 'no-store')
        .send(buildInformantPageHtml());
    });

    app.post('/lan/pair', async (request, reply) => {
      const body = request.body as
        { pairCode?: string; role?: 'patient' | 'informant' } | undefined;
      if (!body || body.pairCode !== this.activePairCode || !this.activeVisitId) {
        return reply.code(403).send({ code: 'FORBIDDEN', message: '配对码无效或已过期' });
      }
      const token = crypto.randomBytes(24).toString('hex');
      const role = body.role === 'informant' ? 'informant' : 'patient';
      const expiresAt = Date.now() + TOKEN_TTL_MS;
      this.tokens.set(token, {
        token,
        visitId: this.activeVisitId,
        role,
        expiresAt,
        used: false,
      });
      return {
        token,
        role,
        visitId: this.activeVisitId,
        expiresAt: new Date(expiresAt).toISOString(),
        currentStep: role === 'patient' ? this.currentStep : null,
      };
    });

    app.post('/lan/informant-submit', async (request, reply) => {
      const parsed = InformantSubmitRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ code: 'VALIDATION_ERROR', message: '提交数据格式无效' });
      }
      const record = this.tokens.get(parsed.data.sessionToken);
      if (!record || record.role !== 'informant' || record.used || Date.now() > record.expiresAt) {
        return reply.code(403).send({ code: 'FORBIDDEN', message: '一次性填写链接已失效或已提交' });
      }
      // 一次性令牌提交即刻作废，绝不回显患者历史病历
      record.used = true;
      this.tokens.delete(record.token);
      this.onInformantSubmitted?.({
        visitId: record.visitId,
        scaleCode: parsed.data.scaleCode,
        answers: parsed.data.answers,
        submittedAt: new Date().toISOString(),
      });
      return { ok: true, message: '感谢您的如实填写，数据已安全送达主治医师端' };
    });

    const address = await app.listen({ port: 0, host: '0.0.0.0' });
    const parsedUrl = new URL(address);
    const lanIp = detectClinicLanIpv4();

    const wss = new WebSocketServer({ server: app.server, path: '/lan/ws' });
    wss.on('connection', (ws, req) => {
      const urlObj = new URL(req.url ?? '/', 'http://127.0.0.1');
      const token = urlObj.searchParams.get('token') ?? '';
      const record = this.tokens.get(token);
      if (!record || record.role !== 'patient' || Date.now() > record.expiresAt) {
        ws.close(4001, 'Unauthorized');
        return;
      }
      this.patientSockets.add(ws);
      if (this.currentStep) {
        ws.send(JSON.stringify({ type: 'dualScreen.pushStep', payload: this.currentStep }));
      }
      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString('utf8')) as {
            type?: string;
            assessmentId?: string;
            itemCode?: string;
            rawValue?: unknown;
            responseMs?: number;
            strokeJson?: string;
          };
          if (
            (msg.type === 'dualScreen.patientAnswer' || msg.type === 'dualScreen.strokeComplete') &&
            msg.assessmentId &&
            msg.itemCode
          ) {
            this.onPatientEvent({
              assessmentId: msg.assessmentId,
              itemCode: msg.itemCode,
              rawValue: msg.rawValue ?? null,
              responseMs: Math.max(0, Math.round(msg.responseMs ?? 0)),
              strokeJson: msg.strokeJson,
            });
          }
        } catch {
          // 忽略畸形包
        }
      });
      ws.on('close', () => {
        this.patientSockets.delete(ws);
      });
    });

    this.server = app;
    this.wss = wss;
    const baseUrl = `http://${lanIp}:${parsedUrl.port}`;
    const informantUrl = `${baseUrl}/informant?code=${pairCode}`;
    const qrDataUrl = await QRCode.toDataURL(informantUrl, {
      margin: 1,
      width: 240,
      color: { dark: '#1D1D1F', light: '#FFFFFF' },
    });

    return {
      url: baseUrl,
      informantUrl,
      pairCode,
      qrDataUrl,
    };
  }

  pushStep(payload: DualScreenStepPayload): void {
    const clean = sanitizePatientStepPayload(payload);
    this.currentStep = clean;
    const serialized = JSON.stringify({ type: 'dualScreen.pushStep', payload: clean });
    for (const ws of this.patientSockets) {
      if (ws.readyState === ws.OPEN) {
        ws.send(serialized);
      }
    }
  }

  pauseAssessment(assessmentId: string, paused: boolean, calmMessage?: string): void {
    const serialized = JSON.stringify({
      type: 'dualScreen.pause',
      assessmentId,
      paused,
      calmMessage: calmMessage ?? '请先休息一下，喝口水，准备好了我们再继续',
    });
    for (const ws of this.patientSockets) {
      if (ws.readyState === ws.OPEN) {
        ws.send(serialized);
      }
    }
  }

  async stop(): Promise<void> {
    for (const ws of this.patientSockets) {
      ws.close();
    }
    this.patientSockets.clear();
    this.tokens.clear();
    this.activePairCode = null;
    this.activeVisitId = null;
    this.currentStep = null;

    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
    if (this.server) {
      await this.server.close();
      this.server = null;
    }
  }
}
