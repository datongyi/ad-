import { count, eq } from 'drizzle-orm';
import { generateUuidV7, nowIso } from '@ad/db';
import {
  answerEvents,
  assessmentScores,
  assessments,
  auditLogs,
  hospitals,
  patientPii,
  patients,
  scaleVersions,
  syncOutboxConflicts,
  users,
  visits,
  type AnyPgDrizzleDb,
} from '@ad/db/pg';
import {
  GENESIS_AUDIT_HASH,
  computeAuditRecordHash,
  encryptPatientPii,
  generateCenterEncryptionKeyPair,
  generateHospitalSigningKeyPair,
  generateResearchCode,
  hashPassword,
} from '@ad/crypto';
import {
  ADAS_COG_DEFINITION,
  ECOG_DEFINITION,
  FAQ_DEFINITION,
  GDS15_DEFINITION,
  SCD_Q9_DEFINITION,
  SCALE_ENGINE_VERSION,
  evaluateScaleByCode,
} from '@ad/scale-engine';
import {
  deriveEduLevel,
  type AnswerInput,
  type ClinicalBundleCode,
  type GenderCode,
  type RoleCode,
  type VisitContextSnapshot,
} from '@ad/shared-types';
import type { AppConfig } from '../config/env.schema.js';
import type { DatabaseService } from '../infrastructure/database/database.service.js';

type ClinicalStage = 'cn' | 'scd' | 'mci' | 'mild_ad' | 'moderate_ad' | 'severe_ad';

interface SeededRng {
  next(): number;
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
}

function createSeededRng(seed: number): SeededRng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int(min: number, max: number): number {
      return min + Math.floor(next() * (max - min + 1));
    },
    pick<T>(items: readonly T[]): T {
      const idx = Math.floor(next() * items.length);
      return items[Math.min(idx, items.length - 1)]!;
    },
  };
}

const SURNAMES = ['张', '王', '李', '赵', '陈', '刘', '杨', '黄', '周', '吴', '徐', '孙'];
const GIVEN_NAMES = [
  '建国',
  '桂兰',
  '秀英',
  '志强',
  '淑芬',
  '德明',
  '玉珍',
  '国华',
  '翠花',
  '文彬',
  '素梅',
  '永康',
];
const INFORMANT_RELATIONS = ['配偶', '子女', '儿媳/女婿', '兄弟姐妹', '同住照护者'] as const;

const PARTNER_HOSPITALS = [
  { code: 'HOSP-HS', name: '华山神经内科协作院区' },
  { code: 'HOSP-SQ', name: '社区记忆早期筛查中心' },
] as const;

function sampleStage(rng: SeededRng): ClinicalStage {
  const r = rng.next();
  if (r < 0.3) return 'cn';
  if (r < 0.5) return 'scd';
  if (r < 0.75) return 'mci';
  if (r < 0.88) return 'mild_ad';
  if (r < 0.96) return 'moderate_ad';
  return 'severe_ad';
}

function sampleEduYears(rng: SeededRng): number {
  // 贴合 CHARLS 中老年三档学历分布
  const r = rng.next();
  if (r < 0.35) return rng.int(0, 6);
  if (r < 0.78) return rng.int(7, 12);
  return rng.int(13, 18);
}

function offsetIsoDate(
  baseYear: number,
  baseMonth: number,
  baseDay: number,
  addMonths: number,
): string {
  const dt = new Date(Date.UTC(baseYear, baseMonth - 1 + addMonths, baseDay));
  return dt.toISOString().slice(0, 10);
}

function ans(itemCode: string, rawValue: unknown): AnswerInput {
  return { itemCode, answerStatus: 'answered', rawValue };
}

