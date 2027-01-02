import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type {
  ElectronAPI,
  IPC_CHANNELS as SharedIpcChannels,
  IpcAsrResult,
  IpcPatientEvent,
  IpcSyncStatus,
} from '@ad/shared-types';

/**
 * 严格与 @ad/shared-types IPC_CHANNELS 编译期强一致校验（satisfies），
 * 同时保证 sandbox: true 预加载产物仅依赖内置 electron 模块、零外部 require 报错。
 */
const CHANNELS = {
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
} as const satisfies typeof SharedIpcChannels;

/**
 * 渲染进程唯一受控白名单桥：
 * 严禁暴露 ipcRenderer、Node.js 模块或原始文件系统/SQL 接口。
 */
const electronAPI: ElectronAPI = {
  auth: {
    login: (input) => ipcRenderer.invoke(CHANNELS.auth.login, input),
    unlockOffline: (input) => ipcRenderer.invoke(CHANNELS.auth.unlockOffline, input),
    lock: () => ipcRenderer.invoke(CHANNELS.auth.lock),
    getSession: () => ipcRenderer.invoke(CHANNELS.auth.getSession),
    logout: () => ipcRenderer.invoke(CHANNELS.auth.logout),
    verifyPassword: (password) => ipcRenderer.invoke(CHANNELS.auth.verifyPassword, password),
  },
  db: {
    getPatients: (keyword) => ipcRenderer.invoke(CHANNELS.db.getPatients, keyword),
    createPatient: (input) => ipcRenderer.invoke(CHANNELS.db.createPatient, input),
    getPatientPii: (patientId, reauthToken) =>
      ipcRenderer.invoke(CHANNELS.db.getPatientPii, { patientId, reauthToken }),
    getVisits: (patientId) => ipcRenderer.invoke(CHANNELS.db.getVisits, patientId),
    createVisit: (patientId, input) =>
      ipcRenderer.invoke(CHANNELS.db.createVisit, { patientId, input }),
    getAssessment: (assessmentId) => ipcRenderer.invoke(CHANNELS.db.getAssessment, assessmentId),
    saveAnswers: (input) => ipcRenderer.invoke(CHANNELS.db.saveAnswers, input),
    submitAssessment: (assessmentId) =>
      ipcRenderer.invoke(CHANNELS.db.submitAssessment, assessmentId),
    getDashboardStats: () => ipcRenderer.invoke(CHANNELS.db.getDashboardStats),
    searchAssessments: (query) => ipcRenderer.invoke(CHANNELS.db.searchAssessments, query),
  },
  sync: {
    getStatus: () => ipcRenderer.invoke(CHANNELS.sync.getStatus),
    triggerSync: () => ipcRenderer.invoke(CHANNELS.sync.triggerSync),
    getConflicts: () => ipcRenderer.invoke(CHANNELS.sync.getConflicts),
    resolveConflict: (conflictId, input) =>
      ipcRenderer.invoke(CHANNELS.sync.resolveConflict, { conflictId, input }),
    onStatusChanged: (callback) => {
      const listener = (_event: IpcRendererEvent, status: IpcSyncStatus): void => {
        callback(status);
      };
      ipcRenderer.on(CHANNELS.sync.statusChangedEvent, listener);
      return () => {
        ipcRenderer.removeListener(CHANNELS.sync.statusChangedEvent, listener);
      };
    },
  },
  dualScreen: {
    getDisplays: () => ipcRenderer.invoke(CHANNELS.dualScreen.getDisplays),
    openWiredPatientWindow: (displayId) =>
      ipcRenderer.invoke(CHANNELS.dualScreen.openWiredPatientWindow, displayId),
    closeWiredPatientWindow: () => ipcRenderer.invoke(CHANNELS.dualScreen.closeWiredPatientWindow),
    startLanFallback: (visitId) =>
      ipcRenderer.invoke(CHANNELS.dualScreen.startLanFallback, visitId),
    stopLanFallback: () => ipcRenderer.invoke(CHANNELS.dualScreen.stopLanFallback),
    pushStep: (payload) => ipcRenderer.invoke(CHANNELS.dualScreen.pushStep, payload),
    pauseAssessment: (assessmentId, paused, calmMessage) =>
      ipcRenderer.invoke(CHANNELS.dualScreen.pauseAssessment, {
        assessmentId,
        paused,
        calmMessage,
      }),
    onPatientEvent: (callback) => {
      const listener = (_event: IpcRendererEvent, eventPayload: IpcPatientEvent): void => {
        callback(eventPayload);
      };
      ipcRenderer.on(CHANNELS.dualScreen.patientEvent, listener);
      return () => {
        ipcRenderer.removeListener(CHANNELS.dualScreen.patientEvent, listener);
      };
    },
  },
  asr: {
    getStatus: () => ipcRenderer.invoke(CHANNELS.asr.getStatus),
    startRecording: (assessmentId, itemCode) =>
      ipcRenderer.invoke(CHANNELS.asr.startRecording, { assessmentId, itemCode }),
    stopAndTranscribe: () => ipcRenderer.invoke(CHANNELS.asr.stopAndTranscribe),
    cancel: () => ipcRenderer.invoke(CHANNELS.asr.cancel),
  },
  media: {
    saveEncryptedMedia: (input) => ipcRenderer.invoke(CHANNELS.media.saveEncryptedMedia, input),
    readEncryptedMedia: (mediaFileId) =>
      ipcRenderer.invoke(CHANNELS.media.readEncryptedMedia, mediaFileId),
  },
  print: {
    printClinicalReport: (visitId) =>
      ipcRenderer.invoke(CHANNELS.print.printClinicalReport, visitId),
    printFamilyMemo: (visitId) => ipcRenderer.invoke(CHANNELS.print.printFamilyMemo, visitId),
    copyEmrSummary: (plainText) => ipcRenderer.invoke(CHANNELS.print.copyEmrSummary, plainText),
  },
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);

