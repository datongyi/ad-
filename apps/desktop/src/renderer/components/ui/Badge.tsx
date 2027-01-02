import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudOff,
  Info,
  Loader2,
  type LucideIcon,
} from 'lucide-react';
import { cn } from './cn';

export const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 text-[12px] font-medium leading-[1.35] ring-1 ring-inset select-none whitespace-nowrap',
  {
    variants: {
      tone: {
        neutral: 'bg-[#EEF0F4] text-[#4E5563] ring-[rgba(15,23,42,0.05)]',
        info: 'bg-[#EEF5FF] text-[#005EC4] ring-[#0071E3]/[0.12]',
        success: 'bg-[#ECF8F0] text-[#16793B] ring-[#16793B]/[0.14]',
        warning: 'bg-[#FFF5E6] text-[#9A4800] ring-[#9A4800]/[0.14]',
        danger: 'bg-[#FEECEE] text-[#C81020] ring-[#C81020]/[0.14]',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps): React.JSX.Element {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

export type SemanticStatusKind =
  | 'synced'
  | 'syncing'
  | 'offline'
  | 'completed'
  | 'in_progress'
  | 'warning'
  | 'conflict'
  | 'error'
  | 'info';

const STATUS_META: Record<
  SemanticStatusKind,
  { tone: NonNullable<BadgeProps['tone']>; icon: LucideIcon; defaultLabel: string; spin?: boolean }
> = {
  synced: { tone: 'success', icon: CheckCircle2, defaultLabel: '已同步' },
  syncing: { tone: 'info', icon: Loader2, defaultLabel: '同步中', spin: true },
  offline: { tone: 'warning', icon: CloudOff, defaultLabel: '离线暂存' },
  completed: { tone: 'success', icon: CheckCircle2, defaultLabel: '已完成' },
  in_progress: { tone: 'info', icon: Clock, defaultLabel: '进行中' },
  warning: { tone: 'warning', icon: AlertTriangle, defaultLabel: '待留意' },
  conflict: { tone: 'danger', icon: AlertCircle, defaultLabel: '待裁决冲突' },
  error: { tone: 'danger', icon: AlertCircle, defaultLabel: '校验异常' },
  info: { tone: 'info', icon: Info, defaultLabel: '提示' },
};

export interface StatusPillProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, 'children'> {
  status: SemanticStatusKind;
  /** 强制提供明确中文文本标签，落实「颜色 + 图标 + 中文标签」三冗余无障碍规范 */
  label?: string;
  count?: number;
}

/**
 * 严格遵循「颜色 + 图标 + 中文标签」三冗余无障碍规范的 6px 克制状态标签
 */
export function StatusPill({
  status,
  label,
  count,
  className,
  ...props
}: StatusPillProps): React.JSX.Element {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  const text = label ?? meta.defaultLabel;

  return (
    <Badge
      tone={meta.tone}
      role="status"
      data-status-kind={status}
      className={cn('px-2.5 py-1 text-[12px] font-medium', className)}
      {...props}
    >
      <Icon
        className={cn('h-3.5 w-3.5 shrink-0', meta.spin && 'animate-spin')}
        aria-hidden="true"
      />
      <span>{text}</span>
      {typeof count === 'number' ? (
        <span className="tabular-nums font-semibold">({count})</span>
      ) : null}
    </Badge>
  );
}
