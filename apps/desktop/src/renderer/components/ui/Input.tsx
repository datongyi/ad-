import * as React from 'react';
import { cn } from './cn';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export function Input({ className, hasError = false, ...props }: InputProps): React.JSX.Element {
  return (
    <input
      aria-invalid={hasError || undefined}
      className={cn(
        'flex h-9 w-full rounded-[10px] bg-white px-3 py-1.5 text-sm text-[#1D1D1F]',
        'border transition-[border-color,box-shadow] duration-150',
        'placeholder:text-[#AEAEB2]',
        'focus:outline-none focus:ring-3',
        hasError
          ? 'border-[#D70015] focus:border-[#D70015] focus:ring-[#D70015]/20'
          : 'border-black/[0.12] hover:border-black/[0.2] focus:border-[#0071E3] focus:ring-[#0071E3]/20',
        'disabled:cursor-not-allowed disabled:bg-[#F5F5F7] disabled:text-[#6E6E73]',
        className,
      )}
      {...props}
    />
  );
}

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export function Textarea({
  className,
  hasError = false,
  ...props
}: TextareaProps): React.JSX.Element {
  return (
    <textarea
      aria-invalid={hasError || undefined}
      className={cn(
        'flex min-h-[84px] w-full rounded-[10px] bg-white px-3 py-2 text-sm text-[#1D1D1F]',
        'border transition-[border-color,box-shadow] duration-150 resize-y',
        'placeholder:text-[#AEAEB2]',
        'focus:outline-none focus:ring-3',
        hasError
          ? 'border-[#D70015] focus:border-[#D70015] focus:ring-[#D70015]/20'
          : 'border-black/[0.12] hover:border-black/[0.2] focus:border-[#0071E3] focus:ring-[#0071E3]/20',
        'disabled:cursor-not-allowed disabled:bg-[#F5F5F7] disabled:text-[#6E6E73]',
        className,
      )}
      {...props}
    />
  );
}

export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
}

export function Label({
  className,
  required = false,
  children,
  ...props
}: LabelProps): React.JSX.Element {
  return (
    <label
      className={cn('text-[13px] font-medium text-[#1D1D1F] leading-snug select-none', className)}
      {...props}
    >
      {children}
      {required ? (
        <span className="ml-1 text-[#D70015]" aria-hidden="true">
          *
        </span>
      ) : null}
    </label>
  );
}
