import * as React from 'react';
import { Ban, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import { ANSWER_STATUS_LABELS, MISSING_ANSWER_STATUSES, type AnswerStatus } from '@ad/shared-types';
import { cn } from '../ui/cn';

export interface MissingStatusBarProps {
  value: AnswerStatus;
  onChange: (status: AnswerStatus) => void;
  disabled?: boolean;
  /**
   * 设为 true 时单行展示「已作答（含 0 分）+ 4 个高频缺答 + 更多原因 ▾」
   * 默认 false 保留全部 10 态按钮直接可见（兼容无参测试断言）
   */
  compact?: boolean;
  className?: string;
}

const COMPACT_HIGH_FREQ_MISSING: readonly AnswerStatus[] = [
  'refused',
  'unable',
  'not_applicable',
  'no_informant',
];

/**
 * 全库 10 态标准作答/缺失状态快捷条（去外框细线底区 + 6px 克制芯片，绝不折算为 0 分）
 */
export function MissingStatusBar({
  value,
  onChange,
  disabled = false,
  compact = false,
  className,
}: MissingStatusBarProps): React.JSX.Element {
  const [expanded, setExpanded] = React.useState(!compact);

  React.useEffect(() => {
    setExpanded(!compact);
  }, [compact]);

  const visibleMissing = expanded
    ? MISSING_ANSWER_STATUSES
    : MISSING_ANSWER_STATUSES.filter((s) => COMPACT_HIGH_FREQ_MISSING.includes(s) || s === value);

  return (
    <div
      role="group"
      aria-label="作答与缺失状态标记"
      className={cn(
        'border-t border-[rgba(15,23,42,0.06)] pt-3.5 mt-1 flex flex-col gap-2',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[12px] font-medium text-[#4E5563] mr-1">未答原因</span>

        {/* 有效作答（含真正的 0 分） */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange('answered')}
          aria-pressed={value === 'answered'}
          className={cn(
            'inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-[12px] font-medium border transition-colors cursor-pointer',
            value === 'answered'
              ? 'border-[#16793B]/30 bg-[#ECF8F0] text-[#16793B]'
              : 'border-[rgba(15,23,42,0.10)] bg-white text-[#16191F] hover:border-[rgba(15,23,42,0.20)]',
            disabled && 'opacity-45 cursor-not-allowed',
          )}
        >
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{ANSWER_STATUS_LABELS.answered}（含 0 分）</span>
        </button>

        <span className="mx-0.5 h-3.5 w-px bg-[rgba(15,23,42,0.10)]" aria-hidden="true" />

        {/* 临床规范缺失原因芯片（6px 圆角，不会误算为 0 分） */}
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
                'inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-[12px] font-medium border transition-colors cursor-pointer',
                active
                  ? 'border-[#9A4800]/30 bg-[#FFF5E6] text-[#9A4800]'
                  : 'border-[rgba(15,23,42,0.10)] bg-white text-[#4E5563] hover:text-[#16191F] hover:border-[rgba(15,23,42,0.18)]',
                disabled && 'opacity-45 cursor-not-allowed',
              )}
            >
              {active ? <Ban className="h-3 w-3" aria-hidden="true" /> : null}
              <span>{ANSWER_STATUS_LABELS[status]}</span>
            </button>
          );
        })}

        {compact ? (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-0.5 rounded-[6px] px-2 py-1 text-[12px] font-medium text-[#005EC4] hover:bg-[#EEF5FF] transition-colors cursor-pointer"
          >
            <span>{expanded ? '收起' : '更多原因'}</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>
    </div>
  );
}
