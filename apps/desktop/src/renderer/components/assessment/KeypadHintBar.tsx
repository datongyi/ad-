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
 * 底部键盘与免驱 USB 数字小键盘快捷打分提示条（输入文字时自动静默暂停防误触）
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
        'flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-3.5 py-2 text-[12px]',
        pausedForTextInput
          ? 'bg-[#FFF4E5]/70 text-[#B25000] border border-[#B25000]/15'
          : 'bg-black/[0.035] text-[#6E6E73] border border-black/[0.05]',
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
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded bg-white px-1.5 py-0.5 border border-black/[0.1] font-mono text-[#1D1D1F]">
              0–5
            </kbd>
            打分
          </span>
          {allowHalfPoint ? (
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded bg-white px-1.5 py-0.5 border border-black/[0.1] font-mono text-[#1D1D1F]">
                .
              </kbd>
              0.5分
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded bg-white px-1.5 py-0.5 border border-black/[0.1] font-mono text-[#1D1D1F]">
              Enter
            </kbd>
            下一题
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded bg-white px-1.5 py-0.5 border border-black/[0.1] font-mono text-[#1D1D1F]">
              Backspace
            </kbd>
            回退
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded bg-white px-1.5 py-0.5 border border-black/[0.1] font-mono text-[#1D1D1F]">
              Tab
            </kbd>
            缺失标记
          </span>
        </div>
      ) : null}
    </div>
  );
}
