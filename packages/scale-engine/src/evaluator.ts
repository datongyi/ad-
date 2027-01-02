import Decimal from 'decimal.js';
import {
  deriveEduLevel,
  type AmbiguityCandidate,
  type AnswerInput,
  type EduLevelCode,
  type ScaleDefinition,
  type ScaleEvaluationResult,
  type VisitContextSnapshot,
} from '@ad/shared-types';
import {
  AVLT_RECOGNITION_TARGET_KEYS,
  BNT_CARD_KEYS,
  GDS15_REVERSE_ITEMS,
  SCALE_ENGINE_VERSION,
} from './constants.js';
import { getScaleDefinition } from './definitions/index.js';
import {
  evaluateCdrGlobalDecision,
  evaluateMmseSerial7Chain,
  formatDecimal,
  formatExactRational,
  isValidCdrLevel,
  parseTimeOfDaySeconds,
  scoreAdasQ8FromReminders,
} from './helpers.js';
import { evaluateSkipState, type AnswerMap } from './skip-logic.js';
import { buildCompletionSummary } from './validator.js';

export type AnswerCollection = readonly AnswerInput[] | Readonly<Record<string, AnswerInput>>;

export interface EvaluateScaleOptions {
  /**
   * 可选：MMSE 连续减 7 患者实际口答序列（5 个数值，如 [93, 85, 78, 71, 64]）。
   * 传入时自动按链式规则（prevActual - 7）计算 score_14..score_18。
   */
  readonly mmseSerial7Responses?: readonly (number | null | undefined)[];
  /**
   * 可选：ADAS-Cog Q7 施测过程中记录的忘记指令/提醒总次数。
   * 若答案中未显式录入 q8_score，则按 F6 p5 规则自动换算 Q8 建议分。
   */
  readonly adasQ7Reminders?: number;
  /**
   * 可选：ECog-12 有效作答最少条目阈值（默认 6 项，即 ≥50% 有效项；0 项恒触发防除零保护）。
   */
  readonly ecogMinValidItems?: number;
}

function normalizeAnswerMap(answers: AnswerCollection): Record<string, AnswerInput> {
  const map: Record<string, AnswerInput> = {};
  if (Array.isArray(answers)) {
    for (const item of answers) {
      map[item.itemCode] = { ...item };
    }
  } else {
    for (const [key, item] of Object.entries(answers)) {
      map[item.itemCode || key] = { ...item, itemCode: item.itemCode || key };
    }
  }
  return map;
}

interface EvalContext {
  readonly scaleDef: ScaleDefinition;
  readonly answerMap: AnswerMap;
  readonly skippedByRule: ReadonlySet<string>;
  readonly invalidSet: ReadonlySet<string>;
  readonly visitContext?: Partial<VisitContextSnapshot>;
  readonly options?: EvaluateScaleOptions;
  readonly subscores: Record<string, string | number | null>;
  readonly itemScores: Record<string, string | null>;
  readonly ambiguityCandidates: AmbiguityCandidate[];
  readonly warnings: string[];
}

function getValidRaw(ctx: EvalContext, code: string): unknown {
  if (ctx.skippedByRule.has(code) || ctx.invalidSet.has(code)) return undefined;
  const ans = ctx.answerMap[code];
  if (!ans || ans.answerStatus !== 'answered') return undefined;
  return ans.rawValue;
}

function getValidNumber(ctx: EvalContext, code: string): number | null {
  const raw = getValidRaw(ctx, code);
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function getValidString(ctx: EvalContext, code: string): string | null {
  const raw = getValidRaw(ctx, code);
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'number') return String(raw);
  return null;
}

function getValidStringArray(ctx: EvalContext, code: string): readonly string[] | null {
  const raw = getValidRaw(ctx, code);
  if (!Array.isArray(raw)) return null;
  return raw.map((x) => String(x));
}

function resolveEduLevel(visitContext?: Partial<VisitContextSnapshot>): EduLevelCode | undefined {
  if (!visitContext) return undefined;
  if (visitContext.eduLevel) return visitContext.eduLevel;
  if (typeof visitContext.eduYears === 'number' && Number.isFinite(visitContext.eduYears)) {
    return deriveEduLevel(visitContext.eduYears);
  }
  return undefined;
}

interface StrategyOutcome {
  totalScore: string | null;
  exactFraction: string | null;
  cutoffFlag: string | null;
  needsReview: boolean;
  overrideIncomplete?: boolean;
}

function evaluateBaselineProfile(ctx: EvalContext): StrategyOutcome {
  const heightCm = getValidNumber(ctx, 'a4');
  const weightKg = getValidNumber(ctx, 'a5');
  if (heightCm !== null && heightCm > 0 && weightKg !== null && weightKg > 0) {
    const heightM = new Decimal(heightCm).div(100);
    const bmi = new Decimal(weightKg).div(heightM.mul(heightM));
    ctx.subscores['bmi'] = formatDecimal(bmi, 2);
  } else {
    ctx.subscores['bmi'] = null;
  }
  return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
}

function evaluateExamDiagnosis(ctx: EvalContext): StrategyOutcome {
  const diag = getValidString(ctx, 'j');
  ctx.subscores['diagnosis_code'] = diag;
  return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
}

