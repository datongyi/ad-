import * as React from 'react';
import { Coffee, Volume2, VolumeX } from 'lucide-react';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';

export interface PatientScreenShellProps {
  currentIndex?: number;
  totalCount?: number;
  /** 柔和顶部提示（严禁出现“痴呆”“考试”等刺激词） */
  stepLabel?: string;
  isReadingAloud?: boolean;
  onReadAloud?: () => void;
  onRequestRest?: () => void;
  reassuranceText?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * 65–85 岁高龄患者独立作答屏外壳（100% 实色纯白、840px 统一光学中轴、超深黑字 AAA 对比度）
 */
export function PatientScreenShell({
  currentIndex,
  totalCount,
  stepLabel,
  isReadingAloud = false,
  onReadAloud,
  onRequestRest,
  reassuranceText = '慢慢看，不着急，按您真实感觉选即可',
  children,
  className,
}: PatientScreenShellProps): React.JSX.Element {
  const computedProgress =
    stepLabel ??
    (typeof currentIndex === 'number' && typeof totalCount === 'number' && totalCount > 0
      ? `第 ${currentIndex} 题 / 共 ${totalCount} 题`
      : null);

  return (
    <div
      className={cn(
        'patient-screen-root flex min-h-screen w-full flex-col justify-between bg-white text-[#111111] px-6 py-6 sm:px-12 sm:py-8',
        className,
      )}
    >
      {/* 顶部柔和进度与端庄大号朗读/休息按钮（统一 840px 中轴） */}
      <header className="mx-auto flex w-full max-w-[840px] flex-wrap items-center justify-between gap-4">
        <div className="text-[20px] font-medium text-[#4A505C] tabular-nums">
          {computedProgress ?? '日常健康交流'}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {onReadAloud ? (
            <Button
              variant={isReadingAloud ? 'subtle' : 'secondary'}
              size="lg"
              onClick={onReadAloud}
              className="min-h-[52px] px-5 text-[18px] rounded-[10px] border-[1.5px] border-[rgba(15,23,42,0.18)]"
              aria-pressed={isReadingAloud}
            >
              {isReadingAloud ? (
                <VolumeX className="h-5 w-5 shrink-0" aria-hidden="true" />
              ) : (
                <Volume2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              <span>{isReadingAloud ? '停止朗读' : '朗读题目'}</span>
            </Button>
          ) : null}

          {onRequestRest ? (
            <Button
              variant="secondary"
              size="lg"
              onClick={onRequestRest}
              className="min-h-[52px] px-5 text-[18px] rounded-[10px] border-[1.5px] border-[rgba(15,23,42,0.18)]"
            >
              <Coffee className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>休息一下</span>
            </Button>
          ) : null}
        </div>
      </header>

      {/* 中央一屏一题聚焦区（统一 840px 中轴） */}
      <main className="mx-auto my-8 flex w-full max-w-[840px] flex-1 flex-col items-center justify-center">
        {children}
      </main>

      {/* 底部温和鼓励提示（#4A505C on #FFFFFF = 8.10:1 AAA） */}
      <footer className="mx-auto w-full max-w-[840px] text-center text-[19px] leading-relaxed text-[#4A505C]">
        {reassuranceText}
      </footer>
    </div>
  );
}
