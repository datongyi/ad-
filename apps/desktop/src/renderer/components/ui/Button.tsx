import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from './cn';

export const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium',
    'transition-[background-color,color,border-color,box-shadow,transform] duration-150 ease-[cubic-bezier(0.25,0.1,0.25,1)]',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0071E3]',
    'disabled:pointer-events-none disabled:opacity-45',
    'select-none cursor-pointer active:scale-[0.985]',
  ].join(' '),
  {
    variants: {
      variant: {
        primary:
          'bg-gradient-to-b from-[#0074E8] to-[#006AD4] text-white hover:from-[#0066CC] hover:to-[#0066CC] active:from-[#005BB5] active:to-[#005BB5] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_1px_2px_rgba(0,113,227,0.24)]',
        secondary:
          'bg-white text-[#16191F] border border-[rgba(15,23,42,0.12)] hover:bg-[#F5F6F8] hover:border-[rgba(15,23,42,0.18)] shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_1px_2px_rgba(15,23,42,0.04)]',
        subtle:
          'bg-[#0071E3]/[0.085] text-[#005EC4] hover:bg-[#0071E3]/[0.14] border border-transparent',
        ghost:
          'bg-transparent text-[#16191F] hover:bg-[rgba(15,23,42,0.05)] active:bg-[rgba(15,23,42,0.08)]',
        destructive:
          'bg-[#C81020] text-white hover:bg-[#AD0D1B] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_1px_2px_rgba(200,16,32,0.22)]',
        destructiveSoft:
          'bg-[#FEECEE] text-[#C81020] hover:bg-[#FDD8DC] border border-[#C81020]/15',
        elderly:
          'bg-white text-[#111111] border-[1.5px] border-[rgba(15,23,42,0.20)] shadow-[0_1px_3px_rgba(15,23,42,0.05)] hover:border-[#0071E3] hover:bg-[#EEF5FF] active:scale-100',
        elderlySelected:
          'bg-[#0071E3] text-white border-[1.5px] border-[#0071E3] shadow-[0_4px_14px_rgba(0,113,227,0.24)] active:scale-100',
      },
      size: {
        xs: 'h-7 px-2.5 text-[12px] rounded-[6px]',
        sm: 'h-8 px-3 text-[13px] rounded-[8px]',
        md: 'h-9 px-4 text-[14px] rounded-[8px]',
        lg: 'h-11 px-5 text-[15px] rounded-[10px]',
        icon: 'h-9 w-9 rounded-[8px] p-0',
        iconSm: 'h-8 w-8 rounded-[8px] p-0',
        elderly:
          'min-h-[68px] px-7 py-4 text-[22px] leading-[1.35] rounded-[12px] whitespace-normal',
      },
    },
    defaultVariants: {
      variant: 'secondary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  disabled,
  children,
  type = 'button',
  ...props
}: ButtonProps): React.JSX.Element {
  const Comp = asChild ? Slot : 'button';

  return (
    <Comp
      type={asChild ? undefined : type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" /> : null}
      {children}
    </Comp>
  );
}
