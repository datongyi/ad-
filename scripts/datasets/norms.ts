import { deriveEduLevel, type EduLevelCode, type GenderCode } from '@ad/shared-types';

export type ClinicalStage = 'CN' | 'SCD' | 'aMCI' | 'mild_ad' | 'moderate_severe_ad';

export interface ScaleCatalogMeta {
  scaleCode: string;
  scaleName: string;
  category:
    | 'baseline_history'
    | 'scd_screening'
    | 'core_cognition'
    | 'neuropsych_specific'
    | 'mood_neuropsych'
    | 'function_sleep'
    | 'handedness_context';
  fieldCount: number;
  maxScore: number | null;
  minScore: number;
  step: number;
  sampleItemCodes: readonly string[];
}

/**
 * 全量 26 份临床量表元数据目录（严格对齐 fields.csv 26 表 / 943 字段规范编码）
 */
export const CANONICAL_26_SCALES: readonly ScaleCatalogMeta[] = [
  {
    scaleCode: 'baseline_profile',
    scaleName: '基线人口学与既往史',
    category: 'baseline_history',
    fieldCount: 94,
    maxScore: null,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['base.edu_years', 'base.hypertension', 'base.family_history'],
  },
  {
    scaleCode: 'present_illness',
    scaleName: '现病史摘要',
    category: 'baseline_history',
    fieldCount: 3,
    maxScore: null,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['pi.chief_complaint', 'pi.onset_months', 'pi.course'],
  },
  {
    scaleCode: 'exam_diagnosis',
    scaleName: '查体与临床诊断',
    category: 'baseline_history',
    fieldCount: 27,
    maxScore: null,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['dx.neuro_exam', 'dx.mri_mta', 'dx.clinical_stage'],
  },
  {
    scaleCode: 'scd_q9',
    scaleName: 'SCD-Q9 主观认知下降问卷',
    category: 'scd_screening',
    fieldCount: 10,
    maxScore: 9,
    minScore: 0,
    step: 1,
    sampleItemCodes: [
      'scd.q1',
      'scd.q2',
      'scd.q3',
      'scd.q4',
      'scd.q5',
      'scd.q6',
      'scd.q7',
      'scd.q8',
      'scd.q9',
    ],
  },
  {
    scaleCode: 'structured_interview',
    scaleName: 'SCD 结构化认知访谈',
    category: 'scd_screening',
    fieldCount: 56,
    maxScore: null,
    minScore: 0,
    step: 1,
    sampleItemCodes: [
      'si.topic_a_has',
      'si.topic_a_onset',
      'si.topic_b_has',
      'si.informant_confirm',
    ],
  },
  {
    scaleCode: 'mmse',
    scaleName: 'MMSE 简易精神状态检查',
    category: 'core_cognition',
    fieldCount: 31,
    maxScore: 30,
    minScore: 0,
    step: 1,
    sampleItemCodes: [
      'mmse.orient_time',
      'mmse.orient_place',
      'mmse.serial7_1',
      'mmse.recall_3',
      'mmse.pentagon',
    ],
  },
  {
    scaleCode: 'mocab',
    scaleName: 'MoCA-B 蒙特利尔认知评估基础版',
    category: 'core_cognition',
    fieldCount: 33,
    maxScore: 30,
    minScore: 0,
    step: 1,
    sampleItemCodes: [
      'mocab.exec_trail',
      'mocab.fluency',
      'mocab.orient',
      'mocab.calc',
      'mocab.delay_word_1',
      'mocab.delay_word_2',
    ],
  },
  {
    scaleCode: 'cdr',
    scaleName: 'CDR 临床痴呆评定量表',
    category: 'core_cognition',
    fieldCount: 124,
    maxScore: 18,
    minScore: 0,
    step: 0.5,
    sampleItemCodes: [
      'cdr.memory',
      'cdr.orientation',
      'cdr.judgment',
      'cdr.community',
      'cdr.home_hobbies',
      'cdr.personal_care',
    ],
  },
  {
    scaleCode: 'adas_cog',
    scaleName: 'ADAS-Cog 12项认知评定',
    category: 'core_cognition',
    fieldCount: 156,
    maxScore: 75,
    minScore: 0,
    step: 0.01,
    sampleItemCodes: [
      'adas.q1_t1',
      'adas.q1_t2',
      'adas.q1_t3',
      'adas.q2_naming',
      'adas.q7_recognition',
      'adas.q8_reminder',
    ],
  },
  {
    scaleCode: 'avlt',
    scaleName: 'AVLT-H 华山版听觉词语学习测验',
    category: 'neuropsych_specific',
    fieldCount: 41,
    maxScore: 36,
    minScore: 0,
    step: 1,
    sampleItemCodes: [
      'avlt.n1',
      'avlt.n2',
      'avlt.n3',
      'avlt.n4_5min',
      'avlt.n5_20min',
      'avlt.recognition',
    ],
  },
  {
    scaleCode: 'bnt',
    scaleName: 'BNT-30 波士顿命名测验',
    category: 'neuropsych_specific',
    fieldCount: 91,
    maxScore: 30,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['bnt.item_01', 'bnt.item_14', 'bnt.item_30'],
  },
  {
    scaleCode: 'vft',
    scaleName: 'VFT 言语流畅性测验',
    category: 'neuropsych_specific',
    fieldCount: 5,
    maxScore: 60,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['vft.q1_15s', 'vft.q2_30s', 'vft.q3_45s', 'vft.q4_60s'],
  },
  {
    scaleCode: 'stt',
    scaleName: 'STT-A/B 形状连线测验',
    category: 'neuropsych_specific',
    fieldCount: 4,
    maxScore: 300,
    minScore: 10,
    step: 1,
    sampleItemCodes: ['stt.a_seconds', 'stt.a_errors', 'stt.b_seconds', 'stt.b_errors'],
  },
  {
    scaleCode: 'logical_memory',
    scaleName: '逻辑记忆测验（含30分钟延时）',
    category: 'neuropsych_specific',
    fieldCount: 8,
    maxScore: 25,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['lm.immediate_units', 'lm.delay30_units'],
  },
  {
    scaleCode: 'mes',
    scaleName: 'MES 记忆与执行筛查量表',
    category: 'neuropsych_specific',
    fieldCount: 28,
    maxScore: 100,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['mes.memory_sub', 'mes.executive_sub'],
  },
  {
    scaleCode: 'hamd17',
    scaleName: 'HAMD-17 汉密尔顿抑郁量表',
    category: 'mood_neuropsych',
    fieldCount: 18,
    maxScore: 52,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['hamd.q1_mood', 'hamd.q2_guilt', 'hamd.q4_insomnia'],
  },
  {
    scaleCode: 'hama14',
    scaleName: 'HAMA-14 汉密尔顿焦虑量表',
    category: 'mood_neuropsych',
    fieldCount: 15,
    maxScore: 56,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['hama.q1_anxious', 'hama.q2_tension', 'hama.q5_cognitive'],
  },
  {
    scaleCode: 'gds15',
    scaleName: 'GDS-15 老年抑郁量表',
    category: 'mood_neuropsych',
    fieldCount: 31,
    maxScore: 15,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['gds.q1', 'gds.q2', 'gds.q5', 'gds.q7', 'gds.q11', 'gds.q13'],
  },
  {
    scaleCode: 'npi',
    scaleName: 'NPI 神经精神问卷',
    category: 'mood_neuropsych',
    fieldCount: 64,
    maxScore: 144,
    minScore: 0,
    step: 1,
    sampleItemCodes: [
      'npi.delusion_has',
      'npi.delusion_freq',
      'npi.delusion_sev',
      'npi.delusion_distress',
    ],
  },
  {
    scaleCode: 'faq',
    scaleName: 'FAQ 功能活动问卷',
    category: 'function_sleep',
    fieldCount: 14,
    maxScore: 30,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['faq.q1_bills', 'faq.q2_taxes', 'faq.q3_shopping', 'faq.q10_travel'],
  },
  {
    scaleCode: 'ecog',
    scaleName: 'ECog 日常认知量表',
    category: 'function_sleep',
    fieldCount: 16,
    maxScore: 4,
    minScore: 1,
    step: 0.01,
    sampleItemCodes: ['ecog.mem_1', 'ecog.mem_2', 'ecog.lang_1', 'ecog.exec_1'],
  },
  {
    scaleCode: 'psqi',
    scaleName: 'PSQI 匹兹堡睡眠质量指数',
    category: 'function_sleep',
    fieldCount: 34,
    maxScore: 21,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['psqi.bedtime', 'psqi.latency_min', 'psqi.waketime', 'psqi.sleep_hours'],
  },
  {
    scaleCode: 'rbdsq',
    scaleName: 'RBDSQ 快速眼动期睡眠行为问卷',
    category: 'function_sleep',
    fieldCount: 15,
    maxScore: 13,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['rbdsq.q1', 'rbdsq.q6_parent', 'rbdsq.q6_1'],
  },
  {
    scaleCode: 'ess',
    scaleName: 'ESS 爱泼沃斯嗜睡量表',
    category: 'function_sleep',
    fieldCount: 8,
    maxScore: 24,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['ess.q1_reading', 'ess.q2_tv', 'ess.q8_traffic'],
  },
  {
    scaleCode: 'handedness',
    scaleName: '爱丁堡利手量表',
    category: 'handedness_context',
    fieldCount: 11,
    maxScore: 100,
    minScore: -100,
    step: 1,
    sampleItemCodes: ['hand.writing', 'hand.drawing', 'hand.scissors'],
  },
  {
    scaleCode: 'scenario',
    scaleName: 'H16 情景选择参照表',
    category: 'handedness_context',
    fieldCount: 6,
    maxScore: null,
    minScore: 0,
    step: 1,
    sampleItemCodes: ['scen.item_1', 'scen.item_3', 'scen.item_4', 'scen.item_5', 'scen.item_6'],
  },
] as const;

