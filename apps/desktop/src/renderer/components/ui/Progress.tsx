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
  success: 'bg-[#248A3D]',
  warning: 'bg-[#B25000]',
  danger: 'bg-[#D70015]',
};

export function Progress({
  className,
  value,
  tone = 'brand',
  ...props
}: ProgressProps): React.JSX.Element {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));

  return (
    <ProgressPrimitive.Root
      value={clamped}
      className={cn('relative h-2 w-full overflow-hidden rounded-full bg-black/[0.07]', className)}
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
