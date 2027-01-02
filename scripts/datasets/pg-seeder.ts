import {
  GENESIS_AUDIT_HASH,
  computeAuditRecordHash,
  encryptPatientPii,
  generateResearchCode,
  hashPassword,
  sha256Hex,
} from '@ad/crypto';
import { desc, eq, generateUuidV7, nowIso } from '@ad/db';
import {
  allocateSyncSeq,
  answerEvents as pgAnswerEvents,
  assessmentScores as pgAssessmentScores,
  assessments as pgAssessments,
  auditLogs as pgAuditLogs,
  hospitals as pgHospitals,
  patientPii as pgPatientPii,
  patients as pgPatients,
  scaleVersions as pgScaleVersions,
  syncOutboxConflicts as pgSyncOutboxConflicts,
  users as pgUsers,
  visits as pgVisits,
  withSystemBypassTx,
  type AnyPgDrizzleDb,
} from '@ad/db/pg';
import {
  answerEvents as sqliteAnswerEvents,
  assessmentScores as sqliteAssessmentScores,
  assessments as sqliteAssessments,
  auditLogs as sqliteAuditLogs,
  hospitals as sqliteHospitals,
  patientPii as sqlitePatientPii,
  patients as sqlitePatients,
  scaleVersions as sqliteScaleVersions,
  syncOutboxConflicts as sqliteSyncOutboxConflicts,
  users as sqliteUsers,
  visits as sqliteVisits,
  type SqliteDatabaseHandle,
} from '@ad/db/sqlite';
import { getAllScaleVersionSeeds } from '@ad/scale-engine';
import { ROLE_CODES, ROLE_LABELS, type RoleCode } from '@ad/shared-types';
import {
  DEMO_HOSPITALS,
  generateDemoCohortDataset,
  generateGolden60Dataset,
  type GeneratedCohortBundle,
} from './synthetic-generator.js';

export const DEFAULT_DEV_PII_KEY = Buffer.from(
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  'hex',
);
export const DEFAULT_DEV_PROJECT_SALT = 'zhiheng-dev-pseudonym-salt-2026';

interface DemoAccountSeed {
  username: string;
  password: string;
  displayName: string;
  roleCode: RoleCode;
}

const PRIMARY_HOSPITAL_ACCOUNTS: readonly DemoAccountSeed[] = [
  { username: 'rater01', password: 'Clinician#2026!', displayName: '张评估员', roleCode: 'rater' },
  { username: 'rater02', password: 'Clinician#2026!', displayName: '陈盲评员', roleCode: 'rater' },
  {
    username: 'reviewer01',
    password: 'Reviewer#2026!',
    displayName: '李复核医师',
    roleCode: 'reviewer',
  },
  {
    username: 'depthead01',
    password: 'DeptHead#2026!',
    displayName: '王科主任',
    roleCode: 'dept_head',
  },
  {
    username: 'researcher01',
    password: 'Research#2026!',
    displayName: '赵研究员',
    roleCode: 'researcher',
  },
  {
    username: 'admin01',
    password: 'SysAdmin#2026!',
    displayName: '周系统管理员',
    roleCode: 'admin',
  },
];

export interface SeedCohortOptions {
  /** 演示队列虚拟患者数（默认 1,000） */
  patientCount?: number;
  /** 是否同时写入 60 例全 26 表黄金回归样例（默认 true） */
  includeGolden?: boolean;
  /** 固定随机种子（默认 20260402） */
  seed?: number;
  /** 字段级 PII AES-256-GCM 加密主密钥（默认与 apps/server local_dev 保持一致） */
  piiMasterKey?: Buffer;
  piiKeyVersion?: number;
  /** 项目不可逆研究假名盐值（默认与 apps/server local_dev 保持一致） */
  projectSalt?: string;
  /**
   * 批量写入 answer_events 策略：
   * - 'all': 全部评估的逐题作答完整落盘
   * - 'showcase': 黄金 60 例 + 前 60 名演示患者完整落盘全部明细，其余患者保留关键代表题（大幅提速 PGlite WASM 灌库）
   */
  answerEventMode?: 'all' | 'showcase';
  /** 多行批量 INSERT 每批行数（默认 300） */
  chunkSize?: number;
}

