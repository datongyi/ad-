import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  GENESIS_AUDIT_HASH,
  computeAuditRecordHash,
  dekToSqlCipherHexKey,
  encryptPatientPii,
  generateRandomKey256,
  generateResearchCode,
  generateSqlCipherDek,
  sha256Hex,
} from '@ad/crypto';
import { SyncMapper, generateUuidV7, nowIso } from '../index.js';
import {
  SqlcipherAuthError,
  answerEvents,
  assessmentScores,
  assessments,
  auditLogs,
  hospitals,
  mediaFiles,
  openEncryptedSqlite,
  patientPii,
  patients,
  scaleVersions,
  syncOutboxConflicts,
  users,
  visits,
} from '../sqlite/index.js';

const tempDirs: string[] = [];

function createTempDbPath(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ad-sqlcipher-test-'));
  tempDirs.push(dir);
  return path.join(dir, name);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('@ad/db/sqlite SQLCipher 4 encryption & 12-table integrity', () => {
  it('encrypts disk file with zero plaintext leak, rejects wrong key, enforces constraints & rekey', () => {
    const dbPath = createTempDbPath('clinic-offline.db');
    const dek = generateSqlCipherDek();
    const keyHex = dekToSqlCipherHexKey(dek);
    const wrongKeyHex = dekToSqlCipherHexKey(generateSqlCipherDek());
    const ts = nowIso();

    const handle = openEncryptedSqlite({
      filePath: dbPath,
      encryptionKeyHex: keyHex,
    });
    expect(handle.appliedMigrations).toContain('0000_initial_12_tables');

    const hospitalId = generateUuidV7();
    const userId = generateUuidV7();
    const patientId = generateUuidV7();
    const visitId = generateUuidV7();
    const scaleVersionId = generateUuidV7();
    const assessmentId = generateUuidV7();
    const secretSentinel = 'TOP_SECRET_PATIENT_MRN_99887766';
    const piiKeyRing = { 1: generateRandomKey256() };
    const projectSalt = generateRandomKey256().toString('hex');

    handle.db
      .insert(hospitals)
      .values({
        id: hospitalId,
        code: 'HOSP-LOCAL',
        name: '神经内科离线演示诊室',
        publicKey: null,
        rsaPublicKey: null,
        status: 'active',
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    handle.db
      .insert(users)
      .values({
        id: userId,
        hospitalId,
        username: 'rater_local',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=1$local$hash',
        displayName: '王医生',
        roleCode: 'rater',
        failedAttempts: 0,
        lockedUntil: null,
        status: 'active',
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    const researchCode = generateResearchCode({
      projectSalt,
      hospitalId,
      localMrn: secretSentinel,
    });
    handle.db
      .insert(patients)
      .values({
        id: patientId,
        hospitalId,
        localMrn: secretSentinel,
        researchCode,
        gender: 'male',
        birthYear: 1948,
        eduYears: 6,
        eduLevel: 'illiterate_or_primary',
        defaultInformantRelation: '女儿',
        consentResearch: true,
        consentWithdrawnAt: null,
        version: 1,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    const encryptedPii = encryptPatientPii(
      {
        fullName: '张建国',
        birthDate: '1948-06-12',
        phone: '13800138000',
      },
      { hospitalId, patientId, keyRing: piiKeyRing, activeKeyVersion: 1 },
    );

    handle.db
      .insert(patientPii)
      .values({
        patientId,
        hospitalId,
        fullNameEnc: encryptedPii.fullNameEnc,
        birthDateEnc: encryptedPii.birthDateEnc,
        idCardEnc: encryptedPii.idCardEnc,
        phoneEnc: encryptedPii.phoneEnc,
        addressEnc: encryptedPii.addressEnc,
        informantContactEnc: encryptedPii.informantContactEnc,
        keyVersion: encryptedPii.keyVersion,
        updatedAt: ts,
      })
      .run();

    handle.db
      .insert(visits)
      .values({
        id: visitId,
        hospitalId,
        patientId,
        visitNo: 1,
        visitCode: 'bl',
        visitDate: '2026-04-01',
        ageAtVisit: 77.8,
        bundleCode: 'screening_basic',
        informantRelation: '女儿',
        status: 'in_progress',
        version: 1,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    handle.db
      .insert(scaleVersions)
      .values({
        id: scaleVersionId,
        scaleCode: 'mocab',
        scaleName: 'MoCA-B 基础版',
        version: '1.0.0',
        schemaJson: { items: 33 },
        scoringRulesJson: { strategy: 'mocab_huashan' },
        checksumSha256: sha256Hex('mocab-v1'),
        isActive: true,
        createdAt: ts,
      })
      .run();

    handle.db
      .insert(assessments)
      .values({
        id: assessmentId,
        hospitalId,
        visitId,
        patientId,
        scaleVersionId,
        scaleCode: 'mocab',
        raterId: userId,
        secondRaterId: null,
        reviewerId: null,
        deliveryMode: 'dual_wired',
        status: 'in_progress',
        lastItemCode: 'mocab.exec_trail',
        pausedAt: null,
        elapsedMs: 45000,
        signedHash: null,
        signedSignature: null,
        signedAt: null,
        version: 1,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    // 插入历史修订（is_current=false）+ 当前有效答案（is_current=true）
    handle.db
      .insert(answerEvents)
      .values([
        {
          id: generateUuidV7(),
          hospitalId,
          assessmentId,
          itemCode: 'mocab.exec_trail',
          answerStatus: 'interrupted',
          rawValue: null,
          itemScore: null,
          promptLevel: null,
          responseMs: 12000,
          isCurrent: false,
          actorId: userId,
          createdAt: ts,
        },
        {
          id: generateUuidV7(),
          hospitalId,
          assessmentId,
          itemCode: 'mocab.exec_trail',
          answerStatus: 'answered',
          rawValue: 1,
          itemScore: '1',
          promptLevel: 0,
          responseMs: 18500,
          isCurrent: true,
          actorId: userId,
          createdAt: ts,
        },
      ])
      .run();

    // 校验部分唯一索引 uq_answer_current：禁止同一题出现两条 is_current=true
    expect(() => {
      handle.db
        .insert(answerEvents)
        .values({
          id: generateUuidV7(),
          hospitalId,
          assessmentId,
          itemCode: 'mocab.exec_trail',
          answerStatus: 'answered',
          rawValue: 0,
          itemScore: '0',
          promptLevel: 0,
          responseMs: 5000,
          isCurrent: true,
          actorId: userId,
          createdAt: ts,
        })
        .run();
    }).toThrow();

    handle.db
      .insert(assessmentScores)
      .values({
        id: generateUuidV7(),
        hospitalId,
        assessmentId,
        scaleCode: 'mocab',
        totalScore: '21',
        exactFraction: null,
        subscoresJson: { executive: 1 },
        cutoffFlag: 'normal_primary',
        needsReview: false,
        engineVersion: '2.0.0',
        computedAt: ts,
      })
      .run();

    handle.db
      .insert(mediaFiles)
      .values({
        id: generateUuidV7(),
        hospitalId,
        assessmentId,
        itemCode: 'mocab.exec_trail',
        mediaType: 'stroke_json',
        storageKey: 'local/stroke_01.admf',
        fileSize: 2048,
        sha256: sha256Hex('stroke-bytes'),
        uploadStatus: 'local_encrypted',
        createdAt: ts,
      })
      .run();

    handle.db
      .insert(syncOutboxConflicts)
      .values({
        id: generateUuidV7(),
        hospitalId,
        recordType: 'outbox',
        entityType: 'assessment',
        entityId: assessmentId,
        assessmentId,
        itemCode: null,
        idempotencyKey: generateUuidV7(),
        syncSeq: null,
        baseVersion: 1,
        localPayloadJson: { status: 'in_progress' },
        serverPayloadJson: null,
        status: 'pending',
        retryCount: 0,
        resolvedBy: null,
        resolvedAt: null,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    const auditId = generateUuidV7();
    const recordHash = computeAuditRecordHash({
      prevHash: GENESIS_AUDIT_HASH,
      hospitalId,
      actorId: userId,
      actionType: 'patient.create',
      targetType: 'patient',
      targetId: patientId,
      diffSummaryJson: { localMrn: 'redacted' },
      createdAt: ts,
    });
    handle.db
      .insert(auditLogs)
      .values({
        id: auditId,
        hospitalId,
        actorId: userId,
        deviceId: 'WIN11-TEST-01',
        actionType: 'patient.create',
        targetType: 'patient',
        targetId: patientId,
        diffSummaryJson: { localMrn: 'redacted' },
        prevHash: GENESIS_AUDIT_HASH,
        recordHash,
        clientIp: '127.0.0.1',
        createdAt: ts,
      })
      .run();

    // 校验 audit_logs 不可篡改触发器
    expect(() => {
      handle.db
        .update(auditLogs)
        .set({ deviceId: 'TAMPERED' })
        .where(eq(auditLogs.id, auditId))
        .run();
    }).toThrow(/append-only/);
    expect(() => {
      handle.db.delete(auditLogs).where(eq(auditLogs.id, auditId)).run();
    }).toThrow(/append-only/);

    handle.close();

    // 1. 验证磁盘文件零明文泄露
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    const diskBytes = fs.readFileSync(dbPath);
    expect(diskBytes.length).toBeGreaterThan(0);
    expect(diskBytes.includes(Buffer.from(secretSentinel))).toBe(false);
    expect(diskBytes.includes(Buffer.from('神经内科离线演示诊室'))).toBe(false);
    expect(diskBytes.includes(Buffer.from('SQLite format 3'))).toBe(false);

    // 2. 验证错误密钥强制拒开
    expect(() =>
      openEncryptedSqlite({
        filePath: dbPath,
        encryptionKeyHex: wrongKeyHex,
      }),
    ).toThrow(SqlcipherAuthError);

    // 3. 验证正确密钥重开、读回全部记录并执行安全 rekey
    const reopened = openEncryptedSqlite({
      filePath: dbPath,
      encryptionKeyHex: keyHex,
    });
    expect(reopened.appliedMigrations).toEqual([]);
    const rows = reopened.db.select().from(patients).all();
    expect(rows).toHaveLength(1);
    const domainPatient = SyncMapper.patientToDomain(rows[0] as unknown as Record<string, unknown>);
    expect(domainPatient.localMrn).toBe(secretSentinel);

    const rotatedKeyHex = dekToSqlCipherHexKey(generateSqlCipherDek());
    reopened.rekey(rotatedKeyHex);
    reopened.close();

    // 旧密钥应失效，新密钥应正常读取
    expect(() =>
      openEncryptedSqlite({
        filePath: dbPath,
        encryptionKeyHex: keyHex,
      }),
    ).toThrow(SqlcipherAuthError);

    const afterRotate = openEncryptedSqlite({
      filePath: dbPath,
      encryptionKeyHex: rotatedKeyHex,
    });
    expect(afterRotate.db.select().from(patients).all()).toHaveLength(1);
    afterRotate.close();
  });
});