export interface StageNormProfile {
  stage: ClinicalStage;
  populationWeight: number;
  mocabMean: number;
  mocabSd: number;
  mmseMean: number;
  mmseSd: number;
  scdQ9Mean: number;
  scdQ9Sd: number;
  cdrSbMean: number;
  cdrSbSd: number;
  adasMean: number;
  adasSd: number;
  faqMean: number;
  faqSd: number;
  mesMean: number;
  mesSd: number;
  gdsMean: number;
  gdsSd: number;
  annualMmseDelta: number;
  annualCdrSbDelta: number;
  unableRate: number;
  interruptedRate: number;
}

/**
 * 整合自 CHARLS / 华山常模（Chen/Guo）/ 宣武 SILCODE / ADNI 公开发表统计参数的临床常模校准表
 */
export const STAGE_NORM_PROFILES: Record<ClinicalStage, StageNormProfile> = {
  CN: {
    stage: 'CN',
    populationWeight: 0.24,
    mocabMean: 25.5,
    mocabSd: 2.1,
    mmseMean: 28.6,
    mmseSd: 1.2,
    scdQ9Mean: 1.5,
    scdQ9Sd: 1.2,
    cdrSbMean: 0.0,
    cdrSbSd: 0.2,
    adasMean: 6.5,
    adasSd: 2.8,
    faqMean: 0.4,
    faqSd: 0.9,
    mesMean: 87.5,
    mesSd: 6.0,
    gdsMean: 2.4,
    gdsSd: 1.8,
    annualMmseDelta: -0.1,
    annualCdrSbDelta: 0.05,
    unableRate: 0.005,
    interruptedRate: 0.005,
  },
  SCD: {
    stage: 'SCD',
    populationWeight: 0.22,
    mocabMean: 24.8,
    mocabSd: 2.3,
    mmseMean: 28.2,
    mmseSd: 1.4,
    scdQ9Mean: 5.5,
    scdQ9Sd: 1.6,
    cdrSbMean: 0.25,
    cdrSbSd: 0.35,
    adasMean: 7.8,
    adasSd: 3.1,
    faqMean: 0.8,
    faqSd: 1.3,
    mesMean: 84.0,
    mesSd: 6.8,
    gdsMean: 4.1,
    gdsSd: 2.5,
    annualMmseDelta: -0.35,
    annualCdrSbDelta: 0.2,
    unableRate: 0.01,
    interruptedRate: 0.01,
  },
  aMCI: {
    stage: 'aMCI',
    populationWeight: 0.28,
    mocabMean: 20.5,
    mocabSd: 2.8,
    mmseMean: 26.5,
    mmseSd: 2.1,
    scdQ9Mean: 5.2,
    scdQ9Sd: 2.0,
    cdrSbMean: 1.5,
    cdrSbSd: 0.8,
    adasMean: 13.5,
    adasSd: 4.8,
    faqMean: 3.6,
    faqSd: 3.5,
    mesMean: 71.5,
    mesSd: 7.5,
    gdsMean: 4.8,
    gdsSd: 2.9,
    annualMmseDelta: -1.5,
    annualCdrSbDelta: 0.75,
    unableRate: 0.03,
    interruptedRate: 0.02,
  },
  mild_ad: {
    stage: 'mild_ad',
    populationWeight: 0.18,
    mocabMean: 15.2,
    mocabSd: 3.5,
    mmseMean: 21.8,
    mmseSd: 2.9,
    scdQ9Mean: 4.8,
    scdQ9Sd: 2.4,
    cdrSbMean: 4.5,
    cdrSbSd: 1.6,
    adasMean: 25.0,
    adasSd: 6.5,
    faqMean: 12.5,
    faqSd: 5.8,
    mesMean: 54.0,
    mesSd: 9.5,
    gdsMean: 5.5,
    gdsSd: 3.2,
    annualMmseDelta: -3.2,
    annualCdrSbDelta: 1.8,
    unableRate: 0.08,
    interruptedRate: 0.05,
  },
  moderate_severe_ad: {
    stage: 'moderate_severe_ad',
    populationWeight: 0.08,
    mocabMean: 8.5,
    mocabSd: 4.0,
    mmseMean: 13.5,
    mmseSd: 4.5,
    scdQ9Mean: 4.2,
    scdQ9Sd: 2.6,
    cdrSbMean: 10.5,
    cdrSbSd: 3.2,
    adasMean: 44.0,
    adasSd: 10.0,
    faqMean: 23.5,
    faqSd: 4.5,
    mesMean: 30.0,
    mesSd: 12.0,
    gdsMean: 6.2,
    gdsSd: 3.5,
    annualMmseDelta: -4.5,
    annualCdrSbDelta: 2.5,
    unableRate: 0.22,
    interruptedRate: 0.12,
  },
};

