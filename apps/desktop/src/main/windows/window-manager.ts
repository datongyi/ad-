import path from 'node:path';
import { BrowserWindow, screen, session, type WebPreferences } from 'electron';
import {
  IPC_CHANNELS,
  type DualScreenStepPayload,
  type IpcDisplayInfo,
  type IpcPatientEvent,
} from '@ad/shared-types';
import type { DesktopRuntimeConfig } from '../config.js';
import { sanitizePatientStepPayload } from '../dual-screen/lan-gateway.js';

const STRICT_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' http://127.0.0.1:* https://localhost:* http://localhost:* ws://127.0.0.1:* wss://*",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ');

/**
 * Windows 11/10 双窗口与安全沙箱管理器：
 * - 医护主窗口：融合 titleBarOverlay + Win11 Mica（Win10/低配自动降级纯色 #F5F5F7）；
 * - 外接副屏患者窗口：自动发现副屏全屏打开（单屏调试时以独立副窗打开），物理隔离仅加载 #/patient 受限路由；
 * - 全部窗口强制 contextIsolation=true、nodeIntegration=false、sandbox=true、webSecurity=true 及严格 CSP。
 */
export class DesktopWindowManager {
  private readonly config: DesktopRuntimeConfig;
  private readonly preloadPath: string;
  private readonly patientPreloadPath: string;
  private readonly rendererHtmlPath: string;
  private mainWindow: BrowserWindow | null = null;
  private patientWindow: BrowserWindow | null = null;
  private lastSanitizedPatientStep: DualScreenStepPayload | null = null;
  private cspInstalled = false;

  constructor(
    config: DesktopRuntimeConfig,
    preloadPath: string,
    patientPreloadPath: string,
    rendererHtmlPath: string,
  ) {
    this.config = config;
    this.preloadPath = preloadPath;
    this.patientPreloadPath = patientPreloadPath;
    this.rendererHtmlPath = rendererHtmlPath;
  }

