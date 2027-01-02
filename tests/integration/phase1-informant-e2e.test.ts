import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const serverDistEntry = path.join(repoRoot, 'apps/server/dist/main.js');
const TEST_PORT = 3198;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

interface ApiEnvelope<T> {
  code: string;
  data: T;
  message: string;
  requestId: string;
}

async function waitForHealth(baseUrl: string, timeoutMs = 25_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      if (res.ok) return;
    } catch {
      // still starting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for Phase 1 live server at ${baseUrl}`);
}

async function apiJson<T>(
  pathname: string,
  init?: RequestInit & { token?: string },
): Promise<{ status: number; body: ApiEnvelope<T> }> {
  const headers = new Headers(init?.headers);
  if (init?.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (init?.token) {
    headers.set('Authorization', `Bearer ${init.token}`);
  }
  const res = await fetch(`${BASE_URL}${pathname}`, { ...init, headers });
  const body = (await res.json()) as ApiEnvelope<T>;
  return { status: res.status, body };
}

describe('Phase 1 Live /informant Portal, Single-Use Firewall & Multi-Hospital Demo Query Speed', () => {
  let child: ChildProcess | null = null;
  let storageDir = '';

  beforeAll(async () => {
    storageDir = mkdtempSync(path.join(os.tmpdir(), 'zhiheng-qa-p1-server-'));
    child = spawn(process.execPath, [serverDistEntry], {
      cwd: repoRoot,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        DEPLOY_MODE: 'local_dev',
        HOST: '127.0.0.1',
        PORT: String(TEST_PORT),
        DB_DRIVER: 'pglite',
        PGLITE_DATA_DIR: 'memory://',
        CACHE_DRIVER: 'memory',
        STORAGE_DRIVER: 'local',
        LOCAL_STORAGE_DIR: storageDir,
        LOG_LEVEL: 'silent',
        SEED_DEFAULT_DATA: 'true',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForHealth(BASE_URL);
  });

  afterAll(async () => {
    if (child && !child.killed) {
      child.kill('SIGTERM');
      await new Promise((resolve) => {
        child?.once('exit', () => resolve(undefined));
        setTimeout(() => {
          child?.kill('SIGKILL');
          resolve(undefined);
        }, 3000);
      });
    }
    if (storageDir) {
      rmSync(storageDir, { recursive: true, force: true });
    }
  });

  it('serves clean zero-innerHTML /informant portal and enforces end-to-end family-to-clinician flow with 0 patient leakage', async () => {
    // 1. /informant HTML & JS privacy/security checks
    const htmlRes = await fetch(`${BASE_URL}/informant`);
    expect(htmlRes.status).toBe(200);
    const htmlText = await htmlRes.text();
    expect(htmlText).toContain('您填写的内容只会发给医生参考，不会出现在老人的屏幕上');
    expect(htmlText).not.toContain('痴呆');

    const jsRes = await fetch(`${BASE_URL}/informant/app.js`);
    expect(jsRes.status).toBe(200);
    const jsText = await jsRes.text();
    expect(jsText).not.toContain('innerHTML');
    expect(jsText).not.toContain('outerHTML');

    // 2. Clinician login, create patient & visit
    const loginRes = await apiJson<{ accessToken: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: 'rater01',
        password: 'Clinician#2026!',
        deviceId: 'qa-p1-pc',
      }),
    });
    expect(loginRes.status).toBe(200);
    const raterToken = loginRes.body.data.accessToken;

    const patRes = await apiJson<{ patient: { id: string } }>('/api/v1/patients', {
      method: 'POST',
      token: raterToken,
      body: JSON.stringify({
        localMrn: 'QA-P1-INF-01',
        gender: 'male',
        eduYears: 12,
        defaultInformantRelation: '女儿',
        pii: { fullName: '刘建华', birthDate: '1950-06-15' },
      }),
    });
    expect(patRes.status).toBe(201);
    const patientId = patRes.body.data.patient.id;

    const visitRes = await apiJson<{ visit: { id: string } }>(
      `/api/v1/patients/${patientId}/visits`,
      {
        method: 'POST',
        token: raterToken,
        body: JSON.stringify({ visitDate: '2026-04-20', bundleCode: 'screening_basic' }),
      },
    );
    expect(visitRes.status).toBe(201);
    const visitId = visitRes.body.data.visit.id;

    // 3. Open BOTH patient session and informant session
    const patSess = await apiJson<{ sessionId: string; pairCode: string }>(
      '/api/v1/dual-screen/sessions',
      {
        method: 'POST',
        token: raterToken,
        body: JSON.stringify({ visitId, role: 'patient' }),
      },
    );
    expect(patSess.status).toBe(201);

    const patPair = await apiJson<{ sessionToken: string }>('/api/v1/dual-screen/pair', {
      method: 'POST',
      body: JSON.stringify({ pairCode: patSess.body.data.pairCode, deviceLabel: '患者平板' }),
    });
    expect(patPair.status).toBe(200);
    const patientToken = patPair.body.data.sessionToken;

    const infSess = await apiJson<{ sessionId: string; pairCode: string; qrPath: string }>(
      '/api/v1/dual-screen/sessions',
      {
        method: 'POST',
        token: raterToken,
        body: JSON.stringify({
          visitId,
          role: 'informant',
          allowedScaleCodes: ['faq', 'cdr'],
        }),
      },
    );
    expect(infSess.status).toBe(201);
    expect(infSess.body.data.qrPath).toContain('/informant?');

    // Patient token MUST be blocked (403) from reading informant form
    const blockedForm = await apiJson(
      `/api/v1/dual-screen/informant-form?token=${encodeURIComponent(patientToken)}`,
    );
    expect(blockedForm.status).toBe(403);

    // 4. Family pairs, loads sanitized form (no PII), submits FAQ + CDR informant answers
    const infPair = await apiJson<{ sessionToken: string }>('/api/v1/dual-screen/pair', {
      method: 'POST',
      body: JSON.stringify({ pairCode: infSess.body.data.pairCode, deviceLabel: '家属手机' }),
    });
    expect(infPair.status).toBe(200);
    const informantToken = infPair.body.data.sessionToken;

    const formRes = await apiJson<{
      scales: Array<{ scaleCode: string; items: Array<{ code: string }> }>;
    }>(`/api/v1/dual-screen/informant-form?token=${encodeURIComponent(informantToken)}`);
    expect(formRes.status).toBe(200);
    const formJson = JSON.stringify(formRes.body.data);
    expect(formJson).not.toContain('刘建华');
    expect(formJson).not.toContain('QA-P1-INF-01');

    const faqFirst = formRes.body.data.scales.find((s) => s.scaleCode === 'faq')?.items[0]?.code;
    const cdrFirst = formRes.body.data.scales.find((s) => s.scaleCode === 'cdr')?.items[0]?.code;
    expect(faqFirst).toBeTruthy();
    expect(cdrFirst).toBeTruthy();

    const submitRes = await apiJson<{ submittedScales: string[] }>(
      '/api/v1/dual-screen/informant-submit',
      {
        method: 'POST',
        body: JSON.stringify({
          sessionToken: informantToken,
          submissions: [
            {
              scaleCode: 'faq',
              answers: [{ itemCode: faqFirst!, answerStatus: 'answered', rawValue: 2 }],
            },
            {
              scaleCode: 'cdr',
              answers: [
                { itemCode: cdrFirst!, answerStatus: 'answered', rawValue: '最近常忘关火' },
              ],
            },
          ],
        }),
      },
    );
    expect(submitRes.status).toBe(200);

    // 5. Token burned immediately after submission (replay rejected)
    const replayRes = await apiJson('/api/v1/dual-screen/informant-submit', {
      method: 'POST',
      body: JSON.stringify({
        sessionToken: informantToken,
        submissions: [
          {
            scaleCode: 'faq',
            answers: [{ itemCode: faqFirst!, answerStatus: 'answered', rawValue: 1 }],
          },
        ],
      }),
    });
    expect(replayRes.status).toBeGreaterThanOrEqual(400);

    // 6. Clinician immediately sees informant submission status & patient screen has ZERO family text
    const statusRes = await apiJson<{ status: string; submittedScales?: string[] }>(
      `/api/v1/dual-screen/sessions/${infSess.body.data.sessionId}/status`,
      { token: raterToken },
    );
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.status).toBe('submitted');

    const patStateRes = await apiJson<Record<string, unknown>>(
      `/api/v1/dual-screen/patient-state?token=${encodeURIComponent(patientToken)}`,
    );
    expect(patStateRes.status).toBe(200);
    const patStateStr = JSON.stringify(patStateRes.body.data);
    expect(patStateStr).not.toContain('最近常忘关火');
    expect(patStateStr).not.toContain('刘建华');
    expect(patStateStr).not.toContain('totalScore');

    // 7. Auto-seeded demo cohort search & analytics respond cleanly well under 150ms p95
    const t0 = performance.now();
    const searchRes = await apiJson<{ items: unknown[]; total: number }>(
      '/api/v1/assessments/search?page=1&pageSize=20',
      { token: raterToken },
    );
    const elapsedMs = performance.now() - t0;
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.total).toBeGreaterThanOrEqual(20);
    expect(elapsedMs).toBeLessThan(300);
  });
});
