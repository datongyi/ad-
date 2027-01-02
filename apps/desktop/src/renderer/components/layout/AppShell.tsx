import * as React from 'react';
import { Building2, type LucideIcon } from 'lucide-react';
import { cn } from '../ui/cn';
import { TitleBar, type TitleBarProps } from './TitleBar';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badgeCount?: number;
  badgeTone?: 'info' | 'warning' | 'danger';
  disabled?: boolean;
}

export interface AppShellProps {
  titleBarProps: TitleBarProps;
  navItems: NavItem[];
  activeNavId: string;
  onSelectNav: (id: string) => void;
  /** 医院存量 Windows 10 或低配核显电脑开启后自动降级为纯色浅灰侧边栏 */
  lowSpecFallback?: boolean;
  sidebarFooter?: React.ReactNode;
  children: React.ReactNode;
  /** 全宽内容模式（例如三栏施测页自带独立内边距） */
  fullBleed?: boolean;
}

export function AppShell({
  titleBarProps,
  navItems,
  activeNavId,
  onSelectNav,
  lowSpecFallback = false,
  sidebarFooter,
  children,
  fullBleed = false,
}: AppShellProps): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex h-screen w-screen flex-col overflow-hidden bg-[#F5F5F7] text-[#1D1D1F]',
        lowSpecFallback && 'platform-win10',
      )}
    >
      <TitleBar {...titleBarProps} />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* 左侧半透明云母 / 浅磨砂导航栏 */}
        <aside
          aria-label="主功能导航"
          className="sidebar-mica no-print flex w-[224px] shrink-0 flex-col justify-between py-4 px-3"
        >
          <nav className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeNavId;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => onSelectNav(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'flex w-full items-center justify-between gap-2.5 rounded-[10px] px-3 py-2 text-[14px]',
                    'transition-colors duration-150 cursor-pointer select-none',
                    isActive
                      ? 'bg-[#0071E3]/[0.1] text-[#0071E3] font-semibold'
                      : 'text-[#1D1D1F]/85 hover:bg-black/[0.045] hover:text-[#1D1D1F] font-normal',
                    item.disabled && 'opacity-40 cursor-not-allowed',
                  )}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={cn(
                        'h-[17px] w-[17px] shrink-0',
                        isActive ? 'text-[#0071E3]' : 'text-[#6E6E73]',
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </span>

                  {typeof item.badgeCount === 'number' && item.badgeCount > 0 ? (
                    <span
                      className={cn(
                        'tabular-nums rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none',
                        item.badgeTone === 'danger'
                          ? 'bg-[#FFEBEA] text-[#D70015]'
                          : item.badgeTone === 'warning'
                            ? 'bg-[#FFF4E5] text-[#B25000]'
                            : 'bg-[#0071E3]/[0.12] text-[#0071E3]',
                      )}
                    >
                      {item.badgeCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* 侧栏底部院区信息 / 自定义页脚 */}
          <div className="mt-4 border-t border-black/[0.06] pt-3">
            {sidebarFooter ?? (
              <div className="flex items-center gap-2 rounded-[10px] bg-black/[0.035] px-3 py-2 text-[12px] text-[#6E6E73]">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-[#6E6E73]" aria-hidden="true" />
                <span className="truncate">{titleBarProps.hospitalName ?? '本院区已隔离'}</span>
              </div>
            )}
          </div>
        </aside>

        {/* 主内容画布 */}
        <main
          className={cn(
            'flex-1 min-w-0 overflow-y-auto bg-[#F5F5F7]',
            fullBleed ? 'p-0' : 'px-6 py-6 lg:px-8 lg:py-7',
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
