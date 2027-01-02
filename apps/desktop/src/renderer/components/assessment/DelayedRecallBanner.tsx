import * as React from 'react';
import { AlarmClock, ArrowRight, BellRing } from 'lucide-react';
import { cn } from '../ui/cn';

export interface ActiveDelayedTimer {
  timerId: string;
  scaleCode: string;
  targetItemCode: string;
  label: string;
  remainingSeconds: number;
  advanceWarnSeconds?: number;
}

export interface DelayedRecallBannerProps {
  timers: ActiveDelayedTimer[];
  onJumpToTimer: (timer: ActiveDelayedTimer) => void;
  className?: string;
}

function formatCountdown(totalSeconds: number): string {
  const abs = Math.abs(Math.floor(totalSeconds));
  const mins = Math.floor(abs / 60);
  const secs = abs % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return totalSeconds < 0 ? `已超时 ${formatted}` : formatted;
}

/**
 * 顶栏嵌入式跨表延时回忆倒计时提醒条（AVLT 5/20 分钟、逻辑记忆 30 分钟，6px 克制标签）
 */
export function DelayedRecallBanner({
  timers,
  onJumpToTimer,
  className,
}: DelayedRecallBannerProps): React.JSX.Element | null {
  if (timers.length === 0) return null;

  return (
    <div
      aria-label="跨表延时回忆倒计时提醒"
      className={cn('flex flex-wrap items-center gap-2', className)}
    >
      {timers.map((timer) => {
        const warnWindow = timer.advanceWarnSeconds ?? 60;
        const isDue = timer.remainingSeconds <= 0;
        const isWarning = !isDue && timer.remainingSeconds <= warnWindow;

        return (
          <button
            key={timer.timerId}
            type="button"
            onClick={() => onJumpToTimer(timer)}
            data-timer-state={isDue ? 'due' : isWarning ? 'warning' : 'running'}
            className={cn(
              'inline-flex items-center gap-2 rounded-[6px] px-2.5 py-1 text-[12px] font-medium border transition-colors cursor-pointer',
              isDue
                ? 'bg-[#FEECEE] text-[#C81020] border-[#C81020]/20 hover:bg-[#FDD8DC]'
                : isWarning
                  ? 'bg-[#FFF5E6] text-[#9A4800] border-[#9A4800]/20 hover:bg-[#FFEBD0]'
                  : 'bg-[#EEF5FF] text-[#005EC4] border-[#0071E3]/18 hover:bg-[#DCEEFF]',
            )}
          >
            {isDue ? (
              <BellRing className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlarmClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{timer.label}</span>
            <span className="tabular-nums font-semibold">
              {isDue
                ? formatCountdown(timer.remainingSeconds)
                : `${formatCountdown(timer.remainingSeconds)} 后到期`}
            </span>
            <span className="inline-flex items-center gap-0.5 font-semibold underline-offset-2 hover:underline">
              <span>{isDue ? '立即直达' : '直达'}</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </span>
          </button>
        );
      })}
    </div>
  );
}
