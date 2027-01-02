import * as React from 'react';
import { Activity, Lock, Plus, Search, UserRound } from 'lucide-react';
import { ROLE_LABELS, type IpcSyncStatus, type RoleCode } from '@ad/shared-types';
import { Button } from '../ui/Button';
import { StatusPill, type SemanticStatusKind } from '../ui/Badge';
import { cn } from '../ui/cn';

export interface TitleBarProps {
  appName?: string;
  hospitalName?: string | null;
  clinicianName?: string | null;
  clinicianRole?: RoleCode | null;
  syncStatus?: IpcSyncStatus | null;
  /** Windows 11 titleBarOverlay 开启时右侧自动预留安全边距给原生最小化/最大化/关闭按钮 */
  hasNativeOverlay?: boolean;
  onOpenCommandPalette?: () => void;
  onSyncClick?: () => void;
  onNewPatient?: () => void;
  onLockScreen?: () => void;
  className?: string;
}

function resolveSyncPill(syncStatus?: IpcSyncStatus | null): {
  kind: SemanticStatusKind;
  label: string;
  count?: number;
} {
  if (!syncStatus) {
    return { kind: 'info', label: '本地就绪' };
  }
  if (syncStatus.syncing) {
    return { kind: 'syncing', label: '正在同步' };
  }
  if (syncStatus.openConflictCount > 0) {
    return {
      kind: 'conflict',
      label: '待裁决冲突',
      count: syncStatus.openConflictCount,
    };
  }
  if (!syncStatus.online || syncStatus.pendingOutboxCount > 0) {
    return {
      kind: 'offline',
      label: syncStatus.online ? '待上传' : '离线暂存',
      count: syncStatus.pendingOutboxCount,
    };
  }
  return { kind: 'synced', label: '已同步' };
}

export function TitleBar({
  appName = 'AD 认知评估工作台',
  hospitalName,
  clinicianName,
  clinicianRole,
  syncStatus,
  hasNativeOverlay = true,
  onOpenCommandPalette,
  onSyncClick,
  onNewPatient,
  onLockScreen,
  className,
}: TitleBarProps): React.JSX.Element {
  const pill = resolveSyncPill(syncStatus);

  return (
    <header
      className={cn(
        'app-drag-region topbar-glass no-print sticky top-0 z-30 flex h-[var(--titlebar-height,60px)] shrink-0 items-center justify-between gap-5 px-5',
        hasNativeOverlay && 'pr-[152px]',
        className,
      )}
    >
      {/* 左侧品牌标识与无框冷静院区标注（全站仅此处展示一次院区名） */}
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-gradient-to-b from-[#0074E8] to-[#0064CC] text-white ring-1 ring-inset ring-white/25 shadow-[0_1px_2px_rgba(0,113,227,0.28)]"
          aria-hidden="true"
        >
          <Activity className="h-[18px] w-[18px]" />
        </div>
        <span className="truncate text-[15px] font-semibold tracking-[-0.015em] text-[#16191F]">
          {appName}
        </span>
        {hospitalName ? (
          <span className="hidden xl:inline-flex items-center gap-2.5 min-w-0">
            <span className="h-4 w-px bg-[rgba(15,23,42,0.12)] shrink-0" aria-hidden="true" />
            <span className="truncate max-w-[180px] text-[12px] text-[#4E5563]">
              {hospitalName}
            </span>
          </span>
        ) : null}
      </div>

      {/* 中央 Ctrl+K 精密凹槽命令检索入口 */}
      {onOpenCommandPalette ? (
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className={cn(
            'app-no-drag flex h-9 w-full min-w-[200px] max-w-[440px] items-center justify-between gap-2.5 rounded-[8px] px-3.5',
            'bg-[#F1F3F7]/90 hover:bg-[#E8ECF2] border border-[rgba(15,23,42,0.08)]',
            'shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)]',
            'text-[13px] text-[#4E5563] transition-colors duration-150 cursor-pointer',
          )}
          aria-label="打开全局快捷搜索 (Ctrl+K)"
        >
          <span className="flex items-center gap-2.5 truncate">
            <Search className="h-4 w-4 shrink-0 text-[#4E5563]" aria-hidden="true" />
            <span className="truncate">搜索患者、病案号或量表...</span>
          </span>
          <kbd className="hidden sm:inline-flex shrink-0 items-center rounded-[4px] bg-white px-1.5 py-0.5 text-[11px] font-mono font-medium text-[#4E5563] border border-[rgba(15,23,42,0.10)] shadow-[0_1px_0_rgba(15,23,42,0.04)]">
            Ctrl K
          </kbd>
        </button>
      ) : null}

      {/* 右侧状态标签、克制二级新建钮与医护信息 */}
      <div className="app-no-drag flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onSyncClick}
          disabled={!onSyncClick}
          className="rounded-[6px] transition-opacity hover:opacity-85 disabled:cursor-default cursor-pointer"
          title="查看离线同步队列与状态"
        >
          <StatusPill
            status={pill.kind}
            label={pill.label}
            count={pill.count}
            className="px-3 py-1.5 text-[12px]"
          />
        </button>

        {onNewPatient ? (
          <Button
            variant="secondary"
            size="md"
            className="px-3.5 text-[13px]"
            onClick={onNewPatient}
          >
            <Plus className="h-4 w-4 text-[#005EC4]" aria-hidden="true" />
            <span>新建患者</span>
          </Button>
        ) : null}

        {clinicianName ? (
          <div className="hidden md:flex items-center gap-2.5 pl-3.5 ml-0.5 border-l border-[rgba(15,23,42,0.08)]">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF5FF] text-[#005EC4]">
              <UserRound className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-0.5 leading-snug">
              <span className="text-[13px] font-medium text-[#16191F] leading-snug">
                {clinicianName}
              </span>
              {clinicianRole ? (
                <span className="text-[12px] text-[#4E5563] leading-snug">
                  {ROLE_LABELS[clinicianRole]}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        {onLockScreen ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={onLockScreen}
            title="离开时锁定屏幕"
            aria-label="锁定屏幕"
          >
            <Lock className="h-[17px] w-[17px] text-[#4E5563]" aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    </header>
  );
}