function buildMocabAnswersForStage(stage: ClinicalStage, visitOffset: number): AnswerInput[] {
  const delayByStage: Record<ClinicalStage, number> = {
    cn: 5,
    scd: 4,
    mci: 2,
    mild_ad: 1,
    moderate_ad: 0,
    severe_ad: 0,
  };
  const oriByStage: Record<ClinicalStage, number> = {
    cn: 6,
    scd: 6,
    mci: 5,
    mild_ad: 4,
    moderate_ad: 2,
    severe_ad: 1,
  };
  const nameByStage: Record<ClinicalStage, number> = {
    cn: 4,
    scd: 4,
    mci: 3,
    mild_ad: 3,
    moderate_ad: 2,
    severe_ad: 1,
  };
  const decline = stage === 'cn' ? 0 : Math.min(2, visitOffset);
  const delay = Math.max(0, delayByStage[stage] - decline);
  const ori = Math.max(1, oriByStage[stage] - Math.floor(decline / 2));
  const naming = Math.max(1, nameByStage[stage] - Math.floor(decline / 2));
  const fruitCount = stage === 'cn' || stage === 'scd' ? 14 : stage === 'mci' ? 10 : 6;
  const visCount = stage === 'cn' || stage === 'scd' ? 9 : stage === 'mci' ? 7 : 4;
  const absCount = stage === 'cn' || stage === 'scd' ? 3 : stage === 'mci' ? 2 : 1;
  const payCount = stage === 'cn' || stage === 'scd' ? 3 : stage === 'mci' ? 2 : 1;

  return [
    ans('executive_score', stage === 'moderate_ad' || stage === 'severe_ad' ? 0 : 1),
    ans('immediate[immediate_1].words', ['1', '2', '3', '4', '5'].slice(0, Math.max(2, delay + 1))),
    ans('immediate[immediate_2].words', ['1', '2', '3', '4', '5'].slice(0, Math.max(2, delay + 1))),
    ans('fruit_count', fruitCount),
    ans('orientation_correct', ['time', 'weekday', 'month', 'year', 'place', 'city'].slice(0, ori)),
    ans('payment_correct', ['1', '2', '3'].slice(0, payCount)),
    ans('abstraction_correct', ['transport', 'instruments', 'direction'].slice(0, absCount)),
    ans('recall.free', ['1', '2', '3', '4', '5'].slice(0, delay)),
    ans('visual_objects', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].slice(0, visCount)),
    ans('naming_correct', ['zebra', 'peacock', 'tiger', 'butterfly'].slice(0, naming)),
    ans('attention_white_errors', stage === 'cn' || stage === 'scd' ? 0 : 1),
    ans('attention_black_errors', stage === 'cn' ? 0 : stage === 'severe_ad' ? 4 : 2),
  ];
}

function buildMmseAnswersForStage(stage: ClinicalStage, visitOffset: number): AnswerInput[] {
  const baseCorrect: Record<ClinicalStage, number> = {
    cn: 29,
    scd: 28,
    mci: 25,
    mild_ad: 20,
    moderate_ad: 14,
    severe_ad: 8,
  };
  const decline = stage === 'cn' ? 0 : Math.min(3, visitOffset);
  const target = Math.max(4, Math.min(30, baseCorrect[stage] - decline));
  const list: AnswerInput[] = [];
  for (let i = 1; i <= 30; i += 1) {
    list.push(ans(`score_${String(i).padStart(2, '0')}`, i <= target ? 1 : 0));
  }
  return list;
}

function buildScdAnswersForStage(stage: ClinicalStage): AnswerInput[] {
  const positiveCount =
    stage === 'cn' ? 2 : stage === 'scd' ? 7 : stage === 'mci' ? 6 : stage === 'mild_ad' ? 7 : 5;
  const reqItems = SCD_Q9_DEFINITION.items.filter((i) => !i.isDerived);
  return reqItems.map((item, idx) => ans(item.code, idx < positiveCount ? 1 : 0));
}

function buildGds15AnswersForStage(stage: ClinicalStage): AnswerInput[] {
  const depressedItems = stage === 'cn' ? 2 : stage === 'scd' ? 4 : stage === 'mci' ? 5 : 6;
  const reqItems = GDS15_DEFINITION.items.filter((i) => !i.isDerived);
  return reqItems.map((item, idx) => {
    const scoreOne = idx < depressedItems;
    const rawValue = item.reverseScored ? (scoreOne ? 0 : 1) : scoreOne ? 1 : 0;
    return ans(item.code, rawValue);
  });
}

