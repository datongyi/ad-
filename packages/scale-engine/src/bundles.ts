import dayjs from 'dayjs';
import type {
  ClinicalBundleCode,
  ClinicalBundleDefinition,
  DelayedTimerConfig,
} from '@ad/shared-types';
import { SCALE_CODES, type ScaleCode } from './constants.js';

/**
 * 3 套临床预设量表组合套餐（严格对齐总体设计文档 §5.2）
 */
export const CLINICAL_BUNDLES: readonly ClinicalBundleDefinition[] = [
  {
    bundleCode: 'screening_basic',
    name: '门诊初筛包',
    description:
      '适用于普通记忆门诊快速初筛：建档基线 + 主观认知自评 + 双核心认知筛查 + 情绪与日常功能评估',
    estimatedMinutesRange: '15–20 分钟',
    scaleCodes: ['baseline_profile', 'scd_q9', 'mmse', 'mocab', 'gds15', 'faq'],
  },
  {
    bundleCode: 'memory_clinic_std',
    name: '记忆门诊标准包',
    description:
      '在初筛包基础上增加情景记忆（AVLT-H）、语言命名（BNT-30）、流畅性（VFT）、执行连线（STT-A/B）、CDR 分期与 NPI 精神行为评估',
    estimatedMinutesRange: '40–50 分钟',
    scaleCodes: [
      'baseline_profile',
      'scd_q9',
      'mmse',
      'mocab',
      'gds15',
      'faq',
      'avlt',
      'bnt',
      'vft',
      'stt',
      'cdr',
      'npi',
    ],
  },
  {
    bundleCode: 'research_full_26',
    name: '科研基线全套',
    description:
      '完整覆盖 6 份临床原件的全部 26 张结构化临床表（943 字段），适用于多中心 AD 队列基线与纵向科研采集',
    estimatedMinutesRange: '90–120 分钟',
    scaleCodes: [...SCALE_CODES],
  },
] as const;

export const CLINICAL_BUNDLE_MAP: Readonly<Record<ClinicalBundleCode, ClinicalBundleDefinition>> = {
  screening_basic: CLINICAL_BUNDLES[0]!,
  memory_clinic_std: CLINICAL_BUNDLES[1]!,
  research_full_26: CLINICAL_BUNDLES[2]!,
};

export function getClinicalBundle(bundleCode: ClinicalBundleCode): ClinicalBundleDefinition {
  return CLINICAL_BUNDLE_MAP[bundleCode];
}

export interface GlobalDelayedTimerConfig extends DelayedTimerConfig {
  readonly scaleCode: ScaleCode;
}

/**
 * 跨表延时回忆全局提醒配置（AVLT 5/20 分钟、逻辑记忆 30 分钟，均提前 60 秒提醒）
 */
export const DELAYED_RECALL_TIMERS: readonly GlobalDelayedTimerConfig[] = [
  {
    timerId: 'avlt_5min',
    scaleCode: 'avlt',
    label: 'AVLT-H 5 分钟延迟自由回忆（N4）',
    triggerAfterItemCode: 'learning[n3].hits',
    targetItemCode: 'delayed[n4].hits',
    delaySeconds: 300,
    advanceWarnSeconds: 60,
  },
  {
    timerId: 'avlt_20min',
    scaleCode: 'avlt',
    label: 'AVLT-H 20 分钟延迟自由回忆（N5）',
    triggerAfterItemCode: 'learning[n3].hits',
    targetItemCode: 'delayed[n5].hits',
    delaySeconds: 1200,
    advanceWarnSeconds: 60,
  },
  {
    timerId: 'logical_memory_30min',
    scaleCode: 'logical_memory',
    label: '逻辑记忆 30 分钟延迟回忆',
    triggerAfterItemCode: 'immediate_story',
    targetItemCode: 'delayed_story',
    delaySeconds: 1800,
    advanceWarnSeconds: 60,
  },
] as const;

export function getDelayedTimersForScale(scaleCode: ScaleCode): readonly DelayedTimerConfig[] {
  return DELAYED_RECALL_TIMERS.filter((t) => t.scaleCode === scaleCode).map(
    ({ scaleCode: _scaleCode, ...cfg }) => cfg,
  );
}

export type DelayedTimerStatus = 'pending' | 'warning' | 'due' | 'overdue';

export interface DelayedTimerSchedule {
  readonly timerId: string;
  readonly scaleCode: ScaleCode;
  readonly label: string;
  readonly triggerAfterItemCode: string;
  readonly targetItemCode: string;
  readonly triggeredAt: string;
  readonly warnAt: string;
  readonly dueAt: string;
  readonly remainingSeconds: number;
  readonly status: DelayedTimerStatus;
}

/**
 * 纯确定性计算跨表延时回忆提醒状态（支持任意注入 nowIso 供单元测试与离席暂停校准）
 */
export function computeDelayedTimerSchedule(
  timer: GlobalDelayedTimerConfig,
  triggeredAtIso: string,
  nowIso: string = triggeredAtIso,
  pausedDurationSeconds = 0,
): DelayedTimerSchedule {
  const effectiveDelay = timer.delaySeconds + Math.max(0, Math.floor(pausedDurationSeconds));
  const triggerDt = dayjs(triggeredAtIso);
  const dueDt = triggerDt.add(effectiveDelay, 'second');
  const warnDt = dueDt.subtract(timer.advanceWarnSeconds, 'second');
  const nowDt = dayjs(nowIso);
  const remainingSeconds = dueDt.diff(nowDt, 'second');

  let status: DelayedTimerStatus;
  if (remainingSeconds < -60) {
    status = 'overdue';
  } else if (remainingSeconds <= 0) {
    status = 'due';
  } else if (remainingSeconds <= timer.advanceWarnSeconds) {
    status = 'warning';
  } else {
    status = 'pending';
  }

  return {
    timerId: timer.timerId,
    scaleCode: timer.scaleCode,
    label: timer.label,
    triggerAfterItemCode: timer.triggerAfterItemCode,
    targetItemCode: timer.targetItemCode,
    triggeredAt: triggerDt.toISOString(),
    warnAt: warnDt.toISOString(),
    dueAt: dueDt.toISOString(),
    remainingSeconds,
    status,
  };
}
