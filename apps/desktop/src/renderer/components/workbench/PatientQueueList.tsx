import * as React from 'react';
import { ArrowRight, Clock, Layers, PauseCircle, Plus, UserCheck } from 'lucide-react';
import {
  CLINICAL_BUNDLE_LABELS,
  type ClinicalBundleCode,
  type EduLevelCode,
  type GenderCode,
  type IpcDashboardStats,
} from '@ad/shared-types';
import { Badge, StatusPill } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Progress } from '../ui/Progress';
import { cn } from '../ui/cn';
import { StatSummaryGrid, type DashboardStatFilter } from './StatSummaryGrid';

export type QueueStatusFilter = 'all' | 'scheduled' | 'in_progress' | 'pending_review';

const QUEUE_FILTER_OPTIONS: ReadonlyArray<{ value: QueueStatusFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'scheduled', label: '待评' },
  { value: 'in_progress', label: '进行中' },
  { value: 'pending_review', label: '待复核' },
];

export interface PatientQueueItem {
  visitId: string;
  patientId: string;
  displayName: string;
  localMrn: string;
  age: number;
  gender: GenderCode;
  eduLevel: EduLevelCode;
  bundleCode: ClinicalBundleCode | null;
  completedScaleCount: number;
  totalScaleCount: number;
  informantRelation: string | null;
  queueStatus: Exclude<QueueStatusFilter, 'all'>;
  lastSyncedLabel?: string | null;
  /** 中途暂停/断点续测定位摘要，如 "MoCA-B · 延迟回忆第 6 题" */
  resumeBreakpointLabel?: string | null;
  isPaused?: boolean;
}

const EDU_LABELS: Record<EduLevelCode, string> = {
  illiterate_or_primary: '小学及以下',
  middle_or_high: '中学',
  college_plus: '大学及以上',
};

const GENDER_LABELS: Record<GenderCode, string> = {
  male: '男',
  female: '女',
  unknown: '未注明',
};

export interface PatientQueueListProps {
  items: PatientQueueItem[];
  activeTab: QueueStatusFilter;
  onTabChange: (tab: QueueStatusFilter) => void;
  onResumeOrStart: (item: PatientQueueItem) => void;
  onChooseBundle?: (item: PatientQueueItem) => void;
  onNewVisit?: () => void;
  className?: string;
}