function buildFaqAnswersForStage(stage: ClinicalStage): AnswerInput[] {
  const scorePerItem: Record<ClinicalStage, number> = {
    cn: 0,
    scd: 0,
    mci: 1,
    mild_ad: 2,
    moderate_ad: 3,
    severe_ad: 3,
  };
  const val = scorePerItem[stage];
  return FAQ_DEFINITION.items
    .filter((i) => !i.isDerived)
    .map((item, idx) => ans(item.code, idx < 6 ? val : Math.max(0, val - 1)));
}

function buildCdrDomainAnswers(
  domains: [number, number, number, number, number, number],
): AnswerInput[] {
  return [
    ans('memory_level', domains[0]),
    ans('orientation_level', domains[1]),
    ans('judgment_level', domains[2]),
    ans('community_level', domains[3]),
    ans('home_level', domains[4]),
    ans('care_level', domains[5]),
  ];
}

function buildCdrDomainsForStage(
  stage: ClinicalStage,
): [number, number, number, number, number, number] {
  switch (stage) {
    case 'cn':
    case 'scd':
      return [0, 0, 0, 0, 0, 0];
    case 'mci':
      return [0.5, 0.5, 0.5, 0.5, 0.5, 0];
    case 'mild_ad':
      return [1, 1, 1, 1, 0.5, 1];
    case 'moderate_ad':
      return [2, 2, 2, 2, 2, 1];
    case 'severe_ad':
      return [3, 3, 3, 3, 3, 2];
  }
}

function buildAdasExact5ThirdsAnswers(): AnswerInput[] {
  const itemLookup = new Map(ADAS_COG_DEFINITION.items.map((it) => [it.code, it]));
  const map = new Map<string, AnswerInput>();
  for (let r = 1; r <= 3; r += 1) {
    for (let w = 1; w <= 10; w += 1) {
      const code = `q1_r${r}[w${String(w).padStart(2, '0')}].recalled`;
      map.set(code, ans(code, '1'));
    }
  }
  // Q1 漏答 1+2+2 = 5 词 -> 精确分数 5/3
  map.set('q1_r1[w01].recalled', ans('q1_r1[w01].recalled', '0'));
  map.set('q1_r2[w01].recalled', ans('q1_r2[w01].recalled', '0'));
  map.set('q1_r2[w02].recalled', ans('q1_r2[w02].recalled', '0'));
  map.set('q1_r3[w01].recalled', ans('q1_r3[w01].recalled', '0'));
  map.set('q1_r3[w02].recalled', ans('q1_r3[w02].recalled', '0'));

  for (let n = 1; n <= 17; n += 1) {
    const code = `q2_objects[n${String(n).padStart(2, '0')}].judgment`;
    map.set(code, ans(code, '1'));
  }
  for (let s = 1; s <= 5; s += 1) {
    map.set(`q3_step${s}`, ans(`q3_step${s}`, '1'));
    map.set(`q5_step${s}`, ans(`q5_step${s}`, '1'));
  }
  for (let p = 1; p <= 8; p += 1) {
    map.set(`q6_part${p}`, ans(`q6_part${p}`, '1'));
  }
  for (let r = 1; r <= 3; r += 1) {
    for (let w = 1; w <= 24; w += 1) {
      const code = `q7_r${r}[w${String(w).padStart(2, '0')}].seen`;
      const isTarget = itemLookup.get(code)?.options?.[0]?.value === '1';
      map.set(code, ans(code, isTarget ? '1' : '0'));
    }
  }
  map.set('q4_score', ans('q4_score', 1));
  map.set('q8_score', ans('q8_score', 0));
  map.set('q9_score', ans('q9_score', 0));
  map.set('q10_score', ans('q10_score', 0));
  map.set('q11_score', ans('q11_score', 0));
  map.set('q12_score', ans('q12_score', 0));
  return Array.from(map.values());
}

function buildEcogAllMissingAnswers(): AnswerInput[] {
  return ECOG_DEFINITION.items
    .filter((i) => !i.isDerived)
    .map((item) => ({
      itemCode: item.code,
      answerStatus: 'not_applicable' as const,
      rawValue: null,
    }));
}

export interface DemoSeedOptions {
  patientCount: number;
  seed?: number;
  includeDetailedAnswersLimit?: number;
}

