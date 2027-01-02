import type { ScaleDefinition, ScaleEvaluationResult } from '@ad/shared-types';
import {
  formatCutoffFlagLabel as formatUiCutoffFlagLabel,
  formatSubscoreLabel as formatUiSubscoreLabel,
} from '../components';

const EXTRA_SUBSCORE_LABELS: Record<string, string> = {
  // MMSE
  orientation_time: '时间定向',
  orientation_place: '地点定向',
  registration: '即刻记忆',
  attention_calculation: '注意与计算',
  recall: '延迟回忆',
  language_praxis: '语言与视空间',
  // BNT-30
  spontaneous_correct: '自发命名正确',
  semantic_correct: '语义提示正确',
  phonemic_correct: '音位提示正确',
  recognition_correct: '三选一辨认正确',
  // AVLT-H
  n1_correct: 'N1 即刻回忆',
  n2_correct: 'N2 即刻回忆',
  n3_correct: 'N3 即刻回忆',
  learning_total: '前 3 次即刻总分',
  n4_short_delay: 'N4 短延迟(5分)',
  n4_correct: 'N4 短延迟(5分)',
  short_delay: '短延迟回忆(N4)',
  n5_long_delay: 'N5 长延迟(20分)',
  n5_correct: 'N5 长延迟(20分)',
  long_delay: '长延迟回忆(N5)',
  n6_cued: 'N6 分类提示回忆',
  n6_correct: 'N6 分类提示回忆',
  n7_recognition: 'N7 再认正确',
  n7_total: 'N7 再认总分',
  n7_left: 'N7 左列再认',
  n7_right: 'N7 右列再认',
  // CDR
  memory: '记忆域',
  orientation: '定向域',
  judgment: '判断与解题域',
  community: '社会事务域',
  home: '家务与爱好域',
  care: '个人自理域',
  home_hobbies: '家务与爱好域',
  personal_care: '个人自理域',
  global_cdr: 'CDR 总体分期',
  cdr_sb: 'CDR-SB 框总分',
  // ADAS-Cog
  q1_score: 'Q1 单词回忆',
  q1_r1_missed: 'Q1 第1轮漏词',
  q1_r2_missed: 'Q1 第2轮漏词',
  q1_r3_missed: 'Q1 第3轮漏词',
  q2_score: 'Q2 物体/手指命名',
  q3_score: 'Q3 执行指令',
  q4_score: 'Q4 结构性操作',
  q5_score: 'Q5 意念性操作',
  q6_score: 'Q6 定向力',
  q7_score: 'Q7 单词再认',
  q7_r1_target_errors: 'Q7 第1轮目标漏认',
  q7_r2_target_errors: 'Q7 第2轮目标漏认',
  q7_r3_target_errors: 'Q7 第3轮目标漏认',
  q7_distractor_errors: 'Q7 干扰词误报（单列）',
  q8_score: 'Q8 记住测验指令',
  q9_score: 'Q9 口语表达能力',
  q10_score: 'Q10 找词困难',
  q11_score: 'Q11 口语理解能力',
  q12_score: 'Q12 延迟单词回忆',
  // VFT 动物流畅性
  bucket_1_count: '0–15 秒有效词数',
  bucket_2_count: '16–30 秒有效词数',
  bucket_3_count: '31–45 秒有效词数',
  bucket_4_count: '46–60 秒有效词数',
  unique_word_count: '有效不重复总数',
  raw_word_count: '原始总词数',
  repetition_count: '重复词数',
  intrusion_count: '非动物干扰词数',
  // MoCA-B & 其他常见分项
  executive: '执行功能',
  fluency: '语言流畅性',
  calculation: '计算力',
  abstraction: '抽象思维',
  delayed_recall: '延迟回忆',
  visual_perception: '视知觉',
  naming: '动物命名',
  attention: '注意力',
  education_bonus: '教育补分（华山版为0）',
  total: '合计总分',
  answered_items: '已答有效题数',
  valid_items: '有效计分题数',
};