export interface CohortSeedReport {
  target: 'pg' | 'sqlite';
  durationMs: number;
  hospitalsSeeded: number;
  scalesSeeded: number;
  patientsInserted: number;
  visitsInserted: number;
  assessmentsInserted: number;
  answerEventsInserted: number;
  conflictsInserted: number;
  cdrAmb01Inserted: number;
  goldenStats: GeneratedCohortBundle['stats'] | null;
  demoStats: GeneratedCohortBundle['stats'];
}

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function buildAccountPasswordHashes(): Promise<Map<string, string>> {
  const distinctPasswords = new Set<string>(['ClinicDemo#2026']);
  for (const acc of PRIMARY_HOSPITAL_ACCOUNTS) {
    distinctPasswords.add(acc.password);
  }
  const map = new Map<string, string>();
  for (const pwd of distinctPasswords) {
    map.set(pwd, await hashPassword(pwd));
  }
  return map;
}

/**
 * 快速批量将 1,000 例脱敏纵向演示库（及可选 60 例全 26 表黄金回归集）灌入本机 PGlite 17.5 或生产 PostgreSQL 17
 * - 全部评估分值 100% 经 @ad/scale-engine 正向计算，0 非法分
 * - 幂等安全（onConflictDoNothing），可直接复用已初始化的 apps/server 数据库
 */
