import {
  ANSWER_STATUSES,
  isMissingAnswerStatus,
  type AnswerInput,
  type AnswerStatus,
  type ScaleCompletionSummary,
  type ScaleDefinition,
  type ScaleItemDefinition,
} from '@ad/shared-types';
import type { AnswerMap } from './skip-logic.js';
import { parseTimeOfDaySeconds } from './helpers.js';

const ANSWER_STATUS_SET = new Set<string>(ANSWER_STATUSES);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface ItemValidationResult {
  readonly valid: boolean;
  readonly reason?: string;
}

function isValidIsoDate(val: string): boolean {
  if (!ISO_DATE_RE.test(val)) return false;
  const parts = val.split('-').map(Number);
  const y = parts[0]!;
  const m = parts[1]!;
  const d = parts[2]!;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * 校验单个 AnswerInput 是否合法（覆盖全部 10 态 AnswerStatus 与值类型/范围/枚举约束）
 */
export function validateAnswerInput(
  item: ScaleItemDefinition,
  input: AnswerInput,
): ItemValidationResult {
  if (!ANSWER_STATUS_SET.has(input.answerStatus)) {
    return { valid: false, reason: `非法作答状态: ${String(input.answerStatus)}` };
  }

  // 其余 9 类临床缺失态（严禁折算为 0 分）
  if (isMissingAnswerStatus(input.answerStatus)) {
    return { valid: true };
  }

  const v = input.rawValue;
  if (v === undefined || v === null) {
    return { valid: false, reason: `题项 ${item.code} 状态为 answered 但缺少作答值` };
  }

  switch (item.inputType) {
    case 'single_choice':
    case 'drawing_canvas': {
      if (!item.options || item.options.length === 0) {
        return { valid: true };
      }
      const allowed = item.options.map((o) => o.value);
      if (allowed.includes(v as string | number | boolean)) {
        return { valid: true };
      }
      // 允许数字与数字字符串在单选值域中的安全显式匹配（例如 '1' 与 1）
      if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) {
        if (allowed.includes(Number(v))) return { valid: true };
      }
      if (typeof v === 'number' && allowed.includes(String(v))) {
        return { valid: true };
      }
      return { valid: false, reason: `题项 ${item.code} 选项值无效: ${String(v)}` };
    }

    case 'multi_choice': {
      if (!Array.isArray(v)) {
        return { valid: false, reason: `题项 ${item.code} 多选题值必须为数组` };
      }
      if (item.options && item.options.length > 0) {
        const allowed = new Set(item.options.map((o) => o.value));
        for (const entry of v) {
          if (!allowed.has(entry as string | number | boolean)) {
            return { valid: false, reason: `题项 ${item.code} 含未登记选项: ${String(entry)}` };
          }
        }
      }
      return { valid: true };
    }

    case 'timed_list': {
      if (!Array.isArray(v)) {
        return { valid: false, reason: `题项 ${item.code} 限时词语列表必须为字符串数组` };
      }
      if (!v.every((entry) => typeof entry === 'string')) {
        return { valid: false, reason: `题项 ${item.code} 列表元素须为字符串` };
      }
      return { valid: true };
    }

    case 'integer':
    case 'number': {
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        return { valid: false, reason: `题项 ${item.code} 须为有效数字` };
      }
      if (item.inputType === 'integer' && !Number.isInteger(v)) {
        return { valid: false, reason: `题项 ${item.code} 须为整数` };
      }
      if (item.min !== undefined && v < item.min) {
        return { valid: false, reason: `题项 ${item.code} 小于最小值 ${item.min}` };
      }
      if (item.max !== undefined && v > item.max) {
        return { valid: false, reason: `题项 ${item.code} 超过最大值 ${item.max}` };
      }
      if (item.options && item.options.length > 0) {
        const allowed = item.options.map((o) => Number(o.value));
        if (!allowed.some((a) => Math.abs(a - v) < 1e-9)) {
          return { valid: false, reason: `题项 ${item.code} 不在合法分档内: ${v}` };
        }
      }
      return { valid: true };
    }

    case 'boolean':
      return typeof v === 'boolean'
        ? { valid: true }
        : { valid: false, reason: `题项 ${item.code} 须为布尔值` };

    case 'date':
      return typeof v === 'string' && isValidIsoDate(v)
        ? { valid: true }
        : { valid: false, reason: `题项 ${item.code} 日期格式须为有效 YYYY-MM-DD` };

    case 'time':
      return typeof v === 'string' && parseTimeOfDaySeconds(v) !== null
        ? { valid: true }
        : { valid: false, reason: `题项 ${item.code} 时间格式须为有效 HH:MM 或 HH:MM:SS` };

    case 'text':
    case 'voice_recall':
      return typeof v === 'string' && v.trim().length > 0
        ? { valid: true }
        : { valid: false, reason: `题项 ${item.code} 文本作答不能为空` };

    case 'computed_readonly':
      return { valid: true };
  }
}

