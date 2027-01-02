import Decimal from 'decimal.js';
import type { AmbiguityCandidate } from '@ad/shared-types';

/**
 * 最大公约数（用于精确最简分数化简）
 */
export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x === 0 ? 1 : x;
}

export interface ExactRationalResult {
  readonly numerator: number;
  readonly denominator: number;
  readonly decimalString: string;
  readonly exactFraction: string | null;
}

/**
 * 将整数分子/分母转换为精确 Decimal 字符串与最简分数字符串（整数或有限一位小数仍可保留最简分数）
 */
export function formatExactRational(
  numerator: number,
  denominator: number,
  maxDecimalPlaces = 4,
): ExactRationalResult {
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator) || denominator === 0) {
    throw new RangeError(`无效有理数分数: ${String(numerator)}/${String(denominator)}`);
  }
  const sign = (numerator < 0 ? -1 : 1) * (denominator < 0 ? -1 : 1);
  const absNum = Math.abs(numerator);
  const absDen = Math.abs(denominator);
  const d = gcd(absNum, absDen);
  const simpNum = sign * (absNum / d);
  const simpDen = absDen / d;

  const dec = new Decimal(simpNum).div(simpDen);
  const decimalString =
    simpDen === 1
      ? dec.toFixed(0)
      : dec.toDecimalPlaces(maxDecimalPlaces, Decimal.ROUND_HALF_UP).toString();
  const exactFraction = simpDen === 1 ? null : `${simpNum}/${simpDen}`;

  return {
    numerator: simpNum,
    denominator: simpDen,
    decimalString,
    exactFraction,
  };
}

/**
 * 将 Decimal 格式化为规范字符串（无多余尾零）
 */
export function formatDecimal(value: Decimal, maxDecimalPlaces = 4): string {
  if (value.isInteger()) {
    return value.toFixed(0);
  }
  return value.toDecimalPlaces(maxDecimalPlaces, Decimal.ROUND_HALF_UP).toString();
}

export interface Serial7StepResult {
  readonly step: number;
  readonly itemCode: string;
  readonly expectedFromPrevious: number | null;
  readonly actualResponse: number | null;
  readonly score: 0 | 1 | null;
}

export interface MmseSerial7Result {
  readonly steps: readonly Serial7StepResult[];
  readonly totalScore: number;
  readonly complete: boolean;
}

/**
 * MMSE 连续减 7 链式判分（F4 p2 H2.4）：
 * - 第 1 步以 100 为基准：100 - 7 = 93 得 1 分；
 * - 第 2–5 步以上一次患者实际回答为基准（prevActual - 7），不因前一步算错连锁扣分。
 * 示例：[93, 85, 78, 71, 64] -> [1, 0, 1, 1, 1]，总计 4 分。
 */
export function evaluateMmseSerial7Chain(
  responses: readonly (number | null | undefined)[],
): MmseSerial7Result {
  const itemCodes = ['score_14', 'score_15', 'score_16', 'score_17', 'score_18'] as const;
  const steps: Serial7StepResult[] = [];
  let prevAnchor: number | null = 100;
  let totalScore = 0;
  let complete = true;

  for (let i = 0; i < 5; i++) {
    const raw = responses[i];
    const actual = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
    const expected = prevAnchor !== null ? prevAnchor - 7 : null;

    if (actual === null) {
      complete = false;
      steps.push({
        step: i + 1,
        itemCode: itemCodes[i]!,
        expectedFromPrevious: expected,
        actualResponse: null,
        score: null,
      });
      prevAnchor = null;
      continue;
    }

    const score: 0 | 1 = expected !== null && actual === expected ? 1 : 0;
    totalScore += score;
    steps.push({
      step: i + 1,
      itemCode: itemCodes[i]!,
      expectedFromPrevious: expected,
      actualResponse: actual,
      score,
    });
    prevAnchor = actual;
  }

  return { steps, totalScore, complete };
}

/**
 * ADAS-Cog Q8 回忆测验指令换算（F6 p5）：
 * 提醒次数 0->0, 1->1, 2->2, 3–4->3, 5–6->4, >=7->5
 */
export function scoreAdasQ8FromReminders(reminderCount: number): number {
  if (!Number.isInteger(reminderCount) || reminderCount < 0) {
    throw new RangeError(`ADAS-Cog Q8 提醒次数须为非负整数，收到: ${String(reminderCount)}`);
  }
  if (reminderCount <= 2) return reminderCount;
  if (reminderCount <= 4) return 3;
  if (reminderCount <= 6) return 4;
  return 5;
}

export interface CdrRuleMatch {
  readonly ruleId: string;
  readonly value: number | null;
  readonly explanation: string;
}

export interface CdrGlobalDecisionResult {
  readonly cdrSb: string;
  readonly globalCdr: string | null;
  readonly needsReview: boolean;
  readonly matches: readonly CdrRuleMatch[];
  readonly ambiguityCandidates: readonly AmbiguityCandidate[];
  readonly warnings: readonly string[];
}

