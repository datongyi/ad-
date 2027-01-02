import { create } from 'zustand';
import type { IpcSessionState, IpcSyncStatus } from '@ad/shared-types';
import type { ActiveDelayedTimer } from '../../components';

export type DesktopNavId =
  'workbench' | 'patients' | 'assessment' | 'reports' | 'conflicts' | 'settings';

export interface ActiveDelayedTimerEntry extends ActiveDelayedTimer {
  dueAtMs: number;
}

export interface LanPairBannerInfo {
  url: string;
  pairCode: string;
  visitId: string;
}

export interface DesktopAppStoreState {
  session: IpcSessionState | null;
  syncStatus: IpcSyncStatus | null;
  activeNav: DesktopNavId;
  commandPaletteOpen: boolean;
  lowSpecFallback: boolean;

  // 当前施测会话状态
  activePatientId: string | null;
  activeVisitId: string | null;
  activeAssessmentId: string | null;
  activeScaleCode: string | null;
  activeItemCode: string | null;
  saveState: 'saved' | 'saving' | 'unsaved';
  lastSavedAt: string | null;
  isPaused: boolean;
  textInputFocused: boolean;

  // 双屏状态
  dualScreenActive: boolean;
  dualScreenMode: 'wired' | 'relay' | 'lan' | null;
  lanPairInfo: LanPairBannerInfo | null;

  // 跨表全局延时回忆提醒条（AVLT 5/20min、逻辑记忆 30min）
  delayedTimers: ActiveDelayedTimerEntry[];

  // Actions
  setSession: (session: IpcSessionState | null) => void;
  setSyncStatus: (status: IpcSyncStatus) => void;
  setActiveNav: (nav: DesktopNavId) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setLowSpecFallback: (enabled: boolean) => void;
  openAssessmentSession: (params: {
    patientId: string;
    visitId: string;
    assessmentId: string;
    scaleCode: string;
    lastItemCode?: string | null;
  }) => void;
  setActiveItemCode: (itemCode: string | null) => void;
  setSaveState: (state: 'saved' | 'saving' | 'unsaved', savedAt?: string | null) => void;
  setPaused: (paused: boolean) => void;
  setTextInputFocused: (focused: boolean) => void;
  setDualScreenState: (params: {
    active: boolean;
    mode: 'wired' | 'relay' | 'lan' | null;
    lanPairInfo?: LanPairBannerInfo | null;
  }) => void;
  scheduleDelayedTimer: (params: {
    timerId: string;
    scaleCode: string;
    targetItemCode: string;
    label: string;
    delaySeconds: number;
    advanceWarnSeconds?: number;
  }) => void;
  dismissDelayedTimer: (timerId: string) => void;
  tickDelayedTimers: (nowMs?: number) => void;
}

export const useAppStore = create<DesktopAppStoreState>((set) => ({
  session: null,
  syncStatus: null,
  activeNav: 'workbench',
  commandPaletteOpen: false,
  lowSpecFallback: false,

  activePatientId: null,
  activeVisitId: null,
  activeAssessmentId: null,
  activeScaleCode: null,
  activeItemCode: null,
  saveState: 'saved',
  lastSavedAt: null,
  isPaused: false,
  textInputFocused: false,

  dualScreenActive: false,
  dualScreenMode: null,
  lanPairInfo: null,

  delayedTimers: [],

  setSession: (session) => set({ session }),
  setSyncStatus: (syncStatus) => set({ syncStatus }),
  setActiveNav: (activeNav) => set({ activeNav }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setLowSpecFallback: (lowSpecFallback) => set({ lowSpecFallback }),

  openAssessmentSession: ({ patientId, visitId, assessmentId, scaleCode, lastItemCode }) =>
    set({
      activeNav: 'assessment',
      activePatientId: patientId,
      activeVisitId: visitId,
      activeAssessmentId: assessmentId,
      activeScaleCode: scaleCode,
      activeItemCode: lastItemCode ?? null,
      isPaused: false,
    }),

  setActiveItemCode: (activeItemCode) => set({ activeItemCode }),

  setSaveState: (saveState, lastSavedAt) =>
    set((prev) => ({
      saveState,
      lastSavedAt: lastSavedAt !== undefined ? lastSavedAt : prev.lastSavedAt,
    })),

  setPaused: (isPaused) => set({ isPaused }),
  setTextInputFocused: (textInputFocused) => set({ textInputFocused }),

  setDualScreenState: ({ active, mode, lanPairInfo }) =>
    set((prev) => ({
      dualScreenActive: active,
      dualScreenMode: mode,
      lanPairInfo: lanPairInfo !== undefined ? lanPairInfo : prev.lanPairInfo,
    })),

  scheduleDelayedTimer: ({
    timerId,
    scaleCode,
    targetItemCode,
    label,
    delaySeconds,
    advanceWarnSeconds = 60,
  }) =>
    set((prev) => {
      const nowMs = Date.now();
      const dueAtMs = nowMs + delaySeconds * 1000;
      const next: ActiveDelayedTimerEntry = {
        timerId,
        scaleCode,
        targetItemCode,
        label,
        remainingSeconds: delaySeconds,
        advanceWarnSeconds,
        dueAtMs,
      };
      const filtered = prev.delayedTimers.filter((t) => t.timerId !== timerId);
      return { delayedTimers: [...filtered, next] };
    }),

  dismissDelayedTimer: (timerId) =>
    set((prev) => ({
      delayedTimers: prev.delayedTimers.filter((t) => t.timerId !== timerId),
    })),

  tickDelayedTimers: (nowMs = Date.now()) =>
    set((prev) => {
      if (prev.delayedTimers.length === 0) return prev;
      return {
        delayedTimers: prev.delayedTimers.map((t) => ({
          ...t,
          remainingSeconds: Math.round((t.dueAtMs - nowMs) / 1000),
        })),
      };
    }),
}));
