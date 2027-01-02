import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { DualScreenStepPayload, IpcPatientEvent } from '@ad/shared-types';

/**
 * 患者外接副屏专属预加载脚本（物理隔离）：
 * 仅暴露 window.patientBridge（接收无分值题目/休息提示、回传作答或笔迹），
 * 绝不暴露任何医护端 window.electronAPI、数据库、同步或系统接口。
 */
const patientBridge = {
  onStepUpdate: (callback: (payload: DualScreenStepPayload) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, payload: DualScreenStepPayload): void => {
      callback(payload);
    };
    ipcRenderer.on('dualScreen:stepUpdate', listener);
    return () => {
      ipcRenderer.removeListener('dualScreen:stepUpdate', listener);
    };
  },
  onPauseUpdate: (
    callback: (payload: { assessmentId: string; paused: boolean; calmMessage: string }) => void,
  ): (() => void) => {
    const listener = (
      _event: IpcRendererEvent,
      payload: { assessmentId: string; paused: boolean; calmMessage: string },
    ): void => {
      callback(payload);
    };
    ipcRenderer.on('dualScreen:pauseUpdate', listener);
    return () => {
      ipcRenderer.removeListener('dualScreen:pauseUpdate', listener);
    };
  },
  submitPatientEvent: (eventPayload: IpcPatientEvent): void => {
    ipcRenderer.send('dualScreen:patientSubmitFromWindow', eventPayload);
  },
};

contextBridge.exposeInMainWorld('patientBridge', patientBridge);