export async function seedDemoCohortToPg(
  db: AnyPgDrizzleDb,
  options: SeedCohortOptions = {},
): Promise<CohortSeedReport> {
  const startedAt = Date.now();
  const patientCount = options.patientCount ?? 1000;
  const includeGolden = options.includeGolden ?? true;
  const piiKey = options.piiMasterKey ?? DEFAULT_DEV_PII_KEY;
  const piiKeyVersion = options.piiKeyVersion ?? 1;
  const piiKeyRing = { [piiKeyVersion]: piiKey };
  const projectSalt = options.projectSalt ?? DEFAULT_DEV_PROJECT_SALT;
  const answerEventMode = options.answerEventMode ?? 'all';
  const chunkSize = options.chunkSize ?? 300;

  const goldenBundle = includeGolden ? generateGolden60Dataset() : null;
  const demoBundle = generateDemoCohortDataset({ patientCount, seed: options.seed });
  const bundles: GeneratedCohortBundle[] = goldenBundle ? [goldenBundle, demoBundle] : [demoBundle];

  const passwordHashes = await buildAccountPasswordHashes();
  const scaleSeeds = getAllScaleVersionSeeds();
  const ts = nowIso();

  let patientsInserted = 0;
  let visitsInserted = 0;
  let assessmentsInserted = 0;
  let answerEventsInserted = 0;
  let conflictsInserted = 0;
  let cdrAmb01Inserted = 0;

  await withSystemBypassTx(db, async (tx) => {
    // 1. 幂等灌入 3 家示范模拟医院（保留 HOSP-001 既有主键避免冲突）
    const hospitalIdByCode = new Map<string, string>();
    for (const hosp of DEMO_HOSPITALS) {
      const existing = await tx
        .select()
        .from(pgHospitals)
        .where(eq(pgHospitals.code, hosp.code))
        .limit(1);
      if (existing[0]) {
        hospitalIdByCode.set(hosp.code, existing[0].id);
      } else {
        const id = generateUuidV7();
        await tx.insert(pgHospitals).values({
          id,
          code: hosp.code,
          name: hosp.name,
          publicKey: null,
          rsaPublicKey: null,
          status: 'active',
          createdAt: ts,
          updatedAt: ts,
        });
        hospitalIdByCode.set(hosp.code, id);
      }
    }

    // 2. 幂等灌入各院区 5 角色 RBAC 账号
    const raterIdByHospital = new Map<string, string>();
    const secondRaterIdByHospital = new Map<string, string>();
    const reviewerIdByHospital = new Map<string, string>();

    for (const hosp of DEMO_HOSPITALS) {
      const hospId = hospitalIdByCode.get(hosp.code)!;
      const specs: readonly DemoAccountSeed[] =
        hosp.code === 'HOSP-001'
          ? PRIMARY_HOSPITAL_ACCOUNTS
          : ROLE_CODES.map((roleCode) => ({
              username: `${hosp.code.toLowerCase().replace('-', '_')}_${roleCode}`,
              password: 'ClinicDemo#2026',
              displayName: `${hosp.name}-${ROLE_LABELS[roleCode]}`,
              roleCode,
            }));

      for (const spec of specs) {
        const existing = await tx
          .select()
          .from(pgUsers)
          .where(eq(pgUsers.username, spec.username))
          .limit(1);
        let userId: string;
        if (existing[0]) {
          userId = existing[0].id;
        } else {
          userId = generateUuidV7();
          await tx.insert(pgUsers).values({
            id: userId,
            hospitalId: hospId,
            username: spec.username,
            passwordHash: passwordHashes.get(spec.password)!,
            displayName: spec.displayName,
            roleCode: spec.roleCode,
            failedAttempts: 0,
            lockedUntil: null,
            status: 'active',
            createdAt: ts,
            updatedAt: ts,
          });
        }
        if (spec.roleCode === 'rater') {
          if (!raterIdByHospital.has(hospId)) raterIdByHospital.set(hospId, userId);
          else secondRaterIdByHospital.set(hospId, userId);
        }
        if (spec.roleCode === 'reviewer' && !reviewerIdByHospital.has(hospId)) {
          reviewerIdByHospital.set(hospId, userId);
        }
      }
    }

    // 3. 幂等灌入全部 26 张 @ad/scale-engine 规范量表版本
    const scaleVersionIdByCode = new Map<string, string>();
    for (const sv of scaleSeeds) {
      await tx
        .insert(pgScaleVersions)
        .values({
          id: generateUuidV7(),
          scaleCode: sv.scaleCode,
          scaleName: sv.scaleName,
          version: sv.version,
          schemaJson: sv.schemaJson,
          scoringRulesJson: sv.scoringRulesJson,
          checksumSha256: sv.checksumSha256,
          isActive: sv.isActive,
          createdAt: ts,
        })
        .onConflictDoNothing({ target: [pgScaleVersions.scaleCode, pgScaleVersions.version] });
    }
    const activeScales = await tx
      .select()
      .from(pgScaleVersions)
      .where(eq(pgScaleVersions.isActive, true));
    for (const row of activeScales) {
      scaleVersionIdByCode.set(row.scaleCode, row.id);
    }

    // 4. 在内存中一次性展平全部 12 表批量行，跳过已存在的 (hospital_id, local_mrn) 保证幂等
    const existingMrnRows = await tx
      .select({ hospitalId: pgPatients.hospitalId, localMrn: pgPatients.localMrn })
      .from(pgPatients);
    const existingMrnKeys = new Set(existingMrnRows.map((r) => `${r.hospitalId}:${r.localMrn}`));

    const patientRows: Array<typeof pgPatients.$inferInsert> = [];
    const piiRows: Array<typeof pgPatientPii.$inferInsert> = [];
    const visitRows: Array<typeof pgVisits.$inferInsert> = [];
    const assessmentRows: Array<typeof pgAssessments.$inferInsert> = [];
    const answerRows: Array<typeof pgAnswerEvents.$inferInsert> = [];
    const scoreRows: Array<typeof pgAssessmentScores.$inferInsert> = [];
    const conflictRows: Array<typeof pgSyncOutboxConflicts.$inferInsert> = [];

    for (let bIdx = 0; bIdx < bundles.length; bIdx += 1) {
      const bundle = bundles[bIdx]!;
      const isGoldenBundle = goldenBundle !== null && bIdx === 0;

      for (let pIdx = 0; pIdx < bundle.patients.length; pIdx += 1) {
        const p = bundle.patients[pIdx]!;
        const hospitalId = hospitalIdByCode.get(p.hospitalCode)!;
        const mrnKey = `${hospitalId}:${p.localMrn}`;
        if (existingMrnKeys.has(mrnKey)) {
          continue;
        }
        existingMrnKeys.add(mrnKey);

        const raterId = raterIdByHospital.get(hospitalId)!;
        const secondRaterId =
          secondRaterIdByHospital.get(hospitalId) ?? reviewerIdByHospital.get(hospitalId)!;
        const reviewerId = reviewerIdByHospital.get(hospitalId)!;
        const patientId = generateUuidV7();
        const researchCode = generateResearchCode({
          projectSalt,
          hospitalId,
          localMrn: p.localMrn,
        });

        patientRows.push({
          id: patientId,
          hospitalId,
          localMrn: p.localMrn,
          researchCode,
          gender: p.gender,
          birthYear: p.birthYear,
          eduYears: p.eduYears,
          eduLevel: p.eduLevel,
          defaultInformantRelation: p.defaultInformantRelation,
          consentResearch: p.consentResearch,
          consentWithdrawnAt: p.consentResearch ? null : ts,
          version: 1,
          createdAt: ts,
          updatedAt: ts,
        });

        const encPii = encryptPatientPii(
          {
            fullName: p.syntheticFullName,
            birthDate: p.syntheticBirthDate,
          },
          {
            hospitalId,
            patientId,
            keyRing: piiKeyRing,
            activeKeyVersion: piiKeyVersion,
            updatedAt: ts,
          },
        );
        piiRows.push(encPii);

        const persistFullAnswers = answerEventMode === 'all' || isGoldenBundle || pIdx < 60;

        for (const v of p.visits) {
          const visitId = generateUuidV7();
          visitRows.push({
            id: visitId,
            hospitalId,
            patientId,
            visitNo: v.visitNo,
            visitCode: v.visitCode,
            visitDate: v.visitDate,
            ageAtVisit: v.ageAtVisit,
            bundleCode: v.bundleCode,
            informantRelation: v.informantRelation,
            status: 'completed',
            version: 1,
            createdAt: ts,
            updatedAt: ts,
          });

          for (const a of v.assessments) {
            const scaleVersionId = scaleVersionIdByCode.get(a.scaleCode);
            if (!scaleVersionId) {
              throw new Error(`未找到启用的量表版本: ${a.scaleCode}`);
            }
            const assessmentId = generateUuidV7();
            assessmentRows.push({
              id: assessmentId,
              hospitalId,
              visitId,
              patientId,
              scaleVersionId,
              scaleCode: a.scaleCode,
              raterId,
              secondRaterId: a.dualBlind ? secondRaterId : null,
              reviewerId: a.status === 'signed' ? reviewerId : null,
              deliveryMode: a.deliveryMode,
              status: a.status,
              lastItemCode: a.answers[a.answers.length - 1]?.itemCode ?? null,
              pausedAt: null,
              elapsedMs: a.answers.reduce((acc, item) => acc + (item.responseMs ?? 0), 0),
              signedHash:
                a.status === 'signed'
                  ? sha256Hex(`${assessmentId}:${a.scaleCode}:${a.totalScore ?? 'null'}`)
                  : null,
              signedSignature: null,
              signedAt: a.status === 'signed' ? ts : null,
              version: 1,
              createdAt: ts,
              updatedAt: ts,
            });

            const selectedAnswers = persistFullAnswers
              ? a.answers
              : a.answers.slice(0, Math.min(3, a.answers.length));

            for (const ansItem of selectedAnswers) {
              answerRows.push({
                id: generateUuidV7(),
                hospitalId,
                assessmentId,
                itemCode: ansItem.itemCode,
                answerStatus: ansItem.answerStatus,
                rawValue: ansItem.rawValue,
                itemScore: ansItem.itemScore,
                promptLevel: ansItem.promptLevel,
                responseMs: ansItem.responseMs,
                isCurrent: true,
                actorId: raterId,
                createdAt: ts,
              });
            }

            scoreRows.push({
              id: generateUuidV7(),
              hospitalId,
              assessmentId,
              scaleCode: a.scaleCode,
              totalScore: a.totalScore,
              exactFraction: a.exactFraction,
              subscoresJson: a.subscoresJson,
              cutoffFlag: a.cutoffFlag,
              needsReview: a.needsReview,
              engineVersion: a.engineVersion,
              computedAt: ts,
            });
            if (a.scaleCode === 'cdr' && a.needsReview) {
              cdrAmb01Inserted += 1;
            }

            if (a.hasConflict && a.conflictDetail) {
              conflictRows.push({
                id: generateUuidV7(),
                hospitalId,
                recordType: 'conflict',
                entityType: 'answer_event',
                entityId: assessmentId,
                assessmentId,
                itemCode: a.conflictDetail.itemCode,
                idempotencyKey: generateUuidV7(),
                syncSeq: null,
                baseVersion: 1,
                localPayloadJson: a.conflictDetail.localPayloadJson,
                serverPayloadJson: a.conflictDetail.serverPayloadJson,
                status: 'conflict',
                retryCount: 1,
                resolvedBy: null,
                resolvedAt: null,
                createdAt: ts,
                updatedAt: ts,
              });
            }
          }
        }
      }
    }

    // 5. 高速分块批量插入 PostgreSQL / PGlite
    for (const chunk of chunkArray(patientRows, chunkSize)) {
      await tx.insert(pgPatients).values(chunk).onConflictDoNothing();
    }
    for (const chunk of chunkArray(piiRows, chunkSize)) {
      await tx.insert(pgPatientPii).values(chunk).onConflictDoNothing();
    }
    for (const chunk of chunkArray(visitRows, chunkSize)) {
      await tx.insert(pgVisits).values(chunk).onConflictDoNothing();
    }
    for (const chunk of chunkArray(assessmentRows, chunkSize)) {
      await tx.insert(pgAssessments).values(chunk).onConflictDoNothing();
    }
    for (const chunk of chunkArray(answerRows, chunkSize)) {
      await tx.insert(pgAnswerEvents).values(chunk).onConflictDoNothing();
    }
    for (const chunk of chunkArray(scoreRows, chunkSize)) {
      await tx.insert(pgAssessmentScores).values(chunk).onConflictDoNothing();
    }
    for (const cRow of conflictRows) {
      const seq = await allocateSyncSeq(tx);
      cRow.syncSeq = seq;
    }
    for (const chunk of chunkArray(conflictRows, chunkSize)) {
      await tx.insert(pgSyncOutboxConflicts).values(chunk).onConflictDoNothing();
    }

    // 6. 为每家医院追加带哈希链校验的批量灌库审计记录
    if (patientRows.length > 0) {
      for (const hosp of DEMO_HOSPITALS) {
        const hospId = hospitalIdByCode.get(hosp.code)!;
        const actorId = raterIdByHospital.get(hospId) ?? null;
        const lastAudit = await tx
          .select({ recordHash: pgAuditLogs.recordHash })
          .from(pgAuditLogs)
          .where(eq(pgAuditLogs.hospitalId, hospId))
          .orderBy(desc(pgAuditLogs.createdAt), desc(pgAuditLogs.id))
          .limit(1);
        const prevHash = lastAudit[0]?.recordHash ?? GENESIS_AUDIT_HASH;
        const diffSummary = {
          event: 'demo_cohort_seeded',
          patientCount,
          includeGolden,
          insertedPatients: patientRows.length,
        };
        const recordHash = computeAuditRecordHash({
          prevHash,
          hospitalId: hospId,
          actorId,
          actionType: 'admin.scale_publish',
          targetType: 'cohort_seed',
          targetId: `demo_${patientCount}`,
          diffSummaryJson: diffSummary,
          createdAt: ts,
        });
        await tx.insert(pgAuditLogs).values({
          id: generateUuidV7(),
          hospitalId: hospId,
          actorId,
          deviceId: 'SEED-PG-CLI',
          actionType: 'admin.scale_publish',
          targetType: 'cohort_seed',
          targetId: `demo_${patientCount}`,
          diffSummaryJson: diffSummary,
          prevHash,
          recordHash,
          clientIp: '127.0.0.1',
          createdAt: ts,
        });
      }
    }

    patientsInserted = patientRows.length;
    visitsInserted = visitRows.length;
    assessmentsInserted = assessmentRows.length;
    answerEventsInserted = answerRows.length;
    conflictsInserted = conflictRows.length;
  });

  return {
    target: 'pg',
    durationMs: Date.now() - startedAt,
    hospitalsSeeded: DEMO_HOSPITALS.length,
    scalesSeeded: scaleSeeds.length,
    patientsInserted,
    visitsInserted,
    assessmentsInserted,
    answerEventsInserted,
    conflictsInserted,
    cdrAmb01Inserted,
    goldenStats: goldenBundle?.stats ?? null,
    demoStats: demoBundle.stats,
  };
}

