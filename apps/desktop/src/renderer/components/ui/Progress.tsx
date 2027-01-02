import * as React from 'react';
import * as ProgressPrimitive from '@radix-ui/react-progress';
import { cn } from './cn';

export interface ProgressProps extends React.ComponentPropsWithoutRef<
  typeof ProgressPrimitive.Root
> {
  value: number;
  tone?: 'brand' | 'success' | 'warning' | 'danger';
}

const INDICATOR_TONE: Record<NonNullable<ProgressProps['tone']>, string> = {
  brand: 'bg-[#0071E3]',
  success: 'bg-[#16793B]',
  warning: 'bg-[#9A4800]',
  danger: 'bg-[#C81020]',
};

export function Progress({
  className,
  value,
  tone = 'brand',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  ...props
}: ProgressProps): React.JSX.Element {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));

  return (
    <ProgressPrimitive.Root
      value={clamped}
      aria-label={ariaLabel ?? (ariaLabelledBy ? undefined : '完成进度')}
      aria-labelledby={ariaLabelledBy}
      className={cn(
        'relative h-1.5 w-full overflow-hidden rounded-full bg-[rgba(15,23,42,0.10)]',
        className,
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        className={cn(
          'h-full rounded-full transition-[width] duration-200 ease-[cubic-bezier(0.25,0.1,0.25,1)]',
          INDICATOR_TONE[tone],
        )}
        style={{ width: `${clamped}%` }}
      />
    </ProgressPrimitive.Root>
  );
}
