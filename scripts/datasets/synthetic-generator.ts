import { SCALE_CODES, SCALE_ENGINE_VERSION } from '@ad/scale-engine';
import {
  deriveEduLevel,
  type AnswerStatus,
  type ClinicalBundleCode,
  type DeliveryMode,
  type EduLevelCode,
  type GenderCode,
  type VisitContextSnapshot,
} from '@ad/shared-types';
import {
  STAGE_NORM_PROFILES,
  createSeededRng,
  sampleCharlsDemographics,
  type ClinicalStage,
  type SeededRng,
} from './norms.js';
import { synthesizeAndEvaluateScale } from './scale-answer-synthesizer.js';

export interface SyntheticAnswerDraft {
  itemCode: string;
  answerStatus: AnswerStatus;
  rawValue: unknown;
  itemScore: string | null;
  promptLevel: number | null;
  responseMs: number | null;
}

export interface SyntheticConflictDetail {
  itemCode: string;
  localPayloadJson: Record<string, unknown>;
  serverPayloadJson: Record<string, unknown>;
}

export interface SyntheticAssessmentDraft {
  caseTag: string;
  scaleCode: string;
  engineVersion: string;
  deliveryMode: DeliveryMode;
  status: 'draft' | 'submitted' | 'signed' | 'returned' | 'conflict';
  dualBlind: boolean;
  totalScore: string | null;
  exactFraction: string | null;
  subscoresJson: Record<string, unknown>;
  cutoffFlag: string | null;
  needsReview: boolean;
  answers: SyntheticAnswerDraft[];
  hasConflict?: boolean;
  conflictDetail?: SyntheticConflictDetail;
}

export interface SyntheticVisitDraft {
  visitNo: number;
  visitCode: string;
  visitDate: string;
  ageAtVisit: number;
  bundleCode: ClinicalBundleCode;
  informantRelation: string | null;
  assessments: SyntheticAssessmentDraft[];
}

export interface SyntheticPatientDraft {
  hospitalCode: string;
  localMrn: string;
  syntheticFullName: string;
  syntheticBirthDate: string;
  gender: GenderCode;
  birthYear: number;
  eduYears: number;
  eduLevel: EduLevelCode;
  defaultInformantRelation: string | null;
  stage: ClinicalStage;
  consentResearch: boolean;
  visits: SyntheticVisitDraft[];
}

export interface GeneratedCohortBundle {
  seed: number;
  engineVersion: string;
  hospitals: ReadonlyArray<{ code: string; name: string }>;
  patients: SyntheticPatientDraft[];
  stats: {
    patientCount: number;
    visitCount: number;
    assessmentCount: number;
    answerEventCount: number;
    conflictCount: number;
    cdrAmb01Count: number;
    coveredScaleCodes: string[];
  };
}

/**
 * 3 家示范模拟医院（首院 HOSP-001 与 apps/server 默认院区 100% 对齐，开箱登录即可见完整纵向数据与冲突）
 */
export const DEMO_HOSPITALS = [
  { code: 'HOSP-001', name: '知衡示范神经内科医院' },
  { code: 'HOSP-HS', name: '华山神经内科示范院区' },
  { code: 'HOSP-SQ', name: '社区早期筛查中心' },
] as const;

