import type {
  DualScreenStepPayload,
  ElectronAPI,
  IpcAsrResult,
  IpcPatientEvent,
} from '@ad/shared-types';

export interface PatientWindowBridge {
  onStepUpdate(callback: (payload: DualScreenStepPayload) => void): () => void;
  onPauseUpdate(
    callback: (payload: { assessmentId: string; paused: boolean; calmMessage: string }) => void,
  ): () => void;
  submitPatientEvent(eventPayload: IpcPatientEvent): void;
}

export interface DesktopPhase1Extension {
  startFamilyPairing(visitId: string): Promise<{
    channel: 'server' | 'lan';
    url: string;
    informantUrl: string;
    pairCode: string;
    qrDataUrl: string;
  }>;
  getVisitInformantAnswers(visitId: string): Promise<{
    submittedAt: string | null;
    byScale: Record<string, Record<string, unknown>>;
  }>;
  onInformantSubmitted(
    callback: (event: {
      visitId: string;
      scaleCode: string;
      submittedAt: string;
      answerCount: number;
    }) => void,
  ): () => void;
  transcribeWavAudio(params: {
    assessmentId: string;
    itemCode: string;
    wavBase64: string;
    durationMs: number;
  }): Promise<{ result: IpcAsrResult; mediaFileId: string }>;
  runOfflineAsrSample(scaleCode: string): Promise<IpcAsrResult>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
    patientBridge?: PatientWindowBridge;
    desktopExt?: DesktopPhase1Extension;
  }
}

export {};
