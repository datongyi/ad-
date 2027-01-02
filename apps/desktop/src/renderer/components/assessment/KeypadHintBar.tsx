import * as React from 'react';
import { Keyboard } from 'lucide-react';
import { cn } from '../ui/cn';

export interface KeypadHintBarProps {
  enabled?: boolean;
  pausedForTextInput?: boolean;
  allowHalfPoint?: boolean;
  className?: string;
}

/**
 * 底部画布无外框静默快捷键微提示条（中文严格 12px，键帽 4px 精密浮层）
 */
export function KeypadHintBar({
  enabled = true,
  pausedForTextInput = false,
  allowHalfPoint = false,
  className,
}: KeypadHintBarProps): React.JSX.Element {
  return (
    <div
      aria-label="快捷键与小键盘打分状态"
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 px-1 py-1 text-[12px]',
        pausedForTextInput ? 'text-[#9A4800]' : 'text-[#646C79]',
        className,
      )}
    >
      <span className="inline-flex items-center gap-1.5 font-medium">
        <Keyboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {!enabled ? (
          <span>小键盘快捷打分已关闭</span>
        ) : pausedForTextInput ? (
          <span>正在打字，数字快捷打分已自动暂停</span>
        ) : (
          <span>可直接用键盘或外接小键盘打分</span>
        )}
      </span>

      {enabled && !pausedForTextInput ? (
        <div className="flex flex-wrap items-center gap-2.5 text-[12px] text-[#4E5563]">
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded-[4px] bg-white px-1.5 py-0.5 border border-[rgba(15,23,42,0.10)] shadow-[0_1px_0_rgba(15,23,42,0.04)] font-mono text-[11px] text-[#16191F]">
              0–5
            </kbd>
            打分
          </span>
          {allowHalfPoint ? (
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded-[4px] bg-white px-1.5 py-0.5 border border-[rgba(15,23,42,0.10)] shadow-[0_1px_0_rgba(15,23,42,0.04)] font-mono text-[11px] text-[#16191F]">
                .
              </kbd>
              0.5分
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded-[4px] bg-white px-1.5 py-0.5 border border-[rgba(15,23,42,0.10)] shadow-[0_1px_0_rgba(15,23,42,0.04)] font-mono text-[11px] text-[#16191F]">
              Enter
            </kbd>
            下一题
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded-[4px] bg-white px-1.5 py-0.5 border border-[rgba(15,23,42,0.10)] shadow-[0_1px_0_rgba(15,23,42,0.04)] font-mono text-[11px] text-[#16191F]">
              Backspace
            </kbd>
            回退
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded-[4px] bg-white px-1.5 py-0.5 border border-[rgba(15,23,42,0.10)] shadow-[0_1px_0_rgba(15,23,42,0.04)] font-mono text-[11px] text-[#16191F]">
              Tab
            </kbd>
            缺失标记
          </span>
        </div>
      ) : null}
    </div>
  );
}