function evaluateScdQ9(ctx: EvalContext): StrategyOutcome {
  const binaryItems = ['q1', 'q2', 'q3', 'q6', 'q8', 'q9'] as const;
  const freqItems = ['q4', 'q5', 'q7'] as const;
  let sum = new Decimal(0);
  let allAnswered = true;
  let usedNeverOption = false;

  for (const code of binaryItems) {
    const v = getValidString(ctx, code);
    if (v === '1') {
      ctx.itemScores[code] = '1';
      sum = sum.plus(1);
    } else if (v === '2') {
      ctx.itemScores[code] = '0';
    } else {
      ctx.itemScores[code] = null;
      allAnswered = false;
    }
  }

  for (const code of freqItems) {
    const v = getValidString(ctx, code);
    if (v === '1') {
      ctx.itemScores[code] = '1';
      sum = sum.plus(1);
    } else if (v === '2') {
      ctx.itemScores[code] = '0.5';
      sum = sum.plus(new Decimal('0.5'));
    } else if (v === '3') {
      ctx.itemScores[code] = '0';
      usedNeverOption = true;
    } else {
      ctx.itemScores[code] = null;
      allAnswered = false;
    }
  }

  if (usedNeverOption) {
    ctx.warnings.push('B05：SCD-Q9 频率题选“从未”按脚注“否=0”计 0 分，原始作答已留痕');
  }

  if (!allAnswered) {
    ctx.subscores['total'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  const totalStr = formatDecimal(sum, 1);
  ctx.subscores['total'] = totalStr;
  const cutoffFlag = sum.gte(5) ? 'scd_positive' : 'normal';
  return { totalScore: totalStr, exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateStructuredInterview(ctx: EvalContext): StrategyOutcome {
  const patientTopics = ['memory', 'language', 'planning', 'attention', 'other'] as const;
  const informantTopics = [
    'memory',
    'language',
    'planning',
    'attention',
    'other',
    'behavior',
  ] as const;

  let patientPos = 0;
  for (const t of patientTopics) {
    if (getValidString(ctx, `patient_${t}.decline`) === '1') patientPos++;
  }
  const infStatus = getValidString(ctx, 'informant_status');
  let informantPos: number | null = 0;
  if (infStatus === 'no_informant' || infStatus === 'informant_refused') {
    informantPos = null;
  } else {
    for (const t of informantTopics) {
      if (getValidString(ctx, `informant_${t}.decline`) === '1') informantPos++;
    }
  }

  ctx.subscores['patient_positive_domains'] = patientPos;
  ctx.subscores['informant_status'] = infStatus ?? 'available';
  ctx.subscores['informant_positive_domains'] = informantPos;
  return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
}

function evaluateMmse(ctx: EvalContext): StrategyOutcome {
  const serial7Chain = ctx.options?.mmseSerial7Responses
    ? evaluateMmseSerial7Chain(ctx.options.mmseSerial7Responses)
    : null;

  const serial7Map = new Map<string, 0 | 1 | null>();
  if (serial7Chain) {
    for (const step of serial7Chain.steps) {
      serial7Map.set(step.itemCode, step.score);
    }
    ctx.subscores['serial7_chain_score'] = serial7Chain.totalScore;
  }

  let total = new Decimal(0);
  let allAnswered = true;

  const buckets: Record<string, number> = {
    orientation_time: 0,
    orientation_place: 0,
    registration: 0,
    attention_calculation: 0,
    recall: 0,
    language_praxis: 0,
  };

  for (let i = 1; i <= 30; i++) {
    const code = `score_${String(i).padStart(2, '0')}`;
    let val: number | null;
    if (serial7Map.has(code)) {
      val = serial7Map.get(code) ?? null;
    } else {
      val = getValidNumber(ctx, code);
    }

    if (val === 0 || val === 1) {
      ctx.itemScores[code] = String(val);
      total = total.plus(val);
      if (i <= 5) buckets['orientation_time']! += val;
      else if (i <= 10) buckets['orientation_place']! += val;
      else if (i <= 13) buckets['registration']! += val;
      else if (i <= 18) buckets['attention_calculation']! += val;
      else if (i <= 21) buckets['recall']! += val;
      else buckets['language_praxis']! += val;
    } else {
      ctx.itemScores[code] = null;
      allAnswered = false;
    }
  }

  for (const [k, v] of Object.entries(buckets)) {
    ctx.subscores[k] = v;
  }

  if (!allAnswered) {
    ctx.subscores['total'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  const totalNum = total.toNumber();
  const totalStr = formatDecimal(total, 0);
  ctx.subscores['total'] = totalNum;

  let cutoffFlag: string | null = null;
  const eduYears = ctx.visitContext?.eduYears;
  if (typeof eduYears === 'number' && Number.isFinite(eduYears)) {
    const threshold = eduYears === 0 ? 17 : eduYears <= 6 ? 20 : 24;
    ctx.subscores['cutoff_threshold'] = threshold;
    cutoffFlag = totalNum <= threshold ? 'impaired' : 'normal';
  } else {
    ctx.subscores['cutoff_threshold'] = null;
  }

  return { totalScore: totalStr, exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateMocab(ctx: EvalContext): StrategyOutcome {
  // 即刻回忆两试不计分，但临床规程要求两试均须完成记录
  const imm1 = getValidStringArray(ctx, 'immediate[immediate_1].words');
  const imm2 = getValidStringArray(ctx, 'immediate[immediate_2].words');
  ctx.subscores['immediate_trial1_count'] = imm1 ? imm1.length : null;
  ctx.subscores['immediate_trial2_count'] = imm2 ? imm2.length : null;
  ctx.subscores['education_bonus'] = 0;

  const execVal = getValidNumber(ctx, 'executive_score');
  const executiveScore = execVal === 0 || execVal === 1 ? execVal : null;
  ctx.itemScores['executive_score'] = executiveScore !== null ? String(executiveScore) : null;

  const fruitCount = getValidNumber(ctx, 'fruit_count');
  const fluencyScore =
    fruitCount !== null ? (fruitCount >= 13 ? 2 : fruitCount >= 8 ? 1 : 0) : null;
  ctx.itemScores['fruit_count'] = fluencyScore !== null ? String(fluencyScore) : null;

  const oriArr = getValidStringArray(ctx, 'orientation_correct');
  const orientationScore = oriArr !== null ? oriArr.length : null;
  ctx.itemScores['orientation_correct'] =
    orientationScore !== null ? String(orientationScore) : null;

  const payArr = getValidStringArray(ctx, 'payment_correct');
  const calculationScore = payArr !== null ? Math.min(3, payArr.length) : null;
  ctx.itemScores['payment_correct'] = calculationScore !== null ? String(calculationScore) : null;

  const absArr = getValidStringArray(ctx, 'abstraction_correct');
  const abstractionScore = absArr !== null ? absArr.length : null;
  ctx.itemScores['abstraction_correct'] =
    abstractionScore !== null ? String(abstractionScore) : null;

  // 延迟回忆仅自由找回计 1 分/词，分类/多选提示只留痕不加分！
  const freeArr = getValidStringArray(ctx, 'recall.free');
  const catArr = getValidStringArray(ctx, 'recall.category');
  const mulArr = getValidStringArray(ctx, 'recall.multiple');
  const delayedScore = freeArr !== null ? freeArr.length : null;
  ctx.itemScores['recall.free'] = delayedScore !== null ? String(delayedScore) : null;
  ctx.itemScores['recall.category'] = '0';
  ctx.itemScores['recall.multiple'] = '0';

  const visArr = getValidStringArray(ctx, 'visual_objects');
  const visualCount = visArr !== null ? visArr.length : null;
  const visualScore =
    visualCount !== null
      ? visualCount >= 9
        ? 3
        : visualCount >= 6
          ? 2
          : visualCount >= 4
            ? 1
            : 0
      : null;
  ctx.itemScores['visual_objects'] = visualScore !== null ? String(visualScore) : null;

  const namArr = getValidStringArray(ctx, 'naming_correct');
  const namingScore = namArr !== null ? namArr.length : null;
  ctx.itemScores['naming_correct'] = namingScore !== null ? String(namingScore) : null;

  const attWhiteErr = getValidNumber(ctx, 'attention_white_errors');
  const attWhiteScore = attWhiteErr !== null ? (attWhiteErr <= 1 ? 1 : 0) : null;
  ctx.itemScores['attention_white_errors'] = attWhiteScore !== null ? String(attWhiteScore) : null;

  const attBlackErr = getValidNumber(ctx, 'attention_black_errors');
  const attBlackScore =
    attBlackErr !== null ? (attBlackErr <= 2 ? 2 : attBlackErr === 3 ? 1 : 0) : null;
  ctx.itemScores['attention_black_errors'] = attBlackScore !== null ? String(attBlackScore) : null;

  ctx.subscores['executive_score'] = executiveScore;
  ctx.subscores['fluency_score'] = fluencyScore;
  ctx.subscores['orientation_score'] = orientationScore;
  ctx.subscores['calculation_score'] = calculationScore;
  ctx.subscores['abstraction_score'] = abstractionScore;
  ctx.subscores['delayed_score'] = delayedScore;
  ctx.subscores['delayed_category_cued_count'] = catArr ? catArr.length : 0;
  ctx.subscores['delayed_multiple_cued_count'] = mulArr ? mulArr.length : 0;
  ctx.subscores['visual_count'] = visualCount;
  ctx.subscores['visual_score'] = visualScore;
  ctx.subscores['naming_score'] = namingScore;
  ctx.subscores['attention_white_score'] = attWhiteScore;
  ctx.subscores['attention_black_score'] = attBlackScore;

  const parts = [
    executiveScore,
    fluencyScore,
    orientationScore,
    calculationScore,
    abstractionScore,
    delayedScore,
    visualScore,
    namingScore,
    attWhiteScore,
    attBlackScore,
  ];

  if (imm1 === null || imm2 === null || parts.some((p) => p === null)) {
    ctx.subscores['total_score'] = null;
    ctx.subscores['cutoff_threshold'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  const total = parts.reduce<Decimal>((acc, p) => acc.plus(p!), new Decimal(0));
  const totalNum = total.toNumber();
  const totalStr = formatDecimal(total, 0);
  ctx.subscores['total_score'] = totalNum;

  // 华山医院 MoCA-B 教育分层截断（<=6年:19，7-12年:22，>12年:24，严禁加教育补分）
  const eduLevel = resolveEduLevel(ctx.visitContext);
  let cutoffFlag: string | null = null;
  if (eduLevel) {
    const cutoffMap: Record<EduLevelCode, number> = {
      illiterate_or_primary: 19,
      middle_or_high: 22,
      college_plus: 24,
    };
    const threshold = cutoffMap[eduLevel];
    ctx.subscores['cutoff_threshold'] = threshold;
    cutoffFlag = totalNum <= threshold ? 'impaired' : 'normal';
  } else {
    ctx.subscores['cutoff_threshold'] = null;
  }

  return { totalScore: totalStr, exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateCdr(ctx: EvalContext): StrategyOutcome {
  const domainKeys = [
    ['memory', 'memory_level'],
    ['orientation', 'orientation_level'],
    ['judgment', 'judgment_level'],
    ['community', 'community_level'],
    ['home', 'home_level'],
    ['care', 'care_level'],
  ] as const;

  const domainVals: Record<string, number | null> = {};
  let allSixValid = true;
  for (const [name, code] of domainKeys) {
    const raw = getValidNumber(ctx, code);
    if (isValidCdrLevel(raw)) {
      domainVals[name] = raw;
      ctx.itemScores[code] = formatDecimal(new Decimal(raw), 1);
      ctx.subscores[name] = raw;
    } else {
      domainVals[name] = null;
      ctx.itemScores[code] = null;
      ctx.subscores[name] = null;
      allSixValid = false;
    }
  }

  if (!allSixValid) {
    ctx.subscores['cdr_sb'] = null;
    ctx.subscores['global_cdr'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  const decision = evaluateCdrGlobalDecision({
    memory: domainVals['memory']!,
    orientation: domainVals['orientation']!,
    judgment: domainVals['judgment']!,
    community: domainVals['community']!,
    home: domainVals['home']!,
    care: domainVals['care']!,
  });

  ctx.subscores['cdr_sb'] = decision.cdrSb;
  ctx.subscores['global_cdr'] = decision.globalCdr;
  ctx.subscores['matched_rules'] = decision.matches.map((m) => m.ruleId).join(',');
  ctx.ambiguityCandidates.push(...decision.ambiguityCandidates);
  ctx.warnings.push(...decision.warnings);

  let cutoffFlag: string | null = null;
  if (decision.needsReview) {
    cutoffFlag = 'needs_review_amb01';
  } else if (decision.globalCdr !== null) {
    const stageMap: Record<string, string> = {
      '0': 'normal_0',
      '0.5': 'questionable_0.5',
      '1': 'mild_1',
      '2': 'moderate_2',
      '3': 'severe_3',
    };
    cutoffFlag = stageMap[decision.globalCdr] ?? `cdr_${decision.globalCdr}`;
  }

  return {
    totalScore: decision.cdrSb,
    exactFraction: null,
    cutoffFlag,
    needsReview: decision.needsReview,
  };
}

function evaluateAdasCog(ctx: EvalContext): StrategyOutcome {
  // Q1: 3 trials × 10 words; '1'=回忆, '0'=未回忆
  let q1Sum = 0;
  let q1Complete = true;
  for (let r = 1; r <= 3; r++) {
    let trialMissed = 0;
    let trialOk = true;
    for (let w = 1; w <= 10; w++) {
      const code = `q1_r${r}[w${String(w).padStart(2, '0')}].recalled`;
      const v = getValidString(ctx, code);
      if (v === '1') {
        ctx.itemScores[code] = '0';
      } else if (v === '0') {
        ctx.itemScores[code] = '1';
        trialMissed++;
      } else {
        ctx.itemScores[code] = null;
        trialOk = false;
        q1Complete = false;
      }
    }
    ctx.subscores[`q1_r${r}_missed`] = trialOk ? trialMissed : null;
    if (trialOk) q1Sum += trialMissed;
  }

  const q1Rational = q1Complete ? formatExactRational(q1Sum, 3) : null;
  ctx.subscores['q1_score'] = q1Rational ? q1Rational.decimalString : null;
  ctx.subscores['q1_exact_fraction'] = q1Rational
    ? (q1Rational.exactFraction ?? q1Rational.decimalString)
    : null;

  // Q2: 17 objects & fingers; '1'=对, '0'=错 -> floor(errors / 3)
  let q2Errors = 0;
  let q2Complete = true;
  for (let n = 1; n <= 17; n++) {
    const code = `q2_objects[n${String(n).padStart(2, '0')}].judgment`;
    const v = getValidString(ctx, code);
    if (v === '1') ctx.itemScores[code] = '0';
    else if (v === '0') {
      ctx.itemScores[code] = '1';
      q2Errors++;
    } else {
      ctx.itemScores[code] = null;
      q2Complete = false;
    }
  }
  const q2Score = q2Complete ? Math.floor(q2Errors / 3) : null;
  ctx.subscores['q2_errors'] = q2Complete ? q2Errors : null;
  ctx.subscores['q2_score'] = q2Score;

  // Q3: 5 commands
  let q3Score: number | null = 0;
  for (let s = 1; s <= 5; s++) {
    const code = `q3_step${s}`;
    const v = getValidString(ctx, code);
    if (v === '1') ctx.itemScores[code] = '0';
    else if (v === '0') {
      ctx.itemScores[code] = '1';
      if (q3Score !== null) q3Score++;
    } else {
      ctx.itemScores[code] = null;
      q3Score = null;
    }
  }
  ctx.subscores['q3_score'] = q3Score;

  // Q4: direct rating 0..5
  const q4Score = getValidNumber(ctx, 'q4_score');
  ctx.itemScores['q4_score'] = q4Score !== null ? String(q4Score) : null;
  ctx.subscores['q4_score'] = q4Score;

  // Q5: 5 ideational steps
  let q5Score: number | null = 0;
  for (let s = 1; s <= 5; s++) {
    const code = `q5_step${s}`;
    const v = getValidString(ctx, code);
    if (v === '1') ctx.itemScores[code] = '0';
    else if (v === '0') {
      ctx.itemScores[code] = '1';
      if (q5Score !== null) q5Score++;
    } else {
      ctx.itemScores[code] = null;
      q5Score = null;
    }
  }
  ctx.subscores['q5_score'] = q5Score;

  // Q6: 8 orientation items
  let q6Score: number | null = 0;
  for (let p = 1; p <= 8; p++) {
    const code = `q6_part${p}`;
    const v = getValidString(ctx, code);
    if (v === '1') ctx.itemScores[code] = '0';
    else if (v === '0') {
      ctx.itemScores[code] = '1';
      if (q6Score !== null) q6Score++;
    } else {
      ctx.itemScores[code] = null;
      q6Score = null;
    }
  }
  ctx.subscores['q6_score'] = q6Score;

  // Q7: 3 trials × 24 words (12 targets + 12 distractors). ONLY target misses count!
  const itemLookup = new Map(ctx.scaleDef.items.map((it) => [it.code, it]));
  let q7TargetSum = 0;
  let q7DistractorErrors = 0;
  let q7Complete = true;

  for (let r = 1; r <= 3; r++) {
    let trialTargetErr = 0;
    let trialOk = true;
    for (let w = 1; w <= 24; w++) {
      const code = `q7_r${r}[w${String(w).padStart(2, '0')}].seen`;
      const defItem = itemLookup.get(code);
      const isTarget = defItem?.options?.[0]?.value === '1';
      const v = getValidString(ctx, code);
      if (v !== '0' && v !== '1') {
        ctx.itemScores[code] = null;
        trialOk = false;
        q7Complete = false;
        continue;
      }
      if (isTarget) {
        if (v === '0') {
          trialTargetErr++;
          ctx.itemScores[code] = '1';
        } else {
          ctx.itemScores[code] = '0';
        }
      } else {
        // 干扰词误报单列，不计入 Q7 分数
        if (v === '1') {
          q7DistractorErrors++;
        }
        ctx.itemScores[code] = '0';
      }
    }
    ctx.subscores[`q7_r${r}_target_errors`] = trialOk ? trialTargetErr : null;
    if (trialOk) q7TargetSum += trialTargetErr;
  }

  const q7Rational = q7Complete ? formatExactRational(q7TargetSum, 3) : null;
  ctx.subscores['q7_score'] = q7Rational ? q7Rational.decimalString : null;
  ctx.subscores['q7_exact_fraction'] = q7Rational
    ? (q7Rational.exactFraction ?? q7Rational.decimalString)
    : null;
  ctx.subscores['q7_distractor_errors'] = q7Complete ? q7DistractorErrors : null;

  // Q8: direct rating or derived from options.adasQ7Reminders
  let q8Score = getValidNumber(ctx, 'q8_score');
  if (q8Score === null && typeof ctx.options?.adasQ7Reminders === 'number') {
    q8Score = scoreAdasQ8FromReminders(ctx.options.adasQ7Reminders);
  }
  ctx.itemScores['q8_score'] = q8Score !== null ? String(q8Score) : null;
  ctx.subscores['q8_score'] = q8Score;

  // Q9–Q12: observer ratings 0..5
  const q9Score = getValidNumber(ctx, 'q9_score');
  const q10Score = getValidNumber(ctx, 'q10_score');
  const q11Score = getValidNumber(ctx, 'q11_score');
  const q12Score = getValidNumber(ctx, 'q12_score');
  ctx.itemScores['q9_score'] = q9Score !== null ? String(q9Score) : null;
  ctx.itemScores['q10_score'] = q10Score !== null ? String(q10Score) : null;
  ctx.itemScores['q11_score'] = q11Score !== null ? String(q11Score) : null;
  ctx.itemScores['q12_score'] = q12Score !== null ? String(q12Score) : null;
  ctx.subscores['q9_score'] = q9Score;
  ctx.subscores['q10_score'] = q10Score;
  ctx.subscores['q11_score'] = q11Score;
  ctx.subscores['q12_score'] = q12Score;

  const integerParts = [
    q2Score,
    q3Score,
    q4Score,
    q5Score,
    q6Score,
    q8Score,
    q9Score,
    q10Score,
    q11Score,
    q12Score,
  ];
  if (!q1Complete || !q7Complete || integerParts.some((x) => x === null)) {
    ctx.subscores['total_score'] = null;
    // 若仅完成 Q1 或 Q7，仍可在 subscores 查看精确分数（如 5/3），但整表总分保持 null
    return {
      totalScore: null,
      exactFraction: q1Rational && !q7Complete ? q1Rational.exactFraction : null,
      cutoffFlag: null,
      needsReview: false,
    };
  }

  const intSum = integerParts.reduce<number>((acc, x) => acc + x!, 0);
  // 精确有理数合并：避免 Q1(x/3) + Q7(y/3) 先舍入再相加产生精度丢失！
  const totalNumerator = q1Sum + q7TargetSum + intSum * 3;
  const totalRational = formatExactRational(totalNumerator, 3);
  ctx.subscores['total_score'] = totalRational.decimalString;

  if (totalRational.exactFraction !== null) {
    ctx.warnings.push(
      `AMB-03：ADAS-Cog 总分含三分之一非整除分数，已双轨保留精确分数 ${totalRational.exactFraction} 与 Decimal 值 ${totalRational.decimalString}`,
    );
  }

  return {
    totalScore: totalRational.decimalString,
    exactFraction: totalRational.exactFraction,
    cutoffFlag: null,
    needsReview: false,
  };
}

function evaluateAvlt(ctx: EvalContext): StrategyOutcome {
  const n1 = getValidStringArray(ctx, 'learning[n1].hits');
  const n2 = getValidStringArray(ctx, 'learning[n2].hits');
  const n3 = getValidStringArray(ctx, 'learning[n3].hits');
  const n4 = getValidStringArray(ctx, 'delayed[n4].hits');
  const n5 = getValidStringArray(ctx, 'delayed[n5].hits');
  const cueF = getValidStringArray(ctx, 'cues[n6_flowers].hits');
  const cueO = getValidStringArray(ctx, 'cues[n6_occupations].hits');
  const cueC = getValidStringArray(ctx, 'cues[n6_clothes].hits');

  const n1c = n1 ? n1.length : null;
  const n2c = n2 ? n2.length : null;
  const n3c = n3 ? n3.length : null;
  const n4c = n4 ? n4.length : null;
  const n5c = n5 ? n5.length : null;
  const n6c = cueF && cueO && cueC ? cueF.length + cueO.length + cueC.length : null;

  ctx.subscores['n1_correct'] = n1c;
  ctx.subscores['n2_correct'] = n2c;
  ctx.subscores['n3_correct'] = n3c;
  ctx.subscores['n4_correct'] = n4c;
  ctx.subscores['n5_correct'] = n5c;
  ctx.subscores['n6_correct'] = n6c;

  let n7Left: number | null = 0;
  let n7Right: number | null = 0;
  for (let i = 1; i <= 12; i++) {
    const lCode = `recognition[l${String(i).padStart(2, '0')}].answer`;
    const rCode = `recognition[r${String(i).padStart(2, '0')}].answer`;

    const lv = getValidString(ctx, lCode);
    if (lv === '0' || lv === '1') {
      const expected = AVLT_RECOGNITION_TARGET_KEYS.has(lCode) ? '1' : '0';
      const ok = lv === expected ? 1 : 0;
      ctx.itemScores[lCode] = String(ok);
      if (n7Left !== null) n7Left += ok;
    } else {
      ctx.itemScores[lCode] = null;
      n7Left = null;
    }

    const rv = getValidString(ctx, rCode);
    if (rv === '0' || rv === '1') {
      const expected = AVLT_RECOGNITION_TARGET_KEYS.has(rCode) ? '1' : '0';
      const ok = rv === expected ? 1 : 0;
      ctx.itemScores[rCode] = String(ok);
      if (n7Right !== null) n7Right += ok;
    } else {
      ctx.itemScores[rCode] = null;
      n7Right = null;
    }
  }

  const n7Total = n7Left !== null && n7Right !== null ? n7Left + n7Right : null;
  ctx.subscores['n7_left'] = n7Left;
  ctx.subscores['n7_right'] = n7Right;
  ctx.subscores['n7_total'] = n7Total;

  const learningTotal = n1c !== null && n2c !== null && n3c !== null ? n1c + n2c + n3c : null;
  ctx.subscores['learning_total'] = learningTotal;

  if (learningTotal === null || n4c === null || n5c === null || n6c === null || n7Total === null) {
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  let cutoffFlag: string | null = null;
  const age = ctx.visitContext?.ageAtVisit;
  if (typeof age === 'number' && age >= 50 && age <= 79) {
    const n5Cut = age < 60 ? 5 : age < 70 ? 4 : 3;
    const n7Cut = age < 60 ? 20 : age < 70 ? 19 : 18;
    ctx.subscores['n5_cutoff'] = n5Cut;
    ctx.subscores['n7_cutoff'] = n7Cut;
    cutoffFlag = n5c <= n5Cut || n7Total <= n7Cut ? 'impaired' : 'normal';
  }

  return {
    totalScore: String(learningTotal),
    exactFraction: null,
    cutoffFlag,
    needsReview: false,
  };
}

function matchesBntTarget(reply: string | null, acceptedNames: readonly string[]): boolean {
  if (!reply) return false;
  const cleaned = reply.trim();
  if (!cleaned || /^(不知道|不认识|不会|答不出|无|错)$/u.test(cleaned)) return false;
  return acceptedNames.some((name) => cleaned === name || cleaned.includes(name));
}

function evaluateBnt(ctx: EvalContext): StrategyOutcome {
  let spontaneousCorrect = 0;
  let semanticCorrect = 0;
  let recognitionCorrect = 0;
  let allSpontaneousAnswered = true;

  for (const key of BNT_CARD_KEYS) {
    const spCode = `cards[${key.itemId}].spontaneous`;
    const semCode = `cards[${key.itemId}].semantic_reply`;
    const recCode = `cards[${key.itemId}].recognition`;

    const spVal = getValidString(ctx, spCode);
    const semVal = getValidString(ctx, semCode);
    const recVal = getValidString(ctx, recCode);

    if (spVal === null) {
      allSpontaneousAnswered = false;
      ctx.itemScores[spCode] = null;
      continue;
    }

    if (matchesBntTarget(spVal, key.acceptedNames)) {
      spontaneousCorrect++;
      ctx.itemScores[spCode] = '1';
    } else if (matchesBntTarget(semVal, key.acceptedNames)) {
      semanticCorrect++;
      ctx.itemScores[spCode] = '0';
      ctx.itemScores[semCode] = '1';
    } else {
      ctx.itemScores[spCode] = '0';
    }

    if (recVal === key.recognitionCorrectCode) {
      recognitionCorrect++;
      ctx.itemScores[recCode] = '1';
    } else if (recVal !== null) {
      ctx.itemScores[recCode] = '0';
    }
  }

  ctx.subscores['spontaneous_correct'] = spontaneousCorrect;
  ctx.subscores['semantic_correct'] = semanticCorrect;
  ctx.subscores['recognition_correct'] = recognitionCorrect;

  if (!allSpontaneousAnswered) {
    ctx.subscores['total'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  if (semanticCorrect > 0) {
    ctx.warnings.push(
      `AMB-06：BNT-30 含 ${semanticCorrect} 项语义提示后正确回答，已分列自发(${spontaneousCorrect})与语义提示(${semanticCorrect})供临床核对`,
    );
  }

  const total = spontaneousCorrect + semanticCorrect;
  ctx.subscores['total'] = total;

  let cutoffFlag: string | null = null;
  const eduYears = ctx.visitContext?.eduYears;
  if (typeof eduYears === 'number' && eduYears >= 7) {
    const threshold = eduYears <= 9 ? 19 : eduYears <= 12 ? 21 : 22;
    ctx.subscores['cutoff_threshold'] = threshold;
    cutoffFlag = total <= threshold ? 'impaired' : 'normal';
  }

  return { totalScore: String(total), exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateVft(ctx: EvalContext): StrategyOutcome {
  const bucketCodes = [
    'animals[seconds_01_15].words',
    'animals[seconds_16_30].words',
    'animals[seconds_31_45].words',
    'animals[seconds_46_60].words',
  ] as const;

  const allWords: string[] = [];
  let bucketsOk = true;
  bucketCodes.forEach((code, idx) => {
    const arr = getValidStringArray(ctx, code);
    if (arr === null) {
      bucketsOk = false;
      ctx.subscores[`bucket_${idx + 1}_count`] = null;
    } else {
      ctx.subscores[`bucket_${idx + 1}_count`] = arr.length;
      for (const w of arr) {
        const trimmed = w.trim();
        if (trimmed) allWords.push(trimmed);
      }
    }
  });

  ctx.subscores['raw_word_count'] = bucketsOk ? allWords.length : null;
  ctx.subscores['unique_word_count'] = bucketsOk ? new Set(allWords).size : null;

  const correctCount = getValidNumber(ctx, 'correct_count');
  ctx.itemScores['correct_count'] = correctCount !== null ? String(correctCount) : null;
  if (correctCount === null || !bucketsOk) {
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  let cutoffFlag: string | null = null;
  const eduYears = ctx.visitContext?.eduYears;
  if (typeof eduYears === 'number' && eduYears >= 7) {
    const threshold = eduYears <= 9 ? 12 : eduYears <= 12 ? 13 : 14;
    ctx.subscores['cutoff_threshold'] = threshold;
    cutoffFlag = correctCount <= threshold ? 'impaired' : 'normal';
  }

  return { totalScore: String(correctCount), exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateStt(ctx: EvalContext): StrategyOutcome {
  const aTest = getValidNumber(ctx, 'a_test_elapsed');
  const bTest = getValidNumber(ctx, 'b_test_elapsed');
  ctx.subscores['stt_a_seconds'] = aTest;
  ctx.subscores['stt_b_seconds'] = bTest;
  ctx.subscores['a_practice_seconds'] = getValidNumber(ctx, 'a_practice_elapsed');
  ctx.subscores['b_practice_seconds'] = getValidNumber(ctx, 'b_practice_elapsed');

  if (aTest === null || bTest === null) {
    ctx.subscores['stt_b_minus_a'] = null;
    ctx.subscores['stt_b_div_a'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  ctx.subscores['stt_b_minus_a'] = bTest - aTest;
  ctx.subscores['stt_b_div_a'] = aTest > 0 ? formatDecimal(new Decimal(bTest).div(aTest), 2) : null;

  let cutoffFlag: string | null = null;
  const age = ctx.visitContext?.ageAtVisit;
  const eduYears = ctx.visitContext?.eduYears;
  if (
    typeof age === 'number' &&
    age >= 50 &&
    age <= 79 &&
    typeof eduYears === 'number' &&
    eduYears >= 7
  ) {
    const aCut = age < 60 ? 70 : age < 70 ? 80 : 100;
    const bCut = age < 60 ? 180 : age < 70 ? 200 : 240;
    ctx.subscores['stt_a_cutoff'] = aCut;
    ctx.subscores['stt_b_cutoff'] = bCut;
    cutoffFlag = aTest >= aCut || bTest >= bCut ? 'impaired' : 'normal';
  }

  return { totalScore: String(bTest), exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateLogicalMemory(ctx: EvalContext): StrategyOutcome {
  const immStory = getValidStringArray(ctx, 'immediate_story');
  const immTheme = getValidStringArray(ctx, 'immediate_theme');
  const delStory = getValidStringArray(ctx, 'delayed_story');
  const delTheme = getValidStringArray(ctx, 'delayed_theme');

  ctx.subscores['immediate_story_score'] = immStory ? immStory.length : null;
  ctx.subscores['immediate_theme_score'] = immTheme ? immTheme.length : null;
  ctx.subscores['delayed_theme_score'] = delTheme ? delTheme.length : null;
  ctx.subscores['delayed_result'] = delStory ? delStory.length : null;

  const hasTvEnd = [immStory, immTheme, delStory, delTheme].some(
    (arr) => arr !== null && arr.includes('tv_end'),
  );
  if (hasTvEnd) {
    ctx.warnings.push(
      'AMB-07：逻辑记忆涉及末句 tv_end（正文“看电视” vs 锚点“看老电影”），已保留原单元记录',
    );
  }

  if (!immStory || !immTheme || !delStory || !delTheme) {
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  const delayedScore = delStory.length;
  let cutoffFlag: string | null = null;
  const eduYears = ctx.visitContext?.eduYears;
  if (typeof eduYears === 'number' && Number.isFinite(eduYears)) {
    const threshold = eduYears >= 16 ? 8 : eduYears >= 8 ? 4 : 2;
    ctx.subscores['cutoff_threshold'] = threshold;
    cutoffFlag = delayedScore <= threshold ? 'impaired' : 'normal';
  }

  return { totalScore: String(delayedScore), exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateMes(ctx: EvalContext): StrategyOutcome {
  const n1 = getValidStringArray(ctx, 'learning[n1].points');
  const n2 = getValidStringArray(ctx, 'learning[n2].points');
  const n3 = getValidStringArray(ctx, 'learning[n3].points');
  const shortPts = getValidStringArray(ctx, 'short_points');
  const longPts = getValidStringArray(ctx, 'long_points');
  const kitchen = getValidNumber(ctx, 'kitchen_score');
  const conflictErr = getValidStringArray(ctx, 'conflict_errors');
  const stopErr = getValidStringArray(ctx, 'stop_errors');

  const n1s = n1 ? n1.length : null;
  const n2s = n2 ? n2.length : null;
  const n3s = n3 ? n3.length : null;
  const shorts = shortPts ? shortPts.length : null;
  const longs = longPts ? longPts.length : null;
  const conflicts = conflictErr ? Math.max(0, 10 - conflictErr.length) : null;
  const stops = stopErr ? Math.max(0, 10 - stopErr.length) : null;

  const gestureFields = [
    'touch_right_score',
    'touch_left_score',
    'scissors_right_score',
    'scissors_left_score',
    'tube_right_score',
    'tube_left_score',
    'cross_right_score',
    'cross_left_score',
    'fist_right_score',
    'fist_left_score',
  ] as const;

  let gesturesSum: number | null = 0;
  for (const gf of gestureFields) {
    const v = getValidNumber(ctx, gf);
    ctx.itemScores[gf] = v !== null ? String(v) : null;
    if (v === null) {
      gesturesSum = null;
    } else if (gesturesSum !== null) {
      gesturesSum += v;
    }
  }

  ctx.subscores['n1_score'] = n1s;
  ctx.subscores['n2_score'] = n2s;
  ctx.subscores['n3_score'] = n3s;
  ctx.subscores['short_score'] = shorts;
  ctx.subscores['long_score'] = longs;
  ctx.subscores['kitchen_score'] = kitchen;
  ctx.subscores['conflict_score'] = conflicts;
  ctx.subscores['stop_score'] = stops;
  ctx.subscores['gestures_score'] = gesturesSum;

  const mesMemory =
    n1s !== null && n2s !== null && n3s !== null && shorts !== null && longs !== null
      ? n1s + n2s + n3s + shorts + longs
      : null;
  const mesExecutive =
    kitchen !== null && conflicts !== null && gesturesSum !== null && stops !== null
      ? kitchen + conflicts + gesturesSum + stops
      : null;

  ctx.subscores['mes_memory'] = mesMemory;
  ctx.subscores['mes_executive'] = mesExecutive;

  if (mesMemory === null || mesExecutive === null) {
    ctx.subscores['total_score'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  const total = mesMemory + mesExecutive;
  ctx.subscores['total_score'] = total;
  const cutoffFlag = total <= 72 ? 'dementia_risk' : total <= 75 ? 'impaired' : 'normal';
  return { totalScore: String(total), exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateHamd17(ctx: EvalContext): StrategyOutcome {
  let sum = new Decimal(0);
  let allAnswered = true;
  for (let i = 1; i <= 17; i++) {
    const code = `score_${String(i).padStart(2, '0')}`;
    const v = getValidNumber(ctx, code);
    if (v !== null) {
      ctx.itemScores[code] = String(v);
      sum = sum.plus(v);
    } else {
      ctx.itemScores[code] = null;
      allAnswered = false;
    }
  }
  if (!allAnswered) {
    ctx.subscores['total'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }
  const totalNum = sum.toNumber();
  ctx.subscores['total'] = totalNum;
  const cutoffFlag =
    totalNum > 24 ? 'severe' : totalNum >= 18 ? 'moderate' : totalNum >= 8 ? 'mild' : 'normal';
  return { totalScore: String(totalNum), exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateHama14(ctx: EvalContext): StrategyOutcome {
  const psychicIdx = new Set([1, 2, 3, 4, 5, 6, 14]);
  let psychic = 0;
  let somatic = 0;
  let allAnswered = true;

  for (let i = 1; i <= 14; i++) {
    const code = `score_${String(i).padStart(2, '0')}`;
    const v = getValidNumber(ctx, code);
    if (v !== null) {
      ctx.itemScores[code] = String(v);
      if (psychicIdx.has(i)) psychic += v;
      else somatic += v;
    } else {
      ctx.itemScores[code] = null;
      allAnswered = false;
    }
  }

  if (!allAnswered) {
    ctx.subscores['psychic_anxiety'] = null;
    ctx.subscores['somatic_anxiety'] = null;
    ctx.subscores['total'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  const total = psychic + somatic;
  ctx.subscores['psychic_anxiety'] = psychic;
  ctx.subscores['somatic_anxiety'] = somatic;
  ctx.subscores['total'] = total;

  let needsReview = false;
  if (total === 7) {
    needsReview = true;
    ctx.warnings.push(
      'AMB-08：HAMA-14 总分恰为 7 分（原表写“超过 7” vs SOP 写“≥7”），请医师复核分级',
    );
    ctx.ambiguityCandidates.push(
      {
        ruleId: 'AMB-08-F1',
        label: '原表 F1 p12（超过 7 分）→ 无焦虑',
        candidateScore: 'normal',
        explanation: '原表措辞“超过 7 分可能有焦虑”，7 分属边界正常',
      },
      {
        ruleId: 'AMB-08-F4',
        label: '操作说明 F4 p2（≥7 分）→ 可能有焦虑',
        candidateScore: 'possible',
        explanation: '操作说明采用 ≥7 分界值，7 分提示可能有焦虑',
      },
    );
  }

  const cutoffFlag =
    total >= 29
      ? 'severe'
      : total >= 21
        ? 'obvious'
        : total >= 14
          ? 'definite'
          : total >= 7
            ? 'possible'
            : 'normal';

  return { totalScore: String(total), exactFraction: null, cutoffFlag, needsReview };
}

function evaluateGds15(ctx: EvalContext): StrategyOutcome {
  let sum = new Decimal(0);
  let allAnswered = true;

  for (let i = 1; i <= 15; i++) {
    const code = `q${i}`;
    const v = getValidString(ctx, code);
    if (v !== '0' && v !== '1') {
      ctx.itemScores[code] = null;
      ctx.subscores[`${code}_score`] = null;
      allAnswered = false;
      continue;
    }
    const isReverse = GDS15_REVERSE_ITEMS.has(code);
    // 反向题（Q1/5/7/11/13）答“否('0')”计 1 分；正向题答“是('1')”计 1 分
    const pts = isReverse ? (v === '0' ? 1 : 0) : v === '1' ? 1 : 0;
    ctx.itemScores[code] = String(pts);
    ctx.subscores[`${code}_score`] = pts;
    sum = sum.plus(pts);
  }

  if (!allAnswered) {
    ctx.subscores['total'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  const total = sum.toNumber();
  ctx.subscores['total'] = total;
  const cutoffFlag =
    total >= 12 ? 'severe' : total >= 9 ? 'moderate' : total >= 5 ? 'mild' : 'normal';
  return { totalScore: String(total), exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateNpi(ctx: EvalContext): StrategyOutcome {
  let symptomTotal = 0;
  let distressTotal = 0;
  let presentCount = 0;
  let allComplete = true;

  for (let i = 1; i <= 12; i++) {
    const prefix = `symptoms[q${i}]`;
    const present = getValidString(ctx, `${prefix}.present`);
    if (present === '0') {
      ctx.itemScores[`${prefix}.present`] = '0';
      ctx.subscores[`q${i}_product`] = 0;
      ctx.subscores[`q${i}_distress`] = 0;
    } else if (present === '1') {
      presentCount++;
      ctx.itemScores[`${prefix}.present`] = '1';
      const freq = getValidNumber(ctx, `${prefix}.frequency`);
      const sev = getValidNumber(ctx, `${prefix}.severity`);
      const dist = getValidNumber(ctx, `${prefix}.distress`);
      if (freq !== null && sev !== null) {
        const prod = freq * sev;
        ctx.subscores[`q${i}_product`] = prod;
        symptomTotal += prod;
      } else {
        ctx.subscores[`q${i}_product`] = null;
        allComplete = false;
      }
      if (dist !== null) {
        ctx.subscores[`q${i}_distress`] = dist;
        distressTotal += dist;
      } else {
        ctx.subscores[`q${i}_distress`] = null;
        allComplete = false;
      }
    } else {
      ctx.itemScores[`${prefix}.present`] = null;
      ctx.subscores[`q${i}_product`] = null;
      ctx.subscores[`q${i}_distress`] = null;
      allComplete = false;
    }
  }

  ctx.subscores['present_domain_count'] = presentCount;
  if (!allComplete) {
    ctx.subscores['symptom_total'] = null;
    ctx.subscores['distress_total'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  ctx.subscores['symptom_total'] = symptomTotal;
  ctx.subscores['distress_total'] = distressTotal;
  const cutoffFlag = symptomTotal > 0 ? 'symptoms_present' : 'no_symptoms';
  return { totalScore: String(symptomTotal), exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateFaq(ctx: EvalContext): StrategyOutcome {
  let sum = 0;
  let validCount = 0;
  let naCount = 0;
  let hasUnaddressedOrOtherMissing = false;

  for (let i = 1; i <= 10; i++) {
    const code = `q${i}`;
    const ans = ctx.answerMap[code];
    if (!ans || ctx.invalidSet.has(code)) {
      ctx.itemScores[code] = null;
      hasUnaddressedOrOtherMissing = true;
      continue;
    }
    if (ans.answerStatus === 'answered') {
      const v = getValidNumber(ctx, code);
      if (v !== null && v >= 0 && v <= 3) {
        sum += v;
        validCount++;
        ctx.itemScores[code] = String(v);
      } else {
        ctx.itemScores[code] = null;
        hasUnaddressedOrOtherMissing = true;
      }
    } else if (ans.answerStatus === 'not_applicable') {
      naCount++;
      ctx.itemScores[code] = null;
    } else {
      ctx.itemScores[code] = null;
      hasUnaddressedOrOtherMissing = true;
    }
  }

  ctx.subscores['valid_count'] = validCount;
  ctx.subscores['na_count'] = naCount;

  if (hasUnaddressedOrOtherMissing) {
    ctx.subscores['total'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  if (validCount === 0) {
    ctx.subscores['total'] = null;
    ctx.warnings.push('AMB-09：FAQ 全部条目均为 NA/无有效作答，无法计算总分（insufficient_items）');
    return {
      totalScore: null,
      exactFraction: null,
      cutoffFlag: 'insufficient_items',
      needsReview: false,
      overrideIncomplete: true,
    };
  }

  if (naCount > 0) {
    ctx.warnings.push(
      `AMB-09：FAQ 含 ${naCount} 项 NA（不适用），总分基于其余 ${validCount} 项有效条目求和`,
    );
  }

  ctx.subscores['total'] = sum;
  const cutoffFlag = sum >= 9 ? 'impaired' : sum >= 6 ? 'borderline' : 'normal';
  return { totalScore: String(sum), exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateEcog(ctx: EvalContext): StrategyOutcome {
  const minValidItems = ctx.options?.ecogMinValidItems ?? 6;
  let sum = 0;
  let validCount = 0;
  let excludedCount = 0;

  for (let i = 1; i <= 12; i++) {
    const code = `q${i}`;
    const ans = ctx.answerMap[code];
    if (
      ans &&
      ans.answerStatus === 'answered' &&
      !ctx.invalidSet.has(code) &&
      !ctx.skippedByRule.has(code)
    ) {
      const v = getValidNumber(ctx, code);
      if (v !== null && v >= 1 && v <= 4) {
        sum += v;
        validCount++;
        ctx.itemScores[code] = String(v);
        continue;
      }
    }
    // 全部 9 种非 answered 缺失态一律从分子与分母剔除，绝不折算为 0 分！
    ctx.itemScores[code] = null;
    excludedCount++;
  }

  ctx.subscores['valid_count'] = validCount;
  ctx.subscores['excluded_count'] = excludedCount;
  ctx.subscores['min_valid_threshold'] = minValidItems;

  // 严防除零保护！
  if (validCount === 0) {
    ctx.subscores['item_sum'] = null;
    ctx.subscores['mean'] = null;
    ctx.warnings.push(
      'ECog 有效作答项为 0，已拦截除零运算并输出 insufficient_items（严禁将缺失折算为 0）',
    );
    return {
      totalScore: null,
      exactFraction: null,
      cutoffFlag: 'insufficient_items',
      needsReview: false,
      overrideIncomplete: true,
    };
  }

  ctx.subscores['item_sum'] = sum;

  if (validCount < minValidItems) {
    ctx.subscores['mean'] = null;
    ctx.warnings.push(
      `ECog 有效作答仅 ${validCount} 项，低于最低有效阈值 ${minValidItems} 项，输出 insufficient_items`,
    );
    return {
      totalScore: null,
      exactFraction: null,
      cutoffFlag: 'insufficient_items',
      needsReview: false,
      overrideIncomplete: true,
    };
  }

  const meanRat = formatExactRational(sum, validCount, 4);
  const meanDec = new Decimal(sum).div(validCount);
  ctx.subscores['mean'] = meanRat.decimalString;

  const cutoffFlag = meanDec.gte('2.83')
    ? 'ad_reference'
    : meanDec.gte('2.30')
      ? 'mci_ad_reference'
      : meanDec.gte('1.54')
        ? 'mci_reference'
        : 'normal';

  return {
    totalScore: meanRat.decimalString,
    exactFraction: meanRat.exactFraction,
    cutoffFlag,
    needsReview: false,
  };
}

function psqiFreqScore(code: string | null): number | null {
  if (code === '1') return 0;
  if (code === '2') return 1;
  if (code === '3') return 2;
  if (code === '4') return 3;
  return null;
}

function compress0to6(sum: number): number {
  if (sum === 0) return 0;
  if (sum <= 2) return 1;
  if (sum <= 4) return 2;
  return 3;
}

function evaluatePsqi(ctx: EvalContext): StrategyOutcome {
  let needsReview = false;

  // 成分 A：主观睡眠质量（Q6）
  const compA = psqiFreqScore(getValidString(ctx, 'q6'));

  // 成分 B：入睡时间（Q2 分钟 + Q5a）
  const q2Min = getValidNumber(ctx, 'q2');
  const q5a = psqiFreqScore(getValidString(ctx, 'q5a'));
  let compB: number | null = null;
  if (q2Min !== null && q5a !== null) {
    if (q2Min === 60) {
      needsReview = true;
      ctx.warnings.push(
        'AMB-04：PSQI 入睡时间恰为 60 分钟，同时命中 31–60(2分) 与 ≥60(3分) 两档，阻断成分 B 与总分',
      );
      ctx.ambiguityCandidates.push(
        {
          ruleId: 'AMB-04-Q2-BAND2',
          label: '入睡 60 分钟归 31–60 档（2 分）',
          candidateScore: String(compress0to6(2 + q5a)),
          explanation: '按 31–60 闭区间归档计算成分 B',
        },
        {
          ruleId: 'AMB-04-Q2-BAND3',
          label: '入睡 60 分钟归 ≥60 档（3 分）',
          candidateScore: String(compress0to6(3 + q5a)),
          explanation: '按 ≥60 闭区间归档计算成分 B',
        },
      );
    } else {
      const q2Band = q2Min <= 15 ? 0 : q2Min <= 30 ? 1 : q2Min < 60 ? 2 : 3;
      compB = compress0to6(q2Band + q5a);
    }
  }

  // 成分 C：睡眠时间（Q4 秒数 -> 小时）
  const q4Sec = getValidNumber(ctx, 'q4');
  let compC: number | null = null;
  if (q4Sec !== null) {
    const hours = new Decimal(q4Sec).div(3600);
    ctx.subscores['sleep_hours'] = formatDecimal(hours, 2);
    if (hours.eq(6)) {
      needsReview = true;
      ctx.warnings.push(
        'AMB-04：PSQI 实际睡眠恰为 6 小时，在 6–7 与 5–6 两档重叠，阻断成分 C 与总分',
      );
      ctx.ambiguityCandidates.push(
        {
          ruleId: 'AMB-04-Q4-BAND1',
          label: '实睡 6 小时归 6–7 小时档（1 分）',
          candidateScore: '1',
          explanation: '按 [6, 7] 档计 1 分',
        },
        {
          ruleId: 'AMB-04-Q4-BAND2',
          label: '实睡 6 小时归 5–6 小时档（2 分）',
          candidateScore: '2',
          explanation: '按 [5, 6] 档计 2 分',
        },
      );
    } else if (hours.gt(7)) compC = 0;
    else if (hours.gt(6)) compC = 1;
    else if (hours.gte(5)) compC = 2;
    else compC = 3;
  }

  // 成分 D：睡眠效率（Q4 实际睡眠 / 卧床时长 × 100%）
  const q1Str = getValidString(ctx, 'q1');
  const q3Str = getValidString(ctx, 'q3');
  let compD: number | null = null;
  if (q1Str !== null && q3Str !== null && q4Sec !== null) {
    const bedSecStart = parseTimeOfDaySeconds(q1Str);
    const wakeSecEnd = parseTimeOfDaySeconds(q3Str);
    if (bedSecStart !== null && wakeSecEnd !== null) {
      let timeInBedSec = wakeSecEnd - bedSecStart;
      if (timeInBedSec < 0) timeInBedSec += 86400;
      if (timeInBedSec === 0) {
        needsReview = true;
        ctx.warnings.push(
          'AMB-04：PSQI 上床与起床时刻相同（卧床时长为 0），已拦截除零运算并阻断成分 D',
        );
      } else {
        const effPct = new Decimal(q4Sec).div(timeInBedSec).mul(100);
        ctx.subscores['sleep_efficiency_pct'] = formatDecimal(effPct, 2);
        if (effPct.gt(100)) {
          needsReview = true;
          ctx.warnings.push(
            'AMB-04：PSQI 实际睡眠时长大于卧床时长（效率 >100%），阻断成分 D 待核对',
          );
        } else if (
          effPct.eq(85) ||
          (effPct.gt(84) && effPct.lt(85)) ||
          (effPct.gt(74) && effPct.lt(75))
        ) {
          needsReview = true;
          ctx.warnings.push(
            `AMB-04：PSQI 睡眠效率 ${formatDecimal(effPct, 2)}% 落入原件空档（恰 85% 或小数间隙），阻断成分 D 与总分`,
          );
          ctx.ambiguityCandidates.push({
            ruleId: 'AMB-04-EFFICIENCY',
            label: `睡眠效率边界 ${formatDecimal(effPct, 2)}%`,
            candidateScore: 'needs_review',
            explanation: '原件 >85%/75–84%/65–74%/<65% 未定义恰 85% 与小数区间归档规则',
          });
        } else if (effPct.gt(85)) compD = 0;
        else if (effPct.gte(75)) compD = 1;
        else if (effPct.gte(65)) compD = 2;
        else compD = 3;
      }
    }
  }

  // 成分 E：睡眠障碍（Q5b–Q5j 合计）
  const distCodes = ['q5b', 'q5c', 'q5d', 'q5e', 'q5f', 'q5g', 'q5h', 'q5i', 'q5j'] as const;
  let distSum: number | null = 0;
  for (const c of distCodes) {
    const s = psqiFreqScore(getValidString(ctx, c));
    if (s === null) distSum = null;
    else if (distSum !== null) distSum += s;
  }
  const compE =
    distSum === null ? null : distSum === 0 ? 0 : distSum <= 9 ? 1 : distSum <= 18 ? 2 : 3;

  // 成分 F：催眠药物（Q7）
  const compF = psqiFreqScore(getValidString(ctx, 'q7'));

  // 成分 G：日间功能障碍（Q8 + Q9）
  const q8 = psqiFreqScore(getValidString(ctx, 'q8'));
  const q9 = psqiFreqScore(getValidString(ctx, 'q9'));
  const compG = q8 !== null && q9 !== null ? compress0to6(q8 + q9) : null;

  ctx.subscores['sleep_quality_score'] = compA;
  ctx.subscores['sleep_latency_score'] = compB;
  ctx.subscores['sleep_duration_score'] = compC;
  ctx.subscores['sleep_efficiency_score'] = compD;
  ctx.subscores['sleep_disturbances_score'] = compE;
  ctx.subscores['sleeping_medication_score'] = compF;
  ctx.subscores['daytime_dysfunction_score'] = compG;

  const comps = [compA, compB, compC, compD, compE, compF, compG];
  if (needsReview || comps.some((c) => c === null)) {
    ctx.subscores['total_score'] = null;
    return {
      totalScore: null,
      exactFraction: null,
      cutoffFlag: needsReview ? 'needs_review_amb04' : null,
      needsReview,
    };
  }

  const total = comps.reduce<number>((acc, c) => acc + c!, 0);
  ctx.subscores['total_score'] = total;
  const cutoffFlag =
    total <= 5
      ? 'very_good'
      : total <= 10
        ? 'fairly_good'
        : total <= 15
          ? 'fairly_bad'
          : 'very_bad';
  return { totalScore: String(total), exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateRbdsq(ctx: EvalContext): StrategyOutcome {
  // 13 项计分条目（q6 为门控父题不计入 13 分）
  const alwaysItems = ['q1', 'q2', 'q3', 'q4', 'q5', 'q7', 'q8', 'q9', 'q10'] as const;
  const sub6Items = ['q6_1', 'q6_2', 'q6_3', 'q6_4'] as const;

  let sum = 0;
  let allComplete = true;

  for (const code of alwaysItems) {
    const v = getValidString(ctx, code);
    if (v === '0' || v === '1') {
      ctx.itemScores[code] = v;
      sum += Number(v);
    } else {
      ctx.itemScores[code] = null;
      allComplete = false;
    }
  }

  const q6 = getValidString(ctx, 'q6');
  ctx.itemScores['q6'] = '0';
  let needsReview = false;

  if (q6 === '0') {
    for (const code of sub6Items) {
      ctx.itemScores[code] = '0';
    }
  } else if (q6 === '1') {
    let sub6Sum = 0;
    let sub6Ok = true;
    for (const code of sub6Items) {
      const v = getValidString(ctx, code);
      if (v === '0' || v === '1') {
        ctx.itemScores[code] = v;
        sub6Sum += Number(v);
      } else {
        ctx.itemScores[code] = null;
        sub6Ok = false;
        allComplete = false;
      }
    }
    sum += sub6Sum;
    if (sub6Ok && sub6Sum === 0) {
      needsReview = true;
      ctx.warnings.push('AMB-10：RBDSQ 第 6 题总起行选“是”，但 6.1–6.4 全部选“否”，请核对原答');
      ctx.ambiguityCandidates.push({
        ruleId: 'AMB-10-Q6',
        label: '第 6 题父子项矛盾（父项=是，子项全否）',
        candidateScore: String(sum),
        explanation: '卷末满分 13 仅计 1–5、6.1–6.4、7–10，请临床核对第 6 题作答',
      });
    }
  } else {
    allComplete = false;
  }

  if (!allComplete) {
    ctx.subscores['total_score'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview };
  }

  ctx.subscores['total_score'] = sum;
  const cutoffFlag = sum >= 6 ? 'rbd_positive_pd' : sum >= 5 ? 'rbd_positive_general' : 'normal';
  return { totalScore: String(sum), exactFraction: null, cutoffFlag, needsReview };
}

function evaluateEss(ctx: EvalContext): StrategyOutcome {
  let sum = 0;
  let allAnswered = true;
  for (let i = 1; i <= 8; i++) {
    const code = `situations[q${i}].response`;
    const v = getValidNumber(ctx, code);
    if (v !== null && v >= 0 && v <= 3) {
      ctx.itemScores[code] = String(v);
      sum += v;
    } else {
      ctx.itemScores[code] = null;
      allAnswered = false;
    }
  }
  if (!allAnswered) {
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }
  // F4 p9 H14 严格大于界值：>6, >11, >16
  const cutoffFlag =
    sum > 16
      ? 'severe_sleepiness'
      : sum > 11
        ? 'moderate_sleepiness'
        : sum > 6
          ? 'mild_sleepiness'
          : 'normal';
  return { totalScore: String(sum), exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateHandedness(ctx: EvalContext): StrategyOutcome {
  const moves = [
    'write',
    'draw',
    'throw',
    'scissors',
    'brush',
    'knife',
    'spoon',
    'comb',
    'match',
    'lid',
  ] as const;

  let leftSum = 0;
  let rightSum = 0;
  let allAnswered = true;

  for (const mv of moves) {
    const code = `movements[${mv}].hand`;
    const v = getValidString(ctx, code);
    if (v === '2/0') {
      leftSum += 2;
      ctx.itemScores[code] = '-2';
    } else if (v === '1/1') {
      leftSum += 1;
      rightSum += 1;
      ctx.itemScores[code] = '0';
    } else if (v === '0/2') {
      rightSum += 2;
      ctx.itemScores[code] = '2';
    } else {
      ctx.itemScores[code] = null;
      allAnswered = false;
    }
  }

  ctx.subscores['left_total'] = leftSum;
  ctx.subscores['right_total'] = rightSum;

  // B09：10 题缺任意一项时不外推计算利手指数，同时防除零
  if (!allAnswered || leftSum + rightSum === 0) {
    ctx.subscores['laterality_index'] = null;
    return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
  }

  const indexDec = new Decimal(rightSum - leftSum).div(rightSum + leftSum).mul(100);
  const indexStr = formatDecimal(indexDec, 2);
  ctx.subscores['laterality_index'] = indexStr;

  const cutoffFlag = indexDec.lt(-40)
    ? 'left_handed'
    : indexDec.gt(40)
      ? 'right_handed'
      : 'ambidextrous';

  return { totalScore: indexStr, exactFraction: null, cutoffFlag, needsReview: false };
}

function evaluateScenario(ctx: EvalContext): StrategyOutcome {
  const cogCodes = [
    'cognitive_1.severity',
    'cognitive_3.severity',
    'cognitive_4.severity',
  ] as const;
  const emoCodes = [
    'emotional_1.severity',
    'emotional_2.severity',
    'emotional_3.severity',
  ] as const;

  const cogVals = cogCodes
    .map((c) => getValidNumber(ctx, c))
    .filter((v): v is number => v !== null);
  const emoVals = emoCodes
    .map((c) => getValidNumber(ctx, c))
    .filter((v): v is number => v !== null);

  ctx.subscores['cognitive_mean'] =
    cogVals.length > 0
      ? formatDecimal(
          cogVals.reduce((acc, v) => acc.plus(v), new Decimal(0)).div(cogVals.length),
          2,
        )
      : null;
  ctx.subscores['emotional_mean'] =
    emoVals.length > 0
      ? formatDecimal(
          emoVals.reduce((acc, v) => acc.plus(v), new Decimal(0)).div(emoVals.length),
          2,
        )
      : null;
  return { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
}

/**
 * 端云共享纯确定性量表评估引擎入口：
 * - 零副作用、零 DOM/DB 依赖、全程 Decimal 精确计算；
 * - 统一执行：非破坏性条件跳题 → 10 态严格完卷校验 → 26 表专属计分与截断判别 → 歧义冲突挂起。
 */
export function evaluateScale(
  scaleDef: ScaleDefinition,
  answers: AnswerCollection,
  visitContext?: Partial<VisitContextSnapshot>,
  options?: EvaluateScaleOptions,
): ScaleEvaluationResult {
  const answerMap = normalizeAnswerMap(answers);

  // 若 MMSE 传入连续减 7 口答数组，将衍生出的 score_14..score_18 合并进局部副本供完卷校验使用（绝不修改入参）
  const effectiveAnswerMap: Record<string, AnswerInput> = { ...answerMap };
  if (scaleDef.scaleCode === 'mmse' && options?.mmseSerial7Responses) {
    const chain = evaluateMmseSerial7Chain(options.mmseSerial7Responses);
    for (const step of chain.steps) {
      if (step.score !== null) {
        effectiveAnswerMap[step.itemCode] = {
          itemCode: step.itemCode,
          answerStatus: 'answered',
          rawValue: step.score,
        };
      }
    }
  }
  if (
    scaleDef.scaleCode === 'adas_cog' &&
    typeof options?.adasQ7Reminders === 'number' &&
    !effectiveAnswerMap['q8_score']
  ) {
    effectiveAnswerMap['q8_score'] = {
      itemCode: 'q8_score',
      answerStatus: 'answered',
      rawValue: scoreAdasQ8FromReminders(options.adasQ7Reminders),
    };
  }

  const skipResult = evaluateSkipState(scaleDef, effectiveAnswerMap);
  const completionResult = buildCompletionSummary(
    scaleDef,
    effectiveAnswerMap,
    skipResult.skippedByRule,
  );

  const ctx: EvalContext = {
    scaleDef,
    answerMap: effectiveAnswerMap,
    skippedByRule: skipResult.skippedByRule,
    invalidSet: new Set(completionResult.invalidItems),
    visitContext,
    options,
    subscores: {},
    itemScores: {},
    ambiguityCandidates: [],
    warnings: [...completionResult.warnings],
  };

  if (skipResult.preservedStaleItems.length > 0) {
    ctx.warnings.push(
      `非破坏性跳题：上游改答后已保留 ${skipResult.preservedStaleItems.length} 项历史作答痕迹并移出本次计分`,
    );
  }

  let outcome: StrategyOutcome;
  switch (scaleDef.scaleCode) {
    case 'baseline_profile':
      outcome = evaluateBaselineProfile(ctx);
      break;
    case 'present_illness':
      outcome = { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
      break;
    case 'exam_diagnosis':
      outcome = evaluateExamDiagnosis(ctx);
      break;
    case 'scd_q9':
      outcome = evaluateScdQ9(ctx);
      break;
    case 'structured_interview':
      outcome = evaluateStructuredInterview(ctx);
      break;
    case 'mmse':
      outcome = evaluateMmse(ctx);
      break;
    case 'mocab':
      outcome = evaluateMocab(ctx);
      break;
    case 'cdr':
      outcome = evaluateCdr(ctx);
      break;
    case 'adas_cog':
      outcome = evaluateAdasCog(ctx);
      break;
    case 'avlt':
      outcome = evaluateAvlt(ctx);
      break;
    case 'bnt':
      outcome = evaluateBnt(ctx);
      break;
    case 'vft':
      outcome = evaluateVft(ctx);
      break;
    case 'stt':
      outcome = evaluateStt(ctx);
      break;
    case 'logical_memory':
      outcome = evaluateLogicalMemory(ctx);
      break;
    case 'mes':
      outcome = evaluateMes(ctx);
      break;
    case 'hamd17':
      outcome = evaluateHamd17(ctx);
      break;
    case 'hama14':
      outcome = evaluateHama14(ctx);
      break;
    case 'gds15':
      outcome = evaluateGds15(ctx);
      break;
    case 'npi':
      outcome = evaluateNpi(ctx);
      break;
    case 'faq':
      outcome = evaluateFaq(ctx);
      break;
    case 'ecog':
      outcome = evaluateEcog(ctx);
      break;
    case 'psqi':
      outcome = evaluatePsqi(ctx);
      break;
    case 'rbdsq':
      outcome = evaluateRbdsq(ctx);
      break;
    case 'ess':
      outcome = evaluateEss(ctx);
      break;
    case 'handedness':
      outcome = evaluateHandedness(ctx);
      break;
    case 'scenario':
      outcome = evaluateScenario(ctx);
      break;
    default: {
      // 通用扩展兜底：对自定义 sum 量表自动求和
      if (scaleDef.scoringStrategy === 'sum') {
        let sum = new Decimal(0);
        let ok = true;
        for (const item of scaleDef.items) {
          if (item.isDerived || ctx.skippedByRule.has(item.code)) continue;
          const v = getValidNumber(ctx, item.code);
          if (v === null) {
            ctx.itemScores[item.code] = null;
            ok = false;
          } else {
            ctx.itemScores[item.code] = String(v);
            sum = sum.plus(v);
          }
        }
        outcome = {
          totalScore: ok ? formatDecimal(sum, 4) : null,
          exactFraction: null,
          cutoffFlag: null,
          needsReview: false,
        };
      } else {
        outcome = { totalScore: null, exactFraction: null, cutoffFlag: null, needsReview: false };
      }
      break;
    }
  }

  const finalCompletion = outcome.overrideIncomplete
    ? { ...completionResult.summary, isComplete: false }
    : completionResult.summary;

  return {
    scaleCode: scaleDef.scaleCode,
    scaleVersion: scaleDef.version,
    engineVersion: SCALE_ENGINE_VERSION,
    totalScore: outcome.totalScore,
    exactFraction: outcome.exactFraction,
    subscores: ctx.subscores,
    itemScores: ctx.itemScores,
    cutoffFlag: outcome.cutoffFlag,
    needsReview: outcome.needsReview,
    ambiguityCandidates: ctx.ambiguityCandidates,
    completion: finalCompletion,
    warnings: ctx.warnings,
  };
}

/**
 * 按 scaleCode 便捷调用 evaluateScale
 */
export function evaluateScaleByCode(
  scaleCode: string,
  answers: AnswerCollection,
  visitContext?: Partial<VisitContextSnapshot>,
  options?: EvaluateScaleOptions,
): ScaleEvaluationResult {
  const def = getScaleDefinition(scaleCode);
  if (!def) {
    throw new RangeError(`未注册的量表编码: ${scaleCode}`);
  }
  return evaluateScale(def, answers, visitContext, options);
}
