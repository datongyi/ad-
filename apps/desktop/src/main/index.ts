import { app, BrowserWindow, powerMonitor, safeStorage } from 'electron';
import log from 'electron-log/main';
import type { DpapiAdapter } from '@ad/crypto';
import { buildDesktopRuntimeConfig } from './config.js';
import { LocalKeySlotManager } from './security/key-slot.js';
import { LocalEncryptedDatabase } from './db/local-db.js';
import { EncryptedMediaStore } from './media/encrypted-media.js';
import { OfflineSyncEngine } from './sync/sync-engine.js';
import { OfflineLanDualScreenGateway } from './dual-screen/lan-gateway.js';
import { AsrSidecarManager } from './asr/sidecar-manager.js';
import { DesktopWindowManager, resolveDesktopBundlePaths } from './windows/window-manager.js';
import {
  createDefaultScaleEvaluator,
  registerDesktopIpcHandlers,
} from './ipc/register-handlers.js';

function createElectronDpapiAdapter(): DpapiAdapter | undefined {
  if (!safeStorage.isEncryptionAvailable()) {
    return undefined;
  }
  return {
    seal: (plaintext: Buffer) => safeStorage.encryptString(plaintext.toString('utf8')),
    unseal: (sealed: Buffer) => Buffer.from(safeStorage.decryptString(sealed), 'utf8'),
  };
}

let cleanupFn: (() => Promise<void>) | null = null;

async function bootstrapDesktopMain(): Promise<void> {
  log.initialize();
  log.info('知衡 AD 认知评估桌面客户端启动中');

  const config = buildDesktopRuntimeConfig(app.getPath('userData'), process.resourcesPath);
  const { preloadPath, patientPreloadPath, rendererHtmlPath } =
    resolveDesktopBundlePaths(__dirname);

  const keySlots = new LocalKeySlotManager(config.keySlotsDir, createElectronDpapiAdapter());
  const localDb = new LocalEncryptedDatabase(config.dbPath);
  const mediaStore = new EncryptedMediaStore(config.mediaDir);
  const asrManager = new AsrSidecarManager(config.asrBinDir);
  const windowManager = new DesktopWindowManager(
    config,
    preloadPath,
    patientPreloadPath,
    rendererHtmlPath,
  );

  let actorContextProvider: () => {
    hospitalId: string;
    actorId: string;
    deviceId: string;
    dek: Buffer;
  } | null = () => null;

  const lanGateway = new OfflineLanDualScreenGateway(
    (patientEvent) => {
      windowManager.forwardPatientEventToMain(patientEvent);
    },
    (informantEvent) => {
      const actor = actorContextProvider();
      if (actor && localDb.isOpen()) {
        try {
          localDb.saveInformantAnswersForVisit(actor, {
            visitId: informantEvent.visitId,
            scaleCode: informantEvent.scaleCode,
            answers: informantEvent.answers,
          });
        } catch (err) {
          log.warn('保存离线家属填报数据失败', err);
        }
      }
      windowManager.sendInformantSubmittedToMain({
        visitId: informantEvent.visitId,
        scaleCode: informantEvent.scaleCode,
        submittedAt: informantEvent.submittedAt,
        answerCount: informantEvent.answers.length,
      });
    },
  );

  let syncAuthProvider: () => {
    hospitalId: string;
    deviceId: string;
    serverBaseUrl: string;
    accessToken: string | null;
  } | null = () => null;

  const syncEngine = new OfflineSyncEngine(localDb, () => syncAuthProvider());
  syncEngine.onStatusChanged((status) => {
    windowManager.sendSyncStatusToMain(status);
  });

  const controller = registerDesktopIpcHandlers({
    config,
    keySlots,
    localDb,
    mediaStore,
    syncEngine,
    lanGateway,
    asrManager,
    windowManager,
    evaluateScaleFallback: createDefaultScaleEvaluator(),
  });
  actorContextProvider = controller.getActorContextOrNull;
  syncAuthProvider = controller.getSyncAuthContext;

  // 15 分钟系统空闲自动锁屏并清零内存 DB_DEK
  const idleCheckTimer = setInterval(() => {
    const idleSeconds = powerMonitor.getSystemIdleTime();
    if (idleSeconds * 1000 >= config.idleLockMs && keySlots.isUnlocked()) {
      log.info('检测到诊室终端空闲超 15 分钟，执行自动锁屏并清零内存密钥');
      controller.lockSession();
    }
  }, 30_000);

  cleanupFn = async () => {
    clearInterval(idleCheckTimer);
    asrManager.stopSidecar();
    await lanGateway.stop();
    controller.lockSession();
  };

  windowManager.createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      windowManager.createMainWindow();
    }
  });
}

if (typeof app !== 'undefined' && typeof app.whenReady === 'function') {
  app
    .whenReady()
    .then(() => bootstrapDesktopMain())
    .catch((err: unknown) => {
      log.error('桌面客户端启动异常', err);
    });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    if (cleanupFn) {
      void cleanupFn();
    }
  });
}

export { bootstrapDesktopMain };
