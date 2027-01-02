import {
  SyncPullResponseSchema,
  SyncPushResponseSchema,
  type IpcSyncStatus,
  type SyncPushRequest,
} from '@ad/shared-types';
import type { LocalEncryptedDatabase } from '../db/local-db.js';

export interface SyncAuthContext {
  hospitalId: string;
  deviceId: string;
  serverBaseUrl: string;
  accessToken: string | null;
}

/**
 * 本地优先后台增量同步引擎：
 * - 单批 ≤100 条幂等推送 POST /api/v1/sync/push，单条冲突/拒收绝不阻断其余记录；
 * - 按院区单调 sync_seq 游标拉取 GET /api/v1/sync/pull，本地事务落盘后才推进游标；
 * - 断网时安静保留 Outbox 队列并维持临床零阻塞体验。
 */
export class OfflineSyncEngine {
  private readonly localDb: LocalEncryptedDatabase;
  private readonly getAuthContext: () => SyncAuthContext | null;
  private readonly listeners = new Set<(status: IpcSyncStatus) => void>();
  private status: IpcSyncStatus = {
    online: false,
    syncing: false,
    pendingOutboxCount: 0,
    openConflictCount: 0,
    lastSyncedAt: null,
    lastError: null,
  };

  constructor(localDb: LocalEncryptedDatabase, getAuthContext: () => SyncAuthContext | null) {
    this.localDb = localDb;
    this.getAuthContext = getAuthContext;
  }

  onStatusChanged(listener: (status: IpcSyncStatus) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitStatus(): void {
    const snapshot = { ...this.status };
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  refreshLocalCounts(): IpcSyncStatus {
    const ctx = this.getAuthContext();
    if (ctx && this.localDb.isOpen()) {
      const stats = this.localDb.getDashboardStats(ctx.hospitalId);
      const conflicts = this.localDb.getConflicts(ctx.hospitalId);
      this.status = {
        ...this.status,
        pendingOutboxCount: stats.pendingSyncCount,
        openConflictCount: conflicts.length,
      };
    }
    return { ...this.status };
  }

  getStatus(): IpcSyncStatus {
    return this.refreshLocalCounts();
  }

  async triggerSync(): Promise<IpcSyncStatus> {
    const ctx = this.getAuthContext();
    if (!ctx || !this.localDb.isOpen()) {
      return this.getStatus();
    }
    if (!ctx.accessToken) {
      this.status = {
        ...this.refreshLocalCounts(),
        online: false,
        syncing: false,
        lastError: '当前处于离线解锁模式，连网重新登录后自动同步',
      };
      this.emitStatus();
      return { ...this.status };
    }
    if (this.status.syncing) {
      return { ...this.status };
    }

    this.status = { ...this.refreshLocalCounts(), syncing: true, lastError: null };
    this.emitStatus();

    try {
      // 1. 分批推送 Outbox（≤100 条/批）
      const pending = this.localDb.getPendingOutbox(ctx.hospitalId, 100);
      if (pending.length > 0) {
        const pushBody: SyncPushRequest = {
          deviceId: ctx.deviceId,
          items: pending.map((row) => ({
            idempotencyKey: row.idempotencyKey,
            entityType: row.entityType,
            entityId: row.entityId,
            assessmentId: row.assessmentId,
            itemCode: row.itemCode,
            baseVersion: row.baseVersion,
            payload: row.localPayloadJson,
            clientTimestamp: row.createdAt,
          })),
        };

        const pushRes = await fetch(`${ctx.serverBaseUrl}/api/v1/sync/push`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ctx.accessToken}`,
          },
          body: JSON.stringify(pushBody),
        });

        if (!pushRes.ok) {
          throw new Error(`同步推送失败（HTTP ${pushRes.status}）`);
        }

        const rawJson = (await pushRes.json()) as { data?: unknown } | unknown;
        const payload =
          typeof rawJson === 'object' && rawJson !== null && 'data' in rawJson
            ? (rawJson as { data: unknown }).data
            : rawJson;
        const parsedPush = SyncPushResponseSchema.parse(payload);

        for (const itemResult of parsedPush.results) {
          this.localDb.markOutboxItemResult({
            idempotencyKey: itemResult.idempotencyKey,
            status: itemResult.status === 'applied' ? 'synced' : itemResult.status,
            syncSeq: itemResult.syncSeq,
          });
        }
      }

      // 2. 增量游标拉取
      const cursor = this.localDb.getSyncCursor();
      const pullRes = await fetch(
        `${ctx.serverBaseUrl}/api/v1/sync/pull?cursor=${encodeURIComponent(String(cursor))}&limit=100`,
        {
          headers: {
            Authorization: `Bearer ${ctx.accessToken}`,
          },
        },
      );

      if (pullRes.ok) {
        const rawPull = (await pullRes.json()) as { data?: unknown } | unknown;
        const pullPayload =
          typeof rawPull === 'object' && rawPull !== null && 'data' in rawPull
            ? (rawPull as { data: unknown }).data
            : rawPull;
        const parsedPull = SyncPullResponseSchema.parse(pullPayload);
        if (parsedPull.nextCursor > cursor) {
          this.localDb.setSyncCursor(parsedPull.nextCursor);
        }
      }

      this.status = {
        ...this.refreshLocalCounts(),
        online: true,
        syncing: false,
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      };
    } catch (err) {
      this.status = {
        ...this.refreshLocalCounts(),
        online: false,
        syncing: false,
        lastError: err instanceof Error ? err.message : '网络暂不可用，数据已安全保存在本机加密库',
      };
    }

    this.emitStatus();
    return { ...this.status };
  }
}
