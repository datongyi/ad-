import {
  AVLT_RECOGNITION_TARGET_KEYS,
  BNT_CARD_KEYS,
  GDS15_REVERSE_ITEMS,
  SCALE_ENGINE_VERSION,
  evaluateScaleByCode,
  getScaleDefinition,
} from '@ad/scale-engine';
import {
  ANSWER_STATUSES,
  type AnswerInput,
  type AnswerStatus,
  type ScaleEvaluationResult,
  type VisitContextSnapshot,
} from '@ad/shared-types';
import { STAGE_NORM_PROFILES, clampRounded, type ClinicalStage, type SeededRng } from './norms.js';

export interface SynthesizedScaleOutcome {
  scaleCode: string;
  answers: AnswerInput[];
  evaluation: ScaleEvaluationResult;
}

const MOCAB_WORDS = ['1', '2', '3', '4', '5'] as const;
const MOCAB_ORIENT = ['time', 'weekday', 'month', 'year', 'place', 'city'] as const;
const MOCAB_PAYMENT = ['1', '2', '3', '4'] as const;
const MOCAB_ABSTRACT = ['transport', 'instruments', 'direction'] as const;
const MOCAB_VISUAL = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] as const;
const MOCAB_NAMING = ['zebra', 'peacock', 'tiger', 'butterfly'] as const;

const AVLT_WORDS = [
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
] as const;
const AVLT_FLOWERS = ['08', '03', '10', '06'] as const;
const AVLT_JOBS = ['11', '02', '09', '04'] as const;
const AVLT_CLOTHES = ['05', '12', '07', '01'] as const;