/**
 * 华山医院 MoCA-BC 教育分层截断值（<=6年: 19, 7-12年: 22, >12年: 24，不擅自加教育分）
 */
export function evaluateMocabHuashanCutoff(score: number, eduLevel: EduLevelCode): string {
  const threshold =
    eduLevel === 'illiterate_or_primary' ? 19 : eduLevel === 'middle_or_high' ? 22 : 24;
  return score <= threshold ? 'below_huashan_cutoff' : 'within_huashan_norm';
}

export interface SeededRng {
  next(): number;
  normal(mean: number, sd: number): number;
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  weightedPick<T>(entries: readonly { item: T; weight: number }[]): T;
}

/**
 * 确定性伪随机数生成器（Mulberry32 + Box-Muller，保证 CI 与演示库 100% 可复现）
 */
export function createSeededRng(seed: number): SeededRng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const normal = (mean: number, sd: number): number => {
    const u1 = Math.max(next(), 1e-12);
    const u2 = next();
    const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    return mean + z0 * sd;
  };

  const int = (min: number, max: number): number => {
    return Math.floor(next() * (max - min + 1)) + min;
  };

  const pick = <T>(items: readonly T[]): T => {
    const idx = Math.floor(next() * items.length);
    const chosen = items[idx];
    if (chosen === undefined) {
      throw new Error('Cannot pick from empty array');
    }
    return chosen;
  };

  const weightedPick = <T>(entries: readonly { item: T; weight: number }[]): T => {
    const total = entries.reduce((acc, e) => acc + e.weight, 0);
    let cursor = next() * total;
    for (const entry of entries) {
      cursor -= entry.weight;
      if (cursor <= 0) {
        return entry.item;
      }
    }
    const last = entries[entries.length - 1];
    if (!last) {
      throw new Error('Cannot pick from empty weighted list');
    }
    return last.item;
  };

  return { next, normal, int, pick, weightedPick };
}

