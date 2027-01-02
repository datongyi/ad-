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
    <section aria-label="今日待评患者队列" className={cn('flex flex-col gap-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-semibold tracking-[-0.01em] text-[#1D1D1F]">
            今日待评队列
          </h2>
          <p className="text-[13px] text-[#6E6E73]">点击「继续评估」直接回到上次停下的那一题</p>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            role="group"
            aria-label="队列状态筛选"
            className="inline-flex items-center gap-1 rounded-[10px] bg-black/[0.05] p-1 text-[#6E6E73]"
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
                    'inline-flex items-center justify-center whitespace-nowrap rounded-[8px] px-3 py-1.5 text-[13px] font-medium',
                    'transition-[background-color,color,box-shadow] duration-150 cursor-pointer select-none',
                    active
                      ? 'bg-white text-[#1D1D1F] shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]',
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
        <Card className="flex flex-col items-center justify-center gap-3 py-14 text-center">
          <p className="text-[15px] font-medium text-[#1D1D1F]">当前分组暂无待评估患者</p>
          <p className="text-[13px] text-[#6E6E73]">
            可点击顶部「新建患者」建档，或按 Ctrl+K 快速调出历史随访档案
          </p>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((item) => {
            const pct =
              item.totalScaleCount > 0
                ? Math.round((item.completedScaleCount / item.totalScaleCount) * 100)
                : 0;
            const bundleShort = item.bundleCode
              ? (CLINICAL_BUNDLE_LABELS[item.bundleCode].split('（')[0] ?? item.bundleCode)
              : '自选量表';

            return (
              <Card
                key={item.visitId}
                interactive
                className="flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between"
              >
                <div className="flex flex-col gap-2 min-w-0 flex-1">
                  {/* 第一行：姓名 + 人口学 + 病案号 + 套餐进度 */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[16px] font-semibold text-[#1D1D1F]">
                      {item.displayName}
                    </span>
                    <span className="text-[13px] text-[#6E6E73]">
                      {GENDER_LABELS[item.gender]} ·{' '}
                      <span className="tabular-nums">{item.age}</span>岁 ·{' '}
                      {EDU_LABELS[item.eduLevel]}
                    </span>
                    <Badge tone="neutral" className="tabular-nums">
                      病案号 {item.localMrn}
                    </Badge>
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

                  {/* 第二行：知情者 + 断点定位 + 同步时间 */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#6E6E73]">
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="h-3.5 w-3.5 text-[#248A3D]" aria-hidden="true" />
                      知情者：{item.informantRelation ?? '待确认'}
                    </span>

                    {item.resumeBreakpointLabel ? (
                      <span className="inline-flex items-center gap-1 font-medium text-[#0071E3]">
                        <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        上次停在：{item.resumeBreakpointLabel}
                      </span>
                    ) : null}

                    {item.lastSyncedLabel ? (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        最近保存 {item.lastSyncedLabel}
                      </span>
                    ) : null}
                  </div>

                  {/* 柔和细进度条 */}
                  {item.totalScaleCount > 0 ? (
                    <div className="flex items-center gap-3 max-w-[340px]">
                      <Progress
                        value={pct}
                        tone={pct === 100 ? 'success' : 'brand'}
                        className="h-1.5"
                      />
                      <span className="tabular-nums text-[11px] font-medium text-[#6E6E73] w-9">
                        {pct}%
                      </span>
                    </div>
                  ) : null}
                </div>

                {/* 右侧动作区 */}
                <div className="flex items-center gap-2 shrink-0">
                  {onChooseBundle && item.queueStatus === 'scheduled' ? (
                    <Button variant="secondary" size="sm" onClick={() => onChooseBundle(item)}>
                      切换套餐
                    </Button>
                  ) : null}
                  <Button
                    variant={item.queueStatus === 'scheduled' ? 'primary' : 'subtle'}
                    size="md"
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
              </Card>
            );
          })}
        </div>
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
    <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[#1D1D1F]">
            {greetingTitle}
          </h1>
          <p className="mt-1 text-[13px] text-[#6E6E73]">{greetingSubtitle}</p>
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