  installStrictCsp(): void {
    if (this.cspInstalled) return;
    this.cspInstalled = true;
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      const headers = details.responseHeaders ?? {};
      callback({
        responseHeaders: {
          ...headers,
          'Content-Security-Policy': [STRICT_CSP],
          'X-Content-Type-Options': ['nosniff'],
        },
      });
    });
  }

  private buildSecureWebPreferences(preloadScript: string): WebPreferences {
    return {
      preload: preloadScript,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
    };
  }

  private lockDownNavigation(win: BrowserWindow): void {
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, targetUrl) => {
      const devUrl = process.env.ELECTRON_RENDERER_URL;
      const allowedPrefix = devUrl ? devUrl : 'file://';
      if (!targetUrl.startsWith(allowedPrefix)) {
        event.preventDefault();
      }
    });
  }

  private loadRendererRoute(win: BrowserWindow, hashRoute: string): void {
    const devUrl = process.env.ELECTRON_RENDERER_URL;
    if (devUrl) {
      void win.loadURL(`${devUrl}${hashRoute}`);
    } else {
      void win.loadFile(this.rendererHtmlPath, { hash: hashRoute.replace(/^#/, '') });
    }
  }

  createMainWindow(): BrowserWindow {
    this.installStrictCsp();
    const win = new BrowserWindow({
      width: 1420,
      height: 880,
      minWidth: 1120,
      minHeight: 720,
      show: false,
      title: '知衡 AD 认知评估系统',
      backgroundColor: '#F5F5F7',
      frame: false,
      titleBarStyle: 'hidden',
      titleBarOverlay: {
        color: '#F5F5F7',
        symbolColor: '#1D1D1F',
        height: 40,
      },
      ...(this.config.enableMica ? { backgroundMaterial: 'mica' as const } : {}),
      webPreferences: this.buildSecureWebPreferences(this.preloadPath),
    });

    this.lockDownNavigation(win);
    win.once('ready-to-show', () => {
      win.show();
    });
    win.on('closed', () => {
      this.mainWindow = null;
      this.closePatientWindow();
    });

    this.loadRendererRoute(win, '#/');
    this.mainWindow = win;
    return win;
  }

  getMainWindow(): BrowserWindow | null {
    return this.mainWindow;
  }

  getDisplays(): IpcDisplayInfo[] {
    const primary = screen.getPrimaryDisplay();
    return screen.getAllDisplays().map((d, idx) => ({
      id: d.id,
      label: d.label || (d.id === primary.id ? '主显示器（医护工作台）' : `外接副屏 ${idx}`),
      isPrimary: d.id === primary.id,
      bounds: {
        x: d.bounds.x,
        y: d.bounds.y,
        width: d.bounds.width,
        height: d.bounds.height,
      },
    }));
  }

  openWiredPatientWindow(displayId?: number): { opened: boolean } {
    if (this.patientWindow && !this.patientWindow.isDestroyed()) {
      this.patientWindow.focus();
      return { opened: true };
    }

    const displays = screen.getAllDisplays();
    const primary = screen.getPrimaryDisplay();
    const targetDisplay =
      displays.find((d) => d.id === displayId) ??
      displays.find((d) => d.id !== primary.id) ??
      primary;
    const isExternal = targetDisplay.id !== primary.id;

    const win = new BrowserWindow({
      x: isExternal ? targetDisplay.bounds.x : targetDisplay.bounds.x + 80,
      y: isExternal ? targetDisplay.bounds.y : targetDisplay.bounds.y + 60,
      width: isExternal ? targetDisplay.bounds.width : 1024,
      height: isExternal ? targetDisplay.bounds.height : 720,
      fullscreen: isExternal,
      frame: !isExternal,
      backgroundColor: '#FFFFFF',
      title: '患者作答屏（适老专注模式）',
      autoHideMenuBar: true,
      webPreferences: this.buildSecureWebPreferences(this.patientPreloadPath),
    });

    this.lockDownNavigation(win);
    win.on('closed', () => {
      this.patientWindow = null;
      this.lastSanitizedPatientStep = null;
    });

    // 首次打开患者副屏窗口后，待 React 挂载完成自动补发最新一帧净化刺激（避免首推竞态丢失）
    win.webContents.once('did-finish-load', () => {
      const replay = (): void => {
        if (!win.isDestroyed() && this.lastSanitizedPatientStep) {
          win.webContents.send('dualScreen:stepUpdate', this.lastSanitizedPatientStep);
        }
      };
      replay();
      setTimeout(replay, 250);
    });

    this.loadRendererRoute(win, '#/patient');
    this.patientWindow = win;
    return { opened: true };
  }

  closePatientWindow(): void {
    if (this.patientWindow && !this.patientWindow.isDestroyed()) {
      this.patientWindow.close();
    }
    this.patientWindow = null;
    this.lastSanitizedPatientStep = null;
  }

  pushStepToPatientWindow(payload: DualScreenStepPayload): void {
    const clean = sanitizePatientStepPayload(payload);
    this.lastSanitizedPatientStep = clean;
    if (!this.patientWindow || this.patientWindow.isDestroyed()) return;
    if (!this.patientWindow.webContents.isLoading()) {
      this.patientWindow.webContents.send('dualScreen:stepUpdate', clean);
    }
  }

  pushPauseToPatientWindow(assessmentId: string, paused: boolean, calmMessage?: string): void {
    if (!this.patientWindow || this.patientWindow.isDestroyed()) return;
    this.patientWindow.webContents.send('dualScreen:pauseUpdate', {
      assessmentId,
      paused,
      calmMessage: calmMessage ?? '请先休息一下，喝口水，准备好了我们再继续',
    });
  }

  forwardPatientEventToMain(event: IpcPatientEvent): void {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return;
    this.mainWindow.webContents.send(IPC_CHANNELS.dualScreen.patientEvent, event);
  }

  sendSyncStatusToMain(status: unknown): void {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return;
    this.mainWindow.webContents.send(IPC_CHANNELS.sync.statusChangedEvent, status);
  }

  /**
   * 仅向医护主窗口推送家属提交回执，物理不触达患者副屏窗口
   */
  sendInformantSubmittedToMain(payload: {
    visitId: string;
    scaleCode: string;
    submittedAt: string;
    answerCount: number;
  }): void {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return;
    this.mainWindow.webContents.send('dualScreen:informantSubmitted', payload);
  }
}

export function resolveDesktopBundlePaths(mainDirname: string): {
  preloadPath: string;
  patientPreloadPath: string;
  rendererHtmlPath: string;
} {
  return {
    preloadPath: path.join(mainDirname, '../preload/index.js'),
    patientPreloadPath: path.join(mainDirname, '../preload/patient.js'),
    rendererHtmlPath: path.join(mainDirname, '../renderer/index.html'),
  };
}
