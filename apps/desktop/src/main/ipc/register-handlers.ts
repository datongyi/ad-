import crypto from 'node:crypto';
import path from 'node:path';
import { ipcMain } from 'electron';
import QRCode from 'qrcode';
import { z } from 'zod';
import {
  CreateDualScreenSessionResponseSchema,
  CreatePatientRequestSchema,
  CreateVisitRequestSchema,
  DualScreenStepPayloadSchema,
  IPC_CHANNELS,
  IpcOfflineUnlockSchema,
  IpcPatientEventSchema,
  IpcSaveAnswersSchema,
  IpcSaveMediaSchema,
  LoginRequestSchema,
  LoginResponseSchema,
  ResolveConflictRequestSchema,
  SearchAssessmentsQuerySchema,
  UuidSchema,
  type IpcSessionState,
  type PublicUser,
  type ScaleEvaluationResult,
} from '@ad/shared-types';
import { evaluateScaleByCode, isScaleCode } from '@ad/scale-engine';
import type { AnswerInput, VisitContextSnapshot } from '@ad/shared-types';
import { v7 as uuidv7 } from 'uuid';
import type { DesktopRuntimeConfig } from '../config.js';
import type { LocalActorContext, LocalEncryptedDatabase } from '../db/local-db.js';
import type { LocalKeySlotManager } from '../security/key-slot.js';
import type { EncryptedMediaStore } from '../media/encrypted-media.js';
import type { OfflineSyncEngine } from '../sync/sync-engine.js';
import type { OfflineLanDualScreenGateway } from '../dual-screen/lan-gateway.js';
import type { AsrSidecarManager } from '../asr/sidecar-manager.js';
import type { DesktopWindowManager } from '../windows/window-manager.js';
import {
  buildClinicalReportHtml,
  buildFamilyMemoHtml,
  copyPlainTextToClipboard,
  renderHtmlToPdfFile,
} from '../print/report-printer.js';

export type ScaleEvaluateFn = (
  scaleCode: string,
  answers: Readonly<Record<string, AnswerInput>>,
  visitContext?: Partial<VisitContextSnapshot>,
) => ScaleEvaluationResult;

export interface MainServiceContainer {
  config: DesktopRuntimeConfig;
  keySlots: LocalKeySlotManager;
  localDb: LocalEncryptedDatabase;
  mediaStore: EncryptedMediaStore;
  syncEngine: OfflineSyncEngine;
  lanGateway: OfflineLanDualScreenGateway;
  asrManager: AsrSidecarManager;
  windowManager: DesktopWindowManager;
  evaluateScaleFallback: ScaleEvaluateFn;
}

interface ActiveSessionInternal {
  authenticated: boolean;
  locked: boolean;
  offlineMode: boolean;
  user: PublicUser | null;
  hospitalName: string | null;
  accessToken: string | null;
  reauthTokens: Map<string, number>;
}

const DEFAULT_OFFLINE_HOSPITAL = {
  id: '0195a000-0000-7000-8000-000000000001',
  code: 'HOSP-001',
  name: '第一医院神经内科记忆门诊',
};

const REAUTH_TTL_MS = 5 * 60 * 1000;

export function createDefaultScaleEvaluator(): ScaleEvaluateFn {
  return (scaleCode, answers, visitContext) => {
    if (isScaleCode(scaleCode)) {
      return evaluateScaleByCode(scaleCode, answers, visitContext);
    }
    return {
      scaleCode,
      scaleVersion: '2.0.0',
      engineVersion: '2.0.0',
      totalScore: null,
      exactFraction: null,
      subscores: {},
      itemScores: {},
      cutoffFlag: null,
      needsReview: false,
      ambiguityCandidates: [],
      completion: {
        isComplete: false,
        answeredCount: 0,
        missingCount: 0,
        skippedCount: 0,
        requiredCount: 0,
        missingRequiredItems: [],
        skippedItems: [],
      },
      warnings: [`未知量表编码：${scaleCode}`],
    };
  };
}

/**
 * 注册全部 7 组白名单 IPC 处理器，所有入参经 Zod 强校验后才触达本地加密库或 OS 能力。
 */