export function clampRounded(val: number, min: number, max: number, step = 1): number {
  const clamped = Math.min(max, Math.max(min, val));
  const stepped = Math.round(clamped / step) * step;
  return Number(stepped.toFixed(step < 1 ? 2 : 0));
}

/**
 * 依据 CHARLS 全国老年人口结构生成模拟受试者基础人口学特征（零真实患者信息）
 */
export function sampleCharlsDemographics(rng: SeededRng): {
  gender: GenderCode;
  birthYear: number;
  eduYears: number;
  eduLevel: EduLevelCode;
  informantRelation: string;
} {
  const gender: GenderCode = rng.next() < 0.53 ? 'female' : 'male';
  const age = clampRounded(rng.normal(71.5, 7.2), 55, 89, 1);
  const birthYear = 2026 - age;

  // CHARLS 三档受教育比例：<=6 年 ~37%，7-12 年 ~43%，>12 年 ~20%
  const eduTier = rng.weightedPick<EduLevelCode>([
    { item: 'illiterate_or_primary', weight: 0.37 },
    { item: 'middle_or_high', weight: 0.43 },
    { item: 'college_plus', weight: 0.2 },
  ]);
  const eduYears =
    eduTier === 'illiterate_or_primary'
      ? rng.int(0, 6)
      : eduTier === 'middle_or_high'
        ? rng.int(7, 12)
        : rng.int(13, 19);

  const informantRelation = rng.weightedPick([
    { item: '配偶', weight: 0.48 },
    { item: '子女', weight: 0.36 },
    { item: '兄弟姐妹', weight: 0.06 },
    { item: '照护者', weight: 0.05 },
    { item: '无知情者', weight: 0.05 },
  ]);

  return {
    gender,
    birthYear,
    eduYears,
    eduLevel: deriveEduLevel(eduYears),
    informantRelation,
  };
}
