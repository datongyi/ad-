import { z } from 'zod';
import {
  CreatePatientRequestSchema,
  CreateVisitRequestSchema,
  DualScreenStepPayloadSchema,
  LoginRequestSchema,
  PatchAnswersRequestSchema,
  ResolveConflictRequestSchema,
  SearchAssessmentsQuerySchema,
} from './api-dto.js';
import {
  AssessmentSchema,
  AssessmentScoreSchema,
  MediaFileSchema,
  PatientPiiPlainSchema,
  PatientSchema,
  PublicUserSchema,
  SyncOutboxConflictSchema,
  UuidSchema,
  VisitSchema,
} from './entities.js';
import { MediaTypeSchema } from './enums.js';

/**
 * Electron Preload 7 组白名单 IPC 通道名常量
 */
export const IPC_CHANNELS = {
  auth: {
    login: 'auth:login',
    unlockOffline: 'auth:unlockOffline',
    lock: 'auth:lock',
    getSession: 'auth:getSession',
    logout: 'auth:logout',
    verifyPassword: 'auth:verifyPassword',
  },
  db: {
    getPatients: 'db:getPatients',
    createPatient: 'db:createPatient',
    getPatientPii: 'db:getPatientPii',
    getVisits: 'db:getVisits',
    createVisit: 'db:createVisit',
    getAssessment: 'db:getAssessment',
    saveAnswers: 'db:saveAnswers',
    submitAssessment: 'db:submitAssessment',
    getDashboardStats: 'db:getDashboardStats',
    searchAssessments: 'db:searchAssessments',
  },
  sync: {
    getStatus: 'sync:getStatus',
    triggerSync: 'sync:triggerSync',
    getConflicts: 'sync:getConflicts',
    resolveConflict: 'sync:resolveConflict',
    statusChangedEvent: 'sync:statusChanged',
  },
  dualScreen: {
    getDisplays: 'dualScreen:getDisplays',
    openWiredPatientWindow: 'dualScreen:openWiredPatientWindow',
    closeWiredPatientWindow: 'dualScreen:closeWiredPatientWindow',
    startLanFallback: 'dualScreen:startLanFallback',
    stopLanFallback: 'dualScreen:stopLanFallback',
    pushStep: 'dualScreen:pushStep',
    pauseAssessment: 'dualScreen:pauseAssessment',
    patientEvent: 'dualScreen:patientEvent',
  },
  asr: {
    getStatus: 'asr:getStatus',
    startRecording: 'asr:startRecording',
    stopAndTranscribe: 'asr:stopAndTranscribe',
    cancel: 'asr:cancel',
  },
  media: {
    saveEncryptedMedia: 'media:saveEncryptedMedia',
    readEncryptedMedia: 'media:readEncryptedMedia',
  },
  print: {
    printClinicalReport: 'print:printClinicalReport',
    printFamilyMemo: 'print:printFamilyMemo',
    copyEmrSummary: 'print:copyEmrSummary',
  },
} as const;

// IPC Payload Zod Schemas（Main 进程入口强制校验）
export const IpcOfflineUnlockSchema = z.object({
  username: z.string().min(3).max(64),
  password: z.string().min(8).max(128),
});
export type IpcOfflineUnlockInput = z.infer<typeof IpcOfflineUnlockSchema>;

export const IpcSaveAnswersSchema = z.object({
  assessmentId: UuidSchema,
  patch: PatchAnswersRequestSchema,
});
export type IpcSaveAnswersInput = z.infer<typeof IpcSaveAnswersSchema>;

export const IpcSaveMediaSchema = z.object({
  assessmentId: UuidSchema,
  itemCode: z.string().min(1).max(64),
  mediaType: MediaTypeSchema,
  base64Content: z.string().min(1),
});
export type IpcSaveMediaInput = z.infer<typeof IpcSaveMediaSchema>;

export const IpcDisplayInfoSchema = z.object({
  id: z.number(),
  label: z.string(),
  isPrimary: z.boolean(),
  bounds: z.object({
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
  }),
});
export type IpcDisplayInfo = z.infer<typeof IpcDisplayInfoSchema>;

export const IpcSyncStatusSchema = z.object({
  online: z.boolean(),
  syncing: z.boolean(),
  pendingOutboxCount: z.number().int().min(0),
  openConflictCount: z.number().int().min(0),
  lastSyncedAt: z.string().nullable(),
  lastError: z.string().nullable(),
});
export type IpcSyncStatus = z.infer<typeof IpcSyncStatusSchema>;

export const IpcAsrStatusSchema = z.object({
  available: z.boolean(),
  running: z.boolean(),
  modelName: z.string().nullable(),
  fallbackMessage: z.string().nullable(),
});
export type IpcAsrStatus = z.infer<typeof IpcAsrStatusSchema>;

export const IpcAsrResultSchema = z.object({
  text: z.string(),
  lowConfidenceTokens: z.array(z.string()),
  durationMs: z.number().int().min(0),
  requiresClinicianConfirm: z.literal(true),
});
export type IpcAsrResult = z.infer<typeof IpcAsrResultSchema>;