export interface DemoSeedSummary {
  hospitalCount: number;
  patientCount: number;
  visitCount: number;
  assessmentCount: number;
  scoreCount: number;
  openConflictCount: number;
  amb01ReviewCount: number;
  elapsedMs: number;
}

async function insertInChunks<T>(
  rows: readonly T[],
  chunkSize: number,
  insertFn: (chunk: T[]) => Promise<void>,
): Promise<void> {
  for (let i = 0; i < rows.length; i += chunkSize) {
    await insertFn(rows.slice(i, i + chunkSize) as T[]);
  }
}

/**
 * 通用多院纵向演示库灌库引擎（支持快速开箱 24 例 与 完整 1,000 例多院演示库）：
 * - 全部评估得分严格经 @ad/scale-engine 正向计算，零非法分值；
 * - 覆盖 3 家医院、CHARLS 学历年龄分布、0/6/12/24 月纵向曲线、CDR AMB-01 冲突、ADAS 5/3 精确分、ECog 防除零与待裁决并发冲突；
 * - 患者隐私加密写入 patient_pii，并附带完整 SHA-256 哈希链审计记录。
 */
export async function seedMultiHospitalDemoCohort(
  database: DatabaseService,
  config: AppConfig,
  options: DemoSeedOptions,
): Promise<DemoSeedSummary> {
  const start = performance.now();
  const rng = createSeededRng(options.seed ?? 20260418);
  const now = nowIso();
  const keyRing = { [config.crypto.piiKeyVersion]: config.crypto.piiKeyBuffer };
  const detailPatientLimit =
    options.includeDetailedAnswersLimit ?? Math.min(options.patientCount, 60);

  // 1. 准备 3 家医院及各自责任评估员账号
  const hospitalEntries: Array<{
    id: string;
    code: string;
    name: string;
    raterId: string;
    reviewerId: string;
  }> = [];

  await database.withSystemBypassTx(async (tx) => {
    const existingHospRows = await tx.select().from(hospitals);
    const byCode = new Map(existingHospRows.map((h) => [h.code, h]));

    const primary = byCode.get(config.hospital.code);
    if (!primary) {
      throw new Error(`主示范院区 ${config.hospital.code} 尚未初始化`);
    }

    const ensureRoleUser = async (
      hospId: string,
      username: string,
      displayName: string,
      roleCode: RoleCode,
      password: string,
    ): Promise<string> => {
      const found = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, username))
        .limit(1);
      if (found[0]) return found[0].id;
      const id = generateUuidV7();
      const passwordHash = await hashPassword(password);
      await tx.insert(users).values({
        id,
        hospitalId: hospId,
        username,
        passwordHash,
        displayName,
        roleCode,
        failedAttempts: 0,
        lockedUntil: null,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });
      return id;
    };

    const primaryRater = await ensureRoleUser(
      primary.id,
      'rater01',
      '张评估员',
      'rater',
      'Clinician#2026!',
    );
    const primaryReviewer = await ensureRoleUser(
      primary.id,
      'reviewer01',
      '李复核医师',
      'reviewer',
      'Reviewer#2026!',
    );
    hospitalEntries.push({
      id: primary.id,
      code: primary.code,
      name: primary.name,
      raterId: primaryRater,
      reviewerId: primaryReviewer,
    });

    for (const partner of PARTNER_HOSPITALS) {
      let partnerId = byCode.get(partner.code)?.id;
      if (!partnerId) {
        partnerId = generateUuidV7();
        const ed = generateHospitalSigningKeyPair();
        const rsa = generateCenterEncryptionKeyPair(3072);
        await tx.insert(hospitals).values({
          id: partnerId,
          code: partner.code,
          name: partner.name,
          publicKey: ed.publicKeyPem,
          rsaPublicKey: rsa.publicKeyPem,
          status: 'active',
          createdAt: now,
          updatedAt: now,
        });
      }
      const pCodeLower = partner.code.toLowerCase().replace(/[^a-z0-9]/g, '');
      const raterId = await ensureRoleUser(
        partnerId,
        `${pCodeLower}_rater`,
        `${partner.name.slice(0, 2)}评估员`,
        'rater',
        'Clinician#2026!',
      );
      const reviewerId = await ensureRoleUser(
        partnerId,
        `${pCodeLower}_rev`,
        `${partner.name.slice(0, 2)}复核医师`,
        'reviewer',
        'Reviewer#2026!',
      );
      hospitalEntries.push({
        id: partnerId,
        code: partner.code,
        name: partner.name,
        raterId,
        reviewerId,
      });
    }
  });

  // 2. 加载全部 26 张表启用版本 ID 映射
  const svIdByCode = new Map<string, string>();
  await database.withSystemBypassTx(async (tx) => {
    const svRows = await tx
      .select({ id: scaleVersions.id, scaleCode: scaleVersions.scaleCode })
      .from(scaleVersions)
      .where(eq(scaleVersions.isActive, true));
    for (const row of svRows) {
      svIdByCode.set(row.scaleCode, row.id);
    }
  });

  // 3. 构造全量患者、加密 PII、多期随访、精确量表得分、冲突与审核样例
  const patientRows: Array<typeof patients.$inferInsert> = [];
  const piiRows: Array<typeof patientPii.$inferInsert> = [];
  const visitRows: Array<typeof visits.$inferInsert> = [];
  const assessmentRows: Array<typeof assessments.$inferInsert> = [];
  const scoreRows: Array<typeof assessmentScores.$inferInsert> = [];
  const answerRows: Array<typeof answerEvents.$inferInsert> = [];
  const conflictRows: Array<typeof syncOutboxConflicts.$inferInsert> = [];

  let openConflictCount = 0;
  let amb01ReviewCount = 0;

  // 预计算各阶段标准量表评估结果缓存，确保 1,000 例灌库秒级完成且 100% 源自 @ad/scale-engine
  const evalCache = new Map<string, ReturnType<typeof evaluateScaleByCode>>();
  const cachedEval = (
    cacheKey: string,
    scaleCode: string,
    answers: AnswerInput[],
    ctx: Partial<VisitContextSnapshot>,
  ) => {
    const hit = evalCache.get(cacheKey);
    if (hit) return hit;
    const computed = evaluateScaleByCode(scaleCode, answers, ctx);
    evalCache.set(cacheKey, computed);
    return computed;
  };

  for (let i = 0; i < options.patientCount; i += 1) {
    // 前 6 位患者放入主示范院区，包含经典纵向随访、CDR AMB-01 冲突、ADAS 5/3 与同步冲突
    const hosp = i < 6 ? hospitalEntries[0]! : hospitalEntries[i % hospitalEntries.length]!;
    const stage: ClinicalStage =
      i === 0 ? 'mci' : i === 1 ? 'mild_ad' : i === 2 ? 'scd' : i === 3 ? 'cn' : sampleStage(rng);

    const patientId = generateUuidV7();
    const localMrn = `DEMO-${hosp.code}-${String(i + 1).padStart(4, '0')}`;
    const gender: GenderCode = rng.next() < 0.52 ? 'female' : 'male';
    const baseAge = rng.int(61, 86);
    const birthYear = 2026 - baseAge;
    const birthDate = `${birthYear}-${String(rng.int(1, 12)).padStart(2, '0')}-${String(rng.int(1, 28)).padStart(2, '0')}`;
    const eduYears = sampleEduYears(rng);
    const eduLevel = deriveEduLevel(eduYears);
    const informantRelation = rng.pick(INFORMANT_RELATIONS);
    const fullName =
      i === 0
        ? '张建国（演示）'
        : i === 1
          ? '王秀英（演示）'
          : i === 2
            ? '李桂兰（演示）'
            : `${rng.pick(SURNAMES)}${rng.pick(GIVEN_NAMES)}`;

    const researchCode = generateResearchCode({
      projectSalt: config.crypto.projectPseudonymSalt,
      hospitalId: hosp.id,
      localMrn,
    });

    const encPii = encryptPatientPii(
      {
        fullName,
        birthDate,
        phone: `138${String(10000000 + ((i * 7919) % 89999999))}`,
      },
      {
        patientId,
        hospitalId: hosp.id,
        keyRing,
        activeKeyVersion: config.crypto.piiKeyVersion,
        updatedAt: now,
      },
    );

    patientRows.push({
      id: patientId,
      hospitalId: hosp.id,
      localMrn,
      researchCode,
      gender,
      birthYear,
      eduYears,
      eduLevel,
      defaultInformantRelation: informantRelation,
      consentResearch: i % 25 !== 24,
      consentWithdrawnAt: i % 25 === 24 ? now : null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    });

    piiRows.push({
      patientId: encPii.patientId,
      hospitalId: encPii.hospitalId,
      fullNameEnc: encPii.fullNameEnc,
      birthDateEnc: encPii.birthDateEnc,
      idCardEnc: encPii.idCardEnc,
      phoneEnc: encPii.phoneEnc,
      addressEnc: encPii.addressEnc,
      informantContactEnc: encPii.informantContactEnc,
      keyVersion: encPii.keyVersion,
      updatedAt: encPii.updatedAt,
    });

    // 纵向随访次数：前 4 位配完整 0/6/12/24 月 4 期曲线，其余 1–4 期贴合真实门诊
    const visitOffsets =
      i < 4
        ? [0, 6, 12, 24]
        : rng.next() < 0.35
          ? [0]
          : rng.next() < 0.65
            ? [0, 6]
            : rng.next() < 0.85
              ? [0, 6, 12]
              : [0, 6, 12, 24];

    const startYear = 2024;
    const startMonth = rng.int(1, 6);
    const startDay = rng.int(1, 25);
    const writeDetailedAnswers = i < detailPatientLimit;

    for (let vIdx = 0; vIdx < visitOffsets.length; vIdx += 1) {
      const addMonths = visitOffsets[vIdx]!;
      const visitId = generateUuidV7();
      const visitDate = offsetIsoDate(startYear, startMonth, startDay, addMonths);
      const ageAtVisit = Number((baseAge - 2 + addMonths / 12).toFixed(1));
      const visitCode = addMonths === 0 ? 'BL' : `M${String(addMonths).padStart(2, '0')}`;
      const bundleCode: ClinicalBundleCode =
        vIdx === 0 && i < 6 ? 'memory_clinic_std' : 'screening_basic';

      visitRows.push({
        id: visitId,
        hospitalId: hosp.id,
        patientId,
        visitNo: vIdx + 1,
        visitCode,
        visitDate,
        ageAtVisit,
        bundleCode,
        informantRelation,
        status: 'completed',
        version: 1,
        createdAt: now,
        updatedAt: now,
      });

      const ctx: Partial<VisitContextSnapshot> = {
        visitId,
        visitDate,
        ageAtVisit,
        gender,
        eduYears,
        eduLevel,
        informantRelation,
      };

      const pushEvaluatedAssessment = (params: {
        scaleCode: string;
        answers: AnswerInput[];
        cacheKey?: string;
        status: 'submitted' | 'signed' | 'conflict';
        persistAnswers: boolean;
      }): string => {
        const svId = svIdByCode.get(params.scaleCode);
        if (!svId) return '';
        const assessmentId = generateUuidV7();
        const evalRes = params.cacheKey
          ? cachedEval(params.cacheKey, params.scaleCode, params.answers, ctx)
          : evaluateScaleByCode(params.scaleCode, params.answers, ctx);

        assessmentRows.push({
          id: assessmentId,
          hospitalId: hosp.id,
          visitId,
          patientId,
          scaleVersionId: svId,
          scaleCode: params.scaleCode,
          raterId: hosp.raterId,
          secondRaterId: null,
          reviewerId: params.status === 'signed' ? hosp.reviewerId : null,
          deliveryMode: 'clinician_direct',
          status: params.status,
          lastItemCode: null,
          pausedAt: null,
          elapsedMs: rng.int(180_000, 720_000),
          signedHash: null,
          signedSignature: null,
          signedAt: params.status === 'signed' ? now : null,
          version: params.status === 'signed' ? 2 : 1,
          createdAt: now,
          updatedAt: now,
        });

        scoreRows.push({
          id: generateUuidV7(),
          hospitalId: hosp.id,
          assessmentId,
          scaleCode: params.scaleCode,
          totalScore: evalRes.totalScore,
          exactFraction: evalRes.exactFraction,
          subscoresJson: evalRes.subscores as Record<string, unknown>,
          cutoffFlag: evalRes.cutoffFlag,
          needsReview: evalRes.needsReview,
          engineVersion: SCALE_ENGINE_VERSION,
          computedAt: now,
        });

        if (evalRes.needsReview) {
          amb01ReviewCount += 1;
        }

        if (params.persistAnswers) {
          for (const a of params.answers) {
            answerRows.push({
              id: generateUuidV7(),
              hospitalId: hosp.id,
              assessmentId,
              itemCode: a.itemCode,
              answerStatus: a.answerStatus,
              rawValue: a.rawValue ?? null,
              itemScore: evalRes.itemScores[a.itemCode] ?? null,
              promptLevel: null,
              responseMs: rng.int(1200, 4500),
              isCurrent: true,
              actorId: hosp.raterId,
              createdAt: now,
            });
          }
        }
        return assessmentId;
      };

      const isLatestVisit = vIdx === visitOffsets.length - 1;
      const baseStatus: 'signed' | 'submitted' =
        !isLatestVisit || i % 3 !== 0 ? 'signed' : 'submitted';

      // 核心 5 表（全部严格经 @ad/scale-engine 正向算分）
      const mocabId = pushEvaluatedAssessment({
        scaleCode: 'mocab',
        answers: buildMocabAnswersForStage(stage, vIdx),
        cacheKey: `mocab:${stage}:${vIdx}:${eduLevel}`,
        status: i < 2 && isLatestVisit ? 'conflict' : baseStatus,
        persistAnswers: writeDetailedAnswers,
      });
      pushEvaluatedAssessment({
        scaleCode: 'mmse',
        answers: buildMmseAnswersForStage(stage, vIdx),
        cacheKey: `mmse:${stage}:${vIdx}:${eduLevel}`,
        status: baseStatus,
        persistAnswers: writeDetailedAnswers && vIdx === 0,
      });
      pushEvaluatedAssessment({
        scaleCode: 'scd_q9',
        answers: buildScdAnswersForStage(stage),
        cacheKey: `scd:${stage}`,
        status: baseStatus,
        persistAnswers: writeDetailedAnswers && vIdx === 0,
      });
      pushEvaluatedAssessment({
        scaleCode: 'gds15',
        answers: buildGds15AnswersForStage(stage),
        cacheKey: `gds15:${stage}`,
        status: baseStatus,
        persistAnswers: false,
      });
      pushEvaluatedAssessment({
        scaleCode: 'faq',
        answers: buildFaqAnswersForStage(stage),
        cacheKey: `faq:${stage}`,
        status: baseStatus,
        persistAnswers: false,
      });

      // 预置 2 例待裁决同题同步冲突（挂在主示范院区前 2 位患者的最新 MoCA-B）
      if (i < 2 && isLatestVisit && mocabId) {
        conflictRows.push({
          id: generateUuidV7(),
          hospitalId: hosp.id,
          recordType: 'conflict',
          entityType: 'answer_event',
          entityId: generateUuidV7(),
          assessmentId: mocabId,
          itemCode: 'fruit_count',
          idempotencyKey: generateUuidV7(),
          syncSeq: null,
          baseVersion: 1,
          localPayloadJson: {
            itemCode: 'fruit_count',
            answerStatus: 'answered',
            rawValue: 11,
            note: '诊室 2 号机离线录入（核对录音后为 11 个水果）',
          },
          serverPayloadJson: {
            itemCode: 'fruit_count',
            answerStatus: 'answered',
            rawValue: 9,
            note: '诊室 1 号机先前已提交 9 个水果',
          },
          status: 'conflict',
          retryCount: 0,
          createdAt: now,
          updatedAt: now,
        });
        openConflictCount += 1;
      }

      // 预置 CDR（含前 2 例主示范院区经典 AMB-01 规则冲突 M=0, [0,0,0,1,1] -> needsReview=true）
      if (vIdx === 0 && (i < 6 || i % 4 === 0)) {
        const isAmb01 = i === 0 || i === 1 || (options.patientCount >= 100 && i % 200 === 50);
        const cdrDomains: [number, number, number, number, number, number] = isAmb01
          ? [0, 0, 0, 0, 1, 1]
          : buildCdrDomainsForStage(stage);
        pushEvaluatedAssessment({
          scaleCode: 'cdr',
          answers: buildCdrDomainAnswers(cdrDomains),
          cacheKey: isAmb01 ? 'cdr:amb01' : `cdr:${stage}`,
          status: isAmb01 ? 'submitted' : baseStatus,
          persistAnswers: isAmb01,
        });
      }

      // 预置 ADAS-Cog 精确 5/3 分数案例 + ECog 全缺省防除零案例
      if (i === 0 && vIdx === 0) {
        pushEvaluatedAssessment({
          scaleCode: 'adas_cog',
          answers: buildAdasExact5ThirdsAnswers(),
          status: 'signed',
          persistAnswers: true,
        });
      }
      if (i === 1 && vIdx === 0) {
        pushEvaluatedAssessment({
          scaleCode: 'ecog',
          answers: buildEcogAllMissingAnswers(),
          status: 'submitted',
          persistAnswers: true,
        });
      }
    }
  }

  // 4. 分批写入数据库并为主院区追加一条合法哈希链审计记录
  await database.withSystemBypassTx(async (tx: AnyPgDrizzleDb) => {
    await insertInChunks(patientRows, 200, async (chunk) => {
      await tx.insert(patients).values(chunk).onConflictDoNothing({ target: patients.id });
    });
    await insertInChunks(piiRows, 200, async (chunk) => {
      await tx
        .insert(patientPii)
        .values(chunk)
        .onConflictDoNothing({ target: patientPii.patientId });
    });
    await insertInChunks(visitRows, 200, async (chunk) => {
      await tx.insert(visits).values(chunk).onConflictDoNothing({ target: visits.id });
    });
    await insertInChunks(assessmentRows, 200, async (chunk) => {
      await tx.insert(assessments).values(chunk).onConflictDoNothing({ target: assessments.id });
    });
    await insertInChunks(scoreRows, 200, async (chunk) => {
      await tx
        .insert(assessmentScores)
        .values(chunk)
        .onConflictDoNothing({ target: assessmentScores.assessmentId });
    });
    await insertInChunks(answerRows, 300, async (chunk) => {
      await tx.insert(answerEvents).values(chunk).onConflictDoNothing({ target: answerEvents.id });
    });
    if (conflictRows.length > 0) {
      for (const c of conflictRows) {
        c.syncSeq = await database.allocateSyncSeq(tx);
      }
      await tx.insert(syncOutboxConflicts).values(conflictRows);
    }

    // 为主院区追加一条规范哈希链初始化审计日志
    const primary = hospitalEntries[0]!;
    const existingAudit = await tx
      .select({ total: count() })
      .from(auditLogs)
      .where(eq(auditLogs.hospitalId, primary.id));
    if (Number(existingAudit[0]?.total ?? 0) === 0) {
      const createdAt = nowIso();
      const diffSummaryJson = {
        seededPatients: patientRows.length,
        seededVisits: visitRows.length,
        seededAssessments: assessmentRows.length,
        openConflicts: openConflictCount,
        amb01Cases: amb01ReviewCount,
      };
      const recordHash = computeAuditRecordHash({
        prevHash: GENESIS_AUDIT_HASH,
        hospitalId: primary.id,
        actorId: primary.raterId,
        actionType: 'admin.hospital_manage',
        targetType: 'demo_cohort',
        targetId: primary.id,
        diffSummaryJson,
        createdAt,
      });
      await tx.insert(auditLogs).values({
        id: generateUuidV7(),
        hospitalId: primary.id,
        actorId: primary.raterId,
        deviceId: 'server-seed',
        actionType: 'admin.hospital_manage',
        targetType: 'demo_cohort',
        targetId: primary.id,
        diffSummaryJson,
        prevHash: GENESIS_AUDIT_HASH,
        recordHash,
        clientIp: '127.0.0.1',
        createdAt,
      });
    }
  });

  return {
    hospitalCount: hospitalEntries.length,
    patientCount: patientRows.length,
    visitCount: visitRows.length,
    assessmentCount: assessmentRows.length,
    scoreCount: scoreRows.length,
    openConflictCount,
    amb01ReviewCount,
    elapsedMs: Math.round(performance.now() - start),
  };
}