export function PatientQueueList({
  items,
  activeTab,
  onTabChange,
  onResumeOrStart,
  onChooseBundle,
  onNewVisit,
  className,
}: PatientQueueListProps): React.JSX.Element {
  const filtered =
    activeTab === 'all' ? items : items.filter((item) => item.queueStatus === activeTab);

  return (
    <section aria-label="今日待评患者队列" className={cn('flex flex-col gap-3.5', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[#16191F]">
            今日待评队列
          </h2>
          <p className="text-[13px] text-[#4E5563]">点击「继续评估」直接回到上次停下的那一题</p>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            role="group"
            aria-label="队列状态筛选"
            className="inline-flex items-center gap-1 rounded-[8px] bg-[#EEF0F4] p-[3px] text-[#4E5563]"
          >
            {QUEUE_FILTER_OPTIONS.map((opt) => {
              const active = activeTab === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onTabChange(opt.value)}
                  className={cn(
                    'inline-flex items-center justify-center whitespace-nowrap rounded-[6px] px-3 py-1 text-[13px] font-medium',
                    'transition-[background-color,color,box-shadow] duration-150 cursor-pointer select-none',
                    active
                      ? 'bg-white text-[#16191F] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-[#4E5563] hover:text-[#16191F]',
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {onNewVisit ? (
            <Button variant="subtle" size="sm" onClick={onNewVisit}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>安排访视</span>
            </Button>
          ) : null}
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-2.5 py-12 text-center">
          <p className="text-[15px] font-medium text-[#16191F]">当前分组暂无待评估患者</p>
          <p className="text-[13px] text-[#4E5563]">
            可点击顶部「新建患者」建档，或按 Ctrl+K 快速调出历史随访档案
          </p>
        </Card>
      ) : (
        <Card className="p-0 overflow-hidden divide-y divide-[rgba(15,23,42,0.06)]">
          {filtered.map((item) => {
            const pct =
              item.totalScaleCount > 0
                ? Math.round((item.completedScaleCount / item.totalScaleCount) * 100)
                : 0;
            const bundleShort = item.bundleCode
              ? (CLINICAL_BUNDLE_LABELS[item.bundleCode].split('（')[0] ?? item.bundleCode)
              : '自选量表';

            return (
              <div
                key={item.visitId}
                className="grid grid-cols-1 md:grid-cols-[minmax(280px,1.35fr)_minmax(240px,1fr)_auto] items-center gap-4 px-5 py-3.5 transition-colors hover:bg-[#F8FAFC]"
              >
                {/* 列 1：患者主档摘要 + 知情者与保存时间 */}
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-semibold text-[#16191F]">
                      {item.displayName}
                    </span>
                    <span className="text-[13px] text-[#4E5563]">
                      {GENDER_LABELS[item.gender]} ·{' '}
                      <span className="tabular-nums">{item.age}</span>岁 ·{' '}
                      {EDU_LABELS[item.eduLevel]}
                    </span>
                    <Badge tone="neutral" className="tabular-nums">
                      病案号 {item.localMrn}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[12px] text-[#4E5563]">
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="h-3.5 w-3.5 text-[#16793B]" aria-hidden="true" />
                      知情者：{item.informantRelation ?? '待确认'}
                    </span>
                    {item.lastSyncedLabel ? (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-[#646C79]" aria-hidden="true" />
                        最近保存 {item.lastSyncedLabel}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* 列 2：中部承重 — 套餐状态、4px 纤细进度条与断点定位 */}
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="info" className="tabular-nums">
                      <Layers className="h-3 w-3" aria-hidden="true" />
                      {bundleShort} {item.completedScaleCount}/{item.totalScaleCount}
                    </Badge>
                    {item.isPaused ? (
                      <StatusPill status="warning" label="已暂停休息" />
                    ) : item.queueStatus === 'pending_review' ? (
                      <StatusPill status="warning" label="待复核" />
                    ) : item.queueStatus === 'in_progress' ? (
                      <StatusPill status="in_progress" label="进行中" />
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {item.totalScaleCount > 0 ? (
                      <div className="flex items-center gap-2">
                        <Progress
                          value={pct}
                          tone={pct === 100 ? 'success' : 'brand'}
                          className="h-1 w-[136px]"
                        />
                        <span className="tabular-nums text-[12px] font-medium text-[#4E5563]">
                          {pct}%
                        </span>
                      </div>
                    ) : null}

                    {item.resumeBreakpointLabel ? (
                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#005EC4] truncate">
                        <PauseCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">上次停在：{item.resumeBreakpointLabel}</span>
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* 列 3：右对齐动作区 */}
                <div className="flex items-center justify-end gap-2 shrink-0">
                  {onChooseBundle && item.queueStatus === 'scheduled' ? (
                    <Button variant="secondary" size="sm" onClick={() => onChooseBundle(item)}>
                      切换套餐
                    </Button>
                  ) : null}
                  <Button
                    variant={item.queueStatus === 'scheduled' ? 'primary' : 'subtle'}
                    size="sm"
                    onClick={() => onResumeOrStart(item)}
                  >
                    <span>
                      {item.queueStatus === 'scheduled'
                        ? '开始评估'
                        : item.queueStatus === 'pending_review'
                          ? '进入复核'
                          : '继续评估'}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            );
          })}
        </Card>
      )}
    </section>
  );
}

export interface DashboardViewProps {
  greetingTitle?: string;
  greetingSubtitle?: string;
  stats: IpcDashboardStats;
  queueItems: PatientQueueItem[];
  activeQueueTab: QueueStatusFilter;
  onQueueTabChange: (tab: QueueStatusFilter) => void;
  onStatCardClick?: (filter: DashboardStatFilter) => void;
  onResumeOrStart: (item: PatientQueueItem) => void;
  onChooseBundle?: (item: PatientQueueItem) => void;
  onNewVisit?: () => void;
  quickActionsSlot?: React.ReactNode;
}

/**
 * 首页工作台组合视图（可直接被 App.tsx / features 挂载使用）
 */
export function DashboardView({
  greetingTitle = '门诊认知评估工作台',
  greetingSubtitle = '断网照常记录，联网自动上传；患者基本信息录一次全表通用',
  stats,
  queueItems,
  activeQueueTab,
  onQueueTabChange,
  onStatCardClick,
  onResumeOrStart,
  onChooseBundle,
  onNewVisit,
  quickActionsSlot,
}: DashboardViewProps): React.JSX.Element {
  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#16191F]">
            {greetingTitle}
          </h1>
          <p className="mt-1 text-[13px] text-[#4E5563]">{greetingSubtitle}</p>
        </div>
        {quickActionsSlot ? (
          <div className="flex items-center gap-2">{quickActionsSlot}</div>
        ) : null}
      </div>

      <StatSummaryGrid stats={stats} onSelectFilter={onStatCardClick} />

      <PatientQueueList
        items={queueItems}
        activeTab={activeQueueTab}
        onTabChange={onQueueTabChange}
        onResumeOrStart={onResumeOrStart}
        onChooseBundle={onChooseBundle}
        onNewVisit={onNewVisit}
      />
    </div>
  );
}