/**
 * Phase 1 桌面端扩展事件与增强接口（仅面向医护主窗口，与患者副屏物理隔离）：
 * - 双通道家属配对（含二维码 DataURL 与实时“家属已提交”回推）；
 * - 本机离线语音音频加密转写与离线样例验真；
 * - 读取当前访视已提交的家属知情者记录（供 CDR 左栏双路对照）。
 */
const desktopExt = {
  startFamilyPairing: (
    visitId: string,
  ): Promise<{
    channel: 'server' | 'lan';
    url: string;
    informantUrl: string;
    pairCode: string;
    qrDataUrl: string;
  }> => ipcRenderer.invoke('dualScreen:startFamilyPairing', visitId),
  getVisitInformantAnswers: (
    visitId: string,
  ): Promise<{
    submittedAt: string | null;
    byScale: Record<string, Record<string, unknown>>;
  }> => ipcRenderer.invoke('db:getVisitInformantAnswers', visitId),
  onInformantSubmitted: (
    callback: (event: {
      visitId: string;
      scaleCode: string;
      submittedAt: string;
      answerCount: number;
    }) => void,
  ): (() => void) => {
    const listener = (
      _event: IpcRendererEvent,
      payload: { visitId: string; scaleCode: string; submittedAt: string; answerCount: number },
    ): void => {
      callback(payload);
    };
    ipcRenderer.on('dualScreen:informantSubmitted', listener);
    return () => {
      ipcRenderer.removeListener('dualScreen:informantSubmitted', listener);
    };
  },
  transcribeWavAudio: (params: {
    assessmentId: string;
    itemCode: string;
    wavBase64: string;
    durationMs: number;
  }): Promise<{ result: IpcAsrResult; mediaFileId: string }> =>
    ipcRenderer.invoke('asr:transcribeWavAudio', params),
  runOfflineAsrSample: (scaleCode: string): Promise<IpcAsrResult> =>
    ipcRenderer.invoke('asr:runOfflineSample', scaleCode),
};

contextBridge.exposeInMainWorld('desktopExt', desktopExt);