/**
 * 快速批量将同源 @ad/scale-engine 计算演示库灌入本地加密 SQLCipher 4 SQLite
 */
export async function seedDemoCohortToSqlite(
  handle: SqliteDatabaseHandle,
  options: SeedCohortOptions = {},
): Promise<CohortSeedReport> {
  const startedAt = Date.now();
  const patientCount = options.patientCount ?? 1000;
  const includeGolden = options.includeGolden ?? true;
  const piiKey = options.piiMasterKey ?? DEFAULT_DEV_PII_KEY;
  const piiKeyVersion = options.piiKeyVersion ?? 1;
  const piiKeyRing = { [piiKeyVersion]: piiKey };
  const projectSalt = options.projectSalt ?? DEFAULT_DEV_PROJECT_SALT;
  const answerEventMode = options.answerEventMode ?? 'all';
  const chunkSize = options.chunkSize ?? 200;

  const goldenBundle = includeGolden ? generateGolden60Dataset() : null;
  const demoBundle = generateDemoCohortDataset({ patientCount, seed: options.seed });
  const bundles: GeneratedCohortBundle[] = goldenBundle ? [goldenBundle, demoBundle] : [demoBundle];

  const passwordHashes = await buildAccountPasswordHashes();
  const scaleSeeds = getAllScaleVersionSeeds();
  const ts = nowIso();

  let patientsInserted = 0;
  let visitsInserted = 0;
  let assessmentsInserted = 0;
  let answerEventsInserted = 0;
  let conflictsInserted = 0;
  let cdrAmb01Inserted = 0;

  const runTx = handle.raw.transaction(() => {
    const hospitalIdByCode = new Map<string, string>();
    const raterIdByHospital = new Map<string, string>();
    const secondRaterIdByHospital = new Map<string, string>();
    const reviewerIdByHospital = new Map<string, string>();
    const scaleVersionIdByCode = new Map<string, string>();

    for (const hosp of DEMO_HOSPITALS) {
      const hospId = generateUuidV7();
      hospitalIdByCode.set(hosp.code, hospId);
      handle.db
        .insert(sqliteHospitals)
        .values({
          id: hospId,
          code: hosp.code,
          name: hosp.name,
          publicKey: null,
          rsaPublicKey: null,
          status: 'active',
          createdAt: ts,
          updatedAt: ts,
        })
        .onConflictDoNothing()
        .run();

      const specs: readonly DemoAccountSeed[] =
        hosp.code === 'HOSP-001'
          ? PRIMARY_HOSPITAL_ACCOUNTS
          : ROLE_CODES.map((roleCode) => ({
              username: `${hosp.code.toLowerCase().replace('-', '_')}_${roleCode}`,
              password: 'ClinicDemo#2026',
              displayName: `${hosp.name}-${ROLE_LABELS[roleCode]}`,
              roleCode,
            }));

      for (const spec of specs) {
        const userId = generateUuidV7();
        if (spec.roleCode === 'rater') {
          if (!raterIdByHospital.has(hospId)) raterIdByHospital.set(hospId, userId);
          else secondRaterIdByHospital.set(hospId, userId);
        }
        if (spec.roleCode === 'reviewer' && !reviewerIdByHospital.has(hospId)) {
          reviewerIdByHospital.set(hospId, userId);
        }
        handle.db
          .insert(sqliteUsers)
          .values({
            id: userId,
            hospitalId: hospId,
            username: spec.username,
            passwordHash: passwordHashes.get(spec.password)!,
            displayName: spec.displayName,
            roleCode: spec.roleCode,
            failedAttempts: 0,
            lockedUntil: null,
            status: 'active',
            createdAt: ts,
            updatedAt: ts,
          })
          .onConflictDoNothing()
          .run();
      }
    }

    for (const sv of scaleSeeds) {
      const id = generateUuidV7();
      scaleVersionIdByCode.set(sv.scaleCode, id);
      handle.db
        .insert(sqliteScaleVersions)
        .values({
          id,
          scaleCode: sv.scaleCode,
          scaleName: sv.scaleName,
          version: sv.version,
          schemaJson: sv.schemaJson,
          scoringRulesJson: sv.scoringRulesJson,
          checksumSha256: sv.checksumSha256,
          isActive: sv.isActive,
          createdAt: ts,
        })
        .onConflictDoNothing()
        .run();
    }

    const answerBuffer: Array<typeof sqliteAnswerEvents.$inferInsert> = [];
    const flushAnswers = () => {
      for (const chunk of chunkArray(answerBuffer, chunkSize)) {
        handle.db.insert(sqliteAnswerEvents).values(chunk).onConflictDoNothing().run();
      }
      answerBuffer.length = 0;
    };

    for (let bIdx = 0; bIdx < bundles.length; bIdx += 1) {
      const bundle = bundles[bIdx]!;
      const isGoldenBundle = goldenBundle !== null && bIdx === 0;

      for (let pIdx = 0; pIdx < bundle.patients.length; pIdx += 1) {
        const p = bundle.patients[pIdx]!;
        const hospitalId = hospitalIdByCode.get(p.hospitalCode)!;
        const raterId = raterIdByHospital.get(hospitalId)!;
        const secondRaterId =
          secondRaterIdByHospital.get(hospitalId) ?? reviewerIdByHospital.get(hospitalId)!;
        const reviewerId = reviewerIdByHospital.get(hospitalId)!;
        const patientId = generateUuidV7();

        handle.db
          .insert(sqlitePatients)
          .values({
            id: patientId,
            hospitalId,
            localMrn: p.localMrn,
            researchCode: generateResearchCode({
              projectSalt,
              hospitalId,
              localMrn: p.localMrn,
            }),
            gender: p.gender,
            birthYear: p.birthYear,
            eduYears: p.eduYears,
            eduLevel: p.eduLevel,
            defaultInformantRelation: p.defaultInformantRelation,
            consentResearch: p.consentResearch,
            consentWithdrawnAt: p.consentResearch ? null : ts,
            version: 1,
            createdAt: ts,
            updatedAt: ts,
          })
          .run();
        patientsInserted += 1;

        handle.db
          .insert(sqlitePatientPii)
          .values(
            encryptPatientPii(
              { fullName: p.syntheticFullName, birthDate: p.syntheticBirthDate },
              {
                hospitalId,
                patientId,
                keyRing: piiKeyRing,
                activeKeyVersion: piiKeyVersion,
                updatedAt: ts,
              },
            ),
          )
          .run();

        const persistFullAnswers = answerEventMode === 'all' || isGoldenBundle || pIdx < 60;

        for (const v of p.visits) {
          const visitId = generateUuidV7();
          handle.db
            .insert(sqliteVisits)
            .values({
              id: visitId,
              hospitalId,
              patientId,
              visitNo: v.visitNo,
              visitCode: v.visitCode,
              visitDate: v.visitDate,
              ageAtVisit: v.ageAtVisit,
              bundleCode: v.bundleCode,
              informantRelation: v.informantRelation,
              status: 'completed',
              version: 1,
              createdAt: ts,
              updatedAt: ts,
            })
            .run();
          visitsInserted += 1;

          for (const a of v.assessments) {
            const scaleVersionId = scaleVersionIdByCode.get(a.scaleCode)!;
            const assessmentId = generateUuidV7();
            handle.db
              .insert(sqliteAssessments)
              .values({
                id: assessmentId,
                hospitalId,
                visitId,
                patientId,
                scaleVersionId,
                scaleCode: a.scaleCode,
                raterId,
                secondRaterId: a.dualBlind ? secondRaterId : null,
                reviewerId: a.status === 'signed' ? reviewerId : null,
                deliveryMode: a.deliveryMode,
                status: a.status,
                lastItemCode: a.answers[a.answers.length - 1]?.itemCode ?? null,
                pausedAt: null,
                elapsedMs: a.answers.reduce((acc, item) => acc + (item.responseMs ?? 0), 0),
                signedHash:
                  a.status === 'signed'
                    ? sha256Hex(`${assessmentId}:${a.scaleCode}:${a.totalScore ?? 'null'}`)
                    : null,
                signedSignature: null,
                signedAt: a.status === 'signed' ? ts : null,
                version: 1,
                createdAt: ts,
                updatedAt: ts,
              })
              .run();
            assessmentsInserted += 1;

            const selectedAnswers = persistFullAnswers
              ? a.answers
              : a.answers.slice(0, Math.min(3, a.answers.length));

            for (const ansItem of selectedAnswers) {
              answerBuffer.push({
                id: generateUuidV7(),
                hospitalId,
                assessmentId,
                itemCode: ansItem.itemCode,
                answerStatus: ansItem.answerStatus,
                rawValue: ansItem.rawValue,
                itemScore: ansItem.itemScore,
                promptLevel: ansItem.promptLevel,
                responseMs: ansItem.responseMs,
                isCurrent: true,
                actorId: raterId,
                createdAt: ts,
              });
              answerEventsInserted += 1;
            }
            if (answerBuffer.length >= 2000) {
              flushAnswers();
            }

            handle.db
              .insert(sqliteAssessmentScores)
              .values({
                id: generateUuidV7(),
                hospitalId,
                assessmentId,
                scaleCode: a.scaleCode,
                totalScore: a.totalScore,
                exactFraction: a.exactFraction,
                subscoresJson: a.subscoresJson,
                cutoffFlag: a.cutoffFlag,
                needsReview: a.needsReview,
                engineVersion: a.engineVersion,
                computedAt: ts,
              })
              .run();
            if (a.scaleCode === 'cdr' && a.needsReview) {
              cdrAmb01Inserted += 1;
            }

            if (a.hasConflict && a.conflictDetail) {
              handle.db
                .insert(sqliteSyncOutboxConflicts)
                .values({
                  id: generateUuidV7(),
                  hospitalId,
                  recordType: 'conflict',
                  entityType: 'answer_event',
                  entityId: assessmentId,
                  assessmentId,
                  itemCode: a.conflictDetail.itemCode,
                  idempotencyKey: generateUuidV7(),
                  syncSeq: null,
                  baseVersion: 1,
                  localPayloadJson: a.conflictDetail.localPayloadJson,
                  serverPayloadJson: a.conflictDetail.serverPayloadJson,
                  status: 'conflict',
                  retryCount: 1,
                  resolvedBy: null,
                  resolvedAt: null,
                  createdAt: ts,
                  updatedAt: ts,
                })
                .run();
              conflictsInserted += 1;
            }
          }
        }
      }
    }

    flushAnswers();

    for (const hosp of DEMO_HOSPITALS) {
      const hospId = hospitalIdByCode.get(hosp.code)!;
      const actorId = raterIdByHospital.get(hospId) ?? null;
      const diffSummary = { event: 'demo_cohort_seeded', patientCount, includeGolden };
      const recordHash = computeAuditRecordHash({
        prevHash: GENESIS_AUDIT_HASH,
        hospitalId: hospId,
        actorId,
        actionType: 'admin.scale_publish',
        targetType: 'cohort_seed',
        targetId: `demo_${patientCount}`,
        diffSummaryJson: diffSummary,
        createdAt: ts,
      });
      handle.db
        .insert(sqliteAuditLogs)
        .values({
          id: generateUuidV7(),
          hospitalId: hospId,
          actorId,
          deviceId: 'SEED-SQLITE-CLI',
          actionType: 'admin.scale_publish',
          targetType: 'cohort_seed',
          targetId: `demo_${patientCount}`,
          diffSummaryJson: diffSummary,
          prevHash: GENESIS_AUDIT_HASH,
          recordHash,
          clientIp: '127.0.0.1',
          createdAt: ts,
        })
        .run();
    }
  });

  runTx();

  return {
    target: 'sqlite',
    durationMs: Date.now() - startedAt,
    hospitalsSeeded: DEMO_HOSPITALS.length,
    scalesSeeded: scaleSeeds.length,
    patientsInserted,
    visitsInserted,
    assessmentsInserted,
    answerEventsInserted,
    conflictsInserted,
    cdrAmb01Inserted,
    goldenStats: goldenBundle?.stats ?? null,
    demoStats: demoBundle.stats,
  };
}
