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
        'flex h-9 w-full rounded-[8px] bg-white px-3 py-1.5 text-[14px] text-[#16191F]',
        'border transition-[border-color,box-shadow] duration-150',
        'placeholder:text-[#646C79]',
        'focus:outline-none focus:ring-[3px]',
        hasError
          ? 'border-[#C81020] focus:border-[#C81020] focus:ring-[#C81020]/20'
          : 'border-[rgba(15,23,42,0.12)] hover:border-[rgba(15,23,42,0.20)] focus:border-[#0071E3] focus:ring-[#0071E3]/20',
        'disabled:cursor-not-allowed disabled:bg-[#F3F5F8] disabled:text-[#4E5563]',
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
        'flex min-h-[84px] w-full rounded-[8px] bg-white px-3 py-2 text-[14px] text-[#16191F]',
        'border transition-[border-color,box-shadow] duration-150 resize-y',
        'placeholder:text-[#646C79]',
        'focus:outline-none focus:ring-[3px]',
        hasError
          ? 'border-[#C81020] focus:border-[#C81020] focus:ring-[#C81020]/20'
          : 'border-[rgba(15,23,42,0.12)] hover:border-[rgba(15,23,42,0.20)] focus:border-[#0071E3] focus:ring-[#0071E3]/20',
        'disabled:cursor-not-allowed disabled:bg-[#F3F5F8] disabled:text-[#4E5563]',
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
      className={cn('text-[13px] font-medium text-[#16191F] leading-snug select-none', className)}
      {...props}
    >
      {children}
      {required ? (
        <span className="ml-1 text-[#C81020]" aria-hidden="true">
          *
        </span>
      ) : null}
    </label>
  );
}
