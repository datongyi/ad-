import {
  deriveEduLevel,
  type Assessment,
  type AssessmentScore,
  type ClinicalBundleCode,
  type ElectronAPI,
  type IpcAsrResult,
  type IpcDashboardStats,
  type IpcDisplayInfo,
  type IpcPatientEvent,
  type IpcSessionState,
  type IpcSyncStatus,
  type Patient,
  type SyncOutboxConflict,
  type Visit,
} from '@ad/shared-types';
import { v7 as uuidv7 } from 'uuid';
import type { DesktopPhase1Extension } from '../../preload/env';

/**
 * 渲染进程统一访问 Electron Preload 白名单 API 的适配层：
 * - 在 Electron 桌面环境中 100% 走 window.electronAPI（contextBridge）；
 * - 仅在非 Electron 的纯浏览器测试/预览环境下提供隔离内存适配，确保组件可独立渲染测试。
 */
export function isElectronRuntime(): boolean {
  return typeof window !== 'undefined' && typeof window.electronAPI !== 'undefined';
}

function createBrowserPreviewFallback(): ElectronAPI {
  const hospitalId = '0195a000-0000-7000-8000-000000000001';
  const clinicianId = '0195a000-0000-7000-8000-000000000002';
  const now = new Date().toISOString();

  let session: IpcSessionState = {
    authenticated: true,
    locked: false,
    offlineMode: true,
    user: {
      id: clinicianId,
      hospitalId,
      username: 'dr.li',
      displayName: '李医生（预览）',
      roleCode: 'reviewer',
      failedAttempts: 0,
      lockedUntil: null,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    hospitalName: '第一医院神经内科记忆门诊',
    serverBaseUrl: 'http://127.0.0.1:3100',
  };

  const patients: Patient[] = [];
  const visits: Visit[] = [];
  const assessments: Assessment[] = [];
  const scores = new Map<string, AssessmentScore>();
  const answerMap = new Map<string, Record<string, unknown>>();
  const conflicts: SyncOutboxConflict[] = [];
  const statusListeners = new Set<(s: IpcSyncStatus) => void>();
  const patientListeners = new Set<(e: IpcPatientEvent) => void>();

  const getSyncStatusObj = (): IpcSyncStatus => ({
    online: false,
    syncing: false,
    pendingOutboxCount: assessments.length,
    openConflictCount: conflicts.filter((c) => c.status === 'conflict').length,
    lastSyncedAt: null,
    lastError: null,
  });

  return {
    auth: {
      login: async (input) => {
        session = {
          ...session,
          authenticated: true,
          locked: false,
          user: session.user ? { ...session.user, username: input.username } : null,
        };
        return session;
      },
      unlockOffline: async () => {
        session = { ...session, authenticated: true, locked: false };
        return session;
      },
      lock: async () => {
        session = { ...session, locked: true };
      },
      getSession: async () => session,
      logout: async () => {
        session = { ...session, authenticated: false, locked: true, user: null };
      },
      verifyPassword: async (password) => ({
        ok: password.length >= 8,
        reauthToken: password.length >= 8 ? 'preview-reauth-token' : undefined,
      }),
    },
    db: {
      getPatients: async (keyword) =>
        keyword ? patients.filter((p) => p.localMrn.includes(keyword)) : [...patients],
      createPatient: async (input) => {
        const ts = new Date().toISOString();
        const created: Patient = {
          id: input.id ?? uuidv7(),
          hospitalId,
          localMrn: input.localMrn,
          researchCode: `preview_${input.localMrn}_${uuidv7().slice(0, 8)}`,
          gender: input.gender,
          birthYear: Number(input.pii.birthDate.slice(0, 4)),
          eduYears: input.eduYears,
          eduLevel: input.eduLevel ?? deriveEduLevel(input.eduYears),
          defaultInformantRelation: input.defaultInformantRelation ?? null,
          consentResearch: input.consentResearch ?? true,
          consentWithdrawnAt: null,
          version: 1,
          createdAt: ts,
          updatedAt: ts,
        };
        patients.unshift(created);
        return created;
      },
      getPatientPii: async () => ({
        fullName: '示例受试者',
        birthDate: '1954-05-12',
      }),
      getVisits: async (patientId) => visits.filter((v) => v.patientId === patientId),
      createVisit: async (patientId, input) => {
        const ts = new Date().toISOString();
        const patient = patients.find((p) => p.id === patientId);
        const visitId = input.id ?? uuidv7();
        const visit: Visit = {
          id: visitId,
          hospitalId,
          patientId,
          visitNo: visits.filter((v) => v.patientId === patientId).length + 1,
          visitCode: 'bl',
          visitDate: input.visitDate,
          ageAtVisit: patient
            ? Math.max(0, Number(input.visitDate.slice(0, 4)) - patient.birthYear)
            : 72,
          bundleCode: (input.bundleCode ?? 'screening_basic') as ClinicalBundleCode,
          informantRelation: input.informantRelation ?? patient?.defaultInformantRelation ?? null,
          status: 'in_progress',
          version: 1,
          createdAt: ts,
          updatedAt: ts,
        };
        visits.unshift(visit);
        const scaleCodes =
          input.scaleCodes && input.scaleCodes.length > 0
            ? input.scaleCodes
            : ['baseline_profile', 'scd_q9', 'mmse', 'mocab', 'gds15', 'faq'];
        const createdAssessments: Assessment[] = scaleCodes.map((scaleCode) => {
          const id = uuidv7();
          const a: Assessment = {
            id,
            hospitalId,
            visitId,
            patientId,
            scaleVersionId: uuidv7(),
            scaleCode,
            raterId: clinicianId,
            secondRaterId: null,
            reviewerId: null,
            deliveryMode: 'clinician_direct',
            status: 'draft',
            lastItemCode: null,
            pausedAt: null,
            elapsedMs: 0,
            signedHash: null,
            signedSignature: null,
            signedAt: null,
            version: 1,
            createdAt: ts,
            updatedAt: ts,
          };
          assessments.push(a);
          return a;
        });
        return { visit, assessments: createdAssessments };
      },
      getAssessment: async (assessmentId) => {
        const found = assessments.find((a) => a.id === assessmentId);
        if (!found) throw new Error('评估不存在');
        return {
          assessment: found,
          score: scores.get(assessmentId) ?? null,
          answers: answerMap.get(assessmentId) ?? {},
        };
      },
      saveAnswers: async (input) => {
        const found = assessments.find((a) => a.id === input.assessmentId);
        if (!found) throw new Error('评估不存在');
        const current = answerMap.get(input.assessmentId) ?? {};
        for (const a of input.patch.answers) {
          current[a.itemCode] = a;
        }
        answerMap.set(input.assessmentId, current);
        found.status = 'in_progress';
        found.lastItemCode = input.patch.lastItemCode ?? found.lastItemCode;
        found.version += 1;
        found.updatedAt = new Date().toISOString();
        return { savedAt: found.updatedAt, version: found.version };
      },
      submitAssessment: async (assessmentId) => {
        const found = assessments.find((a) => a.id === assessmentId);
        if (!found) throw new Error('评估不存在');
        found.status = 'submitted';
        const score: AssessmentScore = {
          id: uuidv7(),
          hospitalId,
          assessmentId,
          scaleCode: found.scaleCode,
          totalScore: '0',
          exactFraction: null,
          subscoresJson: {},
          cutoffFlag: null,
          needsReview: false,
          engineVersion: '2.0.0',
          computedAt: new Date().toISOString(),
        };
        scores.set(assessmentId, score);
        return { assessment: found, score };
      },
      getDashboardStats: async (): Promise<IpcDashboardStats> => ({
        todayQueueCount: visits.length,
        inProgressCount: assessments.filter(
          (a) => a.status === 'in_progress' || a.status === 'draft',
        ).length,
        pendingReviewCount: assessments.filter((a) => a.status === 'submitted').length,
        pendingSyncCount: assessments.length,
      }),
      searchAssessments: async () => [...assessments],
    },
    sync: {
      getStatus: async () => getSyncStatusObj(),
      triggerSync: async () => getSyncStatusObj(),
      getConflicts: async () => [...conflicts],
      resolveConflict: async (conflictId) => {
        const target = conflicts.find((c) => c.id === conflictId);
        if (target) target.status = 'resolved';
      },
      onStatusChanged: (cb) => {
        statusListeners.add(cb);
        return () => statusListeners.delete(cb);
      },
    },
    dualScreen: {
      getDisplays: async (): Promise<IpcDisplayInfo[]> => [
        {
          id: 1,
          label: '主显示器（预览）',
          isPrimary: true,
          bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        },
      ],
      openWiredPatientWindow: async () => ({ opened: true }),
      closeWiredPatientWindow: async () => {},
      startLanFallback: async () => ({ url: 'http://127.0.0.1:41900', pairCode: '628491' }),
      stopLanFallback: async () => {},
      pushStep: async () => {},
      pauseAssessment: async () => {},
      onPatientEvent: (cb) => {
        patientListeners.add(cb);
        return () => patientListeners.delete(cb);
      },
    },
    asr: {
      getStatus: async () => ({
        available: false,
        running: false,
        modelName: null,
        fallbackMessage: '浏览器预览模式：可随时通过鼠标与小键盘流畅录入',
      }),
      startRecording: async () => ({ started: false }),
      stopAndTranscribe: async () => ({
        text: '',
        lowConfidenceTokens: [],
        durationMs: 0,
        requiresClinicianConfirm: true,
      }),
      cancel: async () => {},
    },
    media: {
      saveEncryptedMedia: async (input) => ({
        id: uuidv7(),
        hospitalId,
        assessmentId: input.assessmentId,
        itemCode: input.itemCode,
        mediaType: input.mediaType,
        storageKey: `${uuidv7()}.${input.mediaType}.admf`,
        fileSize: input.base64Content.length,
        sha256: '0'.repeat(64),
        uploadStatus: 'local_encrypted',
        createdAt: new Date().toISOString(),
      }),
      readEncryptedMedia: async () => ({ base64Content: '', mediaType: 'stroke_json' }),
    },
    print: {
      printClinicalReport: async () => ({ ok: true }),
      printFamilyMemo: async () => ({ ok: true }),
      copyEmrSummary: async (plainText) => {
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
          await navigator.clipboard.writeText(plainText);
        }
        return { copied: true };
      },
    },
  };
}

