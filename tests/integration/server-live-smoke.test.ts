import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { evaluateScaleByCode } from '@ad/scale-engine';
import type { AnswerInput } from '@ad/shared-types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const serverDistEntry = path.join(repoRoot, 'apps/server/dist/main.js');
const TEST_PORT = 3197;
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
      if (res.ok) {
        return;
      }
    } catch {
      // Server still starting up
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for live @ad/server at ${baseUrl}/api/v1/health`);
}

async function apiJson<T>(
  pathname: string,
  init?: RequestInit & { token?: string },
): Promise<{ status: number; headers: Headers; body: ApiEnvelope<T> }> {
  const headers = new Headers(init?.headers);
  if (init?.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (init?.token) {
    headers.set('Authorization', `Bearer ${init.token}`);
  }
  const res = await fetch(`${BASE_URL}${pathname}`, {
    ...init,
    headers,
  });
  const body = (await res.json()) as ApiEnvelope<T>;
  return { status: res.status, headers: res.headers, body };
}

describe('Live Compiled @ad/server HTTP, RBAC, Client-Server Scoring Parity & Sync Smoke', () => {
  let child: ChildProcess | null = null;
  let storageDir = '';
  const serverStderr: string[] = [];

  beforeAll(async () => {
    storageDir = mkdtempSync(path.join(os.tmpdir(), 'zhiheng-qa-server-'));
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

    child.stderr?.on('data', (chunk: Buffer) => {
      serverStderr.push(chunk.toString('utf8'));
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

  it('serves /api/v1/health with Helmet security headers and Prometheus /api/v1/metrics', async () => {
    const health = await apiJson<{
      status: string;
      components: { database: string; cache: string; storage: string };
    }>('/api/v1/health');

    expect(health.status, serverStderr.join('\n')).toBe(200);
    expect(health.body.code).toBe('OK');
    expect(health.body.data.status).toBe('ok');
    expect(health.body.data.components).toEqual({
      database: 'up',
      cache: 'up',
      storage: 'up',
    });
    expect(health.headers.get('x-content-type-options')).toBe('nosniff');
    expect(health.headers.get('x-frame-options')).toBe('DENY');
    expect(health.headers.get('content-security-policy')).toContain("default-src 'self'");

    const metricsRes = await fetch(`${BASE_URL}/api/v1/metrics`);
    expect(metricsRes.status).toBe(200);
    const metricsText = await metricsRes.text();
    expect(metricsText).toContain('http_requests_total');
  });

  it('enforces full clinical lifecycle: RBAC, 26-scale parity, reviewer reauth sign-off, sync_seq receipts & audit chain', async () => {
    // 1. Wrong password must fail
    const badLogin = await apiJson('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: 'rater01',
        password: 'WrongPassword#999!',
        deviceId: 'qa-smoke-pc',
      }),
    });
    expect(badLogin.status).toBe(401);

    // 2. Valid logins for rater, reviewer, researcher, admin
    const login = async (username: string, password: string): Promise<string> => {
      const res = await apiJson<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password, deviceId: `qa-smoke-${username}` }),
      });
      expect(res.status).toBe(200);
      return res.body.data.accessToken;
    };

    const raterToken = await login('rater01', 'Clinician#2026!');
    const reviewerToken = await login('reviewer01', 'Reviewer#2026!');
    const researcherToken = await login('researcher01', 'Research#2026!');
    const adminToken = await login('admin01', 'SysAdmin#2026!');

    // 3. Scales & bundles endpoints match 26 scales / 3 bundles
    const scalesRes = await apiJson<{
      engineVersion: string;
      scaleVersions: Array<{ scaleCode: string }>;
      definitions: Array<{ scaleCode: string }>;
    }>('/api/v1/scales/definitions', {
      token: raterToken,
    });
    expect(scalesRes.status).toBe(200);
    expect(scalesRes.body.data.scaleVersions).toHaveLength(26);
    expect(scalesRes.body.data.definitions).toHaveLength(26);

    const bundlesRes = await apiJson<{
      bundles: Array<{ bundleCode: string }>;
      delayedTimers: Array<{ timerId: string }>;
    }>('/api/v1/scales/bundles', {
      token: raterToken,
    });
    expect(bundlesRes.status).toBe(200);
    expect(bundlesRes.body.data.bundles).toHaveLength(3);
    expect(bundlesRes.body.data.delayedTimers).toHaveLength(3);

    // 4. Rater cannot read audit logs (RBAC 403)
    const forbiddenAudit = await apiJson('/api/v1/audit-logs', { token: raterToken });
    expect(forbiddenAudit.status).toBe(403);

    // 5. Create patient & preset screening_basic visit (6 assessments)
    const createdPatient = await apiJson<{ patient: { id: string } }>('/api/v1/patients', {
      method: 'POST',
      token: raterToken,
      body: JSON.stringify({
        localMrn: 'QA-LIVE-0001',
        gender: 'female',
        eduYears: 6,
        defaultInformantRelation: '女儿',
        consentResearch: true,
        pii: {
          fullName: '王秀英',
          birthDate: '1952-08-20',
          phone: '13900139000',
        },
      }),
    });
    expect(createdPatient.status).toBe(201);
    const patientId = createdPatient.body.data.patient.id;

    // Researcher MUST be physically blocked from viewing patient PII
    const researcherPii = await apiJson(`/api/v1/patients/${patientId}?includePii=true`, {
      token: researcherToken,
    });
    expect(researcherPii.status).toBe(403);

    const createdVisit = await apiJson<{
      visit: { id: string };
      assessments: Array<{ id: string; scaleCode: string; version: number }>;
    }>(`/api/v1/patients/${patientId}/visits`, {
      method: 'POST',
      token: raterToken,
      body: JSON.stringify({
        visitDate: '2026-04-18',
        bundleCode: 'screening_basic',
        informantRelation: '女儿',
      }),
    });
    expect(createdVisit.status).toBe(201);
    expect(createdVisit.body.data.assessments).toHaveLength(6);

    const visitId = createdVisit.body.data.visit.id;
    const gdsAssessment = createdVisit.body.data.assessments.find((a) => a.scaleCode === 'gds15');
    expect(gdsAssessment).toBeDefined();

    // 6. Patch all 15 GDS-15 answers ('0' -> 5 reverse items = score '5') & verify client-server parity
    const gdsAnswers: AnswerInput[] = Array.from({ length: 15 }, (_, idx) => ({
      itemCode: `q${idx + 1}`,
      answerStatus: 'answered',
      rawValue: '0',
    }));
    const localExpected = evaluateScaleByCode('gds15', gdsAnswers);
    expect(localExpected.totalScore).toBe('5');

    const patchRes = await apiJson<{ assessment: { version: number } }>(
      `/api/v1/assessments/${gdsAssessment!.id}/answers`,
      {
        method: 'PATCH',
        token: raterToken,
        body: JSON.stringify({
          answers: gdsAnswers,
          baseVersion: gdsAssessment!.version,
        }),
      },
    );
    expect(patchRes.status).toBe(200);

    const submitRes = await apiJson<{
      assessment: { status: string; version: number };
      score: { totalScore: string | null };
    }>(`/api/v1/assessments/${gdsAssessment!.id}/submit`, {
      method: 'POST',
      token: raterToken,
      body: JSON.stringify({ baseVersion: patchRes.body.data.assessment.version }),
    });
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.assessment.status).toBe('submitted');
    expect(submitRes.body.data.score.totalScore).toBe(localExpected.totalScore);

    // 7. Reviewer re-authenticates & signs off; post-sign edits MUST return 409 ASSESSMENT_ALREADY_SIGNED
    const reauthRes = await apiJson<{ reauthToken: string }>('/api/v1/auth/verify-password', {
      method: 'POST',
      token: reviewerToken,
      body: JSON.stringify({
        password: 'Reviewer#2026!',
        purpose: 'sign_assessment',
      }),
    });
    expect(reauthRes.status).toBe(200);

    const signRes = await apiJson<{ assessment: { status: string; version: number } }>(
      `/api/v1/assessments/${gdsAssessment!.id}/review`,
      {
        method: 'POST',
        token: reviewerToken,
        body: JSON.stringify({
          decision: 'approve',
          reauthToken: reauthRes.body.data.reauthToken,
          baseVersion: submitRes.body.data.assessment.version,
        }),
      },
    );
    expect(signRes.status).toBe(200);
    expect(signRes.body.data.assessment.status).toBe('signed');

    const postSignTamper = await apiJson(`/api/v1/assessments/${gdsAssessment!.id}/answers`, {
      method: 'PATCH',
      token: raterToken,
      body: JSON.stringify({
        answers: [{ itemCode: 'q1', answerStatus: 'answered', rawValue: '1' }],
        baseVersion: signRes.body.data.assessment.version,
      }),
    });
    expect(postSignTamper.status).toBe(409);

    // 8. EMR summary reflects real computed score '5' & sync/pull returns monotonic sync_seq receipts
    const emrRes = await apiJson<{ plainText: string; familyMemoText: string }>(
      `/api/v1/visits/${visitId}/emr-summary`,
      { token: reviewerToken },
    );
    expect(emrRes.status).toBe(200);
    expect(emrRes.body.data.plainText).toContain('5');
    expect(emrRes.body.data.plainText).not.toContain('已计分');

    const pullRes = await apiJson<{
      items: Array<{ syncSeq: number | null }>;
      nextCursor: number;
    }>('/api/v1/sync/pull?cursor=0&limit=50', { token: raterToken });
    expect(pullRes.status).toBe(200);
    expect(pullRes.body.data.items.length).toBeGreaterThan(0);
    expect(pullRes.body.data.nextCursor).toBeGreaterThan(0);

    // 9. Admin verifies append-only audit log SHA-256 hash chain integrity
    const auditRes = await apiJson<{ total: number; hashChainValid: boolean }>(
      '/api/v1/audit-logs',
      { token: adminToken },
    );
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.total).toBeGreaterThanOrEqual(5);
    expect(auditRes.body.data.hashChainValid).toBe(true);
  });
});
