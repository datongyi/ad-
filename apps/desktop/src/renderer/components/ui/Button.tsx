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
          'bg-[#0071E3] text-white hover:bg-[#0077ED] active:bg-[#0066CC] shadow-[0_1px_2px_rgba(0,113,227,0.25)]',
        secondary:
          'bg-white text-[#1D1D1F] border border-black/[0.1] hover:bg-[#F5F5F7] hover:border-black/[0.14] shadow-[0_1px_2px_rgba(0,0,0,0.04)]',
        subtle:
          'bg-[#0071E3]/[0.08] text-[#0071E3] hover:bg-[#0071E3]/[0.14] border border-transparent',
        ghost: 'bg-transparent text-[#1D1D1F] hover:bg-black/[0.05] active:bg-black/[0.08]',
        destructive:
          'bg-[#D70015] text-white hover:bg-[#BE0012] shadow-[0_1px_2px_rgba(215,0,21,0.2)]',
        destructiveSoft:
          'bg-[#FFEBEA] text-[#D70015] hover:bg-[#FFD9D6] border border-[#D70015]/15',
        elderly:
          'bg-white text-[#111111] border-2 border-[#111111]/25 hover:border-[#0071E3] hover:bg-[#EEF6FF] active:scale-100',
        elderlySelected:
          'bg-[#0071E3] text-white border-2 border-[#0071E3] shadow-[0_4px_14px_rgba(0,113,227,0.28)] active:scale-100',
      },
      size: {
        xs: 'h-7 px-2.5 text-xs rounded-[8px]',
        sm: 'h-8 px-3 text-[13px] rounded-[8px]',
        md: 'h-9 px-4 text-sm rounded-[10px]',
        lg: 'h-11 px-5 text-[15px] rounded-[12px]',
        icon: 'h-9 w-9 rounded-[10px] p-0',
        iconSm: 'h-8 w-8 rounded-[8px] p-0',
        elderly: 'min-h-[68px] px-7 py-4 text-[22px] leading-snug rounded-[16px] whitespace-normal',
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
