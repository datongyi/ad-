import * as React from 'react';
import { PanelLeftClose, PanelLeftOpen, type LucideIcon } from 'lucide-react';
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
  /** 施测态自动收起为 56px 图标轨，常规页展开为 208px */
  collapsedSidebar?: boolean;
  onToggleSidebar?: () => void;
  /** 医院存量 Windows 10 或低配核显电脑开启后自动降级为纯色浅灰侧边栏 */
  lowSpecFallback?: boolean;
  /** 仅在显式传入时渲染侧栏底部扩展区（默认不重复展示院区名） */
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
  collapsedSidebar = false,
  onToggleSidebar,
  lowSpecFallback = false,
  sidebarFooter,
  children,
  fullBleed = false,
}: AppShellProps): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex h-screen w-screen flex-col overflow-hidden bg-[#F5F6F8] text-[#16191F]',
        lowSpecFallback && 'platform-win10',
      )}
    >
      <TitleBar {...titleBarProps} />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* 左侧功能微磨砂导航栏（展开 208px / 图标轨 56px） */}
        <aside
          aria-label="主功能导航"
          data-sidebar-collapsed={collapsedSidebar ? 'true' : 'false'}
          className={cn(
            'sidebar-mica no-print flex shrink-0 flex-col justify-between transition-[width] duration-200 ease-[cubic-bezier(0.25,0.1,0.25,1)]',
            collapsedSidebar ? 'w-[56px] items-center px-1.5 py-3.5' : 'w-[208px] px-2.5 py-3.5',
          )}
        >
          <nav
            className={cn(
              'flex flex-col gap-1',
              collapsedSidebar ? 'w-full items-center' : 'w-full',
            )}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeNavId;
              const hasBadge = typeof item.badgeCount === 'number' && item.badgeCount > 0;

              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => onSelectNav(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={collapsedSidebar ? item.label : undefined}
                  title={collapsedSidebar ? item.label : undefined}
                  className={cn(
                    'relative flex items-center rounded-[8px] text-[14px] transition-colors duration-150 cursor-pointer select-none',
                    collapsedSidebar
                      ? 'h-9 w-9 justify-center'
                      : 'w-full justify-between gap-2.5 px-3 py-2',
                    isActive
                      ? 'bg-[#0071E3]/[0.085] text-[#005EC4] font-semibold'
                      : 'text-[#16191F]/85 hover:bg-[rgba(15,23,42,0.045)] hover:text-[#16191F] font-normal',
                    item.disabled && 'opacity-40 cursor-not-allowed',
                  )}
                >
                  {/* 左侧 3px 蓝宝石光学微亮指示筋 */}
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-[2px] bg-[#0071E3] shadow-[0_0_8px_rgba(0,113,227,0.36)]"
                    />
                  ) : null}

                  {collapsedSidebar ? (
                    <>
                      <Icon
                        className={cn(
                          'h-[18px] w-[18px] shrink-0',
                          isActive ? 'text-[#005EC4]' : 'text-[#4E5563]',
                        )}
                        aria-hidden="true"
                      />
                      {hasBadge ? (
                        <span
                          aria-hidden="true"
                          className={cn(
                            'absolute right-1.5 top-1.5 h-2 w-2 rounded-full',
                            item.badgeTone === 'danger'
                              ? 'bg-[#C81020]'
                              : item.badgeTone === 'warning'
                                ? 'bg-[#9A4800]'
                                : 'bg-[#0071E3]',
                          )}
                        />
                      ) : null}
                    </>
                  ) : (
                    <>
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={cn(
                            'h-[17px] w-[17px] shrink-0',
                            isActive ? 'text-[#005EC4]' : 'text-[#4E5563]',
                          )}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </span>

                      {hasBadge ? (
                        <span
                          className={cn(
                            'tabular-nums rounded-[6px] px-1.5 py-0.5 text-[11px] font-semibold leading-none',
                            item.badgeTone === 'danger'
                              ? 'bg-[#FEECEE] text-[#C81020]'
                              : item.badgeTone === 'warning'
                                ? 'bg-[#FFF5E6] text-[#9A4800]'
                                : 'bg-[#EEF5FF] text-[#005EC4]',
                          )}
                        >
                          {item.badgeCount}
                        </span>
                      ) : null}
                    </>
                  )}
                </button>
              );
            })}
          </nav>

          {/* 侧栏底部仅按需呈现显式扩展或轻巧折叠钮（绝不重复展示院区名） */}
          {sidebarFooter || onToggleSidebar ? (
            <div
              className={cn(
                'mt-3 w-full border-t border-[rgba(15,23,42,0.06)] pt-2.5 flex flex-col gap-2',
                collapsedSidebar && 'items-center',
              )}
            >
              {sidebarFooter}
              {onToggleSidebar ? (
                <button
                  type="button"
                  onClick={onToggleSidebar}
                  aria-label={collapsedSidebar ? '展开侧边导航' : '收起侧边导航'}
                  title={collapsedSidebar ? '展开侧边导航' : '收起侧边导航'}
                  className={cn(
                    'inline-flex h-8 items-center justify-center gap-2 rounded-[8px] text-[12px] text-[#4E5563] hover:bg-[rgba(15,23,42,0.05)] hover:text-[#16191F] transition-colors cursor-pointer',
                    collapsedSidebar ? 'w-8' : 'w-full justify-start px-2.5',
                  )}
                >
                  {collapsedSidebar ? (
                    <PanelLeftOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <>
                      <PanelLeftClose className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>收起侧栏</span>
                    </>
                  )}
                </button>
              ) : null}
            </div>
          ) : null}
        </aside>

        {/* 主内容画布 */}
        <main
          className={cn(
            'flex-1 min-w-0 overflow-y-auto bg-[#F5F6F8]',
            fullBleed ? 'p-0' : 'px-6 py-5 xl:px-7 xl:py-6',
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
