import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  GENESIS_AUDIT_HASH,
  computeAuditRecordHash,
  generateRandomKey256,
  generateResearchCode,
  sha256Hex,
} from '@ad/crypto';
import { SyncMapper, generateUuidV7, nowIso } from '../index.js';
import {
  allocateSyncSeq,
  answerEvents,
  assessmentScores,
  assessments,
  auditLogs,
  createPgliteClient,
  hospitals,
  patients,
  scaleVersions,
  syncOutboxConflicts,
  users,
  visits,
  withHospitalTx,
  withSystemBypassTx,
} from '../pg/index.js';

describe('@ad/db/pg PostgreSQL 17.5 (PGlite) migrations, RLS isolation & immutable audit', () => {
  it('enforces multi-hospital RLS via SET LOCAL, monotonic sync_seq, partial unique index & append-only audit_logs', async () => {
    const handle = await createPgliteClient();
    try {
      expect(handle.appliedMigrations).toEqual([
        '0000_initial_12_tables',
        '0001_rls_sync_seq_and_audit_guard',
      ]);

      const ts = nowIso();
      const hospA = generateUuidV7();
      const hospB = generateUuidV7();
      const userA = generateUuidV7();
      const userB = generateUuidV7();
      const patA = generateUuidV7();
      const patB = generateUuidV7();
      const visitA = generateUuidV7();
      const scaleVerId = generateUuidV7();
      const assessA = generateUuidV7();
      const salt = generateRandomKey256().toString('hex');

      // 1. 系统级事务初始化两家医院（同病案号 MRN-007 分别建档，验证不撞号）
      await withSystemBypassTx(handle.db, async (tx) => {
        await tx.insert(hospitals).values([
          {
            id: hospA,
            code: 'HOSP-A',
            name: 'A 院区记忆门诊',
            publicKey: null,
            rsaPublicKey: null,
            status: 'active',
            createdAt: ts,
            updatedAt: ts,
          },
          {
            id: hospB,
            code: 'HOSP-B',
            name: 'B 院区记忆门诊',
            publicKey: null,
            rsaPublicKey: null,
            status: 'active',
            createdAt: ts,
            updatedAt: ts,
          },
        ]);

        await tx.insert(users).values([
          {
            id: userA,
            hospitalId: hospA,
            username: 'doc_a',
            passwordHash: '$argon2id$v=19$m=65536,t=3,p=1$a$hash',
            displayName: 'A院医生',
            roleCode: 'rater',
            failedAttempts: 0,
            lockedUntil: null,
            status: 'active',
            createdAt: ts,
            updatedAt: ts,
          },
          {
            id: userB,
            hospitalId: hospB,
            username: 'doc_b',
            passwordHash: '$argon2id$v=19$m=65536,t=3,p=1$b$hash',
            displayName: 'B院医生',
            roleCode: 'rater',
            failedAttempts: 0,
            lockedUntil: null,
            status: 'active',
            createdAt: ts,
            updatedAt: ts,
          },
        ]);

        await tx.insert(scaleVersions).values({
          id: scaleVerId,
          scaleCode: 'cdr',
          scaleName: 'CDR 临床痴呆评定量表',
          version: '1.0.0',
          schemaJson: { items: 124 },
          scoringRulesJson: { strategy: 'cdr_global' },
          checksumSha256: sha256Hex('cdr-v1'),
          isActive: true,
          createdAt: ts,
        });

        await tx.insert(patients).values([
          {
            id: patA,
            hospitalId: hospA,
            localMrn: 'MRN-007',
            researchCode: generateResearchCode({
              projectSalt: salt,
              hospitalId: hospA,
              localMrn: 'MRN-007',
            }),
            gender: 'female',
            birthYear: 1950,
            eduYears: 12,
            eduLevel: 'middle_or_high',
            defaultInformantRelation: '配偶',
            consentResearch: true,
            consentWithdrawnAt: null,
            version: 1,
            createdAt: ts,
            updatedAt: ts,
          },
          {
            id: patB,
            hospitalId: hospB,
            localMrn: 'MRN-007',
            researchCode: generateResearchCode({
              projectSalt: salt,
              hospitalId: hospB,
              localMrn: 'MRN-007',
            }),
            gender: 'male',
            birthYear: 1945,
            eduYears: 16,
            eduLevel: 'college_plus',
            defaultInformantRelation: '子女',
            consentResearch: true,
            consentWithdrawnAt: null,
            version: 1,
            createdAt: ts,
            updatedAt: ts,
          },
        ]);
      });

      // 2. 验证 RLS 租户物理隔离（不带 WHERE hospital_id，仅靠 SET LOCAL 隔离）
      const rowsSeenByA = await withHospitalTx(handle.db, hospA, async (tx) => {
        return tx.select().from(patients);
      });
      expect(rowsSeenByA).toHaveLength(1);
      expect(rowsSeenByA[0]?.id).toBe(patA);
      expect(rowsSeenByA[0]?.hospitalId).toBe(hospA);

      const rowsSeenByB = await withHospitalTx(handle.db, hospB, async (tx) => {
        return tx.select().from(patients);
      });
      expect(rowsSeenByB).toHaveLength(1);
      expect(rowsSeenByB[0]?.id).toBe(patB);
      expect(rowsSeenByB[0]?.hospitalId).toBe(hospB);

      // 3. 验证 RLS 拦截跨院越权写入（A 院事务企图插入 B 院患者）
      await expect(
        withHospitalTx(handle.db, hospA, async (tx) => {
          await tx.insert(patients).values({
            id: generateUuidV7(),
            hospitalId: hospB,
            localMrn: 'MRN-INTRUDE',
            researchCode: generateResearchCode({
              projectSalt: salt,
              hospitalId: hospB,
              localMrn: 'MRN-INTRUDE',
            }),
            gender: 'unknown',
            birthYear: 1955,
            eduYears: 9,
            eduLevel: 'middle_or_high',
            defaultInformantRelation: null,
            consentResearch: true,
            consentWithdrawnAt: null,
            version: 1,
            createdAt: ts,
            updatedAt: ts,
          });
        }),
      ).rejects.toThrow();

      // 4. 在 A 院上下文中验证访视、评估、部分唯一索引、sync_seq 与只增审计锁
      const seqPair = await withHospitalTx(handle.db, hospA, async (tx) => {
        await tx.insert(visits).values({
          id: visitA,
          hospitalId: hospA,
          patientId: patA,
          visitNo: 1,
          visitCode: 'bl',
          visitDate: '2026-04-02',
          ageAtVisit: 76,
          bundleCode: 'memory_clinic_std',
          informantRelation: '配偶',
          status: 'in_progress',
          version: 1,
          createdAt: ts,
          updatedAt: ts,
        });

        await tx.insert(assessments).values({
          id: assessA,
          hospitalId: hospA,
          visitId: visitA,
          patientId: patA,
          scaleVersionId: scaleVerId,
          scaleCode: 'cdr',
          raterId: userA,
          secondRaterId: null,
          reviewerId: null,
          deliveryMode: 'clinician_direct',
          status: 'submitted',
          lastItemCode: 'cdr.memory',
          pausedAt: null,
          elapsedMs: 90000,
          signedHash: null,
          signedSignature: null,
          signedAt: null,
          version: 1,
          createdAt: ts,
          updatedAt: ts,
        });

        await tx.insert(answerEvents).values([
          {
            id: generateUuidV7(),
            hospitalId: hospA,
            assessmentId: assessA,
            itemCode: 'cdr.memory',
            answerStatus: 'not_asked',
            rawValue: null,
            itemScore: null,
            promptLevel: null,
            responseMs: null,
            isCurrent: false,
            actorId: userA,
            createdAt: ts,
          },
          {
            id: generateUuidV7(),
            hospitalId: hospA,
            assessmentId: assessA,
            itemCode: 'cdr.memory',
            answerStatus: 'answered',
            rawValue: 0,
            itemScore: '0',
            promptLevel: 0,
            responseMs: 3200,
            isCurrent: true,
            actorId: userA,
            createdAt: ts,
          },
        ]);

        await tx.insert(assessmentScores).values({
          id: generateUuidV7(),
          hospitalId: hospA,
          assessmentId: assessA,
          scaleCode: 'cdr',
          totalScore: '2',
          exactFraction: null,
          subscoresJson: { memory: 0, orientation: 0, judgment: 0, community: 0, home: 1, care: 1 },
          cutoffFlag: 'cdr_conflict_amb01',
          needsReview: true,
          engineVersion: '2.0.0',
          computedAt: ts,
        });

        const seq1 = await allocateSyncSeq(tx);
        const seq2 = await allocateSyncSeq(tx);

        await tx.insert(syncOutboxConflicts).values({
          id: generateUuidV7(),
          hospitalId: hospA,
          recordType: 'outbox',
          entityType: 'assessment',
          entityId: assessA,
          assessmentId: assessA,
          itemCode: null,
          idempotencyKey: generateUuidV7(),
          syncSeq: seq2,
          baseVersion: 1,
          localPayloadJson: { status: 'submitted' },
          serverPayloadJson: { status: 'submitted' },
          status: 'synced',
          retryCount: 0,
          resolvedBy: null,
          resolvedAt: null,
          createdAt: ts,
          updatedAt: ts,
        });

        const auditHash = computeAuditRecordHash({
          prevHash: GENESIS_AUDIT_HASH,
          hospitalId: hospA,
          actorId: userA,
          actionType: 'assessment.submit',
          targetType: 'assessment',
          targetId: assessA,
          diffSummaryJson: { needsReview: true },
          createdAt: ts,
        });
        await tx.insert(auditLogs).values({
          id: generateUuidV7(),
          hospitalId: hospA,
          actorId: userA,
          deviceId: 'WIN11-HOSP-A',
          actionType: 'assessment.submit',
          targetType: 'assessment',
          targetId: assessA,
          diffSummaryJson: { needsReview: true },
          prevHash: GENESIS_AUDIT_HASH,
          recordHash: auditHash,
          clientIp: '10.1.0.10',
          createdAt: ts,
        });

        return { seq1, seq2 };
      });

      expect(seqPair.seq2).toBeGreaterThan(seqPair.seq1);

      // 验证重复 is_current=true 在 PG 17 被 uq_answer_current 拒绝
      await expect(
        withHospitalTx(handle.db, hospA, async (tx) => {
          await tx.insert(answerEvents).values({
            id: generateUuidV7(),
            hospitalId: hospA,
            assessmentId: assessA,
            itemCode: 'cdr.memory',
            answerStatus: 'answered',
            rawValue: 1,
            itemScore: '1',
            promptLevel: 0,
            responseMs: 1000,
            isCurrent: true,
            actorId: userA,
            createdAt: ts,
          });
        }),
      ).rejects.toThrow();

      // 验证 audit_logs 不可 UPDATE / DELETE（权限收回 + 触发器双锁）
      const logs = await withHospitalTx(handle.db, hospA, async (tx) =>
        tx.select().from(auditLogs),
      );
      expect(logs).toHaveLength(1);
      const mappedAudit = SyncMapper.auditLogToDomain(
        logs[0] as unknown as Record<string, unknown>,
      );
      expect(mappedAudit.actionType).toBe('assessment.submit');

      await expect(
        withHospitalTx(handle.db, hospA, async (tx) => {
          await tx
            .update(auditLogs)
            .set({ deviceId: 'TAMPER' })
            .where(eq(auditLogs.id, mappedAudit.id));
        }),
      ).rejects.toThrow();

      await expect(
        withHospitalTx(handle.db, hospA, async (tx) => {
          await tx.delete(auditLogs).where(eq(auditLogs.id, mappedAudit.id));
        }),
      ).rejects.toThrow();
    } finally {
      await handle.close();
    }
  });
});
