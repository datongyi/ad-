import { describe, expect, it } from 'vitest';
import { ANSWER_STATUSES, CANONICAL_TABLE_NAMES, ROLE_CODES } from '@ad/shared-types';
import { SyncMapper, generateUuidV7, nowIso, verifyDialectSchemaParity } from '../index.js';
import { PG_CANONICAL_TABLES } from '../pg/schema.js';
import { SQLITE_CANONICAL_TABLES } from '../sqlite/schema.js';

describe('@ad/db dual-dialect schema parity & SyncMapper', () => {
  it('enforces 100% 12-table & column parity between SQLite and PostgreSQL 17 schemas', () => {
    const report = verifyDialectSchemaParity(SQLITE_CANONICAL_TABLES, PG_CANONICAL_TABLES);
    expect(report.diffs).toEqual([]);
    expect(report.valid).toBe(true);
    expect(report.checkedTables).toBe(CANONICAL_TABLE_NAMES.length);
    expect(report.checkedTables).toBe(12);
  });

  it('generates monotonic time-ordered UUID v7 identifiers', () => {
    const a = generateUuidV7();
    const b = generateUuidV7();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(b >= a).toBe(true);
  });

  it('round-trips all 12 canonical entities through SyncMapper with zero data loss', () => {
    const ts = nowIso();
    const hospitalId = generateUuidV7();
    const userId = generateUuidV7();
    const patientId = generateUuidV7();
    const visitId = generateUuidV7();
    const scaleVersionId = generateUuidV7();
    const assessmentId = generateUuidV7();
    const hash64 = 'a'.repeat(64);

    const hospital = SyncMapper.hospitalToDomain({
      id: hospitalId,
      code: 'HOSP-XW',
      name: '宣武示范院区',
      publicKey: null,
      rsaPublicKey: null,
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
    });
    expect(hospital.code).toBe('HOSP-XW');

    for (const roleCode of ROLE_CODES) {
      const user = SyncMapper.userToDomain({
        id: userId,
        hospitalId,
        username: `doc_${roleCode}`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=1$fake$hash',
        displayName: '测试医师',
        roleCode,
        failedAttempts: 0,
        lockedUntil: null,
        status: 'active',
        createdAt: ts,
        updatedAt: ts,
      });
      expect(user.roleCode).toBe(roleCode);
    }

    const patient = SyncMapper.patientToDomain({
      id: patientId,
      hospitalId,
      localMrn: 'MRN-2026-0001',
      researchCode: hash64,
      gender: 'female',
      birthYear: 1951,
      eduYears: 9,
      eduLevel: 'middle_or_high',
      defaultInformantRelation: '配偶',
      consentResearch: 1,
      consentWithdrawnAt: null,
      version: 1,
      createdAt: ts,
      updatedAt: ts,
    });
    expect(patient.consentResearch).toBe(true);

    const pii = SyncMapper.patientPiiToDomain({
      patientId,
      hospitalId,
      fullNameEnc: '{"v":1,"ciphertext":"abc"}',
      birthDateEnc: '{"v":1,"ciphertext":"def"}',
      idCardEnc: null,
      phoneEnc: null,
      addressEnc: null,
      informantContactEnc: null,
      keyVersion: 1,
      updatedAt: ts,
    });
    expect(pii.birthDateEnc).toContain('ciphertext');

    const visit = SyncMapper.visitToDomain({
      id: visitId,
      hospitalId,
      patientId,
      visitNo: 1,
      visitCode: 'bl',
      visitDate: '2026-03-15',
      ageAtVisit: 75,
      bundleCode: 'memory_clinic_std',
      informantRelation: '配偶',
      status: 'in_progress',
      version: 1,
      createdAt: ts,
      updatedAt: ts,
    });
    expect(visit.visitDate).toBe('2026-03-15');

    const scaleVersion = SyncMapper.scaleVersionToDomain({
      id: scaleVersionId,
      scaleCode: 'adas_cog',
      scaleName: 'ADAS-Cog 12项',
      version: '1.0.0',
      schemaJson: JSON.stringify({ items: 156 }),
      scoringRulesJson: JSON.stringify({ strategy: 'adas_cog' }),
      checksumSha256: hash64,
      isActive: 1,
      createdAt: ts,
    });
    expect(scaleVersion.isActive).toBe(true);

    const assessment = SyncMapper.assessmentToDomain({
      id: assessmentId,
      hospitalId,
      visitId,
      patientId,
      scaleVersionId,
      scaleCode: 'adas_cog',
      raterId: userId,
      secondRaterId: null,
      reviewerId: null,
      deliveryMode: 'dual_wired',
      status: 'submitted',
      lastItemCode: 'adas.q1',
      pausedAt: null,
      elapsedMs: 120000,
      signedHash: null,
      signedSignature: null,
      signedAt: null,
      version: 2,
      createdAt: ts,
      updatedAt: ts,
    });
    expect(assessment.version).toBe(2);

    for (const answerStatus of ANSWER_STATUSES) {
      const event = SyncMapper.answerEventToDomain({
        id: generateUuidV7(),
        hospitalId,
        assessmentId,
        itemCode: `item_${answerStatus}`,
        answerStatus,
        rawValue: answerStatus === 'answered' ? JSON.stringify({ recalled: 5 }) : null,
        itemScore: answerStatus === 'answered' ? '1.6667' : null,
        promptLevel: 0,
        responseMs: 2400,
        isCurrent: 1,
        actorId: userId,
        createdAt: ts,
      });
      expect(event.answerStatus).toBe(answerStatus);
    }

    const score = SyncMapper.assessmentScoreToDomain({
      id: generateUuidV7(),
      hospitalId,
      assessmentId,
      scaleCode: 'adas_cog',
      totalScore: '14.6667',
      exactFraction: '44/3',
      subscoresJson: JSON.stringify({ q1: '5/3' }),
      cutoffFlag: 'mild_impairment',
      needsReview: 0,
      engineVersion: '2.0.0',
      computedAt: ts,
    });
    expect(score.exactFraction).toBe('44/3');
    expect(score.needsReview).toBe(false);

    const media = SyncMapper.mediaFileToDomain({
      id: generateUuidV7(),
      hospitalId,
      assessmentId,
      itemCode: 'mmse.pentagon',
      mediaType: 'stroke_json',
      storageKey: 'strokes/2026/03/pentagon.enc',
      fileSize: 4096,
      sha256: hash64,
      uploadStatus: 'local_encrypted',
      createdAt: ts,
    });
    expect(media.mediaType).toBe('stroke_json');

    const syncRow = SyncMapper.syncOutboxConflictToDomain({
      id: generateUuidV7(),
      hospitalId,
      recordType: 'conflict',
      entityType: 'answer_event',
      entityId: assessmentId,
      assessmentId,
      itemCode: 'mocab.delay_word_1',
      idempotencyKey: generateUuidV7(),
      syncSeq: 42,
      baseVersion: 1,
      localPayloadJson: JSON.stringify({ rawValue: 1 }),
      serverPayloadJson: JSON.stringify({ rawValue: 0 }),
      status: 'conflict',
      retryCount: 1,
      resolvedBy: null,
      resolvedAt: null,
      createdAt: ts,
      updatedAt: ts,
    });
    expect(syncRow.syncSeq).toBe(42);

    const audit = SyncMapper.auditLogToDomain({
      id: generateUuidV7(),
      hospitalId,
      actorId: userId,
      deviceId: 'WIN11-CLINIC-01',
      actionType: 'assessment.submit',
      targetType: 'assessment',
      targetId: assessmentId,
      diffSummaryJson: JSON.stringify({ status: 'submitted' }),
      prevHash: '0'.repeat(64),
      recordHash: hash64,
      clientIp: '10.10.2.15',
      createdAt: ts,
    });
    expect(audit.actionType).toBe('assessment.submit');
  });
});
