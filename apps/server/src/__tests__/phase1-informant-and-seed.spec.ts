import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServerApp } from '../app.factory.js';
import { APP_CONFIG } from '../common/constants.js';
import type { AppConfig } from '../config/env.schema.js';
import { DatabaseService } from '../infrastructure/database/database.service.js';
import { seedMultiHospitalDemoCohort } from '../seed/demo-seeder.js';

interface Envelope<T> {
  code: string;
  data: T;
  message: string;
  requestId: string;
}

describe('Phase 1 server enhancements: /informant portal, WS firewall, and 1,000-patient multi-hospital seed', () => {
  let app: NestExpressApplication;
  let storageDir: string;
  let baseUrl: string;
  let wsBaseUrl: string;
  let raterToken = '';
  let researcherToken = '';
  let deptHeadToken = '';

  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'ad-server-phase1-'));
    app = await createServerApp({
      overrides: {
        nodeEnv: 'test',
        deployMode: 'local_dev',
        dbDriver: 'pglite',
        pgliteDataDir: 'memory://',
        cacheDriver: 'memory',
        storageDriver: 'local',
        localStorageDir: storageDir,
        logLevel: 'silent',
        seedDefaultData: true,
      },
      enableSwagger: true,
    });
    await app.listen(0, '127.0.0.1');
    baseUrl = (await app.getUrl()).replace('[::1]', '127.0.0.1');
    wsBaseUrl = baseUrl.replace('http://', 'ws://');

    const login = async (username: string, password: string): Promise<string> => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ username, password, deviceId: `p1-${username}` })
        .expect(200);
      return (res.body as Envelope<{ accessToken: string }>).data.accessToken;
    };

    raterToken = await login('rater01', 'Clinician#2026!');
    researcherToken = await login('researcher01', 'Research#2026!');
    deptHeadToken = await login('depthead01', 'DeptHead#2026!');
  });

  afterAll(async () => {
    await app.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  const api = () => request(app.getHttpServer());

  it('1. serves clean, CSP-safe, zero-innerHTML /informant mobile web portal with clear privacy notice', async () => {
    const htmlRes = await api().get('/informant').expect(200);
    expect(htmlRes.headers['content-type']).toContain('text/html');
    expect(htmlRes.text).toContain('您填写的内容只会发给医生参考，不会出现在老人的屏幕上');
    expect(htmlRes.text).toContain('/informant/styles.css');
    expect(htmlRes.text).toContain('/informant/app.js');
    expect(htmlRes.text).not.toContain('痴呆');

    const cssRes = await api().get('/informant/styles.css').expect(200);
    expect(cssRes.headers['content-type']).toContain('text/css');
    expect(cssRes.text).toContain('#f5f6f8');
    expect(cssRes.text).toContain('#145c2e');
    expect(cssRes.text).toContain('border-radius: 8px;');
    expect(cssRes.text).toContain('border-radius: 6px;');

    const jsRes = await api().get('/informant/app.js').expect(200);
    expect(jsRes.headers['content-type']).toContain('application/javascript');
    expect(jsRes.text).not.toContain('innerHTML');
    expect(jsRes.text).not.toContain('outerHTML');
    expect(jsRes.text).not.toContain('document.write');
    expect(jsRes.text).not.toContain('痴呆');
  });

  it('2. completes end-to-end family submission (FAQ + CDR informant), notifies clinician WS in real time, burns token, and isolates patient screen 100%', async () => {
    // 1. Clinician creates patient & visit
    const patRes = await api()
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${raterToken}`)
      .send({
        localMrn: 'MRN-INF-001',
        gender: 'male',
        eduYears: 12,
        defaultInformantRelation: '配偶',
        pii: { fullName: '赵大爷', birthDate: '1952-09-10' },
      })
      .expect(201);
    const patId = (patRes.body as Envelope<{ patient: { id: string } }>).data.patient.id;

    const visitRes = await api()
      .post(`/api/v1/patients/${patId}/visits`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ visitDate: '2026-04-20', bundleCode: 'screening_basic' })
      .expect(201);
    const visitId = (visitRes.body as Envelope<{ visit: { id: string } }>).data.visit.id;

    // 2. Open BOTH patient dual-screen session & informant session for the same visit
    const patSessRes = await api()
      .post('/api/v1/dual-screen/sessions')
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ visitId, role: 'patient' })
      .expect(201);
    const patSess = (patSessRes.body as Envelope<{ sessionId: string; pairCode: string }>).data;

    const patPairRes = await api()
      .post('/api/v1/dual-screen/pair')
      .send({ pairCode: patSess.pairCode, deviceLabel: '诊室患者平板' })
      .expect(200);
    const patientSessionToken = (patPairRes.body as Envelope<{ sessionToken: string }>).data
      .sessionToken;

    // Firewall check: patient token MUST be blocked (403) from reading informant form!
    await api()
      .get(`/api/v1/dual-screen/informant-form?token=${encodeURIComponent(patientSessionToken)}`)
      .expect(403);

    const infSessRes = await api()
      .post('/api/v1/dual-screen/sessions')
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ visitId, role: 'informant', allowedScaleCodes: ['faq', 'npi', 'cdr', 'scd_q9'] })
      .expect(201);
    const infSess = (
      infSessRes.body as Envelope<{ sessionId: string; pairCode: string; qrPath: string }>
    ).data;
    expect(infSess.qrPath).toContain('/informant?');
    expect(infSess.qrPath).toContain(infSess.pairCode);

    // 3. Connect clinician WS (/ws/hospital & /ws/dual-screen) AND patient WS (/ws/dual-screen)
    const clinicianHospitalEvents: Array<Record<string, unknown>> = [];
    const clinicianDualEvents: Array<Record<string, unknown>> = [];
    const patientDualEvents: Array<Record<string, unknown>> = [];

    const openWs = (url: string, bucket: Array<Record<string, unknown>>): Promise<WebSocket> =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket(url);
        ws.on('open', () => resolve(ws));
        ws.on('error', reject);
        ws.on('message', (data) => {
          try {
            bucket.push(JSON.parse(data.toString('utf8')) as Record<string, unknown>);
          } catch {
            // ignore
          }
        });
      });

    const hospWs = await openWs(
      `${wsBaseUrl}/ws/hospital?token=${encodeURIComponent(raterToken)}`,
      clinicianHospitalEvents,
    );
    const clinicianInfWs = await openWs(
      `${wsBaseUrl}/ws/dual-screen?sessionId=${encodeURIComponent(infSess.sessionId)}&token=${encodeURIComponent(raterToken)}`,
      clinicianDualEvents,
    );
    const patientWs = await openWs(
      `${wsBaseUrl}/ws/dual-screen?sessionToken=${encodeURIComponent(patientSessionToken)}`,
      patientDualEvents,
    );

    try {
      // 4. Family browser pairs with 6-digit code & fetches sanitized informant form
      const infPairRes = await api()
        .post('/api/v1/dual-screen/pair')
        .send({ pairCode: infSess.pairCode, deviceLabel: '家属手机' })
        .expect(200);
      const informantToken = (infPairRes.body as Envelope<{ sessionToken: string }>).data
        .sessionToken;

      const formRes = await api()
        .get(`/api/v1/dual-screen/informant-form?token=${encodeURIComponent(informantToken)}`)
        .expect(200);
      const formData = (
        formRes.body as Envelope<{
          role: string;
          privacyNotice: string;
          scales: Array<{ scaleCode: string; items: Array<{ code: string }> }>;
        }>
      ).data;
      expect(formData.role).toBe('informant');
      expect(formData.privacyNotice).toContain('不会出现在老人的屏幕上');
      const cdrForm = formData.scales.find((s) => s.scaleCode === 'cdr');
      const faqForm = formData.scales.find((s) => s.scaleCode === 'faq');
      expect(cdrForm).toBeDefined();
      expect(faqForm).toBeDefined();
      // CDR informant form must NOT expose clinician domain rating scores
      expect(cdrForm?.items.some((i) => i.code === 'memory_level')).toBe(false);
      // Form response must NEVER contain patient PII
      expect(JSON.stringify(formData)).not.toContain('赵大爷');
      expect(JSON.stringify(formData)).not.toContain('MRN-INF-001');

      // 5. Family submits FAQ + CDR informant batch
      const faqFirstCode = faqForm!.items[0]!.code;
      const cdrFirstCode = cdrForm!.items[0]!.code;
      const submitRes = await api()
        .post('/api/v1/dual-screen/informant-submit')
        .send({
          sessionToken: informantToken,
          submissions: [
            {
              scaleCode: 'faq',
              answers: [{ itemCode: faqFirstCode, answerStatus: 'answered', rawValue: 2 }],
            },
            {
              scaleCode: 'cdr',
              answers: [{ itemCode: cdrFirstCode, answerStatus: 'answered', rawValue: '2' }],
            },
          ],
        })
        .expect(200);
      const submitData = (
        submitRes.body as Envelope<{
          submitted: boolean;
          submittedScales: string[];
          assessmentIds: string[];
          savedCount: number;
        }>
      ).data;
      expect(submitData.submitted).toBe(true);
      expect(submitData.submittedScales).toEqual(['faq', 'cdr']);
      expect(submitData.savedCount).toBe(2);

      // Give WS frames a brief tick to arrive
      await new Promise((r) => setTimeout(r, 80));

      // Clinician received real-time WS refresh notifications!
      expect(clinicianHospitalEvents.some((e) => e['type'] === 'sync.available')).toBe(true);
      expect(clinicianDualEvents.some((e) => e['type'] === 'dualScreen.informantSubmitted')).toBe(
        true,
      );

      // Patient WS & Patient HTTP state received ZERO informant data or scores!
      expect(patientDualEvents).toHaveLength(0);
      const patStateRes = await api()
        .get(`/api/v1/dual-screen/patient-state?token=${encodeURIComponent(patientSessionToken)}`)
        .expect(200);
      expect(JSON.stringify(patStateRes.body)).not.toContain('informant');
      expect(JSON.stringify(patStateRes.body)).not.toContain(cdrFirstCode);

      // Token burned immediately after submission (re-fetch form or re-submit both fail 401)
      await api()
        .get(`/api/v1/dual-screen/informant-form?token=${encodeURIComponent(informantToken)}`)
        .expect(401);
      await api()
        .post('/api/v1/dual-screen/informant-submit')
        .send({
          sessionToken: informantToken,
          scaleCode: 'faq',
          answers: [{ itemCode: faqFirstCode, answerStatus: 'answered', rawValue: 1 }],
        })
        .expect(401);

      // Clinician sees submitted status & persisted CDR informant answer
      const statusRes = await api()
        .get(`/api/v1/dual-screen/sessions/${infSess.sessionId}/status`)
        .set('Authorization', `Bearer ${raterToken}`)
        .expect(200);
      expect(
        (statusRes.body as Envelope<{ status: string; submittedScales: string[] }>).data,
      ).toMatchObject({
        status: 'submitted',
        submittedScales: ['faq', 'cdr'],
      });

      const cdrAssessmentId = submitData.assessmentIds[1]!;
      const cdrDetailRes = await api()
        .get(`/api/v1/assessments/${cdrAssessmentId}`)
        .set('Authorization', `Bearer ${raterToken}`)
        .expect(200);
      const cdrAnswers = (
        cdrDetailRes.body as Envelope<{ answers: Array<{ itemCode: string; rawValue: unknown }> }>
      ).data.answers;
      expect(
        cdrAnswers.some((a) => a.itemCode === cdrFirstCode && String(a.rawValue) === '2'),
      ).toBe(true);
    } finally {
      hospWs.close();
      clinicianInfWs.close();
      patientWs.close();
    }
  });

  it('3. seeds 1,000 multi-hospital longitudinal patients via @ad/scale-engine with conflicts, CDR AMB-01, and fast multi-center analytics', async () => {
    const dbService = app.get(DatabaseService);
    const config = app.get<AppConfig>(APP_CONFIG);

    const summary = await seedMultiHospitalDemoCohort(dbService, config, {
      patientCount: 1000,
      includeDetailedAnswersLimit: 30,
    });

    expect(summary.hospitalCount).toBe(3);
    expect(summary.patientCount).toBe(1000);
    expect(summary.visitCount).toBeGreaterThan(1800);
    expect(summary.assessmentCount).toBeGreaterThan(9000);
    expect(summary.openConflictCount).toBeGreaterThanOrEqual(2);
    expect(summary.amb01ReviewCount).toBeGreaterThanOrEqual(2);

    // Multi-center researcher analytics summarizes all 3 hospitals cleanly
    const analyticsRes = await api()
      .get('/api/v1/analytics/summary')
      .set('Authorization', `Bearer ${researcherToken}`)
      .expect(200);
    const analytics = (
      analyticsRes.body as Envelope<{
        totalPatients: number;
        totalVisits: number;
        totalAssessments: number;
        openConflictCount: number;
      }>
    ).data;
    expect(analytics.totalPatients).toBeGreaterThanOrEqual(950); // excludes ~4% consent-withdrawn
    expect(analytics.totalAssessments).toBeGreaterThan(8500);
    expect(analytics.openConflictCount).toBeGreaterThanOrEqual(2);

    // Open conflicts list available immediately in primary hospital
    const conflictsRes = await api()
      .get('/api/v1/sync/conflicts?status=open')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .expect(200);
    expect((conflictsRes.body as Envelope<unknown[]>).data.length).toBeGreaterThanOrEqual(2);

    // Audit hash chain remains 100% valid after seeding
    const auditRes = await api()
      .get('/api/v1/audit-logs?page=1&pageSize=20')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .expect(200);
    expect((auditRes.body as Envelope<{ hashChainValid: boolean }>).data.hashChainValid).toBe(true);
  }, 60000);
});
