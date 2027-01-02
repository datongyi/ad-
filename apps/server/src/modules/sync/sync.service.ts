import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, isNotNull } from 'drizzle-orm';
import { SyncMapper, generateUuidV7, nowIso } from '@ad/db';
import {
  answerEvents,
  assessments,
  mediaFiles,
  patients,
  syncOutboxConflicts,
  visits,
  type AnyPgDrizzleDb,
} from '@ad/db/pg';
import { generateResearchCode } from '@ad/crypto';
import {
  AnswerInputSchema,
  deriveEduLevel,
  type ConflictResolution,
  type GenderCode,
  type ResolveConflictRequest,
  type SyncOutboxConflict,
  type SyncPullQuery,
  type SyncPullResponse,
  type SyncPushItem,
  type SyncPushItemResult,
  type SyncPushRequest,
  type SyncPushResponse,
} from '@ad/shared-types';
import { APP_CONFIG } from '../../common/constants.js';
import { DomainException } from '../../common/errors.js';
import type { AuthenticatedUser } from '../../common/types.js';
import type { AppConfig } from '../../config/env.schema.js';
import { DatabaseService } from '../../infrastructure/database/database.service.js';
import { RealtimeService } from '../../infrastructure/realtime/realtime.service.js';
import { AuditService } from '../audit/audit.service.js';
import { ScalesService } from '../scales/scales.service.js';