const MES_POINTS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] as const;
const MES_ERRS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'] as const;
const MES_GESTURES = [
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

const HAND_MOVES = [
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

function ans(
  itemCode: string,
  rawValue: unknown,
  responseMs = 1800,
  answerStatus: AnswerStatus = 'answered',
  promptLevel: number | null = null,
): AnswerInput {
  return {
    itemCode,
    answerStatus,
    rawValue: answerStatus === 'answered' ? rawValue : null,
    promptLevel,
    responseMs: answerStatus === 'answered' ? responseMs : null,
  };
}

/**
 * 依据目标总分构造精确的 MoCA-B 原题作答数组（送入 @ad/scale-engine 正向计算与华山学历截断）
 */
export function buildMocabAnswersForTarget(targetTotal: number, rng: SeededRng): AnswerInput[] {
  let remaining = clampRounded(targetTotal, 0, 30, 1);

  // 逐域分配（总满分 1+2+6+3+3+5+3+4+1+2 = 30）
  const take = (maxVal: number): number => {
    const share = Math.min(maxVal, remaining);
    remaining -= share;
    return share;
  };

  // 先分配定向(6)、命名(4)、视知觉(3)、计算(3)、抽象(3)、注意黑(2)、流畅性(2)、注意白(1)、执行(1)，最后延迟回忆(5)最敏感
  const delayFree = Math.min(5, Math.max(0, remaining - 20 + rng.int(-1, 1)));
  remaining -= delayFree;
  const orient = take(6);
  const naming = take(4);
  const visualScore = take(3);
  const calc = take(3);
  const abstract = take(3);
  const attBlack = take(2);
  const fluencyScore = take(2);
  const attWhite = take(1);
  const execScore = take(1);
  // 若仍有剩余分数，补入延迟回忆（上限 5）
  const finalDelayFree = Math.min(5, delayFree + remaining);

  const fruitCount =
    fluencyScore === 2 ? rng.int(13, 18) : fluencyScore === 1 ? rng.int(8, 12) : rng.int(3, 7);
  const visualCount =
    visualScore === 3
      ? rng.int(9, 10)
      : visualScore === 2
        ? rng.int(6, 8)
        : visualScore === 1
          ? rng.int(4, 5)
          : rng.int(1, 3);
  const attWhiteErr = attWhite === 1 ? rng.int(0, 1) : rng.int(2, 4);
  const attBlackErr = attBlack === 2 ? rng.int(0, 2) : attBlack === 1 ? 3 : rng.int(4, 6);

  const imm1Count = Math.min(5, Math.max(2, finalDelayFree + rng.int(0, 1)));
  const imm2Count = Math.min(5, Math.max(imm1Count, finalDelayFree + 1));
  const categoryWords =
    finalDelayFree < 5 ? MOCAB_WORDS.slice(finalDelayFree, Math.min(5, finalDelayFree + 1)) : [];

  return [
    ans('executive_score', execScore, rng.int(8000, 24000)),
    ans('immediate[immediate_1].words', [...MOCAB_WORDS.slice(0, imm1Count)], rng.int(5000, 12000)),
    ans('immediate[immediate_2].words', [...MOCAB_WORDS.slice(0, imm2Count)], rng.int(5000, 12000)),
    ans('fruit_count', fruitCount, 60000),
    ans('orientation_correct', [...MOCAB_ORIENT.slice(0, orient)], rng.int(6000, 15000)),
    ans('payment_correct', [...MOCAB_PAYMENT.slice(0, calc)], rng.int(8000, 20000)),
    ans('abstraction_correct', [...MOCAB_ABSTRACT.slice(0, abstract)], rng.int(4000, 10000)),
    ans(
      'recall.free',
      [...MOCAB_WORDS.slice(0, finalDelayFree)],
      rng.int(6000, 18000),
      'answered',
      0,
    ),
    ans('recall.category', [...categoryWords], rng.int(3000, 8000), 'answered', 1),
    ans('recall.multiple', [], rng.int(2000, 5000), 'answered', 2),
    ans('visual_objects', [...MOCAB_VISUAL.slice(0, visualCount)], rng.int(8000, 22000)),
    ans('naming_correct', [...MOCAB_NAMING.slice(0, naming)], rng.int(4000, 12000)),
    ans('attention_white_errors', attWhiteErr, rng.int(10000, 25000)),
    ans('attention_black_errors', attBlackErr, rng.int(12000, 30000)),
  ];
}

export function buildMmseAnswersForTarget(targetTotal: number, rng: SeededRng): AnswerInput[] {
  const target = clampRounded(targetTotal, 0, 30, 1);
  // 记忆回忆 (score_19..21) 与减 7 (score_14..18) 优先失分，贴合 AD 早期特征
  const priorityOrder = [
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 22, 23, 24, 25, 26, 27, 28, 29, 30, 14, 15, 16, 17,
    18, 19, 20, 21,
  ];
  const correctSet = new Set(priorityOrder.slice(0, target));
  const out: AnswerInput[] = [];
  for (let i = 1; i <= 30; i += 1) {
    const code = `score_${String(i).padStart(2, '0')}`;
    out.push(ans(code, correctSet.has(i) ? 1 : 0, rng.int(1200, 4500)));
  }
  return out;
}

export function buildScdQ9AnswersForTarget(targetTotal: number, rng: SeededRng): AnswerInput[] {
  let rem = clampRounded(targetTotal, 0, 9, 0.5);
  const out: AnswerInput[] = [];
  const binaryCodes = ['q1', 'q2', 'q3', 'q6', 'q8', 'q9'] as const;
  const freqCodes = ['q4', 'q5', 'q7'] as const;

  for (const code of binaryCodes) {
    if (rem >= 1) {
      out.push(ans(code, '1', rng.int(1000, 3500)));
      rem -= 1;
    } else {
      out.push(ans(code, '2', rng.int(1000, 3500)));
    }
  }
  for (const code of freqCodes) {
    if (rem >= 1) {
      out.push(ans(code, '1', rng.int(1000, 3500)));
      rem -= 1;
    } else if (rem >= 0.5) {
      out.push(ans(code, '2', rng.int(1000, 3500)));
      rem -= 0.5;
    } else {
      out.push(ans(code, '3', rng.int(1000, 3500)));
    }
  }
  return out;
}

export function buildCdrAnswersForStage(
  targetSb: number,
  options?: { forceAmb01?: boolean },
): AnswerInput[] {
  if (options?.forceAmb01) {
    // 经典 AMB-01 冲突案例：M=0，次级五域 0,0,0,1,1 -> CDR-SB=2, needsReview=true
    return [
      ans('memory_level', 0, 2200),
      ans('orientation_level', 0, 1800),
      ans('judgment_level', 0, 1900),
      ans('community_level', 0, 2100),
      ans('home_level', 1, 2500),
      ans('care_level', 1, 2400),
    ];
  }

  const levels = [0, 0.5, 1, 2, 3] as const;
  const nearest = (x: number): number => {
    let best: number = levels[0];
    for (const lv of levels) {
      if (Math.abs(lv - x) < Math.abs(best - x)) best = lv;
    }
    return best;
  };

  const base = nearest(targetSb / 6);
  // 常规非歧义病例：确保 CDR-SB 与 Global 符合标准临床判定（仅 forceAmb01 时触发 AMB-01 冲突）
  if (base === 0 && targetSb >= 0.5) {
    return [
      ans('memory_level', 0.5, 2200),
      ans('orientation_level', 0.5, 1800),
      ans('judgment_level', 0.5, 1900),
      ans('community_level', 0.5, 2100),
      ans('home_level', 0, 2300),
      ans('care_level', 0, 2000),
    ];
  }
  const mem = base;
  const ori = base;
  const judg = base;
  const comm = base;
  const home = base;
  const care = base === 0.5 ? 0 : base;

  return [
    ans('memory_level', mem, 2200),
    ans('orientation_level', ori, 1800),
    ans('judgment_level', judg, 1900),
    ans('community_level', comm, 2100),
    ans('home_level', home, 2300),
    ans('care_level', care, 2000),
  ];
}

export function buildGds15AnswersForTarget(
  targetTotal: number,
  options?: { forceReverseOnly?: boolean },
): AnswerInput[] {
  const out: AnswerInput[] = [];
  if (options?.forceReverseOnly) {
    // 专门验证反向题（Q1, Q5, Q7, Q11, Q13）答“否('0')”计 1 分，其余正向题答“否('0')”计 0 分 -> 精确总分 5
    for (let i = 1; i <= 15; i += 1) {
      out.push(ans(`q${i}`, '0', 1400));
    }
    return out;
  }

  let rem = clampRounded(targetTotal, 0, 15, 1);
  for (let i = 1; i <= 15; i += 1) {
    const code = `q${i}`;
    const isReverse = GDS15_REVERSE_ITEMS.has(code);
    const shouldScoreOne = rem > 0;
    if (shouldScoreOne) rem -= 1;
    const raw = isReverse ? (shouldScoreOne ? '0' : '1') : shouldScoreOne ? '1' : '0';
    out.push(ans(code, raw, 1300));
  }
  return out;
}

export function buildFaqAnswersForTarget(
  targetTotal: number,
  hasInformant: boolean,
  rng: SeededRng,
): AnswerInput[] {
  const out: AnswerInput[] = [ans('informant_present', hasInformant ? '1' : '0', 1000)];
  if (hasInformant) {
    out.push(ans('informant_relation', '1', 1000));
  }
  let rem = clampRounded(targetTotal, 0, 30, 1);
  for (let i = 1; i <= 10; i += 1) {
    if (!hasInformant) {
      out.push(ans(`q${i}`, null, 0, 'not_applicable'));
      continue;
    }
    const pts = Math.min(3, Math.max(0, Math.round(rem / (11 - i))));
    rem -= pts;
    out.push(ans(`q${i}`, pts, rng.int(1500, 3500)));
  }
  return out;
}

export function buildEcogAnswersForTarget(
  targetMean: number,
  options?: { forceZeroDenominator?: boolean; noInformant?: boolean },
): AnswerInput[] {
  const out: AnswerInput[] = [];
  if (options?.forceZeroDenominator || options?.noInformant) {
    const statuses: readonly AnswerStatus[] = [
      'no_informant',
      'informant_refused',
      'not_applicable',
      'unknown',
    ];
    out.push(ans('informant_present', '0', 1000));
    for (let i = 1; i <= 12; i += 1) {
      out.push(ans(`q${i}`, null, 0, statuses[(i - 1) % statuses.length]!));
    }
    return out;
  }

  out.push(ans('informant_present', '1', 1000), ans('informant_relation', '1', 1000));
  const clamped = clampRounded(targetMean, 1, 4, 0.25);
  const low = Math.floor(clamped);
  const high = Math.min(4, Math.ceil(clamped));
  const highCount = high === low ? 0 : Math.round((clamped - low) * 12);
  for (let i = 1; i <= 12; i += 1) {
    out.push(ans(`q${i}`, i <= highCount ? high : low, 1500));
  }
  return out;
}

export function buildAdasCogAnswers(
  stage: ClinicalStage,
  rng: SeededRng,
  options?: { forceExact5Over3?: boolean },
): AnswerInput[] {
  const def = getScaleDefinition('adas_cog');
  if (!def) throw new Error('adas_cog definition missing');
  const itemLookup = new Map(def.items.map((it) => [it.code, it]));
  const out: AnswerInput[] = [];

  // Q1: 3 trials × 10 words; '1'=回忆, '0'=未回忆
  const q1MissedPerTrial = options?.forceExact5Over3
    ? [1, 2, 2]
    : stage === 'CN'
      ? [2, 1, 1]
      : stage === 'SCD'
        ? [3, 2, 1]
        : stage === 'aMCI'
          ? [5, 4, 3]
          : stage === 'mild_ad'
            ? [7, 6, 5]
            : [9, 8, 8];

  for (let r = 1; r <= 3; r += 1) {
    const missed = q1MissedPerTrial[r - 1]!;
    for (let w = 1; w <= 10; w += 1) {
      out.push(
        ans(`q1_r${r}[w${String(w).padStart(2, '0')}].recalled`, w <= missed ? '0' : '1', 1200),
      );
    }
  }

  // Q2: 17 objects; '1'=对, '0'=错
  const q2Errors = options?.forceExact5Over3
    ? 3
    : stage === 'CN' || stage === 'SCD'
      ? 0
      : stage === 'aMCI'
        ? 3
        : stage === 'mild_ad'
          ? 6
          : 12;
  for (let n = 1; n <= 17; n += 1) {
    out.push(
      ans(`q2_objects[n${String(n).padStart(2, '0')}].judgment`, n <= q2Errors ? '0' : '1', 1500),
    );
  }

  // Q3: 5 commands, Q5: 5 ideational, Q6: 8 orientation
  const failCount = options?.forceExact5Over3
    ? 1
    : stage === 'CN' || stage === 'SCD'
      ? 0
      : stage === 'aMCI'
        ? 1
        : stage === 'mild_ad'
          ? 2
          : 4;
  for (let s = 1; s <= 5; s += 1) {
    out.push(ans(`q3_step${s}`, s <= Math.min(5, failCount) ? '0' : '1', 1500));
    out.push(ans(`q5_step${s}`, s <= Math.min(5, failCount) ? '0' : '1', 1500));
  }
  for (let p = 1; p <= 8; p += 1) {
    out.push(ans(`q6_part${p}`, p <= Math.min(8, failCount) ? '0' : '1', 1200));
  }

  // Q4 & Q8..Q12 observer ratings 0..5
  const obsRating = options?.forceExact5Over3
    ? 1
    : stage === 'CN' || stage === 'SCD'
      ? 0
      : stage === 'aMCI'
        ? 1
        : stage === 'mild_ad'
          ? 2
          : 4;
  out.push(
    ans('q4_score', obsRating, 4000),
    ans('q8_score', Math.min(5, obsRating), 1500),
    ans('q9_score', obsRating, 1500),
    ans('q10_score', obsRating, 1500),
    ans('q11_score', obsRating, 1500),
    ans('q12_score', obsRating, 1500),
  );

  // Q7: 3 trials × 24 words (12 targets + 12 distractors)
  const targetMissPerTrial = options?.forceExact5Over3
    ? [2, 2, 2]
    : stage === 'CN'
      ? [1, 1, 0]
      : stage === 'SCD'
        ? [2, 1, 1]
        : stage === 'aMCI'
          ? [4, 3, 2]
          : stage === 'mild_ad'
            ? [6, 5, 5]
            : [9, 9, 8];

  for (let r = 1; r <= 3; r += 1) {
    let missesLeft = targetMissPerTrial[r - 1]!;
    for (let w = 1; w <= 24; w += 1) {
      const code = `q7_r${r}[w${String(w).padStart(2, '0')}].seen`;
      const defItem = itemLookup.get(code);
      const isTarget = defItem?.options?.[0]?.value === '1';
      if (isTarget) {
        const val = missesLeft > 0 ? '0' : '1';
        if (missesLeft > 0) missesLeft -= 1;
        out.push(ans(code, val, 1100));
      } else {
        out.push(ans(code, '0', 1100));
      }
    }
  }

  void rng.next();
  return out;
}

export function buildAvltAnswers(stage: ClinicalStage, rng: SeededRng): AnswerInput[] {
  const n1Count =
    stage === 'CN' ? 7 : stage === 'SCD' ? 6 : stage === 'aMCI' ? 4 : stage === 'mild_ad' ? 3 : 1;
  const n2Count = Math.min(12, n1Count + 2);
  const n3Count = Math.min(12, n2Count + 1);
  const n4Count = Math.max(0, n3Count - (stage === 'CN' ? 1 : stage === 'aMCI' ? 3 : 4));
  const n5Count = Math.max(0, n4Count - (stage === 'CN' ? 0 : 1));
  const out: AnswerInput[] = [
    ans('learning[n1].hits', [...AVLT_WORDS.slice(0, n1Count)], 18000),
    ans('learning[n2].hits', [...AVLT_WORDS.slice(0, n2Count)], 18000),
    ans('learning[n3].hits', [...AVLT_WORDS.slice(0, n3Count)], 18000),
    ans('delayed[n4].hits', [...AVLT_WORDS.slice(0, n4Count)], 15000),
    ans('delayed[n5].hits', [...AVLT_WORDS.slice(0, n5Count)], 15000),
    ans(
      'cues[n6_flowers].hits',
      [...AVLT_FLOWERS.slice(0, Math.min(4, Math.max(1, n5Count)))],
      8000,
    ),
    ans(
      'cues[n6_occupations].hits',
      [...AVLT_JOBS.slice(0, Math.min(4, Math.max(1, n5Count)))],
      8000,
    ),
    ans(
      'cues[n6_clothes].hits',
      [...AVLT_CLOTHES.slice(0, Math.min(4, Math.max(1, n5Count)))],
      8000,
    ),
  ];

  const accuracy =
    stage === 'CN'
      ? 0.96
      : stage === 'SCD'
        ? 0.92
        : stage === 'aMCI'
          ? 0.82
          : stage === 'mild_ad'
            ? 0.7
            : 0.55;
  for (let i = 1; i <= 12; i += 1) {
    for (const side of ['l', 'r'] as const) {
      const code = `recognition[${side}${String(i).padStart(2, '0')}].answer`;
      const isTarget = AVLT_RECOGNITION_TARGET_KEYS.has(code);
      const correct = rng.next() < accuracy;
      const val = correct ? (isTarget ? '1' : '0') : isTarget ? '0' : '1';
      out.push(ans(code, val, 1100));
    }
  }
  return out;
}

export function buildMesAnswersForTarget(targetTotal: number): AnswerInput[] {
  const target = clampRounded(targetTotal, 0, 100, 1);
  const memTarget = Math.min(50, Math.round(target / 2));
  const execTarget = Math.min(50, target - memTarget);

  let memLeft = memTarget;
  const take10 = (): number => {
    const v = Math.min(10, memLeft);
    memLeft -= v;
    return v;
  };
  const n1 = take10();
  const n2 = take10();
  const n3 = take10();
  const sh = take10();
  const lg = take10();

  let execLeft = execTarget;
  const kitchen = Math.min(10, execLeft);
  execLeft -= kitchen;
  const conflictPts = Math.min(10, execLeft);
  execLeft -= conflictPts;
  const stopPts = Math.min(10, execLeft);
  execLeft -= stopPts;

  const out: AnswerInput[] = [
    ans('learning[n1].points', [...MES_POINTS.slice(0, n1)], 10000),
    ans('learning[n2].points', [...MES_POINTS.slice(0, n2)], 10000),
    ans('learning[n3].points', [...MES_POINTS.slice(0, n3)], 10000),
    ans('short_points', [...MES_POINTS.slice(0, sh)], 10000),
    ans('long_points', [...MES_POINTS.slice(0, lg)], 10000),
    ans('kitchen_score', kitchen, 30000),
    ans('conflict_errors', [...MES_ERRS.slice(0, 10 - conflictPts)], 15000),
    ans('stop_errors', [...MES_ERRS.slice(0, 10 - stopPts)], 15000),
  ];

  for (const gf of MES_GESTURES) {
    const pts = Math.min(2, execLeft);
    execLeft -= pts;
    out.push(ans(gf, pts, 3000));
  }
  return out;
}

export function buildBntAnswers(correctCount: number): AnswerInput[] {
  const out: AnswerInput[] = [];
  BNT_CARD_KEYS.forEach((card, idx) => {
    const spCode = `cards[${card.itemId}].spontaneous`;
    const semCode = `cards[${card.itemId}].semantic_reply`;
    const recCode = `cards[${card.itemId}].recognition`;
    if (idx < correctCount) {
      out.push(ans(spCode, card.acceptedNames[0] ?? '树', 3000));
    } else if (idx === correctCount) {
      // 1 例语义提示后答对（保留 AMB-06 语义提示分列）
      out.push(
        ans(spCode, '不知道', 12000),
        ans(semCode, card.acceptedNames[0] ?? '树', 6000, 'answered', 1),
        ans(recCode, card.recognitionCorrectCode, 4000, 'answered', 2),
      );
    } else {
      out.push(
        ans(spCode, '不认识', 15000),
        ans(recCode, card.recognitionCorrectCode, 5000, 'answered', 2),
      );
    }
  });
  return out;
}

/**
 * 通用 26 表正向原题答案生成器 + 直连 @ad/scale-engine evaluateScaleByCode() 算分封装
 */
export function synthesizeAndEvaluateScale(
  scaleCode: string,
  stage: ClinicalStage,
  visitContext: VisitContextSnapshot,
  rng: SeededRng,
  options?: {
    forceAmb01?: boolean;
    forceExact5Over3?: boolean;
    forceGdsReverse?: boolean;
    forceEcogZeroDenom?: boolean;
    forceHama7Amb08?: boolean;
    forcePsqi60mAmb04?: boolean;
    forceRbdsqQ6Amb10?: boolean;
    forceAll10Statuses?: boolean;
    mocabTargetOverride?: number;
    yearsElapsed?: number;
  },
): SynthesizedScaleOutcome {
  const norm = STAGE_NORM_PROFILES[stage];
  const years = options?.yearsElapsed ?? 0;
  const eduOffset =
    visitContext.eduLevel === 'illiterate_or_primary'
      ? -2.2
      : visitContext.eduLevel === 'middle_or_high'
        ? 0
        : 1.6;
  const hasInformant = Boolean(visitContext.informantRelation);

  let answers: AnswerInput[];

  switch (scaleCode) {
    case 'mocab': {
      const target =
        options?.mocabTargetOverride ??
        clampRounded(
          rng.normal(norm.mocabMean + eduOffset + norm.annualMmseDelta * years, norm.mocabSd),
          0,
          30,
          1,
        );
      answers = buildMocabAnswersForTarget(target, rng);
      break;
    }
    case 'mmse': {
      const target = clampRounded(
        rng.normal(norm.mmseMean + eduOffset * 0.4 + norm.annualMmseDelta * years, norm.mmseSd),
        0,
        30,
        1,
      );
      answers = buildMmseAnswersForTarget(target, rng);
      break;
    }
    case 'scd_q9': {
      const target = clampRounded(rng.normal(norm.scdQ9Mean, norm.scdQ9Sd), 0, 9, 0.5);
      answers = buildScdQ9AnswersForTarget(target, rng);
      break;
    }
    case 'cdr': {
      const targetSb = clampRounded(
        rng.normal(norm.cdrSbMean + norm.annualCdrSbDelta * years, norm.cdrSbSd),
        0,
        18,
        0.5,
      );
      answers = buildCdrAnswersForStage(targetSb, { forceAmb01: options?.forceAmb01 });
      break;
    }
    case 'adas_cog': {
      answers = buildAdasCogAnswers(stage, rng, { forceExact5Over3: options?.forceExact5Over3 });
      break;
    }
    case 'avlt': {
      answers = buildAvltAnswers(stage, rng);
      break;
    }
    case 'bnt': {
      const correct =
        stage === 'CN'
          ? 26
          : stage === 'SCD'
            ? 25
            : stage === 'aMCI'
              ? 21
              : stage === 'mild_ad'
                ? 16
                : 10;
      answers = buildBntAnswers(correct);
      break;
    }
    case 'vft': {
      const cnt = stage === 'CN' ? 18 : stage === 'aMCI' ? 13 : 9;
      answers = [
        ans(
          'animals[seconds_01_15].words',
          ['猫', '狗', '猪', '牛', '羊', '鸡'].slice(0, Math.min(6, cnt)),
          15000,
        ),
        ans('animals[seconds_16_30].words', ['马', '鸭', '鹅', '兔', '猴'], 15000),
        ans('animals[seconds_31_45].words', ['虎', '狮', '象', '熊'], 15000),
        ans(
          'animals[seconds_46_60].words',
          ['鹿', '狐狸', '熊猫'].slice(0, Math.max(1, cnt - 15)),
          15000,
        ),
        ans('correct_count', cnt, 60000),
      ];
      break;
    }
    case 'stt': {
      const aSec = stage === 'CN' ? 45 : stage === 'aMCI' ? 68 : 95;
      const bSec = stage === 'CN' ? 118 : stage === 'aMCI' ? 185 : 255;
      answers = [
        ans('a_practice_elapsed', 12, 12000),
        ans('a_test_elapsed', aSec, aSec * 1000),
        ans('b_practice_elapsed', 18, 18000),
        ans('b_test_elapsed', bSec, bSec * 1000),
      ];
      break;
    }
    case 'logical_memory': {
      const def = getScaleDefinition('logical_memory')!;
      const storyOpts = (def.items.find((i) => i.code === 'immediate_story')?.options ?? []).map(
        (o) => String(o.value),
      );
      const themeOpts = (def.items.find((i) => i.code === 'immediate_theme')?.options ?? []).map(
        (o) => String(o.value),
      );
      const immCnt = stage === 'CN' ? 14 : stage === 'aMCI' ? 8 : 4;
      const delCnt = Math.max(1, immCnt - 2);
      answers = [
        ans('immediate_story', storyOpts.slice(0, immCnt), 35000),
        ans('immediate_theme', themeOpts.slice(0, Math.min(themeOpts.length, 5)), 10000),
        ans('delayed_story', storyOpts.slice(0, delCnt), 30000),
        ans('delayed_theme', themeOpts.slice(0, Math.min(themeOpts.length, 4)), 10000),
      ];
      break;
    }
    case 'mes': {
      const target = clampRounded(
        rng.normal(norm.mesMean + eduOffset * 1.5 + norm.annualMmseDelta * 2.5 * years, norm.mesSd),
        0,
        100,
        1,
      );
      answers = buildMesAnswersForTarget(target);
      break;
    }
    case 'hamd17': {
      const vals = [1, 1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0];
      answers = vals.map((v, idx) => ans(`score_${String(idx + 1).padStart(2, '0')}`, v, 1500));
      break;
    }
    case 'hama14': {
      const vals = options?.forceHama7Amb08
        ? [1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]
        : [1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      answers = vals.map((v, idx) => ans(`score_${String(idx + 1).padStart(2, '0')}`, v, 1500));
      break;
    }
    case 'gds15': {
      const target = clampRounded(rng.normal(norm.gdsMean, norm.gdsSd), 0, 15, 1);
      answers = buildGds15AnswersForTarget(target, { forceReverseOnly: options?.forceGdsReverse });
      break;
    }
    case 'npi': {
      answers = [ans('informant_relation', '1', 1000)];
      for (let i = 1; i <= 12; i += 1) {
        const present = i <= (stage === 'CN' ? 0 : stage === 'aMCI' ? 2 : 4);
        answers.push(ans(`symptoms[q${i}].present`, present ? '1' : '0', 1200));
        if (present) {
          answers.push(
            ans(`symptoms[q${i}].frequency`, 2, 1200),
            ans(`symptoms[q${i}].severity`, 1, 1200),
            ans(`symptoms[q${i}].distress`, 2, 1200),
          );
        }
      }
      break;
    }
    case 'faq': {
      const target = clampRounded(
        rng.normal(norm.faqMean + norm.annualCdrSbDelta * 1.5 * years, norm.faqSd),
        0,
        30,
        1,
      );
      answers = buildFaqAnswersForTarget(target, hasInformant, rng);
      break;
    }
    case 'ecog': {
      const targetMean =
        stage === 'CN'
          ? 1.15
          : stage === 'SCD'
            ? 1.45
            : stage === 'aMCI'
              ? 1.95
              : stage === 'mild_ad'
                ? 2.75
                : 3.45;
      answers = buildEcogAnswersForTarget(targetMean, {
        forceZeroDenominator: options?.forceEcogZeroDenom,
        noInformant: !hasInformant,
      });
      break;
    }
    case 'psqi': {
      const latency = options?.forcePsqi60mAmb04 ? 60 : 20;
      const sleepSec = options?.forcePsqi60mAmb04 ? 6 * 3600 : 7 * 3600;
      answers = [
        ans('q1', '22:30', 1500),
        ans('q2', latency, 1500),
        ans('q3', '06:30', 1500),
        ans('q4', sleepSec, 1500),
        ans('q5a', '2', 1200),
        ans('q5b', '2', 1200),
        ans('q5c', '2', 1200),
        ans('q5d', '1', 1200),
        ans('q5e', '1', 1200),
        ans('q5f', '1', 1200),
        ans('q5g', '1', 1200),
        ans('q5h', '1', 1200),
        ans('q5i', '1', 1200),
        ans('q5j', '1', 1200),
        ans('q6', '2', 1200),
        ans('q7', '1', 1200),
        ans('q8', '2', 1200),
        ans('q9', '2', 1200),
        ans('q10', '1', 1200),
      ];
      break;
    }
    case 'rbdsq': {
      const q6Parent = options?.forceRbdsqQ6Amb10 ? '1' : '0';
      answers = [
        ans('q1', '1', 1000),
        ans('q2', '0', 1000),
        ans('q3', '0', 1000),
        ans('q4', '0', 1000),
        ans('q5', '0', 1000),
        ans('q6', q6Parent, 1000),
        ans('q7', '0', 1000),
        ans('q8', '0', 1000),
        ans('q9', '0', 1000),
        ans('q10', '0', 1000),
      ];
      if (q6Parent === '1') {
        answers.push(
          ans('q6_1', '0', 1000),
          ans('q6_2', '0', 1000),
          ans('q6_3', '0', 1000),
          ans('q6_4', '0', 1000),
        );
      }
      break;
    }
    case 'ess': {
      answers = Array.from({ length: 8 }, (_, idx) =>
        ans(`situations[q${idx + 1}].response`, idx % 3, 1200),
      );
      break;
    }
    case 'handedness': {
      answers = HAND_MOVES.map((mv) => ans(`movements[${mv}].hand`, '0/2', 1000));
      break;
    }
    case 'baseline_profile': {
      answers = [
        ans('start_date', visitContext.visitDate, 1000),
        ans('a1', visitContext.gender === 'male' ? '1' : '2', 1000),
        ans('a2', Math.round(visitContext.ageAtVisit), 1000),
        ans('a4', 165, 1000),
        ans('a5', 62, 1000),
        ans('a6', visitContext.eduYears, 1000),
      ];
      break;
    }
    case 'present_illness': {
      answers = [
        ans('chief_complaint', '近1年渐进性近事遗忘，重复提问', 3000),
        ans('cognitive_manifestations', '近期购菜找零变慢，偶尔忘记刚放的钥匙', 3000),
        ans('bpsd', '轻度焦虑与夜间易醒，无幻觉妄想', 2500),
      ];
      break;
    }
    case 'exam_diagnosis': {
      answers = [
        ans('g1', '1', 1000),
        ans('g2', '1', 1000),
        ans('j', stage === 'CN' ? '1' : stage === 'SCD' ? '2' : stage === 'aMCI' ? '3' : '4', 1500),
      ];
      break;
    }
    case 'structured_interview': {
      if (options?.forceAll10Statuses) {
        const keys = [
          'initial_memory',
          'initial_language',
          'initial_planning',
          'initial_attention',
          'initial_other',
          'patient_memory.decline',
          'patient_language.decline',
          'patient_planning.decline',
          'patient_attention.decline',
          'patient_other.decline',
        ];
        answers = ANSWER_STATUSES.map((st, idx) =>
          ans(keys[idx]!, st === 'answered' ? '0' : null, 1200, st),
        );
      } else {
        answers = [
          ans('initial_memory', '1', 1200),
          ans('initial_language', '0', 1000),
          ans('initial_planning', '0', 1000),
          ans('initial_attention', '0', 1000),
          ans('initial_other', '0', 1000),
          ans('patient_memory.decline', stage === 'CN' ? '0' : '1', 1200),
          ans('patient_language.decline', '0', 1000),
          ans('patient_planning.decline', '0', 1000),
          ans('patient_attention.decline', '0', 1000),
          ans('patient_other.decline', '0', 1000),
          ans('informant_status', hasInformant ? 'available' : 'no_informant', 1000),
        ];
      }
      break;
    }
    case 'scenario': {
      answers = [
        ans('cognitive_1.severity', 2, 1200),
        ans('cognitive_3.severity', 2, 1200),
        ans('cognitive_4.severity', 1, 1200),
        ans('emotional_1.severity', 2, 1200),
        ans('emotional_2.severity', 1, 1200),
        ans('emotional_3.severity', 1, 1200),
      ];
      break;
    }
    default: {
      throw new Error(`未支持的量表合成编码: ${scaleCode}`);
    }
  }

  const evaluation = evaluateScaleByCode(scaleCode, answers, visitContext);
  if (evaluation.engineVersion !== SCALE_ENGINE_VERSION) {
    throw new Error(`计分引擎版本不匹配: ${evaluation.engineVersion}`);
  }

  return { scaleCode, answers, evaluation };
}
