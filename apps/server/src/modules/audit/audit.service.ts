import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, lte, type SQL } from 'drizzle-orm';
import { SyncMapper, generateUuidV7, nowIso } from '@ad/db';
import { auditLogs, type AnyPgDrizzleDb } from '@ad/db/pg';
import { GENESIS_AUDIT_HASH, computeAuditRecordHash, verifyAuditChain } from '@ad/crypto';
import type {
  AuditActionType,
  AuditLog,
  AuditLogListResponse,
  AuditLogQuery,
} from '@ad/shared-types';
import { DatabaseService } from '../../infrastructure/database/database.service.js';

export interface AppendAuditLogParams {
  hospitalId: string;
  actorId: string | null;
  deviceId?: string | null;
  actionType: AuditActionType;
  targetType: string;
  targetId?: string | null;
  diffSummaryJson?: Record<string, unknown> | null;
  clientIp?: string | null;
}

@Injectable()
export class AuditService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  /**
   * 在当前事务内以链式 SHA-256（prev_hash -> record_hash）追加只增不可篡改审计日志
   */
  async appendInTx(tx: AnyPgDrizzleDb, params: AppendAuditLogParams): Promise<AuditLog> {
    const latest = await tx
      .select({ recordHash: auditLogs.recordHash })
      .from(auditLogs)
      .where(eq(auditLogs.hospitalId, params.hospitalId))
      .orderBy(desc(auditLogs.id))
      .limit(1);

    const prevHash = latest[0]?.recordHash ?? GENESIS_AUDIT_HASH;
    const id = generateUuidV7();
    const createdAt = nowIso();
    const diffSummaryJson = params.diffSummaryJson ?? null;
    const targetId = params.targetId ?? null;

    const recordHash = computeAuditRecordHash({
      prevHash,
      hospitalId: params.hospitalId,
      actorId: params.actorId,
      actionType: params.actionType,
      targetType: params.targetType,
      targetId,
      diffSummaryJson,
      createdAt,
    });

    await tx.insert(auditLogs).values({
      id,
      hospitalId: params.hospitalId,
      actorId: params.actorId,
      deviceId: params.deviceId ?? null,
      actionType: params.actionType,
      targetType: params.targetType,
      targetId,
      diffSummaryJson,
      prevHash,
      recordHash,
      clientIp: params.clientIp ?? null,
      createdAt,
    });

    return {
      id,
      hospitalId: params.hospitalId,
      actorId: params.actorId,
      deviceId: params.deviceId ?? null,
      actionType: params.actionType,
      targetType: params.targetType,
      targetId,
      diffSummaryJson,
      prevHash,
      recordHash,
      clientIp: params.clientIp ?? null,
      createdAt,
    };
  }

  async appendStandalone(params: AppendAuditLogParams): Promise<AuditLog> {
    return this.database.withHospitalTx(params.hospitalId, (tx) => this.appendInTx(tx, params));
  }

  async queryHospitalLogs(hospitalId: string, query: AuditLogQuery): Promise<AuditLogListResponse> {
    return this.database.withHospitalTx(hospitalId, async (tx) => {
      // 按 UUID v7 时间顺序校验本院完整哈希链
      const allOrderedRows = await tx
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.hospitalId, hospitalId))
        .orderBy(asc(auditLogs.id));

      const allDomain = allOrderedRows.map((row) =>
        SyncMapper.auditLogToDomain(row as unknown as Record<string, unknown>),
      );
      const chainCheck = verifyAuditChain(allDomain);

      const conditions: SQL[] = [eq(auditLogs.hospitalId, hospitalId)];
      if (query.actionType) conditions.push(eq(auditLogs.actionType, query.actionType));
      if (query.actorId) conditions.push(eq(auditLogs.actorId, query.actorId));
      if (query.targetType) conditions.push(eq(auditLogs.targetType, query.targetType));
      if (query.dateFrom)
        conditions.push(gte(auditLogs.createdAt, `${query.dateFrom}T00:00:00.000Z`));
      if (query.dateTo) conditions.push(lte(auditLogs.createdAt, `${query.dateTo}T23:59:59.999Z`));

      const filteredRows = await tx
        .select()
        .from(auditLogs)
        .where(and(...conditions))
        .orderBy(desc(auditLogs.id));

      const total = filteredRows.length;
      const offset = (query.page - 1) * query.pageSize;
      const paged = filteredRows
        .slice(offset, offset + query.pageSize)
        .map((row) => SyncMapper.auditLogToDomain(row as unknown as Record<string, unknown>));

      return {
        items: paged,
        total,
        hashChainValid: chainCheck.valid,
      };
    });
  }
}