@Injectable()
export class SyncService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(ScalesService) private readonly scalesService: ScalesService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  /**
   * 离线变更批量幂等推送（每批 <=100 条）：
   * - 按 idempotency_key 查重防弱网重复写；
   * - 单条错误隔离（applied | conflict | rejected），单条异常绝不阻塞整批；
   * - 同题并发版本落后绝不静默覆盖，自动写入 sync_outbox_conflicts(conflict) 并推送复核告警；
   * - 已签核锁定记录收到旧离线修改直接返回 rejected (ASSESSMENT_ALREADY_SIGNED)。
   */
  async push(
    user: AuthenticatedUser,
    dto: SyncPushRequest,
    clientIp: string | null,
  ): Promise<SyncPushResponse> {
    const results: SyncPushItemResult[] = [];
    let maxAppliedSeq = 0;

    for (const item of dto.items) {
      try {
        const outcome = await this.processSinglePushItem(user, dto.deviceId, item, clientIp);
        results.push(outcome.result);
        if (outcome.result.syncSeq && outcome.result.syncSeq > maxAppliedSeq) {
          maxAppliedSeq = outcome.result.syncSeq;
        }
        if (outcome.createdConflict) {
          this.realtime.emitHospitalEvent({
            type: 'conflict.created',
            hospitalId: user.hospitalId,
            conflictId: outcome.createdConflict.conflictId,
            assessmentId: outcome.createdConflict.assessmentId,
            itemCode: outcome.createdConflict.itemCode,
          });
        }
      } catch (err) {
        results.push({
          idempotencyKey: item.idempotencyKey,
          entityId: item.entityId,
          status: 'rejected',
          syncSeq: null,
          newVersion: null,
          reasonCode: 'ITEM_APPLY_FAILED',
          message: err instanceof Error ? err.message : '单条同步落库失败',
        });
      }
    }

    if (maxAppliedSeq > 0) {
      this.realtime.emitHospitalEvent({
        type: 'sync.available',
        hospitalId: user.hospitalId,
        latestSyncSeq: maxAppliedSeq,
      });
    }

    return {
      results,
      serverTime: nowIso(),
    };
  }

  async pull(user: AuthenticatedUser, query: SyncPullQuery): Promise<SyncPullResponse> {
    return this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const rows = await tx
        .select()
        .from(syncOutboxConflicts)
        .where(
          and(
            eq(syncOutboxConflicts.hospitalId, user.hospitalId),
            isNotNull(syncOutboxConflicts.syncSeq),
            gt(syncOutboxConflicts.syncSeq, query.cursor),
          ),
        )
        .orderBy(asc(syncOutboxConflicts.syncSeq))
        .limit(query.limit + 1);

      const hasMore = rows.length > query.limit;
      const sliced = hasMore ? rows.slice(0, query.limit) : rows;
      const items = sliced.map((r) =>
        SyncMapper.syncOutboxConflictToDomain(r as unknown as Record<string, unknown>),
      );
      const lastSeq =
        items.length > 0 ? (items[items.length - 1]?.syncSeq ?? query.cursor) : query.cursor;

      return {
        items,
        nextCursor: lastSeq,
        hasMore,
        serverTime: nowIso(),
      };
    });
  }

  async listConflicts(
    user: AuthenticatedUser,
    statusFilter?: 'open' | 'resolved',
  ): Promise<SyncOutboxConflict[]> {
    return this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const conditions = [
        eq(syncOutboxConflicts.hospitalId, user.hospitalId),
        eq(syncOutboxConflicts.recordType, 'conflict'),
      ];
      if (statusFilter === 'open') {
        conditions.push(eq(syncOutboxConflicts.status, 'conflict'));
      } else if (statusFilter === 'resolved') {
        conditions.push(eq(syncOutboxConflicts.status, 'resolved'));
      }
      const rows = await tx
        .select()
        .from(syncOutboxConflicts)
        .where(and(...conditions))
        .orderBy(desc(syncOutboxConflicts.createdAt));

      return rows.map((r) =>
        SyncMapper.syncOutboxConflictToDomain(r as unknown as Record<string, unknown>),
      );
    });
  }

  async resolveConflict(
    user: AuthenticatedUser,
    conflictId: string,
    dto: ResolveConflictRequest,
    clientIp: string | null,
  ): Promise<{ conflict: SyncOutboxConflict; syncSeq: number }> {
    const now = nowIso();
    const { conflict, syncSeq } = await this.database.withHospitalTx(
      user.hospitalId,
      async (tx) => {
        const rows = await tx
          .select()
          .from(syncOutboxConflicts)
          .where(
            and(
              eq(syncOutboxConflicts.hospitalId, user.hospitalId),
              eq(syncOutboxConflicts.id, conflictId),
              eq(syncOutboxConflicts.recordType, 'conflict'),
            ),
          )
          .limit(1);
        if (!rows[0]) {
          throw new DomainException('NOT_FOUND', '冲突记录不存在', HttpStatus.NOT_FOUND);
        }
        const current = SyncMapper.syncOutboxConflictToDomain(
          rows[0] as unknown as Record<string, unknown>,
        );
        if (current.status === 'resolved') {
          throw new DomainException('CONFLICT', '该冲突已完成裁决', HttpStatus.CONFLICT);
        }

        const winningPayload = this.selectWinningPayload(
          dto.resolution,
          current.localPayloadJson,
          current.serverPayloadJson,
          dto.mergedPayload,
        );

        if (current.assessmentId && current.itemCode) {
          const parsedAnswer = AnswerInputSchema.safeParse({
            itemCode: current.itemCode,
            answerStatus: winningPayload['answerStatus'] ?? 'answered',
            rawValue: winningPayload['rawValue'] ?? null,
            promptLevel: winningPayload['promptLevel'] ?? null,
            responseMs: winningPayload['responseMs'] ?? null,
          });
          if (parsedAnswer.success && dto.resolution !== 'keep_server') {
            await tx
              .update(answerEvents)
              .set({ isCurrent: false })
              .where(
                and(
                  eq(answerEvents.assessmentId, current.assessmentId),
                  eq(answerEvents.itemCode, current.itemCode),
                  eq(answerEvents.isCurrent, true),
                ),
              );
            await tx.insert(answerEvents).values({
              id: generateUuidV7(),
              hospitalId: user.hospitalId,
              assessmentId: current.assessmentId,
              itemCode: parsedAnswer.data.itemCode,
              answerStatus: parsedAnswer.data.answerStatus,
              rawValue: parsedAnswer.data.rawValue ?? null,
              itemScore: null,
              promptLevel: parsedAnswer.data.promptLevel ?? null,
              responseMs: parsedAnswer.data.responseMs ?? null,
              isCurrent: true,
              actorId: user.userId,
              createdAt: now,
            });
          }

          // 若该评估已无其他未裁决冲突，将评估状态恢复为 in_progress 并 version+1
          const remaining = await tx
            .select({ id: syncOutboxConflicts.id })
            .from(syncOutboxConflicts)
            .where(
              and(
                eq(syncOutboxConflicts.hospitalId, user.hospitalId),
                eq(syncOutboxConflicts.assessmentId, current.assessmentId),
                eq(syncOutboxConflicts.recordType, 'conflict'),
                eq(syncOutboxConflicts.status, 'conflict'),
              ),
            );
          const otherOpen = remaining.filter((r) => r.id !== conflictId);

          const aRows = await tx
            .select()
            .from(assessments)
            .where(
              and(
                eq(assessments.hospitalId, user.hospitalId),
                eq(assessments.id, current.assessmentId),
              ),
            )
            .limit(1);
          if (aRows[0]) {
            const curAssess = SyncMapper.assessmentToDomain(
              aRows[0] as unknown as Record<string, unknown>,
            );
            await tx
              .update(assessments)
              .set({
                status:
                  otherOpen.length === 0 && curAssess.status === 'conflict'
                    ? 'in_progress'
                    : curAssess.status,
                version: curAssess.version + 1,
                updatedAt: now,
              })
              .where(eq(assessments.id, current.assessmentId));
          }
        }

        const newSyncSeq = await this.database.allocateSyncSeq(tx);
        await tx
          .update(syncOutboxConflicts)
          .set({
            status: 'resolved',
            serverPayloadJson: winningPayload,
            syncSeq: newSyncSeq,
            resolvedBy: user.userId,
            resolvedAt: now,
            updatedAt: now,
          })
          .where(eq(syncOutboxConflicts.id, conflictId));

        await this.auditService.appendInTx(tx, {
          hospitalId: user.hospitalId,
          actorId: user.userId,
          deviceId: user.deviceId,
          actionType: 'sync.conflict_resolve',
          targetType: 'sync_conflict',
          targetId: conflictId,
          diffSummaryJson: {
            resolution: dto.resolution,
            assessmentId: current.assessmentId,
            itemCode: current.itemCode,
            comment: dto.comment ?? null,
          },
          clientIp,
        });

        return {
          conflict: {
            ...current,
            status: 'resolved' as const,
            serverPayloadJson: winningPayload,
            syncSeq: newSyncSeq,
            resolvedBy: user.userId,
            resolvedAt: now,
            updatedAt: now,
          },
          syncSeq: newSyncSeq,
        };
      },
    );

    this.realtime.emitHospitalEvent({
      type: 'sync.available',
      hospitalId: user.hospitalId,
      latestSyncSeq: syncSeq,
    });

    return { conflict, syncSeq };
  }

  private selectWinningPayload(
    resolution: ConflictResolution,
    localPayload: Record<string, unknown>,
    serverPayload: Record<string, unknown> | null,
    mergedPayload: Record<string, unknown> | undefined,
  ): Record<string, unknown> {
    if (resolution === 'keep_local') return localPayload;
    if (resolution === 'keep_server') return serverPayload ?? localPayload;
    if (!mergedPayload) {
      throw new DomainException(
        'VALIDATION_ERROR',
        '选择 manual_merge 裁决方案时必须提供 mergedPayload',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    return mergedPayload;
  }

  private async processSinglePushItem(
    user: AuthenticatedUser,
    deviceId: string,
    item: SyncPushItem,
    clientIp: string | null,
  ): Promise<{
    result: SyncPushItemResult;
    createdConflict?: { conflictId: string; assessmentId: string; itemCode: string };
  }> {
    return this.database.withHospitalTx(user.hospitalId, async (tx) => {
      // 1. 幂等查重
      const existing = await tx
        .select()
        .from(syncOutboxConflicts)
        .where(eq(syncOutboxConflicts.idempotencyKey, item.idempotencyKey))
        .limit(1);

      if (existing[0]) {
        const prev = SyncMapper.syncOutboxConflictToDomain(
          existing[0] as unknown as Record<string, unknown>,
        );
        if (prev.status === 'synced') {
          return {
            result: {
              idempotencyKey: item.idempotencyKey,
              entityId: item.entityId,
              status: 'applied',
              syncSeq: prev.syncSeq,
              newVersion: Math.max(1, prev.baseVersion + 1),
            },
          };
        }
        if (prev.recordType === 'conflict') {
          return {
            result: {
              idempotencyKey: item.idempotencyKey,
              entityId: item.entityId,
              status: 'conflict',
              syncSeq: prev.syncSeq,
              newVersion: null,
              conflictId: prev.id,
            },
          };
        }
      }

      const now = nowIso();

      // 2. 分实体路由
      if (item.entityType === 'answer_event') {
        return this.applyAnswerEventPush(tx, user, deviceId, item, now, clientIp);
      }
      if (item.entityType === 'assessment') {
        return this.applyAssessmentPush(tx, user, deviceId, item, now, clientIp);
      }
      if (item.entityType === 'patient') {
        return this.applyPatientPush(tx, user, deviceId, item, now, clientIp);
      }
      if (item.entityType === 'visit') {
        return this.applyVisitPush(tx, user, deviceId, item, now, clientIp);
      }
      return this.applyMediaFilePush(tx, user, deviceId, item, now, clientIp);
    });
  }

  private async applyAnswerEventPush(
    tx: AnyPgDrizzleDb,
    user: AuthenticatedUser,
    deviceId: string,
    item: SyncPushItem,
    now: string,
    clientIp: string | null,
  ): Promise<{
    result: SyncPushItemResult;
    createdConflict?: { conflictId: string; assessmentId: string; itemCode: string };
  }> {
    const assessmentId =
      item.assessmentId ??
      (typeof item.payload['assessmentId'] === 'string' ? item.payload['assessmentId'] : null);
    const itemCode =
      item.itemCode ??
      (typeof item.payload['itemCode'] === 'string' ? item.payload['itemCode'] : null);

    if (!assessmentId || !itemCode) {
      return {
        result: {
          idempotencyKey: item.idempotencyKey,
          entityId: item.entityId,
          status: 'rejected',
          syncSeq: null,
          newVersion: null,
          reasonCode: 'MISSING_ASSESSMENT_OR_ITEM',
          message: 'answer_event 缺少 assessmentId 或 itemCode',
        },
      };
    }

    const aRows = await tx
      .select()
      .from(assessments)
      .where(and(eq(assessments.hospitalId, user.hospitalId), eq(assessments.id, assessmentId)))
      .limit(1);
    if (!aRows[0]) {
      return {
        result: {
          idempotencyKey: item.idempotencyKey,
          entityId: item.entityId,
          status: 'rejected',
          syncSeq: null,
          newVersion: null,
          reasonCode: 'ASSESSMENT_NOT_FOUND',
          message: '目标评估不存在',
        },
      };
    }
    const curAssess = SyncMapper.assessmentToDomain(aRows[0] as unknown as Record<string, unknown>);

    // 已签核记录不可变防线
    if (curAssess.status === 'signed') {
      return {
        result: {
          idempotencyKey: item.idempotencyKey,
          entityId: item.entityId,
          status: 'rejected',
          syncSeq: null,
          newVersion: curAssess.version,
          reasonCode: 'ASSESSMENT_ALREADY_SIGNED',
          message: '评估已复核签核锁定，拒绝覆盖，请走签后修订流程',
        },
      };
    }

    const parsedAns = AnswerInputSchema.safeParse({
      itemCode,
      answerStatus: item.payload['answerStatus'] ?? 'answered',
      rawValue: item.payload['rawValue'] ?? null,
      promptLevel: item.payload['promptLevel'] ?? null,
      responseMs: item.payload['responseMs'] ?? null,
    });
    if (!parsedAns.success) {
      return {
        result: {
          idempotencyKey: item.idempotencyKey,
          entityId: item.entityId,
          status: 'rejected',
          syncSeq: null,
          newVersion: curAssess.version,
          reasonCode: 'INVALID_ANSWER_PAYLOAD',
          message: '作答枚举或格式非法',
        },
      };
    }

    // 乐观锁冲突检测：若离线 baseVersion 落后于服务端当前 version，检查是否同题异值并发修改
    if (item.baseVersion < curAssess.version) {
      const serverAnsRows = await tx
        .select()
        .from(answerEvents)
        .where(
          and(
            eq(answerEvents.hospitalId, user.hospitalId),
            eq(answerEvents.assessmentId, assessmentId),
            eq(answerEvents.itemCode, itemCode),
            eq(answerEvents.isCurrent, true),
          ),
        )
        .limit(1);

      const serverAns = serverAnsRows[0]
        ? SyncMapper.answerEventToDomain(serverAnsRows[0] as unknown as Record<string, unknown>)
        : null;

      const sameValue =
        serverAns !== null &&
        serverAns.answerStatus === parsedAns.data.answerStatus &&
        JSON.stringify(serverAns.rawValue ?? null) ===
          JSON.stringify(parsedAns.data.rawValue ?? null);

      if (serverAns && !sameValue) {
        const conflictId = generateUuidV7();
        const syncSeq = await this.database.allocateSyncSeq(tx);

        await tx.insert(syncOutboxConflicts).values({
          id: conflictId,
          hospitalId: user.hospitalId,
          recordType: 'conflict',
          entityType: 'answer_event',
          entityId: item.entityId,
          assessmentId,
          itemCode,
          idempotencyKey: item.idempotencyKey,
          syncSeq,
          baseVersion: item.baseVersion,
          localPayloadJson: {
            itemCode,
            answerStatus: parsedAns.data.answerStatus,
            rawValue: parsedAns.data.rawValue ?? null,
            clientTimestamp: item.clientTimestamp,
          },
          serverPayloadJson: {
            itemCode,
            answerStatus: serverAns.answerStatus,
            rawValue: serverAns.rawValue ?? null,
            serverVersion: curAssess.version,
            updatedAt: serverAns.createdAt,
          },
          status: 'conflict',
          retryCount: 0,
          createdAt: now,
          updatedAt: now,
        });

        await tx
          .update(assessments)
          .set({ status: 'conflict', updatedAt: now })
          .where(eq(assessments.id, assessmentId));

        return {
          result: {
            idempotencyKey: item.idempotencyKey,
            entityId: item.entityId,
            status: 'conflict',
            syncSeq,
            newVersion: curAssess.version,
            conflictId,
            reasonCode: 'VERSION_CONFLICT',
            message: '检测到同题并发修改，已进入复核人工裁决队列（绝不静默覆盖）',
          },
          createdConflict: { conflictId, assessmentId, itemCode },
        };
      }
    }

    // 版本一致或无同题冲突：落库并分配单调 syncSeq
    await tx
      .update(answerEvents)
      .set({ isCurrent: false })
      .where(
        and(
          eq(answerEvents.assessmentId, assessmentId),
          eq(answerEvents.itemCode, itemCode),
          eq(answerEvents.isCurrent, true),
        ),
      );

    await tx.insert(answerEvents).values({
      id: item.entityId,
      hospitalId: user.hospitalId,
      assessmentId,
      itemCode: parsedAns.data.itemCode,
      answerStatus: parsedAns.data.answerStatus,
      rawValue: parsedAns.data.rawValue ?? null,
      itemScore: null,
      promptLevel: parsedAns.data.promptLevel ?? null,
      responseMs: parsedAns.data.responseMs ?? null,
      isCurrent: true,
      actorId: user.userId,
      createdAt: now,
    });

    const newVersion = curAssess.version + 1;
    await tx
      .update(assessments)
      .set({
        status: curAssess.status === 'draft' ? 'in_progress' : curAssess.status,
        version: newVersion,
        updatedAt: now,
      })
      .where(eq(assessments.id, assessmentId));

    const syncSeq = await this.database.recordSyncReceipt(tx, {
      hospitalId: user.hospitalId,
      entityType: 'answer_event',
      entityId: item.entityId,
      assessmentId,
      itemCode,
      idempotencyKey: item.idempotencyKey,
      baseVersion: item.baseVersion,
      payload: item.payload,
    });

    await this.auditService.appendInTx(tx, {
      hospitalId: user.hospitalId,
      actorId: user.userId,
      deviceId,
      actionType: 'sync.push',
      targetType: 'answer_event',
      targetId: item.entityId,
      diffSummaryJson: { assessmentId, itemCode, newVersion, syncSeq },
      clientIp,
    });

    return {
      result: {
        idempotencyKey: item.idempotencyKey,
        entityId: item.entityId,
        status: 'applied',
        syncSeq,
        newVersion,
      },
    };
  }

  private async applyAssessmentPush(
    tx: AnyPgDrizzleDb,
    user: AuthenticatedUser,
    deviceId: string,
    item: SyncPushItem,
    now: string,
    clientIp: string | null,
  ): Promise<{ result: SyncPushItemResult }> {
    const existing = await tx
      .select()
      .from(assessments)
      .where(and(eq(assessments.hospitalId, user.hospitalId), eq(assessments.id, item.entityId)))
      .limit(1);

    if (existing[0]) {
      const cur = SyncMapper.assessmentToDomain(existing[0] as unknown as Record<string, unknown>);
      if (cur.status === 'signed') {
        return {
          result: {
            idempotencyKey: item.idempotencyKey,
            entityId: item.entityId,
            status: 'rejected',
            syncSeq: null,
            newVersion: cur.version,
            reasonCode: 'ASSESSMENT_ALREADY_SIGNED',
            message: '已签核评估不可被离线包覆盖',
          },
        };
      }
      const nextVer = cur.version + 1;
      await tx
        .update(assessments)
        .set({
          lastItemCode:
            typeof item.payload['lastItemCode'] === 'string'
              ? item.payload['lastItemCode']
              : cur.lastItemCode,
          elapsedMs:
            typeof item.payload['elapsedMs'] === 'number'
              ? item.payload['elapsedMs']
              : cur.elapsedMs,
          version: nextVer,
          updatedAt: now,
        })
        .where(eq(assessments.id, item.entityId));

      const syncSeq = await this.database.recordSyncReceipt(tx, {
        hospitalId: user.hospitalId,
        entityType: 'assessment',
        entityId: item.entityId,
        assessmentId: item.entityId,
        idempotencyKey: item.idempotencyKey,
        baseVersion: item.baseVersion,
        payload: item.payload,
      });
      return {
        result: {
          idempotencyKey: item.idempotencyKey,
          entityId: item.entityId,
          status: 'applied',
          syncSeq,
          newVersion: nextVer,
        },
      };
    }

    // 离线新建评估落库
    const visitId = typeof item.payload['visitId'] === 'string' ? item.payload['visitId'] : '';
    const patientId =
      typeof item.payload['patientId'] === 'string' ? item.payload['patientId'] : '';
    const scaleCode =
      typeof item.payload['scaleCode'] === 'string' ? item.payload['scaleCode'] : '';
    if (!visitId || !patientId || !scaleCode) {
      return {
        result: {
          idempotencyKey: item.idempotencyKey,
          entityId: item.entityId,
          status: 'rejected',
          syncSeq: null,
          newVersion: null,
          reasonCode: 'VALIDATION_ERROR',
          message: '离线新建评估缺少 visitId / patientId / scaleCode',
        },
      };
    }

    const sv = await this.scalesService.resolveActiveScaleVersion(
      scaleCode,
      typeof item.payload['scaleVersionId'] === 'string'
        ? item.payload['scaleVersionId']
        : undefined,
    );

    await tx.insert(assessments).values({
      id: item.entityId,
      hospitalId: user.hospitalId,
      visitId,
      patientId,
      scaleVersionId: sv.id,
      scaleCode,
      raterId: user.userId,
      secondRaterId: null,
      reviewerId: null,
      deliveryMode: 'clinician_direct',
      status: 'in_progress',
      lastItemCode:
        typeof item.payload['lastItemCode'] === 'string' ? item.payload['lastItemCode'] : null,
      pausedAt: null,
      elapsedMs: typeof item.payload['elapsedMs'] === 'number' ? item.payload['elapsedMs'] : 0,
      signedHash: null,
      signedSignature: null,
      signedAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    });

    const syncSeq = await this.database.recordSyncReceipt(tx, {
      hospitalId: user.hospitalId,
      entityType: 'assessment',
      entityId: item.entityId,
      assessmentId: item.entityId,
      idempotencyKey: item.idempotencyKey,
      baseVersion: 0,
      payload: item.payload,
    });

    await this.auditService.appendInTx(tx, {
      hospitalId: user.hospitalId,
      actorId: user.userId,
      deviceId,
      actionType: 'sync.push',
      targetType: 'assessment',
      targetId: item.entityId,
      diffSummaryJson: { createdOffline: true, scaleCode, syncSeq },
      clientIp,
    });

    return {
      result: {
        idempotencyKey: item.idempotencyKey,
        entityId: item.entityId,
        status: 'applied',
        syncSeq,
        newVersion: 1,
      },
    };
  }

  private async applyPatientPush(
    tx: AnyPgDrizzleDb,
    user: AuthenticatedUser,
    deviceId: string,
    item: SyncPushItem,
    now: string,
    clientIp: string | null,
  ): Promise<{ result: SyncPushItemResult }> {
    const localMrn =
      typeof item.payload['localMrn'] === 'string' ? item.payload['localMrn'].trim() : '';
    if (!localMrn) {
      return {
        result: {
          idempotencyKey: item.idempotencyKey,
          entityId: item.entityId,
          status: 'rejected',
          syncSeq: null,
          newVersion: null,
          reasonCode: 'VALIDATION_ERROR',
          message: '离线同步患者缺少 localMrn',
        },
      };
    }

    const eduYears = typeof item.payload['eduYears'] === 'number' ? item.payload['eduYears'] : 0;
    const birthYear =
      typeof item.payload['birthYear'] === 'number' ? item.payload['birthYear'] : 1955;
    const gender: GenderCode =
      item.payload['gender'] === 'male' || item.payload['gender'] === 'female'
        ? item.payload['gender']
        : 'unknown';

    const researchCode = generateResearchCode({
      projectSalt: this.config.crypto.projectPseudonymSalt,
      hospitalId: user.hospitalId,
      localMrn,
    });

    await tx
      .insert(patients)
      .values({
        id: item.entityId,
        hospitalId: user.hospitalId,
        localMrn,
        researchCode,
        gender,
        birthYear,
        eduYears,
        eduLevel: deriveEduLevel(eduYears),
        defaultInformantRelation:
          typeof item.payload['defaultInformantRelation'] === 'string'
            ? item.payload['defaultInformantRelation']
            : null,
        consentResearch: item.payload['consentResearch'] !== false,
        consentWithdrawnAt: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: patients.id });

    const syncSeq = await this.database.recordSyncReceipt(tx, {
      hospitalId: user.hospitalId,
      entityType: 'patient',
      entityId: item.entityId,
      idempotencyKey: item.idempotencyKey,
      baseVersion: item.baseVersion,
      payload: item.payload,
    });

    await this.auditService.appendInTx(tx, {
      hospitalId: user.hospitalId,
      actorId: user.userId,
      deviceId,
      actionType: 'sync.push',
      targetType: 'patient',
      targetId: item.entityId,
      diffSummaryJson: { localMrn, syncSeq },
      clientIp,
    });

    return {
      result: {
        idempotencyKey: item.idempotencyKey,
        entityId: item.entityId,
        status: 'applied',
        syncSeq,
        newVersion: 1,
      },
    };
  }

  private async applyVisitPush(
    tx: AnyPgDrizzleDb,
    user: AuthenticatedUser,
    deviceId: string,
    item: SyncPushItem,
    now: string,
    clientIp: string | null,
  ): Promise<{ result: SyncPushItemResult }> {
    const patientId =
      typeof item.payload['patientId'] === 'string' ? item.payload['patientId'] : '';
    const visitDate =
      typeof item.payload['visitDate'] === 'string' ? item.payload['visitDate'] : now.slice(0, 10);
    if (!patientId) {
      return {
        result: {
          idempotencyKey: item.idempotencyKey,
          entityId: item.entityId,
          status: 'rejected',
          syncSeq: null,
          newVersion: null,
          reasonCode: 'VALIDATION_ERROR',
          message: '离线同步访视缺少 patientId',
        },
      };
    }

    const visitNo = typeof item.payload['visitNo'] === 'number' ? item.payload['visitNo'] : 1;
    const visitCode =
      typeof item.payload['visitCode'] === 'string'
        ? item.payload['visitCode']
        : visitNo === 1
          ? 'BL'
          : `V${String(visitNo).padStart(2, '0')}`;
    const ageAtVisit =
      typeof item.payload['ageAtVisit'] === 'number' ? item.payload['ageAtVisit'] : 70;

    await tx
      .insert(visits)
      .values({
        id: item.entityId,
        hospitalId: user.hospitalId,
        patientId,
        visitNo,
        visitCode,
        visitDate,
        ageAtVisit,
        bundleCode: null,
        informantRelation:
          typeof item.payload['informantRelation'] === 'string'
            ? item.payload['informantRelation']
            : null,
        status: 'in_progress',
        version: 1,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: visits.id });

    const syncSeq = await this.database.recordSyncReceipt(tx, {
      hospitalId: user.hospitalId,
      entityType: 'visit',
      entityId: item.entityId,
      idempotencyKey: item.idempotencyKey,
      baseVersion: item.baseVersion,
      payload: item.payload,
    });

    await this.auditService.appendInTx(tx, {
      hospitalId: user.hospitalId,
      actorId: user.userId,
      deviceId,
      actionType: 'sync.push',
      targetType: 'visit',
      targetId: item.entityId,
      diffSummaryJson: { patientId, visitNo, syncSeq },
      clientIp,
    });

    return {
      result: {
        idempotencyKey: item.idempotencyKey,
        entityId: item.entityId,
        status: 'applied',
        syncSeq,
        newVersion: 1,
      },
    };
  }

  private async applyMediaFilePush(
    tx: AnyPgDrizzleDb,
    user: AuthenticatedUser,
    deviceId: string,
    item: SyncPushItem,
    now: string,
    clientIp: string | null,
  ): Promise<{ result: SyncPushItemResult }> {
    const assessmentId =
      item.assessmentId ??
      (typeof item.payload['assessmentId'] === 'string' ? item.payload['assessmentId'] : '');
    const itemCode =
      item.itemCode ??
      (typeof item.payload['itemCode'] === 'string' ? item.payload['itemCode'] : '');
    const sha256 = typeof item.payload['sha256'] === 'string' ? item.payload['sha256'] : '';
    if (!assessmentId || !itemCode || sha256.length !== 64) {
      return {
        result: {
          idempotencyKey: item.idempotencyKey,
          entityId: item.entityId,
          status: 'rejected',
          syncSeq: null,
          newVersion: null,
          reasonCode: 'VALIDATION_ERROR',
          message: '多媒体元数据缺少 assessmentId / itemCode / 64 位 sha256',
        },
      };
    }

    await tx
      .insert(mediaFiles)
      .values({
        id: item.entityId,
        hospitalId: user.hospitalId,
        assessmentId,
        itemCode,
        mediaType:
          item.payload['mediaType'] === 'audio' || item.payload['mediaType'] === 'paper_photo'
            ? item.payload['mediaType']
            : 'stroke_json',
        storageKey:
          typeof item.payload['storageKey'] === 'string'
            ? item.payload['storageKey']
            : `${user.hospitalId}/${assessmentId}/${item.entityId}.bin`,
        fileSize: typeof item.payload['fileSize'] === 'number' ? item.payload['fileSize'] : 0,
        sha256,
        uploadStatus: 'local_encrypted',
        createdAt: now,
      })
      .onConflictDoNothing({ target: mediaFiles.id });

    const syncSeq = await this.database.recordSyncReceipt(tx, {
      hospitalId: user.hospitalId,
      entityType: 'media_file',
      entityId: item.entityId,
      assessmentId,
      itemCode,
      idempotencyKey: item.idempotencyKey,
      baseVersion: item.baseVersion,
      payload: item.payload,
    });

    await this.auditService.appendInTx(tx, {
      hospitalId: user.hospitalId,
      actorId: user.userId,
      deviceId,
      actionType: 'sync.push',
      targetType: 'media_file',
      targetId: item.entityId,
      diffSummaryJson: { assessmentId, itemCode, syncSeq },
      clientIp,
    });

    return {
      result: {
        idempotencyKey: item.idempotencyKey,
        entityId: item.entityId,
        status: 'applied',
        syncSeq,
        newVersion: 1,
      },
    };
  }
}
