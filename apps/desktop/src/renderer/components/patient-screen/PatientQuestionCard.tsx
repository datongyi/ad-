import * as React from 'react';
import { Check } from 'lucide-react';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';

export interface PatientQuestionOption {
  value: string | number | boolean;
  label: string;
}

export interface PatientQuestionCardProps {
  /** 题项唯一标识，切题时自动重置选中状态并启用新题防误触保护 */
  questionId: string;
  prompt: string;
  helperText?: string;
  options: PatientQuestionOption[];
  selectedValue?: string | number | boolean | null;
  /** 防高龄手抖连点锁时长（毫秒），默认 400ms */
  antiTremorLockMs?: number;
  /** 选中高亮确认后触发回调，避免老人手抖在 150ms 内双击跳过下一题 */
  onSelect: (value: string | number | boolean) => void;
  className?: string;
}

/**
 * 高龄适老单题作答卡：28–32px 大标题 + >=68px 宽大按钮 + 400ms 点击防手抖连点锁与选中高亮确认
 */
export function PatientQuestionCard({
  questionId,
  prompt,
  helperText,
  options,
  selectedValue = null,
  antiTremorLockMs = 400,
  onSelect,
  className,
}: PatientQuestionCardProps): React.JSX.Element {
  const [pendingValue, setPendingValue] = React.useState<string | number | boolean | null>(
    selectedValue,
  );
  const [isLocked, setIsLocked] = React.useState(false);

  const lockUntilRef = React.useRef<number>(0);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedQuestionRef = React.useRef<string>(questionId);

  React.useEffect(() => {
    const isQuestionChanged = mountedQuestionRef.current !== questionId;
    mountedQuestionRef.current = questionId;

    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    setPendingValue(selectedValue);

    if (isQuestionChanged && antiTremorLockMs > 0) {
      // 刚切入新题时同样开启防手抖残余连点锁，防止上一题的第二次颤抖点击误答新题
      lockUntilRef.current = Date.now() + antiTremorLockMs;
      setIsLocked(true);
      timerRef.current = setTimeout(() => {
        setIsLocked(false);
        timerRef.current = null;
      }, antiTremorLockMs);
    } else {
      setIsLocked(false);
    }

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [questionId, selectedValue, antiTremorLockMs]);

  const handleOptionClick = (value: string | number | boolean): void => {
    const now = Date.now();
    if (isLocked || now < lockUntilRef.current) {
      return;
    }

    setPendingValue(value);
    setIsLocked(true);
    lockUntilRef.current = now + antiTremorLockMs;

    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    timerRef.current = setTimeout(() => {
      setIsLocked(false);
      timerRef.current = null;
      onSelect(value);
    }, antiTremorLockMs);
  };

  return (
    <div
      data-question-id={questionId}
      data-anti-tremor-locked={isLocked ? 'true' : 'false'}
      className={cn('flex w-full flex-col items-center gap-8 text-center', className)}
    >
      <div className="flex flex-col gap-3 max-w-[740px]">
        <h1 className="text-[28px] sm:text-[32px] font-semibold leading-[1.45] tracking-[-0.01em] text-[#111111]">
          {prompt}
        </h1>
        {helperText ? (
          <p className="text-[20px] leading-relaxed text-[#6E6E73]">{helperText}</p>
        ) : null}
      </div>

      <div
        role="radiogroup"
        aria-label={prompt}
        className="flex w-full max-w-[640px] flex-col gap-4"
      >
        {options.map((option) => {
          const isSelected = pendingValue === option.value;
          return (
            <Button
              key={String(option.value)}
              type="button"
              role="radio"
              aria-checked={isSelected}
              variant={isSelected ? 'elderlySelected' : 'elderly'}
              size="elderly"
              onClick={() => handleOptionClick(option.value)}
              className="w-full justify-between text-left"
            >
              <span className="flex-1 text-center font-medium">{option.label}</span>
              <span
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                  isSelected
                    ? 'border-white bg-white/20 text-white'
                    : 'border-black/[0.2] bg-transparent text-transparent',
                )}
                aria-hidden="true"
              >
                <Check className="h-5 w-5" />
              </span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