export const IpcSessionStateSchema = z.object({
  authenticated: z.boolean(),
  locked: z.boolean(),
  offlineMode: z.boolean(),
  user: PublicUserSchema.nullable(),
  hospitalName: z.string().nullable(),
  serverBaseUrl: z.string().nullable(),
});
export type IpcSessionState = z.infer<typeof IpcSessionStateSchema>;

export const IpcDashboardStatsSchema = z.object({
  todayQueueCount: z.number().int().min(0),
  inProgressCount: z.number().int().min(0),
  pendingReviewCount: z.number().int().min(0),
  pendingSyncCount: z.number().int().min(0),
});
export type IpcDashboardStats = z.infer<typeof IpcDashboardStatsSchema>;

export const IpcPatientEventSchema = z.object({
  assessmentId: UuidSchema,
  itemCode: z.string(),
  rawValue: z.unknown(),
  responseMs: z.number().int().min(0),
  strokeJson: z.string().optional(),
});
export type IpcPatientEvent = z.infer<typeof IpcPatientEventSchema>;

/**
 * 渲染进程唯一受控全局接口：window.electronAPI（7 组白名单）
 */
export interface ElectronAPI {
  auth: {
    login(input: z.infer<typeof LoginRequestSchema>): Promise<IpcSessionState>;
    unlockOffline(input: IpcOfflineUnlockInput): Promise<IpcSessionState>;
    lock(): Promise<void>;
    getSession(): Promise<IpcSessionState>;
    logout(): Promise<void>;
    verifyPassword(password: string): Promise<{ ok: boolean; reauthToken?: string }>;
  };
  db: {
    getPatients(keyword?: string): Promise<Array<z.infer<typeof PatientSchema>>>;
    createPatient(
      input: z.infer<typeof CreatePatientRequestSchema>,
    ): Promise<z.infer<typeof PatientSchema>>;
    getPatientPii(
      patientId: string,
      reauthToken: string,
    ): Promise<z.infer<typeof PatientPiiPlainSchema>>;
    getVisits(patientId: string): Promise<Array<z.infer<typeof VisitSchema>>>;
    createVisit(
      patientId: string,
      input: z.infer<typeof CreateVisitRequestSchema>,
    ): Promise<{
      visit: z.infer<typeof VisitSchema>;
      assessments: Array<z.infer<typeof AssessmentSchema>>;
    }>;
    getAssessment(assessmentId: string): Promise<{
      assessment: z.infer<typeof AssessmentSchema>;
      score: z.infer<typeof AssessmentScoreSchema> | null;
      answers: Record<string, unknown>;
    }>;
    saveAnswers(input: IpcSaveAnswersInput): Promise<{ savedAt: string; version: number }>;
    submitAssessment(assessmentId: string): Promise<{
      assessment: z.infer<typeof AssessmentSchema>;
      score: z.infer<typeof AssessmentScoreSchema>;
    }>;
    getDashboardStats(): Promise<IpcDashboardStats>;
    searchAssessments(
      query: z.infer<typeof SearchAssessmentsQuerySchema>,
    ): Promise<Array<z.infer<typeof AssessmentSchema>>>;
  };
  sync: {
    getStatus(): Promise<IpcSyncStatus>;
    triggerSync(): Promise<IpcSyncStatus>;
    getConflicts(): Promise<Array<z.infer<typeof SyncOutboxConflictSchema>>>;
    resolveConflict(
      conflictId: string,
      input: z.infer<typeof ResolveConflictRequestSchema>,
    ): Promise<void>;
    onStatusChanged(callback: (status: IpcSyncStatus) => void): () => void;
  };
  dualScreen: {
    getDisplays(): Promise<IpcDisplayInfo[]>;
    openWiredPatientWindow(displayId?: number): Promise<{ opened: boolean }>;
    closeWiredPatientWindow(): Promise<void>;
    startLanFallback(visitId: string): Promise<{ url: string; pairCode: string }>;
    stopLanFallback(): Promise<void>;
    pushStep(payload: z.infer<typeof DualScreenStepPayloadSchema>): Promise<void>;
    pauseAssessment(assessmentId: string, paused: boolean, calmMessage?: string): Promise<void>;
    onPatientEvent(callback: (event: IpcPatientEvent) => void): () => void;
  };
  asr: {
    getStatus(): Promise<IpcAsrStatus>;
    startRecording(assessmentId: string, itemCode: string): Promise<{ started: boolean }>;
    stopAndTranscribe(): Promise<IpcAsrResult>;
    cancel(): Promise<void>;
  };
  media: {
    saveEncryptedMedia(input: IpcSaveMediaInput): Promise<z.infer<typeof MediaFileSchema>>;
    readEncryptedMedia(mediaFileId: string): Promise<{ base64Content: string; mediaType: string }>;
  };
  print: {
    printClinicalReport(visitId: string): Promise<{ ok: boolean; pdfPath?: string }>;
    printFamilyMemo(visitId: string): Promise<{ ok: boolean; pdfPath?: string }>;
    copyEmrSummary(plainText: string): Promise<{ copied: boolean }>;
  };
}
