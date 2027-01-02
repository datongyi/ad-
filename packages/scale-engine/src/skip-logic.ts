import type { AnswerInput, ScaleDefinition, SkipCondition } from '@ad/shared-types';

export type AnswerMap = Readonly<Record<string, AnswerInput>>;

function isAnsweredWithValue(answer: AnswerInput | undefined): boolean {
  return (
    answer !== undefined &&
    answer.answerStatus === 'answered' &&
    answer.rawValue !== undefined &&
    answer.rawValue !== null
  );
}

function toComparableNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * 判断单条 SkipCondition 是否命中（纯函数，绝不修改输入答案）。
 */
export function evaluateSkipCondition(condition: SkipCondition, answers: AnswerMap): boolean {
  const src = answers[condition.sourceItemCode];
  const answered = isAnsweredWithValue(src);
  const val = answered ? src!.rawValue : undefined;

  switch (condition.operator) {
    case 'is_missing':
      return !answered;

    case 'eq':
      return answered && val === condition.value;

    case 'neq':
      // 若源题未有效作答或答值不等于目标值，则下游依赖题被跳过
      return !answered || val !== condition.value;

    case 'in': {
      if (!answered || !Array.isArray(condition.value)) return false;
      return (condition.value as readonly unknown[]).includes(val);
    }

    case 'not_in': {
      if (!Array.isArray(condition.value)) return !answered;
      return !answered || !(condition.value as readonly unknown[]).includes(val);
    }

    case 'gt': {
      const a = toComparableNumber(val);
      const b = toComparableNumber(condition.value);
      return a !== null && b !== null && a > b;
    }

    case 'gte': {
      const a = toComparableNumber(val);
      const b = toComparableNumber(condition.value);
      return a !== null && b !== null && a >= b;
    }

    case 'lt': {
      const a = toComparableNumber(val);
      const b = toComparableNumber(condition.value);
      return a !== null && b !== null && a < b;
    }

    case 'lte': {
      const a = toComparableNumber(val);
      const b = toComparableNumber(condition.value);
      return a !== null && b !== null && a <= b;
    }
  }
}

export interface SkipEvaluationResult {
  /** 因条件规则被跳过的题项编码集合 */
  readonly skippedByRule: ReadonlySet<string>;
  /** 历史曾作答但当前已因上游改答而失效（被规则跳过）的题项（非破坏性留痕） */
  readonly preservedStaleItems: readonly string[];
}

/**
 * 评估量表所有题项的非破坏性条件跳题状态：
 * - skipWhen 数组内任一条件命中，即判定该题项为 skipped_by_rule；
 * - 额外支持 CDR 姓名地址学习第 2/3 遍提前达标跳题（F5 p5）；
 * - 绝不修改或删除传入 answers 中已保存的历史作答。
 */
export function evaluateSkipState(
  scaleDef: ScaleDefinition,
  answers: AnswerMap,
): SkipEvaluationResult {
  const skipped = new Set<string>();

  for (const item of scaleDef.items) {
    if (item.skipWhen && item.skipWhen.length > 0) {
      const shouldSkip = item.skipWhen.some((cond) => evaluateSkipCondition(cond, answers));
      if (shouldSkip) {
        skipped.add(item.code);
      }
    }
  }

  // CDR 特殊复合提前终止规则（F5 p5）：姓名与地址四成分全部复述正确即停止后续遍次
  if (scaleDef.scaleCode === 'cdr') {
    const parts = ['name', 'city', 'street', 'house'] as const;
    const trialAllCorrect = (trial: 1 | 2): boolean =>
      parts.every((p) => {
        const ans = answers[`pm_learning${trial}[${p}].correct`];
        return isAnsweredWithValue(ans) && ans!.rawValue === '1';
      });

    if (trialAllCorrect(1)) {
      for (const p of parts) {
        skipped.add(`pm_learning2[${p}].correct`);
        skipped.add(`pm_learning3[${p}].correct`);
      }
    } else if (trialAllCorrect(2)) {
      for (const p of parts) {
        skipped.add(`pm_learning3[${p}].correct`);
      }
    }
  }

  // MoCA-B 延迟回忆提示跳题：若 5 词全部自由找回，分类提示与多选提示规则跳过
  if (scaleDef.scaleCode === 'mocab') {
    const freeAns = answers['recall.free'];
    const catAns = answers['recall.category'];
    const freeWords =
      isAnsweredWithValue(freeAns) && Array.isArray(freeAns!.rawValue)
        ? (freeAns!.rawValue as readonly unknown[])
        : [];
    const catWords =
      isAnsweredWithValue(catAns) && Array.isArray(catAns!.rawValue)
        ? (catAns!.rawValue as readonly unknown[])
        : [];

    if (isAnsweredWithValue(freeAns) && freeWords.length >= 5) {
      skipped.add('recall.category');
      skipped.add('recall.multiple');
    } else if (
      isAnsweredWithValue(freeAns) &&
      isAnsweredWithValue(catAns) &&
      new Set([...freeWords, ...catWords]).size >= 5
    ) {
      skipped.add('recall.multiple');
    }
  }

  // 识别被规则跳过但仍保留历史作答值的题项（非破坏性标记）
  const preservedStaleItems: string[] = [];
  for (const code of skipped) {
    if (isAnsweredWithValue(answers[code])) {
      preservedStaleItems.push(code);
    }
  }

  return {
    skippedByRule: skipped,
    preservedStaleItems,
  };
}