/**
 * 哪些量表的必答题允许使用特定非 answered 临床缺失态而不阻断完卷（仍受有效分母下限约束）：
 * - ecog / faq：原表印有 NA（不适用）选项；
 * - exam_diagnosis：G1–G6 原表印有“未查”（not_asked / unknown）；
 * - structured_interview：允许知情者缺席/拒答（no_informant / informant_refused）。
 */
function allowsClinicalExceptionForCompletion(
  scaleCode: string,
  itemCode: string,
  status: AnswerStatus,
): boolean {
  if ((scaleCode === 'ecog' || scaleCode === 'faq') && /^q\d+$/.test(itemCode)) {
    return status === 'not_applicable';
  }
  if (scaleCode === 'exam_diagnosis' && /^g[1-6]$/.test(itemCode)) {
    return status === 'not_asked' || status === 'unknown' || status === 'not_applicable';
  }
  if (scaleCode === 'cdr' && itemCode === 'ic_1') {
    return status === 'not_applicable';
  }
  return false;
}

export interface CompletionValidationOutput {
  readonly summary: ScaleCompletionSummary;
  readonly invalidItems: readonly string[];
  readonly warnings: readonly string[];
  readonly statusHistogram: Readonly<Record<AnswerStatus, number>>;
}

/**
 * 严格完卷校验（彻底根除旧仓库 coreRecorded > 0 填 1 题即判完卷的严重缺陷）：
 * - 逐一检查全部非派生、未被规则跳过的适用必答题；
 * - 未录、not_asked、interrupted、非法值，以及不允许缺失态的必答题一律计入 missingRequiredItems；
 * - 统计全部 10 态分布供临床质控与报表展示。
 */
export function buildCompletionSummary(
  scaleDef: ScaleDefinition,
  answers: AnswerMap,
  skippedByRule: ReadonlySet<string>,
): CompletionValidationOutput {
  const statusHistogram: Record<AnswerStatus, number> = {
    answered: 0,
    not_asked: 0,
    skipped_by_rule: 0,
    refused: 0,
    unable: 0,
    interrupted: 0,
    not_applicable: 0,
    no_informant: 0,
    informant_refused: 0,
    unknown: 0,
  };

  let answeredCount = 0;
  let missingCount = 0;
  let skippedCount = 0;
  let requiredCount = 0;
  const missingRequiredItems: string[] = [];
  const skippedItems: string[] = [];
  const invalidItems: string[] = [];
  const warnings: string[] = [];

  for (const item of scaleDef.items) {
    if (item.isDerived) continue;

    if (skippedByRule.has(item.code)) {
      skippedCount++;
      skippedItems.push(item.code);
      statusHistogram.skipped_by_rule++;
      continue;
    }

    const ans = answers[item.code];
    if (item.required) {
      requiredCount++;
    }

    if (!ans) {
      statusHistogram.not_asked++;
      if (item.required) {
        missingCount++;
        missingRequiredItems.push(item.code);
      }
      continue;
    }

    if (!ANSWER_STATUS_SET.has(ans.answerStatus)) {
      invalidItems.push(item.code);
      warnings.push(`题项 ${item.code} 含有未定义的作答状态 ${String(ans.answerStatus)}`);
      if (item.required) {
        missingCount++;
        missingRequiredItems.push(item.code);
      }
      continue;
    }

    if (ans.answerStatus === 'skipped_by_rule') {
      skippedCount++;
      skippedItems.push(item.code);
      statusHistogram.skipped_by_rule++;
      if (item.required) {
        requiredCount--;
      }
      continue;
    }

    const validation = validateAnswerInput(item, ans);
    if (!validation.valid) {
      invalidItems.push(item.code);
      warnings.push(validation.reason ?? `题项 ${item.code} 作答无效`);
      if (item.required) {
        missingCount++;
        missingRequiredItems.push(item.code);
      }
      continue;
    }

    statusHistogram[ans.answerStatus]++;

    if (ans.answerStatus === 'answered') {
      answeredCount++;
    } else {
      missingCount++;
      if (
        item.required &&
        !allowsClinicalExceptionForCompletion(scaleDef.scaleCode, item.code, ans.answerStatus)
      ) {
        missingRequiredItems.push(item.code);
      }
    }
  }

  return {
    summary: {
      isComplete: missingRequiredItems.length === 0 && invalidItems.length === 0,
      answeredCount,
      missingCount,
      skippedCount,
      requiredCount,
      missingRequiredItems,
      skippedItems,
    },
    invalidItems,
    warnings,
    statusHistogram,
  };
}
