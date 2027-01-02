import * as React from 'react';
import { Ban, CheckCircle2, Info } from 'lucide-react';
import { ANSWER_STATUS_LABELS, MISSING_ANSWER_STATUSES, type AnswerStatus } from '@ad/shared-types';
import { cn } from '../ui/cn';

export interface MissingStatusBarProps {
  value: AnswerStatus;
  onChange: (status: AnswerStatus) => void;
  disabled?: boolean;
  /** 允许收起部分低频状态（默认全部 9 类缺失原因清晰展示，一键点击） */
  compact?: boolean;
  className?: string;
}

const PRIMARY_MISSING: readonly AnswerStatus[] = [
  'refused',
  'unable',
  'interrupted',
  'not_applicable',
  'no_informant',
  'informant_refused',
];

/**
 * 全库 10 态标准作答/缺失状态快捷条（严格区分有效作答含 0 分与 9 类缺失原因）
 */
export function MissingStatusBar({
  value,
  onChange,
  disabled = false,
  compact = false,
  className,
}: MissingStatusBarProps): React.JSX.Element {
  const [expanded, setExpanded] = React.useState(!compact);
  const visibleMissing = expanded
    ? MISSING_ANSWER_STATUSES
    : MISSING_ANSWER_STATUSES.filter((s) => PRIMARY_MISSING.includes(s) || s === value);

  return (
    <div
      role="group"
      aria-label="作答与缺失状态标记"
      className={cn(
        'flex flex-col gap-2 rounded-[12px] bg-[#F5F5F7]/85 border border-black/[0.06] px-3.5 py-2.5',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#6E6E73]">
          <Info className="h-3.5 w-3.5 text-[#0071E3]" aria-hidden="true" />
          <span>未答原因标记（不会误算为 0 分）</span>
        </span>
        {compact ? (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="text-[12px] font-medium text-[#0071E3] hover:underline cursor-pointer"
          >
            {expanded ? '收起低频状态' : '展开全部 9 类缺失'}
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {/* 有效作答（含真正的 0 分） */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange('answered')}
          aria-pressed={value === 'answered'}
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium border transition-colors cursor-pointer',
            value === 'answered'
              ? 'border-[#248A3D]/30 bg-[#EAF7EE] text-[#248A3D]'
              : 'border-black/[0.08] bg-white text-[#1D1D1F] hover:border-black/[0.18]',
            disabled && 'opacity-45 cursor-not-allowed',
          )}
        >
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{ANSWER_STATUS_LABELS.answered}（含 0 分）</span>
        </button>

        <span className="mx-0.5 h-4 w-px bg-black/[0.1]" aria-hidden="true" />

        {/* 9 类临床规范缺失原因 */}
        {visibleMissing.map((status) => {
          const active = value === status;
          return (
            <button
              key={status}
              type="button"
              disabled={disabled}
              onClick={() => onChange(status)}
              aria-pressed={active}
              data-missing-status={status}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium border transition-colors cursor-pointer',
                active
                  ? 'border-[#B25000]/35 bg-[#FFF4E5] text-[#B25000]'
                  : 'border-black/[0.08] bg-white text-[#6E6E73] hover:text-[#1D1D1F] hover:border-black/[0.16]',
                disabled && 'opacity-45 cursor-not-allowed',
              )}
            >
              {active ? <Ban className="h-3 w-3" aria-hidden="true" /> : null}
              <span>{ANSWER_STATUS_LABELS[status]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
