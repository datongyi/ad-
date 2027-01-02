import * as React from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CloudOff,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { IpcDashboardStats } from '@ad/shared-types';
import { Card } from '../ui/Card';
import { cn } from '../ui/cn';

export type DashboardStatFilter = 'all' | 'in_progress' | 'pending_review' | 'pending_sync';

export interface StatSummaryGridProps {
  stats: IpcDashboardStats;
  activeFilter?: DashboardStatFilter;
  onSelectFilter?: (filter: DashboardStatFilter) => void;
  className?: string;
}

interface StatCardMeta {
  key: DashboardStatFilter;
  label: string;
  sublabel: string;
  value: number;
  icon: LucideIcon;
  iconBg: string;
  iconColor: string;
}

/**
 * Apple Health 风格今日工作台 4 张核心概览卡片（强制等宽数字对齐）
 */
export function StatSummaryGrid({
  stats,
  activeFilter,
  onSelectFilter,
  className,
}: StatSummaryGridProps): React.JSX.Element {
  const cards: StatCardMeta[] = [
    {
      key: 'all',
      label: '今日待评',
      sublabel: '已安排访视',
      value: stats.todayQueueCount,
      icon: Users,
      iconBg: 'bg-[#0071E3]/[0.09]',
      iconColor: 'text-[#0071E3]',
    },
    {
      key: 'in_progress',
      label: '进行中',
      sublabel: '可接着上次继续',
      value: stats.inProgressCount,
      icon: Clock,
      iconBg: 'bg-[#EEF6FF]',
      iconColor: 'text-[#0071E3]',
    },
    {
      key: 'pending_review',
      label: '待复核',
      sublabel: '等待医师确认',
      value: stats.pendingReviewCount,
      icon: ClipboardCheck,
      iconBg: 'bg-[#FFF4E5]',
      iconColor: 'text-[#B25000]',
    },
    {
      key: 'pending_sync',
      label: '离线待上传',
      sublabel: stats.pendingSyncCount > 0 ? '联网后自动上传' : '已全部同步',
      value: stats.pendingSyncCount,
      icon: stats.pendingSyncCount > 0 ? CloudOff : CheckCircle2,
      iconBg: stats.pendingSyncCount > 0 ? 'bg-[#FFF4E5]' : 'bg-[#EAF7EE]',
      iconColor: stats.pendingSyncCount > 0 ? 'text-[#B25000]' : 'text-[#248A3D]',
    },
  ];

  return (
    <section
      aria-label="今日工作概览"
      className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4', className)}
    >
      {cards.map((card) => {
        const Icon = card.icon;
        const isSelected = activeFilter === card.key;
        return (
          <Card
            key={card.key}
            interactive={Boolean(onSelectFilter)}
            onClick={onSelectFilter ? () => onSelectFilter(card.key) : undefined}
            role={onSelectFilter ? 'button' : undefined}
            tabIndex={onSelectFilter ? 0 : undefined}
            onKeyDown={
              onSelectFilter
                ? (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelectFilter(card.key);
                    }
                  }
                : undefined
            }
            className={cn(
              'flex flex-col justify-between gap-3 p-5 text-left',
              onSelectFilter && 'cursor-pointer',
              isSelected && 'border-[#0071E3] ring-2 ring-[#0071E3]/15',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[#6E6E73]">{card.label}</span>
              <span
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-[10px]',
                  card.iconBg,
                  card.iconColor,
                )}
                aria-hidden="true"
              >
                <Icon className="h-4 w-4" />
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <span className="tabular-nums text-[30px] font-semibold tracking-[-0.02em] text-[#1D1D1F] leading-none">
                {card.value}
              </span>
              <span className="text-[12px] text-[#6E6E73] truncate">{card.sublabel}</span>
            </div>
          </Card>
        );
      })}
    </section>
  );
}