export const VALID_CDR_LEVELS = [0, 0.5, 1, 2, 3] as const;

export function isValidCdrLevel(v: unknown): v is (typeof VALID_CDR_LEVELS)[number] {
  return typeof v === 'number' && (v === 0 || v === 0.5 || v === 1 || v === 2 || v === 3);
}

/**
 * CDR 六域总和（CDR-SB）与 Global CDR 决策表（F5 p7–8 + AMB-01 歧义冲突检测）。
 * 严禁使用规则顺序遮蔽冲突：并行求全部命中条款，存在多个不同候选值、4.1 无唯一多数或违反主轴约束时
 * 强制置 needsReview = true、globalCdr = null，同时保留完整六域分与 CDR-SB。
 */
export function evaluateCdrGlobalDecision(domains: {
  readonly memory: number;
  readonly orientation: number;
  readonly judgment: number;
  readonly community: number;
  readonly home: number;
  readonly care: number;
}): CdrGlobalDecisionResult {
  const all = [
    domains.memory,
    domains.orientation,
    domains.judgment,
    domains.community,
    domains.home,
    domains.care,
  ];
  const sbDecimal = all.reduce((acc, v) => acc.plus(new Decimal(v)), new Decimal(0));
  const cdrSb = formatDecimal(sbDecimal, 1);

  const m = domains.memory;
  const secondary = [
    domains.orientation,
    domains.judgment,
    domains.community,
    domains.home,
    domains.care,
  ];

  const countEq = (target: number): number => secondary.filter((v) => v === target).length;
  const ltM = secondary.filter((v) => v < m);
  const gtM = secondary.filter((v) => v > m);
  const eqMCount = countEq(m);

  const matches: CdrRuleMatch[] = [];

  // 条款 3.1：至少三个次域等于 M
  if (eqMCount >= 3) {
    matches.push({
      ruleId: 'CDR-3.1',
      value: m,
      explanation: `条款 3.1：${eqMCount} 个次域等于记忆域 M=${m}，候选 Global=${m}`,
    });
  }

  // 条款 3.2：1–2 个次域等于 M，且高于和低于 M 的次域均不超过 2 个
  if ((eqMCount === 1 || eqMCount === 2) && ltM.length <= 2 && gtM.length <= 2) {
    matches.push({
      ruleId: 'CDR-3.2',
      value: m,
      explanation: `条款 3.2：${eqMCount} 个次域等于 M=${m} 且两侧次域均 ≤2，候选 Global=${m}`,
    });
  }

  // 条款 3.3：三个次域在 M 一侧、另两个在另一侧
  if ((ltM.length === 3 && gtM.length === 2) || (gtM.length === 3 && ltM.length === 2)) {
    matches.push({
      ruleId: 'CDR-3.3',
      value: m,
      explanation: `条款 3.3：次域呈 3:2 分居 M=${m} 两侧，候选 Global=${m}`,
    });
  }

  // 条款 3.4：M=0.5 且至少三个次域为 0
  if (m === 0.5 && countEq(0) >= 3) {
    matches.push({
      ruleId: 'CDR-3.4',
      value: 0.5,
      explanation: `条款 3.4：M=0.5 且 ${countEq(0)} 个次域为 0，候选 Global=0.5`,
    });
  }

  // 条款 3.5：M=0 且仅有一个次域 >= 0.5
  if (m === 0 && secondary.filter((v) => v >= 0.5).length === 1) {
    matches.push({
      ruleId: 'CDR-3.5',
      value: 0,
      explanation: '条款 3.5：M=0 且仅 1 个次域 ≥0.5，候选 Global=0',
    });
  }

  // 条款 4.1：三个或更多次域大于或小于 M，取该侧大多数次域分数
  const side = gtM.length >= 3 ? gtM : ltM.length >= 3 ? ltM : [];
  if (side.length >= 3) {
    const distinctSide = [...new Set(side)];
    const consensus = distinctSide.filter((v) => countEq(v) >= 3);
    if (consensus.length === 1) {
      const val = consensus[0]!;
      matches.push({
        ruleId: 'CDR-4.1',
        value: val,
        explanation: `条款 4.1：${side.length} 个次域位于 M=${m} 同侧，唯一多数值为 ${val}，候选 Global=${val}`,
      });
    } else {
      matches.push({
        ruleId: 'CDR-4.1-UNRESOLVED',
        value: null,
        explanation: `条款 4.1：${side.length} 个次域位于 M=${m} 同侧（[${side.join(', ')}]），但无 ≥3 项唯一众数，须临床裁决`,
      });
    }
  }

  // 条款 4.2：M=0.5 且至少三个次域 >= 1
  if (m === 0.5 && secondary.filter((v) => v >= 1).length >= 3) {
    matches.push({
      ruleId: 'CDR-4.2',
      value: 1,
      explanation: '条款 4.2：M=0.5 且至少 3 个次域 ≥1，候选 Global=1',
    });
  }

  // 条款 4.3：M=0 且至少两个次域 >= 0.5
  if (m === 0 && secondary.filter((v) => v >= 0.5).length >= 2) {
    matches.push({
      ruleId: 'CDR-4.3',
      value: 0.5,
      explanation: '条款 4.3：M=0 且至少 2 个次域 ≥0.5，候选 Global=0.5',
    });
  }

  // 条款 4.4：M>=1 时 Global 不能为 0；若多数次域（≥3）为 0 则 Global=0.5
  if (m >= 1 && countEq(0) >= 3) {
    matches.push({
      ruleId: 'CDR-4.4',
      value: 0.5,
      explanation: `条款 4.4：M=${m}≥1 且 ${countEq(0)} 个次域为 0，候选 Global=0.5`,
    });
  }

  const warnings: string[] = [];
  const ambiguityCandidates: AmbiguityCandidate[] = [];

  const hasNullMatch = matches.some((item) => item.value === null);
  const nonNullValues = [
    ...new Set(matches.map((item) => item.value).filter((v): v is number => v !== null)),
  ];

  const violatesAxisConstraint = (candidate: number): boolean => {
    if (m === 0.5 && candidate !== 0.5 && candidate !== 1) return true;
    if (m >= 1 && candidate === 0) return true;
    return false;
  };

  const uniqueValid =
    matches.length > 0 &&
    !hasNullMatch &&
    nonNullValues.length === 1 &&
    !violatesAxisConstraint(nonNullValues[0]!)
      ? nonNullValues[0]!
      : null;

  if (uniqueValid !== null) {
    return {
      cdrSb,
      globalCdr: formatDecimal(new Decimal(uniqueValid), 1),
      needsReview: false,
      matches,
      ambiguityCandidates: [],
      warnings: [],
    };
  }

  // 存在冲突、无唯一多数或命中条款 5 兜底，触发 AMB-01 人工裁决
  if (matches.length === 0) {
    // 条款 5：寻找最接近 M 的次域分数作为参考候选，仍强制复核
    const minDist = Math.min(...secondary.map((v) => Math.abs(v - m)));
    const closest = [...new Set(secondary.filter((v) => Math.abs(v - m) === minDist))];
    for (const c of closest) {
      ambiguityCandidates.push({
        ruleId: 'CDR-5',
        label: `条款 5 最接近 M 的次域候选 (${c})`,
        candidateScore: formatDecimal(new Decimal(c), 1),
        explanation: `未命中条款 3/4，按条款 5 取最接近 M=${m} 的次域分 ${c}，须复核医师签核（AMB-01）`,
      });
    }
    warnings.push(
      'AMB-01：未命中 CDR 条款 3/4 标准分支，已生成条款 5 候选值并挂起 Global 待复核医师裁决',
    );
  } else {
    for (const match of matches) {
      ambiguityCandidates.push({
        ruleId: match.ruleId,
        label:
          match.value === null
            ? `${match.ruleId}（待裁决）`
            : `${match.ruleId} → Global ${formatDecimal(new Decimal(match.value), 1)}`,
        candidateScore:
          match.value === null ? 'needs_review' : formatDecimal(new Decimal(match.value), 1),
        explanation: match.explanation,
      });
    }
    warnings.push(
      `AMB-01：CDR 六域同时命中多条规则或存在主轴约束冲突（${matches
        .map((x) => `${x.ruleId}=${x.value ?? '待定'}`)
        .join(' / ')}），已保留 CDR-SB=${cdrSb} 并暂缓 Global 待复核医师裁决`,
    );
  }

  return {
    cdrSb,
    globalCdr: null,
    needsReview: true,
    matches,
    ambiguityCandidates,
    warnings,
  };
}

/**
 * 解析 HH:MM:SS（或 HH:MM / HH:MM:SS.sss）时间字符串为从 00:00:00 起算的秒数（无正则回溯）
 */
export function parseTimeOfDaySeconds(raw: string): number | null {
  const trimmed = raw.trim();
  const parts = trimmed.split(':');
  if (parts.length !== 2 && parts.length !== 3) return null;
  const hStr = parts[0] ?? '';
  const mStr = parts[1] ?? '';
  const sPart = parts[2] ?? '00';
  if (!/^\d{2}$/.test(hStr) || !/^\d{2}$/.test(mStr)) return null;
  const secPieces = sPart.split('.');
  if (secPieces.length > 2) return null;
  const sStr = secPieces[0] ?? '';
  const fracStr = secPieces[1];
  if (!/^\d{2}$/.test(sStr)) return null;
  if (fracStr !== undefined && !/^\d{1,9}$/.test(fracStr)) return null;

  const h = Number(hStr);
  const min = Number(mStr);
  const sec = Number(sStr);
  if (h < 0 || h > 23 || min < 0 || min > 59 || sec < 0 || sec > 59) return null;
  return h * 3600 + min * 60 + sec;
}
