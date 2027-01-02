import * as React from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import type { IpcSyncStatus, SyncOutboxConflict } from '@ad/shared-types';
import { Badge, Button, Card, StatusPill } from '../../components';
import { getElectronClient } from '../../lib/electron-client';

export interface ConflictsFeatureProps {
  syncStatus: IpcSyncStatus | null;
  onSyncUpdated: (status: IpcSyncStatus) => void;
}

/**
 * 离线同步状态队列与同题并发冲突人工裁决工作台（绝不静默覆盖病例）
 */
export function ConflictsFeature({
  syncStatus,
  onSyncUpdated,
}: ConflictsFeatureProps): React.JSX.Element {
  const [conflicts, setConflicts] = React.useState<SyncOutboxConflict[]>([]);
  const [syncing, setSyncing] = React.useState(false);

  const loadConflicts = React.useCallback(async () => {
    const list = await getElectronClient().sync.getConflicts();
    setConflicts(list);
  }, []);

  React.useEffect(() => {
    void loadConflicts();
  }, [loadConflicts]);

  const handleTriggerSync = async (): Promise<void> => {
    setSyncing(true);
    try {
      const next = await getElectronClient().sync.triggerSync();
      onSyncUpdated(next);
      await loadConflicts();
    } finally {
      setSyncing(false);
    }
  };

  const handleResolve = async (
    conflictId: string,
    resolution: 'keep_local' | 'keep_server',
  ): Promise<void> => {
    await getElectronClient().sync.resolveConflict(conflictId, { resolution });
    await loadConflicts();
    const next = await getElectronClient().sync.getStatus();
    onSyncUpdated(next);
  };

  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#16191F]">
            数据同步与冲突处理
          </h1>
          <p className="mt-1 text-[13px] text-[#4E5563]">
            断网时数据暂存在本机，联网后自动上传；同一题在两台电脑被改过时，需医生确认保留哪一版
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          disabled={syncing}
          onClick={() => void handleTriggerSync()}
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{syncing ? '正在同步...' : '立即同步'}</span>
        </Button>
      </div>

      <Card className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-[rgba(15,23,42,0.06)]">
        <div className="sm:pr-5">
          <span className="text-[12px] text-[#4E5563]">连接状态</span>
          <div className="mt-1.5">
            <StatusPill
              status={syncStatus?.online ? 'synced' : 'offline'}
              label={syncStatus?.online ? '已连接医院服务器' : '离线暂存模式'}
            />
          </div>
        </div>
        <div className="sm:px-5">
          <span className="text-[12px] text-[#4E5563]">待上传记录</span>
          <p className="mt-1 text-[26px] font-semibold leading-none tabular-nums text-[#16191F]">
            {syncStatus?.pendingOutboxCount ?? 0}
          </p>
        </div>
        <div className="sm:pl-5">
          <span className="text-[12px] text-[#4E5563]">待处理冲突</span>
          <p className="mt-1 text-[26px] font-semibold leading-none tabular-nums text-[#C81020]">
            {conflicts.length}
          </p>
        </div>
      </Card>

      {syncStatus?.lastError ? (
        <div className="rounded-[10px] border border-[#9A4800]/20 bg-[#FFF5E6] px-4 py-3 text-[13px] text-[#9A4800]">
          提示：{syncStatus.lastError}
        </div>
      ) : null}

      {conflicts.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-2 py-14 text-center">
          <CheckCircle2 className="h-8 w-8 text-[#16793B]" aria-hidden="true" />
          <p className="text-[15px] font-semibold text-[#16191F]">暂无待处理冲突</p>
          <p className="text-[13px] text-[#4E5563]">
            本机数据已妥善保存，连上医院内网后会自动上传合并
          </p>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {conflicts.map((c) => (
            <Card key={c.id} className="flex flex-col gap-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-[#C81020]" aria-hidden="true" />
                  <span className="font-semibold text-[#16191F]">
                    实体 {c.entityType} · 题项 {c.itemCode ?? '整表'}
                  </span>
                  <Badge tone="danger">基础版本 v{c.baseVersion}</Badge>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleResolve(c.id, 'keep_server')}
                  >
                    采纳服务端版本
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void handleResolve(c.id, 'keep_local')}
                  >
                    采纳本机离线版本
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-[10px] bg-[#EEF5FF] p-3 text-[12px]">
                  <p className="font-semibold text-[#005EC4] mb-1">本机离线修改内容</p>
                  <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-[#16191F]">
                    {JSON.stringify(c.localPayloadJson, null, 2)}
                  </pre>
                </div>
                <div className="rounded-[10px] bg-[#F3F5F8] p-3 text-[12px]">
                  <p className="font-semibold text-[#4E5563] mb-1">服务端现有版本</p>
                  <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-[#16191F]">
                    {JSON.stringify(c.serverPayloadJson ?? {}, null, 2)}
                  </pre>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
