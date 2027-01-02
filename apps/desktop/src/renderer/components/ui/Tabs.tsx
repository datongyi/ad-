import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from './cn';

export const Tabs = TabsPrimitive.Root;

/**
 * Apple 同心分段控制 TabsList（8px 外槽 + 6px 激活滑块）
 */
export function TabsList({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>): React.JSX.Element {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex items-center gap-1 rounded-[8px] bg-[#EEF0F4] p-[3px] text-[#4E5563]',
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>): React.JSX.Element {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] px-3 py-1 text-[13px] font-medium',
        'transition-[background-color,color,box-shadow] duration-150 cursor-pointer select-none',
        'hover:text-[#16191F]',
        'data-[state=active]:bg-white data-[state=active]:text-[#16191F] data-[state=active]:shadow-[0_1px_2px_rgba(15,23,42,0.08)]',
        'disabled:pointer-events-none disabled:opacity-45',
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>): React.JSX.Element {
  return <TabsPrimitive.Content className={cn('mt-3 focus:outline-none', className)} {...props} />;
}