const EXTRA_CUTOFF_LABELS: Record<string, string> = {
  within_normal: '参考范围内',
  above_cutoff: '达参考界值',
  below_cutoff: '低于参考界值',
  mild_impairment: '轻度异常提示',
  moderate_impairment: '中度异常提示',
  severe_impairment: '重度异常提示',
  possible_scd: '提示主观认知下降',
  moderate_severe_depression: '中重度抑郁提示',
  pending_review: '待医师复核裁决',
  pending_adjudication: '待医师复核裁决',
  unscorable: '暂无法计分',
  cutoff_19: '小学及以下界值 19 分',
  cutoff_22: '中学界值 22 分',
  cutoff_24: '大学及以上界值 24 分',
};

export function formatSubscoreLabel(key: string): string {
  if (EXTRA_SUBSCORE_LABELS[key]) return EXTRA_SUBSCORE_LABELS[key];
  const fromUi = formatUiSubscoreLabel(key);
  if (fromUi && fromUi !== key) return fromUi;
  return key;
}

export function formatCutoffLabel(flag: string | null | undefined): string | null {
  if (!flag) return null;
  const fromUi = formatUiCutoffFlagLabel(flag);
  if (fromUi && fromUi !== flag) return fromUi;
  if (EXTRA_CUTOFF_LABELS[flag]) return EXTRA_CUTOFF_LABELS[flag];
  if (flag.startsWith('cutoff_')) {
    return `参考界值 ${flag.replace('cutoff_', '')} 分`;
  }
  return fromUi ?? flag;
}

/**
 * 将必答题底层字段码转为对医护友好的中文短标签（杜绝在右栏暴露 cards[item_01].spontaneous 等英文编码）
 */
export function formatMissingItemLabel(itemCode: string, scaleDef?: ScaleDefinition): string {
  if (scaleDef) {
    const editableItems = scaleDef.items.filter((i) => !i.isDerived);
    const idx = editableItems.findIndex((i) => i.code === itemCode);
    const item = idx >= 0 ? editableItems[idx] : scaleDef.items.find((i) => i.code === itemCode);
    if (item) {
      const cleanLabel = item.label
        .replace(/^\d+[.、\s]+/, '')
        .replace(/（[^）]{12,}）/g, '')
        .trim();
      const short = cleanLabel.length > 12 ? `${cleanLabel.slice(0, 12)}…` : cleanLabel;
      return idx >= 0 ? `第${idx + 1}题 ${short}` : short;
    }
  }
  return itemCode;
}

/**
 * 构建“中文必答题标签 -> 原始 itemCode”映射表，确保右栏点击中文芯片仍可精准跳题
 */
export function buildMissingLabelToCodeMap(scaleDef?: ScaleDefinition): Map<string, string> {
  const map = new Map<string, string>();
  if (!scaleDef) return map;
  for (const item of scaleDef.items) {
    if (item.isDerived) continue;
    map.set(formatMissingItemLabel(item.code, scaleDef), item.code);
  }
  return map;
}

/**
 * 将引擎输出的英文键名、界值标识与未填必答题列表转为清晰中文，供医护施测侧栏与报告摘要直接阅读
 */
export function localizeEvaluationForDisplay(
  evalResult: ScaleEvaluationResult,
  scaleDef?: ScaleDefinition,
): ScaleEvaluationResult {
  const localizedSubscores: Record<string, string | number | null> = {};
  for (const [k, v] of Object.entries(evalResult.subscores)) {
    localizedSubscores[formatSubscoreLabel(k)] = v;
  }
  const localizedMissing = scaleDef
    ? evalResult.completion.missingRequiredItems.map((code) =>
        formatMissingItemLabel(code, scaleDef),
      )
    : evalResult.completion.missingRequiredItems;

  return {
    ...evalResult,
    cutoffFlag: formatCutoffLabel(evalResult.cutoffFlag),
    subscores: localizedSubscores,
    completion: {
      ...evalResult.completion,
      missingRequiredItems: localizedMissing,
    },
  };
}

/**
 * 统一将 ISO 时间格式化为本机当地时间 HH:MM，消除 UTC 8 小时时差
 */
export function formatLocalHHMM(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * 剥离 Electron IPC 英文技术前缀（如 "Error invoking remote method 'auth:login': Error: "），
 * 确保界面报错提示干净、顺口、不含英文内部路径。
 */
export function formatUserError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw.trim()) return fallback;
  const cleaned = raw
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .trim();
  return cleaned || fallback;
}