const SYNTHETIC_SURNAMES = ['张', '王', '李', '赵', '陈', '刘', '杨', '黄', '周', '吴', '徐', '孙'];
const SYNTHETIC_GIVEN_NAMES = [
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

function makeSyntheticName(rng: SeededRng, index: number): string {
  return `测试_${rng.pick(SYNTHETIC_SURNAMES)}${rng.pick(SYNTHETIC_GIVEN_NAMES)}_${String(index + 1).padStart(4, '0')}`;
}

function makeSyntheticBirthDate(birthYear: number, rng: SeededRng): string {
  const month = String(rng.int(1, 12)).padStart(2, '0');
  const day = String(rng.int(1, 28)).padStart(2, '0');
  return `${birthYear}-${month}-${day}`;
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

function toAssessmentDraft(params: {
  caseTag: string;
  scaleCode: string;
  stage: ClinicalStage;
  visitContext: VisitContextSnapshot;
  rng: SeededRng;
  deliveryMode: DeliveryMode;
  status: SyntheticAssessmentDraft['status'];
  dualBlind?: boolean;
  hasConflict?: boolean;
  conflictDetail?: SyntheticConflictDetail;
  synthOptions?: Parameters<typeof synthesizeAndEvaluateScale>[4];
}): SyntheticAssessmentDraft {
  const outcome = synthesizeAndEvaluateScale(
    params.scaleCode,
    params.stage,
    params.visitContext,
    params.rng,
    params.synthOptions,
  );
  const ev = outcome.evaluation;

  const answers: SyntheticAnswerDraft[] = outcome.answers.map((a) => ({
    itemCode: a.itemCode,
    answerStatus: a.answerStatus,
    rawValue: a.rawValue ?? null,
    itemScore: ev.itemScores[a.itemCode] ?? null,
    promptLevel: a.promptLevel ?? null,
    responseMs: a.responseMs ?? null,
  }));

  const conflictDetail =
    params.hasConflict && !params.conflictDetail
      ? buildDefaultConflictDetail(params.scaleCode, answers)
      : params.conflictDetail;

  return {
    caseTag: params.caseTag,
    scaleCode: params.scaleCode,
    engineVersion: ev.engineVersion,
    deliveryMode: params.deliveryMode,
    status: params.hasConflict ? 'conflict' : params.status,
    dualBlind: params.dualBlind ?? false,
    totalScore: ev.totalScore,
    exactFraction: ev.exactFraction,
    subscoresJson: {
      ...ev.subscores,
      ...(ev.ambiguityCandidates.length > 0 ? { ambiguityCandidates: ev.ambiguityCandidates } : {}),
    },
    cutoffFlag: ev.cutoffFlag,
    needsReview: ev.needsReview,
    answers,
    hasConflict: params.hasConflict,
    conflictDetail,
  };
}

function buildDefaultConflictDetail(
  scaleCode: string,
  answers: readonly SyntheticAnswerDraft[],
): SyntheticConflictDetail {
  if (scaleCode === 'mocab') {
    return {
      itemCode: 'recall.free',
      localPayloadJson: {
        itemCode: 'recall.free',
        answerStatus: 'answered',
        rawValue: ['1', '2', '3'],
        sourceDevice: 'WIN11-CLINIC-OFFLINE-02',
      },
      serverPayloadJson: {
        itemCode: 'recall.free',
        answerStatus: 'answered',
        rawValue: ['1', '2'],
        sourceDevice: 'WIN11-CLINIC-MAIN-01',
      },
    };
  }
  const first = answers[0];
  return {
    itemCode: first?.itemCode ?? 'q1',
    localPayloadJson: {
      itemCode: first?.itemCode ?? 'q1',
      answerStatus: first?.answerStatus ?? 'answered',
      rawValue: first?.rawValue ?? '1',
      sourceDevice: 'WIN11-CLINIC-OFFLINE-02',
    },
    serverPayloadJson: {
      itemCode: first?.itemCode ?? 'q1',
      answerStatus: 'answered',
      rawValue: first?.rawValue === '1' ? '2' : '1',
      sourceDevice: 'WIN11-CLINIC-MAIN-01',
    },
  };
}

/**
 * 1) 60 例全 26 表功能与边界回归集（100% 经 @ad/scale-engine 正向计算，覆盖全部 26 表、10 态缺失、
 *    华山学历截断、ADAS 5/3 精确分数、CDR AMB-01、HAMA AMB-08、PSQI AMB-04、RBDSQ AMB-10、HAMD 双盲与跨院同号隔离）
 */
export function generateGolden60Dataset(seed = 20260401): GeneratedCohortBundle {
  const rng = createSeededRng(seed);
  const patients: SyntheticPatientDraft[] = [];

  const ctxG1: VisitContextSnapshot = {
    visitDate: '2026-01-15',
    ageAtVisit: 71.7,
    gender: 'female',
    eduYears: 9,
    eduLevel: deriveEduLevel(9),
    informantRelation: '配偶',
  };

  // Part A: G01–G26 逐表覆盖全部 26 张规范量表
  const partAAssessments: SyntheticAssessmentDraft[] = SCALE_CODES.map((scaleCode, idx) =>
    toAssessmentDraft({
      caseTag: `G${String(idx + 1).padStart(2, '0')}_${scaleCode}`,
      scaleCode,
      stage: 'aMCI',
      visitContext: ctxG1,
      rng,
      deliveryMode: scaleCode === 'mocab' ? 'dual_wired' : 'clinician_direct',
      status: 'signed',
      dualBlind: scaleCode === 'hamd17',
    }),
  );

  patients.push({
    hospitalCode: 'HOSP-001',
    localMrn: 'MRN-GOLDEN-26',
    syntheticFullName: '黄金全表测试_0001',
    syntheticBirthDate: '1954-05-18',
    gender: 'female',
    birthYear: 1954,
    eduYears: 9,
    eduLevel: deriveEduLevel(9),
    defaultInformantRelation: '配偶',
    stage: 'aMCI',
    consentResearch: true,
    visits: [
      {
        visitNo: 1,
        visitCode: 'bl',
        visitDate: ctxG1.visitDate,
        ageAtVisit: ctxG1.ageAtVisit,
        bundleCode: 'research_full_26',
        informantRelation: '配偶',
        assessments: partAAssessments,
      },
    ],
  });

  // Part B: G27–G34 8 例核心临床歧义与防错边界（全部直跑 @ad/scale-engine 触发真实判定）
  const ctxPrimary: VisitContextSnapshot = {
    visitDate: '2026-02-01',
    ageAtVisit: 76.5,
    gender: 'male',
    eduYears: 6,
    eduLevel: deriveEduLevel(6),
    informantRelation: '配偶',
  };
  const ctxMiddle: VisitContextSnapshot = {
    visitDate: '2026-02-01',
    ageAtVisit: 72.0,
    gender: 'female',
    eduYears: 12,
    eduLevel: deriveEduLevel(12),
    informantRelation: '配偶',
  };
  const ctxCollege: VisitContextSnapshot = {
    visitDate: '2026-02-05',
    ageAtVisit: 73.2,
    gender: 'female',
    eduYears: 16,
    eduLevel: deriveEduLevel(16),
    informantRelation: '子女',
  };

  const partBAssessments: SyntheticAssessmentDraft[] = [
    // G27: CDR AMB-01 真实规则冲突（M=0, 其余 0,0,0,1,1 -> SB=2, needsReview=true）
    toAssessmentDraft({
      caseTag: 'G27_cdr_amb01_conflict',
      scaleCode: 'cdr',
      stage: 'aMCI',
      visitContext: ctxPrimary,
      rng,
      deliveryMode: 'clinician_direct',
      status: 'submitted',
      synthOptions: { forceAmb01: true },
    }),
    // G28: GDS-15 五道反向题全答否（Q1/5/7/11/13）-> 精确总分 5
    toAssessmentDraft({
      caseTag: 'G28_gds15_reverse_items',
      scaleCode: 'gds15',
      stage: 'SCD',
      visitContext: ctxPrimary,
      rng,
      deliveryMode: 'dual_wired',
      status: 'signed',
      synthOptions: { forceGdsReverse: true },
    }),
    // G29: ECog-12 有效项为 0 防除零 -> totalScore=null, cutoffFlag='insufficient_items'
    toAssessmentDraft({
      caseTag: 'G29_ecog_zero_denominator',
      scaleCode: 'ecog',
      stage: 'mild_ad',
      visitContext: { ...ctxPrimary, informantRelation: null },
      rng,
      deliveryMode: 'informant_qr',
      status: 'submitted',
      synthOptions: { forceEcogZeroDenom: true },
    }),
    // G30: 全部 10 态 AnswerStatus 覆盖
    toAssessmentDraft({
      caseTag: 'G30_all_10_answer_statuses',
      scaleCode: 'structured_interview',
      stage: 'aMCI',
      visitContext: ctxPrimary,
      rng,
      deliveryMode: 'clinician_direct',
      status: 'draft',
      synthOptions: { forceAll10Statuses: true },
    }),
    // G31: ADAS-Cog Q1 三轮遗漏 1,2,2 -> 精确有理数 5/3 与总分非整除双轨留痕 + 同题离线冲突
    toAssessmentDraft({
      caseTag: 'G31_adas_exact_fraction_conflict',
      scaleCode: 'adas_cog',
      stage: 'aMCI',
      visitContext: ctxPrimary,
      rng,
      deliveryMode: 'clinician_direct',
      status: 'conflict',
      hasConflict: true,
      conflictDetail: {
        itemCode: 'q1_r2[w02].recalled',
        localPayloadJson: {
          itemCode: 'q1_r2[w02].recalled',
          answerStatus: 'answered',
          rawValue: '0',
          sourceDevice: 'WIN11-OFFLINE-CLINIC-02',
        },
        serverPayloadJson: {
          itemCode: 'q1_r2[w02].recalled',
          answerStatus: 'answered',
          rawValue: '1',
          sourceDevice: 'WIN11-CLINIC-01',
        },
      },
      synthOptions: { forceExact5Over3: true },
    }),
    // G32–G34: MoCA-B 华山医院三档学历截断精确边界（19 / 22 / 24，零教育加分）
    toAssessmentDraft({
      caseTag: 'G32_mocab_cutoff_primary_19',
      scaleCode: 'mocab',
      stage: 'aMCI',
      visitContext: ctxPrimary,
      rng,
      deliveryMode: 'paper_photo',
      status: 'signed',
      synthOptions: { mocabTargetOverride: 19 },
    }),
    toAssessmentDraft({
      caseTag: 'G33_mocab_cutoff_middle_22',
      scaleCode: 'mocab',
      stage: 'aMCI',
      visitContext: ctxMiddle,
      rng,
      deliveryMode: 'dual_wired',
      status: 'signed',
      synthOptions: { mocabTargetOverride: 22 },
    }),
    toAssessmentDraft({
      caseTag: 'G34_mocab_cutoff_college_24',
      scaleCode: 'mocab',
      stage: 'aMCI',
      visitContext: ctxCollege,
      rng,
      deliveryMode: 'dual_wired',
      status: 'signed',
      synthOptions: { mocabTargetOverride: 24 },
    }),
  ];

  // Part C: G35–G60 补齐全 26 表第二变体（含 HAMA AMB-08 / PSQI AMB-04 / RBDSQ AMB-10 / 离线冲突，凑足严格 60 例）
  for (let i = 0; i < SCALE_CODES.length; i += 1) {
    const scaleCode = SCALE_CODES[i]!;
    const caseNo = 35 + i;
    partBAssessments.push(
      toAssessmentDraft({
        caseTag: `G${caseNo}_${scaleCode}_edge`,
        scaleCode,
        stage: i % 2 === 0 ? 'mild_ad' : 'SCD',
        visitContext: i % 2 === 0 ? ctxPrimary : ctxCollege,
        rng,
        deliveryMode: i % 3 === 0 ? 'paper_photo' : 'clinician_direct',
        status: i % 7 === 0 ? 'conflict' : 'signed',
        dualBlind: scaleCode === 'hamd17',
        hasConflict: i % 7 === 0,
        synthOptions: {
          forceHama7Amb08: scaleCode === 'hama14',
          forcePsqi60mAmb04: scaleCode === 'psqi',
          forceRbdsqQ6Amb10: scaleCode === 'rbdsq',
        },
      }),
    );
  }

  // 跨院同号隔离样例（HOSP-001 MRN-007 vs HOSP-HS MRN-007）
  patients.push(
    {
      hospitalCode: 'HOSP-001',
      localMrn: 'MRN-007',
      syntheticFullName: '跨院同号测试_总院_0007',
      syntheticBirthDate: '1949-08-08',
      gender: 'male',
      birthYear: 1949,
      eduYears: 6,
      eduLevel: deriveEduLevel(6),
      defaultInformantRelation: '配偶',
      stage: 'mild_ad',
      consentResearch: true,
      visits: [
        {
          visitNo: 1,
          visitCode: 'bl',
          visitDate: ctxPrimary.visitDate,
          ageAtVisit: ctxPrimary.ageAtVisit,
          bundleCode: 'memory_clinic_std',
          informantRelation: '配偶',
          assessments: partBAssessments.slice(0, 17),
        },
      ],
    },
    {
      hospitalCode: 'HOSP-HS',
      localMrn: 'MRN-007',
      syntheticFullName: '跨院同号测试_华山_0007',
      syntheticBirthDate: '1952-11-20',
      gender: 'female',
      birthYear: 1952,
      eduYears: 16,
      eduLevel: deriveEduLevel(16),
      defaultInformantRelation: '子女',
      stage: 'SCD',
      consentResearch: true,
      visits: [
        {
          visitNo: 1,
          visitCode: 'bl',
          visitDate: ctxCollege.visitDate,
          ageAtVisit: ctxCollege.ageAtVisit,
          bundleCode: 'memory_clinic_std',
          informantRelation: '子女',
          assessments: partBAssessments.slice(17),
        },
      ],
    },
  );

  return summarizeCohort(seed, patients);
}

export interface DemoCohortOptions {
  patientCount?: number;
  seed?: number;
}

/**
 * 2) 1,000 例脱敏纵向演示库生成器（3 家模拟医院、CHARLS 年龄/学历分层、0/6/12/24 月多期随访、
 *    100% 经 @ad/scale-engine evaluateScaleByCode 正向算出、0 非法分、预置真实同题冲突与 CDR AMB-01 案例）
 */
export function generateDemoCohortDataset(options: DemoCohortOptions = {}): GeneratedCohortBundle {
  const patientCount = options.patientCount ?? 1000;
  const seed = options.seed ?? 20260402;
  const rng = createSeededRng(seed);

  const stageWeights = Object.values(STAGE_NORM_PROFILES).map((profile) => ({
    item: profile.stage,
    weight: profile.populationWeight,
  }));

  const hospitalWeights = [
    { item: 'HOSP-001', weight: 0.42 },
    { item: 'HOSP-HS', weight: 0.38 },
    { item: 'HOSP-SQ', weight: 0.2 },
  ];

  const patients: SyntheticPatientDraft[] = [];

  for (let i = 0; i < patientCount; i += 1) {
    // 保证首院 HOSP-001 前 6 位患者稳定覆盖纵向下滑曲线、CDR AMB-01 冲突、同题同步冲突与各阶段病例
    const hospitalCode = i < 6 ? 'HOSP-001' : rng.weightedPick(hospitalWeights);
    const demo = sampleCharlsDemographics(rng);
    const stage: ClinicalStage =
      i === 0
        ? 'aMCI'
        : i === 1
          ? 'mild_ad'
          : i === 2
            ? 'SCD'
            : i === 3
              ? 'CN'
              : rng.weightedPick(stageWeights);

    // 多期纵向随访：覆盖 0/6/12/24 月（前 4 名示例患者固定 4 期完整纵向趋势，中重度失访率更高）
    const maxWaves = stage === 'moderate_severe_ad' ? 2 : 4;
    const waveCount = i < 4 ? 4 : rng.int(1, maxWaves);
    const waveMonths = [0, 6, 12, 24].slice(0, waveCount);
    const baseYear = 2024;
    const baseMonth = i < 4 ? 3 : rng.int(1, 12);
    const baseDay = rng.int(1, 25);

    const visits: SyntheticVisitDraft[] = [];
    const informantRelation = demo.informantRelation === '无知情者' ? null : demo.informantRelation;

    for (let w = 0; w < waveMonths.length; w += 1) {
      const months = waveMonths[w]!;
      const yearsElapsed = months / 12;
      const visitDate = offsetIsoDate(baseYear, baseMonth, baseDay, months);
      const ageAtVisit = Number((2024 - demo.birthYear + yearsElapsed).toFixed(1));
      const visitCode = months === 0 ? 'bl' : `m${String(months).padStart(2, '0')}`;
      const bundleCode: ClinicalBundleCode =
        w === 0 ? (i % 15 === 0 ? 'research_full_26' : 'memory_clinic_std') : 'screening_basic';

      const visitContext: VisitContextSnapshot = {
        visitDate,
        ageAtVisit,
        gender: demo.gender,
        eduYears: demo.eduYears,
        eduLevel: demo.eduLevel,
        informantRelation,
      };

      const isGuaranteedAmb01 = (i === 0 && w === 0) || (i > 0 && i % 120 === 0 && w === 0);
      const isGuaranteedConflict = (i === 1 && w === 0) || (w === 0 && rng.next() < 0.02);

      const visitAssessments: SyntheticAssessmentDraft[] = [
        toAssessmentDraft({
          caseTag: `DEMO_P${i + 1}_${visitCode}_mocab`,
          scaleCode: 'mocab',
          stage,
          visitContext,
          rng,
          deliveryMode: stage === 'moderate_severe_ad' ? 'paper_photo' : 'dual_wired',
          status: isGuaranteedConflict ? 'conflict' : rng.next() < 0.85 ? 'signed' : 'submitted',
          hasConflict: isGuaranteedConflict,
          synthOptions: { yearsElapsed },
        }),
        toAssessmentDraft({
          caseTag: `DEMO_P${i + 1}_${visitCode}_mmse`,
          scaleCode: 'mmse',
          stage,
          visitContext,
          rng,
          deliveryMode: 'clinician_direct',
          status: 'signed',
          synthOptions: { yearsElapsed },
        }),
        toAssessmentDraft({
          caseTag: `DEMO_P${i + 1}_${visitCode}_scd_q9`,
          scaleCode: 'scd_q9',
          stage,
          visitContext,
          rng,
          deliveryMode: 'dual_wired',
          status: 'signed',
          synthOptions: { yearsElapsed },
        }),
      ];

      if (bundleCode !== 'screening_basic') {
        visitAssessments.push(
          toAssessmentDraft({
            caseTag: `DEMO_P${i + 1}_${visitCode}_cdr`,
            scaleCode: 'cdr',
            stage,
            visitContext,
            rng,
            deliveryMode: 'clinician_direct',
            status: isGuaranteedAmb01 ? 'submitted' : 'signed',
            synthOptions: { yearsElapsed, forceAmb01: isGuaranteedAmb01 },
          }),
          toAssessmentDraft({
            caseTag: `DEMO_P${i + 1}_${visitCode}_gds15`,
            scaleCode: 'gds15',
            stage,
            visitContext,
            rng,
            deliveryMode: 'dual_wired',
            status: 'signed',
            synthOptions: { yearsElapsed },
          }),
          toAssessmentDraft({
            caseTag: `DEMO_P${i + 1}_${visitCode}_faq`,
            scaleCode: 'faq',
            stage,
            visitContext,
            rng,
            deliveryMode: 'informant_qr',
            status: 'signed',
            synthOptions: { yearsElapsed },
          }),
          toAssessmentDraft({
            caseTag: `DEMO_P${i + 1}_${visitCode}_ecog`,
            scaleCode: 'ecog',
            stage,
            visitContext,
            rng,
            deliveryMode: 'informant_qr',
            status: 'signed',
            synthOptions: { yearsElapsed },
          }),
        );
      }

      if (bundleCode === 'research_full_26') {
        visitAssessments.push(
          toAssessmentDraft({
            caseTag: `DEMO_P${i + 1}_${visitCode}_adas_cog`,
            scaleCode: 'adas_cog',
            stage,
            visitContext,
            rng,
            deliveryMode: 'clinician_direct',
            status: 'signed',
            synthOptions: { yearsElapsed, forceExact5Over3: i === 0 },
          }),
          toAssessmentDraft({
            caseTag: `DEMO_P${i + 1}_${visitCode}_avlt`,
            scaleCode: 'avlt',
            stage,
            visitContext,
            rng,
            deliveryMode: 'clinician_direct',
            status: 'signed',
            synthOptions: { yearsElapsed },
          }),
          toAssessmentDraft({
            caseTag: `DEMO_P${i + 1}_${visitCode}_mes`,
            scaleCode: 'mes',
            stage,
            visitContext,
            rng,
            deliveryMode: 'clinician_direct',
            status: 'signed',
            synthOptions: { yearsElapsed },
          }),
        );
      }

      visits.push({
        visitNo: w + 1,
        visitCode,
        visitDate,
        ageAtVisit,
        bundleCode,
        informantRelation,
        assessments: visitAssessments,
      });
    }

    patients.push({
      hospitalCode,
      localMrn: `MRN-${hospitalCode.slice(5)}-${String(i + 1).padStart(6, '0')}`,
      syntheticFullName: makeSyntheticName(rng, i),
      syntheticBirthDate: makeSyntheticBirthDate(demo.birthYear, rng),
      gender: demo.gender,
      birthYear: demo.birthYear,
      eduYears: demo.eduYears,
      eduLevel: demo.eduLevel,
      defaultInformantRelation: informantRelation,
      stage,
      consentResearch: rng.next() < 0.96,
      visits,
    });
  }

  return summarizeCohort(seed, patients);
}

function summarizeCohort(seed: number, patients: SyntheticPatientDraft[]): GeneratedCohortBundle {
  let visitCount = 0;
  let assessmentCount = 0;
  let answerEventCount = 0;
  let conflictCount = 0;
  let cdrAmb01Count = 0;
  const scaleSet = new Set<string>();

  for (const p of patients) {
    visitCount += p.visits.length;
    for (const v of p.visits) {
      assessmentCount += v.assessments.length;
      for (const a of v.assessments) {
        scaleSet.add(a.scaleCode);
        answerEventCount += a.answers.length;
        if (a.hasConflict) conflictCount += 1;
        if (a.scaleCode === 'cdr' && a.needsReview) cdrAmb01Count += 1;
      }
    }
  }

  return {
    seed,
    engineVersion: SCALE_ENGINE_VERSION,
    hospitals: DEMO_HOSPITALS,
    patients,
    stats: {
      patientCount: patients.length,
      visitCount,
      assessmentCount,
      answerEventCount,
      conflictCount,
      cdrAmb01Count,
      coveredScaleCodes: [...scaleSet].sort(),
    },
  };
}