export function registerDesktopIpcHandlers(services: MainServiceContainer): {
  getSessionState: () => IpcSessionState;
  getActorContextOrNull: () => LocalActorContext | null;
  getSyncAuthContext: () => {
    hospitalId: string;
    deviceId: string;
    serverBaseUrl: string;
    accessToken: string | null;
  } | null;
  lockSession: () => void;
} {
  const sessionState: ActiveSessionInternal = {
    authenticated: false,
    locked: true,
    offlineMode: false,
    user: null,
    hospitalName: null,
    accessToken: null,
    reauthTokens: new Map<string, number>(),
  };

  const toPublicSession = (): IpcSessionState => ({
    authenticated: sessionState.authenticated,
    locked: sessionState.locked,
    offlineMode: sessionState.offlineMode,
    user: sessionState.user,
    hospitalName: sessionState.hospitalName,
    serverBaseUrl: services.config.serverBaseUrl,
  });

  const requireActor = (): LocalActorContext => {
    if (!sessionState.authenticated || sessionState.locked || !sessionState.user) {
      throw new Error('会话未登录或已锁屏，请先完成身份认证');
    }
    return {
      hospitalId: sessionState.user.hospitalId,
      actorId: sessionState.user.id,
      deviceId: services.config.deviceId,
      dek: services.keySlots.getActiveDek(),
    };
  };

  const lockSession = (): void => {
    sessionState.locked = true;
    sessionState.reauthTokens.clear();
    services.localDb.close();
    services.keySlots.lockAndZeroMemory();
  };

  // --- 1. auth.* ---
  ipcMain.handle(IPC_CHANNELS.auth.getSession, () => toPublicSession());

  ipcMain.handle(IPC_CHANNELS.auth.login, async (_event, rawInput: unknown) => {
    const input = LoginRequestSchema.parse(rawInput);

    // 优先尝试连接院内后端认证
    try {
      const res = await fetch(`${services.config.serverBaseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: unknown } | unknown;
        const payload =
          typeof json === 'object' && json !== null && 'data' in json
            ? (json as { data: unknown }).data
            : json;
        const loginData = LoginResponseSchema.parse(payload);
        const { dekHex } = await services.keySlots.provisionUserSlot({
          userId: loginData.user.id,
          hospitalId: loginData.hospital.id,
          username: loginData.user.username,
          password: input.password,
          offlineWindowDays: loginData.offlineWindowDays,
        });
        services.localDb.open(dekHex);
        services.localDb.ensureHospitalAndUser({
          hospital: loginData.hospital,
          user: loginData.user,
        });
        services.localDb.appendAuditLog(
          {
            hospitalId: loginData.hospital.id,
            actorId: loginData.user.id,
            deviceId: services.config.deviceId,
          },
          'auth.login',
          'user',
          loginData.user.id,
          { mode: 'online' },
        );

        sessionState.authenticated = true;
        sessionState.locked = false;
        sessionState.offlineMode = false;
        sessionState.user = loginData.user;
        sessionState.hospitalName = loginData.hospital.name;
        sessionState.accessToken = loginData.accessToken;
        return toPublicSession();
      }
      if (res.status === 401 || res.status === 403 || res.status === 429) {
        throw new Error('账号或密码错误，或登录尝试次数过多已暂时锁定');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('账号或密码错误')) {
        throw err;
      }
      // 网络不可达时降级至本地离线密钥槽验证（严禁无口令后门）
    }

    if (services.keySlots.hasSlotForUser(input.username)) {
      const { slot, dekHex } = await services.keySlots.unlockWithPassword(
        input.username,
        input.password,
      );
      services.localDb.open(dekHex);
      const cached = services.localDb.getCachedUserByUsername(slot.username);
      if (!cached) {
        throw new Error('本地数据库缺少该账号档案');
      }
      sessionState.authenticated = true;
      sessionState.locked = false;
      sessionState.offlineMode = true;
      sessionState.user = cached.user;
      sessionState.hospitalName = cached.hospitalName;
      sessionState.accessToken = null;
      return toPublicSession();
    }

    // 首次离线诊室单机初始化：仍须输入 >= 10 位强口令建个人密钥槽，绝无免密后门
    if (input.password.length < 10) {
      throw new Error('首次离线使用请设置至少 10 位密码');
    }
    const now = new Date().toISOString();
    const userId = uuidv7();
    const localUser: PublicUser = {
      id: userId,
      hospitalId: DEFAULT_OFFLINE_HOSPITAL.id,
      username: input.username,
      displayName: `${input.username}（离线诊室）`,
      roleCode: 'reviewer',
      failedAttempts: 0,
      lockedUntil: null,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    const { dekHex } = await services.keySlots.provisionUserSlot({
      userId,
      hospitalId: DEFAULT_OFFLINE_HOSPITAL.id,
      username: input.username,
      password: input.password,
      offlineWindowDays: services.config.offlineWindowDays,
    });
    services.localDb.open(dekHex);
    services.localDb.ensureHospitalAndUser({
      hospital: DEFAULT_OFFLINE_HOSPITAL,
      user: localUser,
    });
    services.localDb.appendAuditLog(
      {
        hospitalId: DEFAULT_OFFLINE_HOSPITAL.id,
        actorId: userId,
        deviceId: services.config.deviceId,
      },
      'auth.login',
      'user',
      userId,
      { mode: 'offline_init' },
    );

    sessionState.authenticated = true;
    sessionState.locked = false;
    sessionState.offlineMode = true;
    sessionState.user = localUser;
    sessionState.hospitalName = DEFAULT_OFFLINE_HOSPITAL.name;
    sessionState.accessToken = null;
    return toPublicSession();
  });

  ipcMain.handle(IPC_CHANNELS.auth.unlockOffline, async (_event, rawInput: unknown) => {
    const input = IpcOfflineUnlockSchema.parse(rawInput);
    const { slot, dekHex } = await services.keySlots.unlockWithPassword(
      input.username,
      input.password,
    );
    services.localDb.open(dekHex);
    const cached = services.localDb.getCachedUserByUsername(slot.username);
    if (!cached) {
      throw new Error('本地数据库缺少该账号档案');
    }
    sessionState.authenticated = true;
    sessionState.locked = false;
    sessionState.offlineMode = sessionState.accessToken === null;
    sessionState.user = cached.user;
    sessionState.hospitalName = cached.hospitalName;
    return toPublicSession();
  });

  ipcMain.handle(IPC_CHANNELS.auth.lock, () => {
    lockSession();
  });

  ipcMain.handle(IPC_CHANNELS.auth.logout, () => {
    lockSession();
    sessionState.authenticated = false;
    sessionState.user = null;
    sessionState.hospitalName = null;
    sessionState.accessToken = null;
  });

  ipcMain.handle(IPC_CHANNELS.auth.verifyPassword, async (_event, rawPassword: unknown) => {
    const password = z.string().min(1).max(128).parse(rawPassword);
    const actor = requireActor();
    if (!sessionState.user) return { ok: false };

    const ok = await services.keySlots.verifyCurrentUserPassword(
      sessionState.user.username,
      password,
    );
    if (!ok) {
      return { ok: false };
    }
    const reauthToken = crypto.randomBytes(24).toString('hex');
    sessionState.reauthTokens.set(reauthToken, Date.now() + REAUTH_TTL_MS);
    services.localDb.appendAuditLog(actor, 'auth.reauth', 'user', actor.actorId, { ok: true });
    return { ok: true, reauthToken };
  });

  // --- 2. db.* ---
  ipcMain.handle(IPC_CHANNELS.db.getPatients, (_event, rawKeyword: unknown) => {
    const keyword = z.string().max(64).optional().parse(rawKeyword);
    const actor = requireActor();
    return services.localDb.getPatients(actor.hospitalId, keyword);
  });

  ipcMain.handle(IPC_CHANNELS.db.createPatient, (_event, rawInput: unknown) => {
    const input = CreatePatientRequestSchema.parse(rawInput);
    const actor = requireActor();
    const created = services.localDb.createPatient(actor, input);
    services.windowManager.sendSyncStatusToMain(services.syncEngine.refreshLocalCounts());
    return created;
  });

  ipcMain.handle(IPC_CHANNELS.db.getPatientPii, (_event, rawPayload: unknown) => {
    const payload = z
      .object({ patientId: UuidSchema, reauthToken: z.string().min(1) })
      .parse(rawPayload);
    const actor = requireActor();
    const expiresAt = sessionState.reauthTokens.get(payload.reauthToken);
    if (!expiresAt || Date.now() > expiresAt) {
      throw new Error('查阅患者隐私前须完成二次输密确认（令牌已过期）');
    }
    return services.localDb.getPatientPii(actor, payload.patientId);
  });

  ipcMain.handle(IPC_CHANNELS.db.getVisits, (_event, rawPatientId: unknown) => {
    const patientId = UuidSchema.parse(rawPatientId);
    const actor = requireActor();
    return services.localDb.getVisits(actor.hospitalId, patientId);
  });

  ipcMain.handle(IPC_CHANNELS.db.createVisit, (_event, rawPayload: unknown) => {
    const payload = z
      .object({ patientId: UuidSchema, input: CreateVisitRequestSchema })
      .parse(rawPayload);
    const actor = requireActor();
    const created = services.localDb.createVisit(actor, payload.patientId, payload.input);
    services.windowManager.sendSyncStatusToMain(services.syncEngine.refreshLocalCounts());
    return created;
  });

  ipcMain.handle(IPC_CHANNELS.db.getAssessment, (_event, rawAssessmentId: unknown) => {
    const assessmentId = UuidSchema.parse(rawAssessmentId);
    const actor = requireActor();
    return services.localDb.getAssessment(actor.hospitalId, assessmentId);
  });

  ipcMain.handle(IPC_CHANNELS.db.saveAnswers, (_event, rawInput: unknown) => {
    const input = IpcSaveAnswersSchema.parse(rawInput);
    const actor = requireActor();
    const existing = services.localDb.getAssessment(actor.hospitalId, input.assessmentId);
    const merged: Record<string, AnswerInput> = { ...existing.answers };
    for (const ans of input.patch.answers) {
      merged[ans.itemCode] = ans;
    }
    const visitSnap = services.localDb.getVisitReportSnapshot(
      actor.hospitalId,
      existing.assessment.visitId,
    );
    const preview = services.evaluateScaleFallback(existing.assessment.scaleCode, merged, {
      visitId: visitSnap.visit.id,
      visitDate: visitSnap.visit.visitDate,
      ageAtVisit: visitSnap.visit.ageAtVisit,
      gender: visitSnap.patient.gender,
      eduYears: visitSnap.patient.eduYears,
      eduLevel: visitSnap.patient.eduLevel,
      informantRelation: visitSnap.visit.informantRelation,
    });
    const saved = services.localDb.saveAnswers(actor, input, preview);
    services.windowManager.sendSyncStatusToMain(services.syncEngine.refreshLocalCounts());
    return saved;
  });

  ipcMain.handle(IPC_CHANNELS.db.submitAssessment, (_event, rawAssessmentId: unknown) => {
    const assessmentId = UuidSchema.parse(rawAssessmentId);
    const actor = requireActor();
    const existing = services.localDb.getAssessment(actor.hospitalId, assessmentId);
    const visitSnap = services.localDb.getVisitReportSnapshot(
      actor.hospitalId,
      existing.assessment.visitId,
    );
    const evalResult = services.evaluateScaleFallback(
      existing.assessment.scaleCode,
      existing.answers,
      {
        visitId: visitSnap.visit.id,
        visitDate: visitSnap.visit.visitDate,
        ageAtVisit: visitSnap.visit.ageAtVisit,
        gender: visitSnap.patient.gender,
        eduYears: visitSnap.patient.eduYears,
        eduLevel: visitSnap.patient.eduLevel,
        informantRelation: visitSnap.visit.informantRelation,
      },
    );
    const submitted = services.localDb.submitAssessment(actor, assessmentId, evalResult);
    services.windowManager.sendSyncStatusToMain(services.syncEngine.refreshLocalCounts());
    return submitted;
  });

  ipcMain.handle(IPC_CHANNELS.db.getDashboardStats, () => {
    const actor = requireActor();
    return services.localDb.getDashboardStats(actor.hospitalId);
  });

  ipcMain.handle(IPC_CHANNELS.db.searchAssessments, (_event, rawQuery: unknown) => {
    const query = SearchAssessmentsQuerySchema.parse(rawQuery);
    const actor = requireActor();
    return services.localDb.searchAssessments(actor.hospitalId, query);
  });

  // --- 3. sync.* ---
  ipcMain.handle(IPC_CHANNELS.sync.getStatus, () => services.syncEngine.getStatus());

  ipcMain.handle(IPC_CHANNELS.sync.triggerSync, () => services.syncEngine.triggerSync());

  ipcMain.handle(IPC_CHANNELS.sync.getConflicts, () => {
    const actor = requireActor();
    return services.localDb.getConflicts(actor.hospitalId);
  });

  ipcMain.handle(IPC_CHANNELS.sync.resolveConflict, (_event, rawPayload: unknown) => {
    const payload = z
      .object({ conflictId: UuidSchema, input: ResolveConflictRequestSchema })
      .parse(rawPayload);
    const actor = requireActor();
    services.localDb.resolveConflict(actor, payload.conflictId, payload.input);
    services.windowManager.sendSyncStatusToMain(services.syncEngine.refreshLocalCounts());
  });

  // --- 4. dualScreen.* ---
  ipcMain.handle(IPC_CHANNELS.dualScreen.getDisplays, () => services.windowManager.getDisplays());

  ipcMain.handle(
    IPC_CHANNELS.dualScreen.openWiredPatientWindow,
    (_event, rawDisplayId: unknown) => {
      const displayId = z.number().int().optional().parse(rawDisplayId);
      return services.windowManager.openWiredPatientWindow(displayId);
    },
  );

  ipcMain.handle(IPC_CHANNELS.dualScreen.closeWiredPatientWindow, () => {
    services.windowManager.closePatientWindow();
  });

  ipcMain.handle(IPC_CHANNELS.dualScreen.startLanFallback, (_event, rawVisitId: unknown) => {
    const visitId = UuidSchema.parse(rawVisitId);
    requireActor();
    return services.lanGateway.start(visitId);
  });

  ipcMain.handle(IPC_CHANNELS.dualScreen.stopLanFallback, () => services.lanGateway.stop());

  ipcMain.handle(IPC_CHANNELS.dualScreen.pushStep, (_event, rawPayload: unknown) => {
    const payload = DualScreenStepPayloadSchema.parse(rawPayload);
    services.windowManager.pushStepToPatientWindow(payload);
    services.lanGateway.pushStep(payload);
  });

  ipcMain.handle(IPC_CHANNELS.dualScreen.pauseAssessment, (_event, rawPayload: unknown) => {
    const payload = z
      .object({
        assessmentId: UuidSchema,
        paused: z.boolean(),
        calmMessage: z.string().max(120).optional(),
      })
      .parse(rawPayload);
    services.windowManager.pushPauseToPatientWindow(
      payload.assessmentId,
      payload.paused,
      payload.calmMessage,
    );
    services.lanGateway.pauseAssessment(payload.assessmentId, payload.paused, payload.calmMessage);
  });

  // 患者副屏窗口回传的作答/笔迹事件经 Main 中继给医护主窗口
  ipcMain.on('dualScreen:patientSubmitFromWindow', (_event, rawEvent: unknown) => {
    const parsed = IpcPatientEventSchema.safeParse(rawEvent);
    if (parsed.success) {
      services.windowManager.forwardPatientEventToMain(parsed.data);
    }
  });

  // --- 5. asr.* ---
  ipcMain.handle(IPC_CHANNELS.asr.getStatus, () => services.asrManager.getStatus());

  ipcMain.handle(IPC_CHANNELS.asr.startRecording, (_event, rawPayload: unknown) => {
    const payload = z
      .object({ assessmentId: UuidSchema, itemCode: z.string().min(1).max(64) })
      .parse(rawPayload);
    requireActor();
    return services.asrManager.startRecording(payload.assessmentId, payload.itemCode);
  });

  ipcMain.handle(IPC_CHANNELS.asr.stopAndTranscribe, () => {
    requireActor();
    return services.asrManager.stopAndTranscribe();
  });

  ipcMain.handle(IPC_CHANNELS.asr.cancel, () => {
    services.asrManager.cancel();
  });

  // --- 6. media.* ---
  ipcMain.handle(IPC_CHANNELS.media.saveEncryptedMedia, (_event, rawInput: unknown) => {
    const input = IpcSaveMediaSchema.parse(rawInput);
    const actor = requireActor();
    const stored = services.mediaStore.saveEncrypted({
      assessmentId: input.assessmentId,
      itemCode: input.itemCode,
      mediaType: input.mediaType,
      base64Content: input.base64Content,
      dek: actor.dek,
    });
    const record = services.localDb.saveMediaMetadata(actor, {
      id: stored.id,
      assessmentId: input.assessmentId,
      itemCode: input.itemCode,
      mediaType: input.mediaType,
      storageKey: stored.storageKey,
      fileSize: stored.fileSize,
      sha256: stored.sha256,
    });
    services.windowManager.sendSyncStatusToMain(services.syncEngine.refreshLocalCounts());
    return record;
  });

  ipcMain.handle(IPC_CHANNELS.media.readEncryptedMedia, (_event, rawMediaId: unknown) => {
    const mediaFileId = UuidSchema.parse(rawMediaId);
    const actor = requireActor();
    const record = services.localDb.getMediaMetadata(actor.hospitalId, mediaFileId);
    if (!record) {
      throw new Error('媒体附件不存在或无权查看');
    }
    return services.mediaStore.readDecrypted(record, actor.dek);
  });

  // --- 7. print.* ---
  ipcMain.handle(IPC_CHANNELS.print.printClinicalReport, async (_event, rawVisitId: unknown) => {
    const visitId = UuidSchema.parse(rawVisitId);
    const actor = requireActor();
    const snapshot = services.localDb.getVisitReportSnapshot(actor.hospitalId, visitId);
    const html = buildClinicalReportHtml({
      hospitalName: sessionState.hospitalName ?? DEFAULT_OFFLINE_HOSPITAL.name,
      clinicianName: sessionState.user?.displayName ?? '临床医师',
      ...snapshot,
    });
    const outPath = path.join(
      services.config.reportsDir,
      `${snapshot.patient.localMrn}-${snapshot.visit.visitCode}-clinical.pdf`,
    );
    services.localDb.appendAuditLog(actor, 'report.export', 'visit', visitId, { type: 'clinical' });
    return renderHtmlToPdfFile(html, outPath);
  });

  ipcMain.handle(IPC_CHANNELS.print.printFamilyMemo, async (_event, rawVisitId: unknown) => {
    const visitId = UuidSchema.parse(rawVisitId);
    const actor = requireActor();
    const snapshot = services.localDb.getVisitReportSnapshot(actor.hospitalId, visitId);
    const html = buildFamilyMemoHtml({
      hospitalName: sessionState.hospitalName ?? DEFAULT_OFFLINE_HOSPITAL.name,
      clinicianName: sessionState.user?.displayName ?? '临床医师',
      ...snapshot,
    });
    const outPath = path.join(
      services.config.reportsDir,
      `${snapshot.patient.localMrn}-${snapshot.visit.visitCode}-family-memo.pdf`,
    );
    services.localDb.appendAuditLog(actor, 'report.export', 'visit', visitId, {
      type: 'family_memo',
    });
    return renderHtmlToPdfFile(html, outPath);
  });

  ipcMain.handle(IPC_CHANNELS.print.copyEmrSummary, (_event, rawPlainText: unknown) => {
    const plainText = z.string().min(1).max(20000).parse(rawPlainText);
    return copyPlainTextToClipboard(plainText);
  });

  // --- Phase 1 扩展白名单 IPC（双通道家属配对、知情者回显对照、本机音频加密转写） ---
  ipcMain.handle('dualScreen:startFamilyPairing', async (_event, rawVisitId: unknown) => {
    const visitId = UuidSchema.parse(rawVisitId);
    requireActor();

    // 联网时优先走院内服务端正规 HTTPS 中转（免自签证书与跨 VLAN 困扰）
    if (sessionState.accessToken) {
      try {
        const res = await fetch(`${services.config.serverBaseUrl}/api/v1/dual-screen/sessions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionState.accessToken}`,
          },
          body: JSON.stringify({
            visitId,
            role: 'informant',
            allowedScaleCodes: ['cdr', 'faq', 'npi', 'structured_interview'],
          }),
          signal: AbortSignal.timeout(2500),
        });
        if (res.ok) {
          const rawJson = (await res.json()) as { data?: unknown } | unknown;
          const payload =
            typeof rawJson === 'object' && rawJson !== null && 'data' in rawJson
              ? (rawJson as { data: unknown }).data
              : rawJson;
          const session = CreateDualScreenSessionResponseSchema.parse(payload);
          const informantUrl = session.qrPath
            ? `${services.config.serverBaseUrl}${session.qrPath.startsWith('/') ? '' : '/'}${session.qrPath}`
            : `${services.config.serverBaseUrl}/informant?code=${session.pairCode}`;
          const qrDataUrl = await QRCode.toDataURL(informantUrl, {
            margin: 1,
            width: 240,
            color: { dark: '#1D1D1F', light: '#FFFFFF' },
          });
          return {
            channel: 'server' as const,
            url: services.config.serverBaseUrl,
            informantUrl,
            pairCode: session.pairCode,
            qrDataUrl,
          };
        }
      } catch {
        // 院内服务器不可达时自动降级至本机 Fastify 局域网兜底网关
      }
    }

    const lan = await services.lanGateway.start(visitId);
    return {
      channel: 'lan' as const,
      ...lan,
    };
  });

  ipcMain.handle('db:getVisitInformantAnswers', (_event, rawVisitId: unknown) => {
    const visitId = UuidSchema.parse(rawVisitId);
    const actor = requireActor();
    return services.localDb.getVisitInformantAnswers(actor.hospitalId, visitId);
  });

  ipcMain.handle('asr:transcribeWavAudio', async (_event, rawPayload: unknown) => {
    const payload = z
      .object({
        assessmentId: UuidSchema,
        itemCode: z.string().min(1).max(64),
        wavBase64: z.string().min(1),
        durationMs: z.number().int().min(0),
      })
      .parse(rawPayload);
    const actor = requireActor();

    const stored = services.mediaStore.saveEncrypted({
      assessmentId: payload.assessmentId,
      itemCode: payload.itemCode,
      mediaType: 'audio',
      base64Content: payload.wavBase64,
      dek: actor.dek,
    });
    services.localDb.saveMediaMetadata(actor, {
      id: stored.id,
      assessmentId: payload.assessmentId,
      itemCode: payload.itemCode,
      mediaType: 'audio',
      storageKey: stored.storageKey,
      fileSize: stored.fileSize,
      sha256: stored.sha256,
    });
    const result = await services.asrManager.transcribeWavBase64(
      payload.wavBase64,
      payload.durationMs,
    );
    services.windowManager.sendSyncStatusToMain(services.syncEngine.refreshLocalCounts());
    return { result, mediaFileId: stored.id };
  });

  ipcMain.handle('asr:runOfflineSample', (_event, rawScaleCode: unknown) => {
    const scaleCode = z.string().min(1).max(64).parse(rawScaleCode);
    requireActor();
    return services.asrManager.runOfflineSamplePreview(scaleCode);
  });

  return {
    getSessionState: toPublicSession,
    getActorContextOrNull: () => {
      if (!sessionState.authenticated || sessionState.locked || !sessionState.user) {
        return null;
      }
      if (!services.keySlots.isUnlocked()) return null;
      return {
        hospitalId: sessionState.user.hospitalId,
        actorId: sessionState.user.id,
        deviceId: services.config.deviceId,
        dek: services.keySlots.getActiveDek(),
      };
    },
    getSyncAuthContext: () =>
      sessionState.authenticated && !sessionState.locked && sessionState.user
        ? {
            hospitalId: sessionState.user.hospitalId,
            deviceId: services.config.deviceId,
            serverBaseUrl: services.config.serverBaseUrl,
            accessToken: sessionState.accessToken,
          }
        : null,
    lockSession,
  };
}