let cachedFallback: ElectronAPI | null = null;

export function getElectronClient(): ElectronAPI {
  if (typeof window !== 'undefined' && window.electronAPI) {
    return window.electronAPI;
  }
  if (!cachedFallback) {
    cachedFallback = createBrowserPreviewFallback();
  }
  return cachedFallback;
}

let cachedExtFallback: DesktopPhase1Extension | null = null;

export function getDesktopExt(): DesktopPhase1Extension {
  if (typeof window !== 'undefined' && window.desktopExt) {
    return window.desktopExt;
  }
  if (!cachedExtFallback) {
    cachedExtFallback = {
      startFamilyPairing: async () => ({
        channel: 'lan',
        url: 'http://127.0.0.1:41900',
        informantUrl: 'http://127.0.0.1:41900/informant?code=628491',
        pairCode: '628491',
        qrDataUrl: '',
      }),
      getVisitInformantAnswers: async () => ({
        submittedAt: null,
        byScale: {},
      }),
      onInformantSubmitted: () => () => {},
      transcribeWavAudio: async (
        params,
      ): Promise<{ result: IpcAsrResult; mediaFileId: string }> => ({
        result: {
          text: '',
          lowConfidenceTokens: [],
          durationMs: params.durationMs,
          requiresClinicianConfirm: true,
        },
        mediaFileId: uuidv7(),
      }),
      runOfflineAsrSample: async (): Promise<IpcAsrResult> => ({
        text: '猫、狗、老虎、大象、猴子、长颈鹿',
        lowConfidenceTokens: ['长颈鹿'],
        durationMs: 3200,
        requiresClinicianConfirm: true,
      }),
    };
  }
  return cachedExtFallback;
}
