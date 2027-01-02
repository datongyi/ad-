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
  iconColor: string;
}

/**
 * 紧凑精密型今日工作台 4 指标概览卡片（左对齐视线轴、84–88px 黄金高度、强制等宽数字）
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
      iconColor: 'text-[#005EC4]',
    },
    {
      key: 'in_progress',
      label: '进行中',
      sublabel: '可接着上次继续',
      value: stats.inProgressCount,
      icon: Clock,
      iconColor: 'text-[#005EC4]',
    },
    {
      key: 'pending_review',
      label: '待复核',
      sublabel: '等待医师确认',
      value: stats.pendingReviewCount,
      icon: ClipboardCheck,
      iconColor: 'text-[#9A4800]',
    },
    {
      key: 'pending_sync',
      label: '离线待上传',
      sublabel: stats.pendingSyncCount > 0 ? '联网后自动上传' : '已全部同步',
      value: stats.pendingSyncCount,
      icon: stats.pendingSyncCount > 0 ? CloudOff : CheckCircle2,
      iconColor: stats.pendingSyncCount > 0 ? 'text-[#9A4800]' : 'text-[#16793B]',
    },
  ];

  return (
    <section
      aria-label="今日工作概览"
      className={cn('grid grid-cols-2 gap-3.5 xl:grid-cols-4', className)}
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
              'flex min-h-[84px] flex-col justify-between gap-2 px-4 py-3.5 text-left',
              onSelectFilter && 'cursor-pointer',
              isSelected && 'border-[#0071E3] ring-2 ring-[#0071E3]/15',
            )}
          >
            <div className="flex items-center gap-2">
              <Icon
                className={cn('h-[15px] w-[15px] shrink-0', card.iconColor)}
                aria-hidden="true"
              />
              <span className="text-[13px] font-medium text-[#4E5563]">{card.label}</span>
            </div>

            <div className="flex items-baseline gap-2.5">
              <span className="tabular-nums text-[26px] font-semibold tracking-[-0.025em] text-[#16191F] leading-none">
                {card.value}
              </span>
              <span className="text-[12px] text-[#646C79] truncate">{card.sublabel}</span>
            </div>
          </Card>
        );
      })}
    </section>
  );
}
