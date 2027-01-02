import * as React from 'react';
import { Activity, Building2, Lock, Plus, Search, UserRound } from 'lucide-react';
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
  /** Windows 11 titleBarOverlay 开启时右侧自动预留 140px 给原生最小化/最大化/关闭按钮 */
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
        'app-drag-region no-print sticky top-0 z-30 flex h-[52px] shrink-0 items-center justify-between gap-3',
        'bg-white/85 backdrop-blur-md border-b border-black/[0.08] px-4',
        hasNativeOverlay && 'pr-[148px]',
        className,
      )}
    >
      {/* 左侧品牌标识与当前院区 */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[#0071E3] text-white shadow-[0_1px_3px_rgba(0,113,227,0.3)]"
          aria-hidden="true"
        >
          <Activity className="h-4 w-4" />
        </div>
        <span className="truncate text-[14px] font-semibold tracking-[-0.01em] text-[#1D1D1F]">
          {appName}
        </span>
        {hospitalName ? (
          <span className="hidden xl:inline-flex items-center gap-1 rounded-full bg-black/[0.045] px-2.5 py-0.5 text-[12px] text-[#6E6E73]">
            <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate max-w-[160px]">{hospitalName}</span>
          </span>
        ) : null}
      </div>

      {/* 中央 Ctrl+K 全局命令检索入口 */}
      {onOpenCommandPalette ? (
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className={cn(
            'app-no-drag flex h-8 w-full max-w-[340px] items-center justify-between gap-2 rounded-[10px] px-3',
            'bg-black/[0.045] hover:bg-black/[0.075] border border-black/[0.05]',
            'text-[13px] text-[#6E6E73] transition-colors duration-150 cursor-pointer',
          )}
          aria-label="打开全局快捷搜索 (Ctrl+K)"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#6E6E73]" aria-hidden="true" />
            <span className="truncate">搜索患者、病案号或量表...</span>
          </span>
          <kbd className="hidden sm:inline-flex items-center rounded-[5px] bg-white px-1.5 py-0.5 text-[11px] font-medium text-[#6E6E73] border border-black/[0.08] shadow-[0_1px_0_rgba(0,0,0,0.04)]">
            Ctrl K
          </kbd>
        </button>
      ) : null}

      {/* 右侧状态指示灯、快捷新建与医护信息 */}
      <div className="app-no-drag flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onSyncClick}
          disabled={!onSyncClick}
          className="rounded-full transition-opacity hover:opacity-85 disabled:cursor-default cursor-pointer"
          title="查看离线同步队列与状态"
        >
          <StatusPill status={pill.kind} label={pill.label} count={pill.count} />
        </button>

        {onNewPatient ? (
          <Button variant="primary" size="sm" onClick={onNewPatient}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>新建患者</span>
          </Button>
        ) : null}

        {clinicianName ? (
          <div className="hidden md:flex items-center gap-2 pl-2 ml-1 border-l border-black/[0.08]">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0071E3]/[0.1] text-[#0071E3]">
              <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <div className="flex flex-col leading-tight">
              <span className="text-[12px] font-medium text-[#1D1D1F]">{clinicianName}</span>
              {clinicianRole ? (
                <span className="text-[11px] text-[#6E6E73]">{ROLE_LABELS[clinicianRole]}</span>
              ) : null}
            </div>
          </div>
        ) : null}

        {onLockScreen ? (
          <Button
            variant="ghost"
            size="iconSm"
            onClick={onLockScreen}
            title="离开时锁定屏幕"
            aria-label="锁定屏幕"
          >
            <Lock className="h-4 w-4 text-[#6E6E73]" aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    </header>
  );
}
