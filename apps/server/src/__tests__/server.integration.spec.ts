import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  generateCenterEncryptionKeyPair,
  generateHospitalSigningKeyPair,
  sha256Hex,
} from '@ad/crypto';
import { getScaleDefinition } from '@ad/scale-engine';
import type { AnswerInput } from '@ad/shared-types';
import { v7 as uuidv7 } from 'uuid';
import { createServerApp } from '../app.factory.js';
import { APP_CONFIG } from '../common/constants.js';
import type { AppConfig } from '../config/env.schema.js';

interface Envelope<T> {
  code: string;
  data: T;
  message: string;
  requestId: string;
}

describe('NestJS @ad/server full integration suite (zero-Docker PGlite 17.5 + @ad/crypto + @ad/scale-engine)', () => {
  let app: INestApplication;
  let storageDir: string;
  let serverConfig: AppConfig;

  let raterToken = '';
  let rater2Token = '';
  let rater2UserId = '';
  let reviewerToken = '';
  let deptHeadToken = '';
  let researcherToken = '';
  let adminToken = '';

  let patientId = '';
  let visitId = '';
  let gdsAssessmentId = '';
  let mocabAssessmentId = '';
  let ecogAssessmentId = '';
  let cdrAssessmentId = '';
  let hamdAssessmentId = '';

  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'ad-server-int-'));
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
    serverConfig = app.get<AppConfig>(APP_CONFIG);
  });

  afterAll(async () => {
    await app.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  const api = () => request(app.getHttpServer());

  async function loginAs(
    username: string,
    password: string,
  ): Promise<{ token: string; userId: string; hospitalId: string; cookies: string[] }> {
    const res = await api()
      .post('/api/v1/auth/login')
      .send({ username, password, deviceId: `test-device-${username}` })
      .expect(200);
    const body = res.body as Envelope<{
      accessToken: string;
      user: { id: string; hospitalId: string };
    }>;
    expect(body.code).toBe('OK');
    const rawSetCookie = res.headers['set-cookie'];
    const cookies = Array.isArray(rawSetCookie)
      ? rawSetCookie
      : typeof rawSetCookie === 'string'
        ? [rawSetCookie]
        : [];
    return {
      token: body.data.accessToken,
      userId: body.data.user.id,
      hospitalId: body.data.user.hospitalId,
      cookies,
    };
  }

  it('1. serves live health check, Prometheus metrics, OpenAPI Swagger spec, and Helmet security headers', async () => {
    const healthRes = await api().get('/api/v1/health').expect(200);
    const healthBody = healthRes.body as Envelope<{
      status: string;
      components: { database: string; cache: string; storage: string };
    }>;
    expect(healthBody.data.status).toBe('ok');
    expect(healthBody.data.components).toEqual({
      database: 'up',
      cache: 'up',
      storage: 'up',
    });
    expect(healthRes.headers['x-content-type-options']).toBe('nosniff');
    expect(healthRes.headers['x-frame-options']).toBe('DENY');

    const metricsRes = await api().get('/api/v1/metrics').expect(200);
    expect(metricsRes.text).toContain('ad_server_http_requests_total');

    const swaggerRes = await api().get('/api/docs-json').expect(200);
    const swaggerDoc = swaggerRes.body as { openapi: string; paths: Record<string, unknown> };
    expect(swaggerDoc.openapi).toMatch(/^3\./);
    expect(Object.keys(swaggerDoc.paths).length).toBeGreaterThan(20);
  });

  it('2. enforces JWT auth, 5-role RBAC, refresh rotation, logout revocation, and 5-fail brute-force lockout', async () => {
    // Rejects unauthenticated access
    await api().get('/api/v1/patients').expect(401);

    const raterLogin = await loginAs('rater01', 'Clinician#2026!');
    const rater2Login = await loginAs('rater02', 'Clinician#2026!');
    const reviewerLogin = await loginAs('reviewer01', 'Reviewer#2026!');
    const deptHeadLogin = await loginAs('depthead01', 'DeptHead#2026!');
    const researcherLogin = await loginAs('researcher01', 'Research#2026!');
    const adminLogin = await loginAs('admin01', 'SysAdmin#2026!');

    raterToken = raterLogin.token;
    rater2Token = rater2Login.token;
    rater2UserId = rater2Login.userId;
    reviewerToken = reviewerLogin.token;
    deptHeadToken = deptHeadLogin.token;
    researcherToken = researcherLogin.token;
    adminToken = adminLogin.token;

    // /auth/me returns authenticated user & hospital
    const meRes = await api()
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${raterToken}`)
      .expect(200);
    expect((meRes.body as Envelope<{ user: { roleCode: string } }>).data.user.roleCode).toBe(
      'rater',
    );

    // RBAC blocks rater from admin & audit endpoints
    await api().get('/api/v1/audit-logs').set('Authorization', `Bearer ${raterToken}`).expect(403);
    await api().get('/api/v1/admin/users').set('Authorization', `Bearer ${raterToken}`).expect(403);

    // Refresh rotation: old refresh cookie works once, second use is rejected
    const refreshRes = await api()
      .post('/api/v1/auth/refresh')
      .set('Cookie', raterLogin.cookies)
      .expect(200);
    const rotatedToken = (refreshRes.body as Envelope<{ accessToken: string }>).data.accessToken;
    expect(rotatedToken).toBeTruthy();

    await api().post('/api/v1/auth/refresh').set('Cookie', raterLogin.cookies).expect(401);

    // Logout immediately blacklists access JTI
    await api()
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${rotatedToken}`)
      .expect(200);
    await api().get('/api/v1/auth/me').set('Authorization', `Bearer ${rotatedToken}`).expect(401);

    // Brute-force lockout on newly created user after 5 failed attempts
    await api()
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        username: 'locktest01',
        password: 'StrongPass#2026!',
        displayName: '锁号测试员',
        roleCode: 'rater',
      })
      .expect(201);

    for (let i = 0; i < 4; i += 1) {
      await api()
        .post('/api/v1/auth/login')
        .send({ username: 'locktest01', password: 'WrongPassword#1', deviceId: 'dev-bf' })
        .expect(401);
    }
    const fifth = await api()
      .post('/api/v1/auth/login')
      .send({ username: 'locktest01', password: 'WrongPassword#1', deviceId: 'dev-bf' })
      .expect(429);
    expect((fifth.body as { code: string }).code).toBe('RATE_LIMITED');
  });

  it('3. creates encrypted patient_pii, enforces researcher PII firewall & cross-hospital RLS isolation', async () => {
    const createRes = await api()
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${raterToken}`)
      .send({
        localMrn: 'MRN-SAME-001',
        gender: 'female',
        eduYears: 9,
        defaultInformantRelation: '配偶',
        consentResearch: true,
        pii: {
          fullName: '王秀英',
          birthDate: '1954-05-12',
          idCard: '310101195405121234',
          phone: '13800138000',
          address: '上海市静安区示例路 88 号',
        },
      })
      .expect(201);

    const created = (
      createRes.body as Envelope<{
        patient: { id: string; birthYear: number; eduLevel: string; researchCode: string };
      }>
    ).data;
    patientId = created.patient.id;
    expect(created.patient.birthYear).toBe(1954);
    expect(created.patient.eduLevel).toBe('middle_or_high');
    expect(created.patient.researchCode).toHaveLength(64);

    // Duplicate localMrn in same hospital returns 409 CONFLICT
    await api()
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${raterToken}`)
      .send({
        localMrn: 'MRN-SAME-001',
        gender: 'female',
        eduYears: 9,
        pii: { fullName: '重复建档测试', birthDate: '1954-05-12' },
      })
      .expect(409);

    // Authorized rater can view decrypted PII (recorded to audit_logs)
    const piiRes = await api()
      .get(`/api/v1/patients/${patientId}?includePii=true`)
      .set('Authorization', `Bearer ${raterToken}`)
      .expect(200);
    expect(
      (piiRes.body as Envelope<{ pii?: { fullName: string; birthDate: string } }>).data.pii
        ?.fullName,
    ).toBe('王秀英');

    // Researcher physically blocked from patient_pii
    await api()
      .get(`/api/v1/patients/${patientId}?includePii=true`)
      .set('Authorization', `Bearer ${researcherToken}`)
      .expect(403);

    // Register Hospital B and verify same localMrn is isolated & RLS blocks cross-hospital reads
    const hospBEd = generateHospitalSigningKeyPair();
    const hospBRsa = generateCenterEncryptionKeyPair(3072);
    const hospBRes = await api()
      .post('/api/v1/admin/hospitals')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'HOSP-002',
        name: '第二协作脑科医院',
        publicKey: hospBEd.publicKeyPem,
        rsaPublicKey: hospBRsa.publicKeyPem,
      })
      .expect(201);
    const hospBId = (hospBRes.body as Envelope<{ id: string }>).data.id;

    await api()
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        hospitalId: hospBId,
        username: 'hospb_rater',
        password: 'HospitalB#2026!',
        displayName: 'B院评估员',
        roleCode: 'rater',
      })
      .expect(201);

    const hospBLogin = await loginAs('hospb_rater', 'HospitalB#2026!');

    // Hospital B creates patient with SAME localMrn ('MRN-SAME-001') — zero collision!
    const hospBPatRes = await api()
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${hospBLogin.token}`)
      .send({
        localMrn: 'MRN-SAME-001',
        gender: 'male',
        eduYears: 16,
        pii: { fullName: '张建国', birthDate: '1950-03-01' },
      })
      .expect(201);
    const hospBPatId = (hospBPatRes.body as Envelope<{ patient: { id: string } }>).data.patient.id;

    // Hospital A rater cannot read Hospital B patient (PostgreSQL 17 RLS isolates row -> 404)
    await api()
      .get(`/api/v1/patients/${hospBPatId}`)
      .set('Authorization', `Bearer ${raterToken}`)
      .expect(404);

    // Hospital A rater cannot query with Hospital B hospitalId param -> 403
    await api()
      .get(`/api/v1/assessments/search?hospitalId=${hospBId}`)
      .set('Authorization', `Bearer ${raterToken}`)
      .expect(403);
  });

  it('4. serves all 26 scale definitions (ETag 304) + 3 preset bundles, enforces strict completion & Ed25519 review sign-off', async () => {
    const scalesRes = await api()
      .get('/api/v1/scales/definitions')
      .set('Authorization', `Bearer ${raterToken}`)
      .expect(200);
    const scalesData = (
      scalesRes.body as Envelope<{ scaleVersions: unknown[]; definitions: unknown[] }>
    ).data;
    expect(scalesData.scaleVersions).toHaveLength(26);
    expect(scalesData.definitions).toHaveLength(26);

    const etag = scalesRes.headers['etag'];
    expect(etag).toBeTruthy();
    await api()
      .get('/api/v1/scales/definitions')
      .set('Authorization', `Bearer ${raterToken}`)
      .set('If-None-Match', etag as string)
      .expect(304);

    const bundlesRes = await api()
      .get('/api/v1/scales/bundles')
      .set('Authorization', `Bearer ${raterToken}`)
      .expect(200);
    expect((bundlesRes.body as Envelope<{ bundles: unknown[] }>).data.bundles).toHaveLength(3);

    // Create visit with screening_basic bundle -> auto-initializes 6 draft assessments
    const visitRes = await api()
      .post(`/api/v1/patients/${patientId}/visits`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({
        visitDate: '2026-04-18',
        bundleCode: 'screening_basic',
      })
      .expect(201);
    const visitPayload = (
      visitRes.body as Envelope<{
        visit: { id: string; ageAtVisit: number };
        assessments: Array<{ id: string; scaleCode: string }>;
      }>
    ).data;
    visitId = visitPayload.visit.id;
    expect(visitPayload.visit.ageAtVisit).toBeGreaterThanOrEqual(71);
    expect(visitPayload.assessments).toHaveLength(6);

    gdsAssessmentId = visitPayload.assessments.find((a) => a.scaleCode === 'gds15')?.id ?? '';
    mocabAssessmentId = visitPayload.assessments.find((a) => a.scaleCode === 'mocab')?.id ?? '';
    expect(gdsAssessmentId).toBeTruthy();
    expect(mocabAssessmentId).toBeTruthy();

    // Visit context endpoint returns single-entry snapshot for all 26 scales
    const ctxRes = await api()
      .get(`/api/v1/visits/${visitId}/context`)
      .set('Authorization', `Bearer ${raterToken}`)
      .expect(200);
    expect((ctxRes.body as Envelope<{ context: { eduLevel: string } }>).data.context.eduLevel).toBe(
      'middle_or_high',
    );

    // Fill ONLY 1 item of GDS-15 -> submit MUST fail (fixes legacy coreRecorded > 0 bug!)
    const gdsDef = getScaleDefinition('gds15');
    expect(gdsDef).toBeDefined();
    const gdsRequiredItems = (gdsDef?.items ?? []).filter((i) => i.required && !i.isDerived);
    expect(gdsRequiredItems.length).toBeGreaterThanOrEqual(15);

    const firstItem = gdsRequiredItems[0]!;
    const patch1 = await api()
      .patch(`/api/v1/assessments/${gdsAssessmentId}/answers`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({
        answers: [{ itemCode: firstItem.code, answerStatus: 'answered', rawValue: '否' }],
        lastItemCode: firstItem.code,
        baseVersion: 1,
      })
      .expect(200);
    const verAfterPatch1 = (patch1.body as Envelope<{ assessment: { version: number } }>).data
      .assessment.version;

    const badSubmit = await api()
      .post(`/api/v1/assessments/${gdsAssessmentId}/submit`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ baseVersion: verAfterPatch1 })
      .expect(422);
    expect((badSubmit.body as { code: string }).code).toBe('VALIDATION_ERROR');

    // Fill ALL required GDS-15 items (answer '否' on reverse items Q1/5/7/11/13 and '是' on remaining 10 -> score 15 or exact expected)
    const fullGdsAnswers: AnswerInput[] = gdsRequiredItems.map((item) => {
      const opt = item.options?.[0];
      return {
        itemCode: item.code,
        answerStatus: 'answered',
        rawValue: item.reverseScored ? 0 : opt ? opt.value : 1,
      };
    });
    const patchFull = await api()
      .patch(`/api/v1/assessments/${gdsAssessmentId}/answers`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ answers: fullGdsAnswers, baseVersion: verAfterPatch1 })
      .expect(200);
    const verAfterFull = (patchFull.body as Envelope<{ assessment: { version: number } }>).data
      .assessment.version;

    const submitRes = await api()
      .post(`/api/v1/assessments/${gdsAssessmentId}/submit`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ baseVersion: verAfterFull })
      .expect(200);
    const submitData = (
      submitRes.body as Envelope<{
        assessment: { status: string; version: number };
        score: { totalScore: string | null };
      }>
    ).data;
    expect(submitData.assessment.status).toBe('submitted');
    expect(submitData.score.totalScore).not.toBeNull();

    // Self-review blocked (rater cannot review)
    await api()
      .post(`/api/v1/assessments/${gdsAssessmentId}/review`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({
        decision: 'approve',
        reauthToken: 'dummy',
        baseVersion: submitData.assessment.version,
      })
      .expect(403);

    // Reviewer without valid reauthToken blocked (REAUTH_REQUIRED)
    const noReauth = await api()
      .post(`/api/v1/assessments/${gdsAssessmentId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({
        decision: 'approve',
        reauthToken: 'invalid-token',
        baseVersion: submitData.assessment.version,
      })
      .expect(403);
    expect((noReauth.body as { code: string }).code).toBe('REAUTH_REQUIRED');

    // Reviewer performs secondary password verification & signs with Ed25519
    const reauthRes = await api()
      .post('/api/v1/auth/verify-password')
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ password: 'Reviewer#2026!', purpose: 'sign_assessment' })
      .expect(200);
    const reauthToken = (reauthRes.body as Envelope<{ reauthToken: string }>).data.reauthToken;

    const signRes = await api()
      .post(`/api/v1/assessments/${gdsAssessmentId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({
        decision: 'approve',
        reauthToken,
        comment: '复核核对无误',
        baseVersion: submitData.assessment.version,
      })
      .expect(200);
    const signedAssessment = (
      signRes.body as Envelope<{
        assessment: { status: string; signedHash: string; signedSignature: string };
      }>
    ).data.assessment;
    expect(signedAssessment.status).toBe('signed');
    expect(signedAssessment.signedHash).toHaveLength(64);
    expect(signedAssessment.signedSignature.length).toBeGreaterThan(20);

    // Immutability check: editing signed assessment MUST return 409 ASSESSMENT_ALREADY_SIGNED
    const editSigned = await api()
      .patch(`/api/v1/assessments/${gdsAssessmentId}/answers`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({
        answers: [{ itemCode: firstItem.code, answerStatus: 'answered', rawValue: 1 }],
      })
      .expect(409);
    expect((editSigned.body as { code: string }).code).toBe('ASSESSMENT_ALREADY_SIGNED');
  });

  it('5. handles ECog zero-division guard, CDR AMB-01 conflict adjudication, and HAMD-17 dual-blind isolation', async () => {
    // 5a. ECog all not_applicable -> totalScore=null, cutoffFlag='insufficient_items' (no NaN / no 0!)
    const ecogCreate = await api()
      .post(`/api/v1/visits/${visitId}/assessments`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ scaleCode: 'ecog' })
      .expect(201);
    ecogAssessmentId = (ecogCreate.body as Envelope<{ id: string }>).data.id;

    const ecogDef = getScaleDefinition('ecog')!;
    const ecogMissingAnswers: AnswerInput[] = ecogDef.items
      .filter((i) => !i.isDerived)
      .map((i) => ({ itemCode: i.code, answerStatus: 'not_applicable', rawValue: null }));

    const ecogPatch = await api()
      .patch(`/api/v1/assessments/${ecogAssessmentId}/answers`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ answers: ecogMissingAnswers, baseVersion: 1 })
      .expect(200);
    const ecogVer = (ecogPatch.body as Envelope<{ assessment: { version: number } }>).data
      .assessment.version;

    const ecogSubmit = await api()
      .post(`/api/v1/assessments/${ecogAssessmentId}/submit`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ baseVersion: ecogVer, allowIncompleteWithReason: '无知情者及全部不适用' })
      .expect(200);
    const ecogScore = (
      ecogSubmit.body as Envelope<{
        score: { totalScore: string | null; cutoffFlag: string | null };
      }>
    ).data.score;
    expect(ecogScore.totalScore).toBeNull();
    expect(ecogScore.cutoffFlag).toBe('insufficient_items');

    // 5b. CDR AMB-01 conflict (M=0, secondary=[0,0,0,1,1]) -> needsReview=true -> requires override to sign
    const cdrCreate = await api()
      .post(`/api/v1/visits/${visitId}/assessments`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ scaleCode: 'cdr' })
      .expect(201);
    cdrAssessmentId = (cdrCreate.body as Envelope<{ id: string }>).data.id;

    const cdrDef = getScaleDefinition('cdr')!;
    const domainItems = cdrDef.items.filter(
      (i) => i.sectionId === 'domain_ratings' && !i.isDerived,
    );
    expect(domainItems).toHaveLength(6);
    const amb01Values = [0, 0, 0, 0, 1, 1];
    const cdrAnswers: AnswerInput[] = domainItems.map((item, idx) => ({
      itemCode: item.code,
      answerStatus: 'answered',
      rawValue: amb01Values[idx] ?? 0,
    }));

    const cdrPatch = await api()
      .patch(`/api/v1/assessments/${cdrAssessmentId}/answers`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ answers: cdrAnswers, baseVersion: 1 })
      .expect(200);
    const cdrVer = (cdrPatch.body as Envelope<{ assessment: { version: number } }>).data.assessment
      .version;

    const cdrSubmit = await api()
      .post(`/api/v1/assessments/${cdrAssessmentId}/submit`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ baseVersion: cdrVer, allowIncompleteWithReason: '聚焦 6 域核心分期判定' })
      .expect(200);
    const cdrSubmitData = (
      cdrSubmit.body as Envelope<{
        assessment: { version: number };
        score: { needsReview: boolean };
      }>
    ).data;
    expect(cdrSubmitData.score.needsReview).toBe(true);

    const reauthRes = await api()
      .post('/api/v1/auth/verify-password')
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ password: 'Reviewer#2026!', purpose: 'sign_assessment' })
      .expect(200);
    const reauthToken = (reauthRes.body as Envelope<{ reauthToken: string }>).data.reauthToken;

    // Reviewer cannot approve without explicit resolvedScoreOverride when needsReview=true
    await api()
      .post(`/api/v1/assessments/${cdrAssessmentId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({
        decision: 'approve',
        reauthToken,
        baseVersion: cdrSubmitData.assessment.version,
      })
      .expect(422);

    // Reviewer provides clinician adjudication override -> signs cleanly!
    const cdrSigned = await api()
      .post(`/api/v1/assessments/${cdrAssessmentId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({
        decision: 'approve',
        reauthToken,
        resolvedScoreOverride: '0.5',
        comment: '结合临床访谈裁决 Global CDR = 0.5',
        baseVersion: cdrSubmitData.assessment.version,
      })
      .expect(200);
    expect(
      (
        cdrSigned.body as Envelope<{
          assessment: { status: string };
          score: { needsReview: boolean };
        }>
      ).data.assessment.status,
    ).toBe('signed');

    // 5c. HAMD-17 dual-blind evaluation: rater02 cannot see rater01's answers prior to dual submit!
    const hamdCreate = await api()
      .post(`/api/v1/visits/${visitId}/assessments`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ scaleCode: 'hamd17', secondRaterId: rater2UserId })
      .expect(201);
    hamdAssessmentId = (hamdCreate.body as Envelope<{ id: string }>).data.id;

    const hamdDef = getScaleDefinition('hamd17')!;
    const hamdItems = hamdDef.items.filter((i) => !i.isDerived);
    const rater1HamdAnswers: AnswerInput[] = hamdItems.map((i) => ({
      itemCode: i.code,
      answerStatus: 'answered',
      rawValue: 1,
    }));
    const rater2HamdAnswers: AnswerInput[] = hamdItems.map((i) => ({
      itemCode: i.code,
      answerStatus: 'answered',
      rawValue: 2,
    }));

    const hPatch1 = await api()
      .patch(`/api/v1/assessments/${hamdAssessmentId}/answers`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ answers: rater1HamdAnswers, baseVersion: 1 })
      .expect(200);

    // Before rater02 fills anything, rater02 sees ZERO of rater01's answers (strict blind isolation!)
    const rater2BlindView = await api()
      .get(`/api/v1/assessments/${hamdAssessmentId}`)
      .set('Authorization', `Bearer ${rater2Token}`)
      .expect(200);
    expect((rater2BlindView.body as Envelope<{ answers: unknown[] }>).data.answers).toHaveLength(0);

    // rater01 submits -> awaitingSecondRater=true
    const hSub1 = await api()
      .post(`/api/v1/assessments/${hamdAssessmentId}/submit`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({
        baseVersion: (hPatch1.body as Envelope<{ assessment: { version: number } }>).data.assessment
          .version,
      })
      .expect(200);
    expect(
      (hSub1.body as Envelope<{ awaitingSecondRater?: boolean }>).data.awaitingSecondRater,
    ).toBe(true);

    // rater02 fills & submits -> transitions to submitted!
    const hPatch2 = await api()
      .patch(`/api/v1/assessments/${hamdAssessmentId}/answers`)
      .set('Authorization', `Bearer ${rater2Token}`)
      .send({
        answers: rater2HamdAnswers,
        baseVersion: (hSub1.body as Envelope<{ assessment: { version: number } }>).data.assessment
          .version,
      })
      .expect(200);
    const hSub2 = await api()
      .post(`/api/v1/assessments/${hamdAssessmentId}/submit`)
      .set('Authorization', `Bearer ${rater2Token}`)
      .send({
        baseVersion: (hPatch2.body as Envelope<{ assessment: { version: number } }>).data.assessment
          .version,
      })
      .expect(200);
    expect(
      (hSub2.body as Envelope<{ assessment: { status: string } }>).data.assessment.status,
    ).toBe('submitted');
  });

  it('6. supports idempotent sync/push, monotonic sync/pull (including online REST sync_seq), conflict queueing & resolution', async () => {
    // Guardrail #2: online REST writes already generated monotonic sync_seq receipts for pull!
    const pull1 = await api()
      .get('/api/v1/sync/pull?cursor=0&limit=50')
      .set('Authorization', `Bearer ${raterToken}`)
      .expect(200);
    const pullData = (
      pull1.body as Envelope<{ items: Array<{ syncSeq: number }>; nextCursor: number }>
    ).data;
    expect(pullData.items.length).toBeGreaterThan(0);
    expect(pullData.nextCursor).toBeGreaterThan(0);

    // Seed an item on mocabAssessmentId via REST so server version advances to 2
    const mocabDef = getScaleDefinition('mocab')!;
    const mocabItem = mocabDef.items.find((i) => !i.isDerived)!;
    const mocabPatch = await api()
      .patch(`/api/v1/assessments/${mocabAssessmentId}/answers`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({
        answers: [{ itemCode: mocabItem.code, answerStatus: 'answered', rawValue: 1 }],
        baseVersion: 1,
      })
      .expect(200);
    const currentMocabVer = (mocabPatch.body as Envelope<{ assessment: { version: number } }>).data
      .assessment.version;

    const idemOk = uuidv7();
    const idemConflict = uuidv7();
    const idemSignedReject = uuidv7();
    const mocabItem2 = mocabDef.items.filter((i) => !i.isDerived)[1]!;

    // Single batch with: 1 valid push + 1 stale same-item conflict + 1 edit on signed assessment (partial success!)
    const pushRes = await api()
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${raterToken}`)
      .send({
        deviceId: 'offline-clinic-pc-01',
        items: [
          {
            idempotencyKey: idemOk,
            entityType: 'answer_event',
            entityId: uuidv7(),
            assessmentId: mocabAssessmentId,
            itemCode: mocabItem2.code,
            baseVersion: currentMocabVer,
            payload: { answerStatus: 'answered', rawValue: 1 },
            clientTimestamp: new Date().toISOString(),
          },
          {
            idempotencyKey: idemConflict,
            entityType: 'answer_event',
            entityId: uuidv7(),
            assessmentId: mocabAssessmentId,
            itemCode: mocabItem.code,
            baseVersion: 1, // stale!
            payload: { answerStatus: 'answered', rawValue: 0 }, // conflicting value!
            clientTimestamp: new Date().toISOString(),
          },
          {
            idempotencyKey: idemSignedReject,
            entityType: 'answer_event',
            entityId: uuidv7(),
            assessmentId: gdsAssessmentId, // already signed!
            itemCode: 'gds_q1',
            baseVersion: 1,
            payload: { answerStatus: 'answered', rawValue: 1 },
            clientTimestamp: new Date().toISOString(),
          },
        ],
      })
      .expect(200);

    const results = (
      pushRes.body as Envelope<{
        results: Array<{
          idempotencyKey: string;
          status: string;
          conflictId?: string;
          reasonCode?: string;
          syncSeq: number | null;
        }>;
      }>
    ).data.results;

    expect(results[0]?.status).toBe('applied');
    expect(results[1]?.status).toBe('conflict');
    expect(results[1]?.conflictId).toBeTruthy();
    expect(results[2]?.status).toBe('rejected');
    expect(results[2]?.reasonCode).toBe('ASSESSMENT_ALREADY_SIGNED');

    // Replay same idempotencyKey -> returns applied idempotently with same syncSeq
    const replayRes = await api()
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${raterToken}`)
      .send({
        deviceId: 'offline-clinic-pc-01',
        items: [
          {
            idempotencyKey: idemOk,
            entityType: 'answer_event',
            entityId: uuidv7(),
            assessmentId: mocabAssessmentId,
            itemCode: mocabItem2.code,
            baseVersion: currentMocabVer,
            payload: { answerStatus: 'answered', rawValue: 1 },
            clientTimestamp: new Date().toISOString(),
          },
        ],
      })
      .expect(200);
    const replayItem = (
      replayRes.body as Envelope<{ results: Array<{ status: string; syncSeq: number | null }> }>
    ).data.results[0];
    expect(replayItem?.status).toBe('applied');
    expect(replayItem?.syncSeq).toBe(results[0]?.syncSeq);

    // List open conflicts & resolve as reviewer
    const conflictsRes = await api()
      .get('/api/v1/sync/conflicts?status=open')
      .set('Authorization', `Bearer ${reviewerToken}`)
      .expect(200);
    const openConflicts = (conflictsRes.body as Envelope<Array<{ id: string }>>).data;
    expect(openConflicts.some((c) => c.id === results[1]?.conflictId)).toBe(true);

    const resolveRes = await api()
      .post(`/api/v1/sync/conflicts/${results[1]!.conflictId}/resolve`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ resolution: 'keep_local', comment: '核对录音后采纳离线修正值' })
      .expect(200);
    expect(
      (resolveRes.body as Envelope<{ conflict: { status: string } }>).data.conflict.status,
    ).toBe('resolved');
  });

  it('7. runs dual-screen informant one-way submit-and-burn and chunked SHA-256 media upload', async () => {
    // Dual-screen family informant session
    const sessRes = await api()
      .post('/api/v1/dual-screen/sessions')
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ visitId, role: 'informant', allowedScaleCodes: ['faq'] })
      .expect(201);
    const pairCode = (sessRes.body as Envelope<{ pairCode: string }>).data.pairCode;
    expect(pairCode).toHaveLength(6);

    const pairRes = await api()
      .post('/api/v1/dual-screen/pair')
      .send({ pairCode, deviceLabel: '家属手机浏览器' })
      .expect(200);
    const sessionToken = (pairRes.body as Envelope<{ sessionToken: string }>).data.sessionToken;

    // One-time pairCode cannot be reused
    await api().post('/api/v1/dual-screen/pair').send({ pairCode }).expect(401);

    const faqDef = getScaleDefinition('faq')!;
    const faqFirstItem = faqDef.items.find((i) => !i.isDerived)!;
    await api()
      .post('/api/v1/dual-screen/informant-submit')
      .send({
        sessionToken,
        scaleCode: 'faq',
        answers: [{ itemCode: faqFirstItem.code, answerStatus: 'answered', rawValue: 1 }],
      })
      .expect(200);

    // Token is burned immediately after one-way submission!
    await api()
      .post('/api/v1/dual-screen/informant-submit')
      .send({
        sessionToken,
        scaleCode: 'faq',
        answers: [{ itemCode: faqFirstItem.code, answerStatus: 'answered', rawValue: 2 }],
      })
      .expect(401);

    // Chunked media upload with SHA-256 verification
    const chunk0 = Buffer.from('chunk-zero-encrypted-stroke-', 'utf8');
    const chunk1 = Buffer.from('chunk-one-payload-2026', 'utf8');
    const fullBuffer = Buffer.concat([chunk0, chunk1]);
    const expectedSha = sha256Hex(fullBuffer);

    const initRes = await api()
      .post('/api/v1/media/uploads/init')
      .set('Authorization', `Bearer ${raterToken}`)
      .send({
        assessmentId: mocabAssessmentId,
        itemCode: 'executive_trail',
        mediaType: 'stroke_json',
        fileSize: fullBuffer.length,
        sha256: expectedSha,
        totalChunks: 2,
      })
      .expect(201);
    const { uploadId, mediaFileId } = (
      initRes.body as Envelope<{ uploadId: string; mediaFileId: string }>
    ).data;

    await api()
      .put(`/api/v1/media/uploads/${uploadId}/chunks/0`)
      .set('Authorization', `Bearer ${raterToken}`)
      .set('Content-Type', 'application/octet-stream')
      .send(chunk0)
      .expect(200);

    await api()
      .put(`/api/v1/media/uploads/${uploadId}/chunks/1`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ chunkBase64: chunk1.toString('base64') })
      .expect(200);

    const completeRes = await api()
      .post(`/api/v1/media/uploads/${uploadId}/complete`)
      .set('Authorization', `Bearer ${raterToken}`)
      .send({ sha256: expectedSha })
      .expect(200);
    expect((completeRes.body as Envelope<{ uploadStatus: string }>).data.uploadStatus).toBe(
      'uploaded',
    );

    // Authorized clinician downloads exact bytes; researcher blocked (403)
    const dlRes = await api()
      .get(`/api/v1/media/${mediaFileId}/content`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .buffer(true)
      .expect(200);
    expect(Buffer.compare(dlRes.body as Buffer, fullBuffer)).toBe(0);

    await api()
      .get(`/api/v1/media/${mediaFileId}/content`)
      .set('Authorization', `Bearer ${researcherToken}`)
      .expect(403);
  });

  it('8. delivers search, analytics summary, HIS/EMR summary, A4 PDFs, and CSV/XLSX dataset exports', async () => {
    const searchRes = await api()
      .get('/api/v1/assessments/search?scaleCode=gds15&status=signed')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .expect(200);
    expect((searchRes.body as Envelope<{ total: number }>).data.total).toBeGreaterThanOrEqual(1);

    const summaryRes = await api()
      .get('/api/v1/analytics/summary')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .expect(200);
    const summaryData = (
      summaryRes.body as Envelope<{ totalPatients: number; signedAssessments: number }>
    ).data;
    expect(summaryData.totalPatients).toBeGreaterThanOrEqual(1);
    expect(summaryData.signedAssessments).toBeGreaterThanOrEqual(2);

    const emrRes = await api()
      .get(`/api/v1/visits/${visitId}/emr-summary`)
      .set('Authorization', `Bearer ${raterToken}`)
      .expect(200);
    expect((emrRes.body as Envelope<{ plainText: string }>).data.plainText).toContain(
      'MRN-SAME-001',
    );

    const pdfRes = await api()
      .get(`/api/v1/visits/${visitId}/reports/pdf?type=clinical`)
      .set('Authorization', `Bearer ${raterToken}`)
      .buffer(true)
      .expect(200);
    expect((pdfRes.body as Buffer).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const familyPdfRes = await api()
      .get(`/api/v1/visits/${visitId}/reports/pdf?type=family_memo`)
      .set('Authorization', `Bearer ${raterToken}`)
      .buffer(true)
      .expect(200);
    expect((familyPdfRes.body as Buffer).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const csvRes = await api()
      .post('/api/v1/exports/dataset')
      .set('Authorization', `Bearer ${researcherToken}`)
      .send({ format: 'spss_csv', deidentified: false })
      .expect(200);
    // Researcher export is forced deidentified: local_mrn must NEVER appear
    expect(csvRes.text).not.toContain('local_mrn');
    expect(csvRes.text).toContain('research_code');
  });

  it('9. executes multi-hospital encrypted exchange (AES-256-GCM + RSA-OAEP + Ed25519), blocks tampering & replay, and verifies intact audit hash chain', async () => {
    // Register a multi-center recipient hospital holding this server's RSA public key for round-trip verification
    await api()
      .post('/api/v1/admin/hospitals')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'CENTER-01',
        name: '国家多中心AD科研汇总中心',
        rsaPublicKey: serverConfig.crypto.exchangeRsaPublicKeyPem,
      })
      .expect(201);

    const reauthRes = await api()
      .post('/api/v1/auth/verify-password')
      .set('Authorization', `Bearer ${researcherToken}`)
      .send({ password: 'Research#2026!', purpose: 'export_exchange' })
      .expect(200);
    const reauthToken = (reauthRes.body as Envelope<{ reauthToken: string }>).data.reauthToken;

    const exportRes = await api()
      .post('/api/v1/exchange/export-package')
      .set('Authorization', `Bearer ${researcherToken}`)
      .send({
        projectCode: 'AD-MULTICENTER-2026',
        recipientHospitalCode: 'CENTER-01',
        reauthToken,
      })
      .expect(200);
    const envelope = (
      exportRes.body as Envelope<{
        packageId: string;
        ciphertextBase64: string;
        signatureBase64: string;
        manifest: { recordCounts: { patients: number; assessments: number } };
      }>
    ).data;
    expect(envelope.manifest.recordCounts.patients).toBeGreaterThanOrEqual(1);
    expect(envelope.manifest.recordCounts.assessments).toBeGreaterThanOrEqual(6);

    // Tampered ciphertext MUST be rejected BEFORE RSA decrypt with 403 SIGNATURE_INVALID
    const tampered = {
      ...envelope,
      ciphertextBase64:
        envelope.ciphertextBase64.slice(0, -4) +
        (envelope.ciphertextBase64.endsWith('AAAA') ? 'BBBB' : 'AAAA'),
    };
    const tamperRes = await api()
      .post('/api/v1/exchange/import-package')
      .set('Authorization', `Bearer ${researcherToken}`)
      .send({ envelope: tampered })
      .expect(403);
    expect((tamperRes.body as { code: string }).code).toBe('SIGNATURE_INVALID');

    // Valid import succeeds idempotently
    const importRes = await api()
      .post('/api/v1/exchange/import-package')
      .set('Authorization', `Bearer ${researcherToken}`)
      .send({ envelope })
      .expect(200);
    expect(
      (importRes.body as Envelope<{ importedPatients: number }>).data.importedPatients,
    ).toBeGreaterThanOrEqual(1);

    // Replaying same packageId MUST be rejected with 409 PACKAGE_REPLAY_DETECTED
    const replayRes = await api()
      .post('/api/v1/exchange/import-package')
      .set('Authorization', `Bearer ${researcherToken}`)
      .send({ envelope })
      .expect(409);
    expect((replayRes.body as { code: string }).code).toBe('PACKAGE_REPLAY_DETECTED');

    // Final audit hash-chain integrity check across ALL actions performed in this test suite!
    const auditRes = await api()
      .get('/api/v1/audit-logs?page=1&pageSize=50')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .expect(200);
    const auditData = (
      auditRes.body as Envelope<{
        items: Array<{ actionType: string }>;
        total: number;
        hashChainValid: boolean;
      }>
    ).data;
    expect(auditData.total).toBeGreaterThanOrEqual(10);
    expect(auditData.hashChainValid).toBe(true);
    expect(auditData.items.some((a) => a.actionType === 'patient_pii.view')).toBe(true);
    expect(auditData.items.some((a) => a.actionType === 'assessment.sign')).toBe(true);
    expect(auditData.items.some((a) => a.actionType === 'sync.conflict_resolve')).toBe(true);
    expect(auditData.items.some((a) => a.actionType === 'exchange.export')).toBe(true);
  });
});
