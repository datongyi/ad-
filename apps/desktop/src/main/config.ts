/* eslint-disable security/detect-non-literal-fs-filename */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { v7 as uuidv7 } from 'uuid';

export interface DesktopRuntimeConfig {
  userDataDir: string;
  dbPath: string;
  keySlotsDir: string;
  mediaDir: string;
  reportsDir: string;
  asrBinDir: string;
  deviceId: string;
  serverBaseUrl: string;
  idleLockMs: number;
  offlineWindowDays: number;
  isWin11: boolean;
  enableMica: boolean;
}

/**
 * Windows 11 最低 Build 号为 22000（存量 Windows 10 自动降级为 #EFEFF4 实底防卡顿）
 */
export function isWindows11Host(): boolean {
  if (process.platform !== 'win32') return false;
  const parts = os.release().split('.');
  const major = Number(parts[0] ?? '0');
  const build = Number(parts[2] ?? '0');
  return major >= 10 && build >= 22000;
}

export function shouldEnableWindowsMica(): boolean {
  if (process.env.ZHIHENG_DISABLE_MICA === '1') return false;
  return isWindows11Host();
}

export function loadOrCreateDeviceId(userDataDir: string): string {
  fs.mkdirSync(userDataDir, { recursive: true });
  const deviceFile = path.join(userDataDir, 'device-id.txt');
  if (fs.existsSync(deviceFile)) {
    const existing = fs.readFileSync(deviceFile, 'utf8').trim();
    if (existing.length >= 8) return existing;
  }
  const created = `win-clinic-${uuidv7()}`;
  fs.writeFileSync(deviceFile, created, { encoding: 'utf8', mode: 0o600 });
  return created;
}

export function buildDesktopRuntimeConfig(
  userDataDir: string,
  resourcesPath?: string,
): DesktopRuntimeConfig {
  const dbDir = path.join(userDataDir, 'data');
  const keySlotsDir = path.join(userDataDir, 'key-slots');
  const mediaDir = path.join(userDataDir, 'encrypted-media');
  const reportsDir = path.join(userDataDir, 'reports');
  const asrBinDir = path.join(resourcesPath ?? userDataDir, 'asr-bin');

  for (const dir of [userDataDir, dbDir, keySlotsDir, mediaDir, reportsDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  return {
    userDataDir,
    dbPath: path.join(dbDir, 'zhiheng-local.db'),
    keySlotsDir,
    mediaDir,
    reportsDir,
    asrBinDir,
    deviceId: loadOrCreateDeviceId(userDataDir),
    serverBaseUrl: process.env.ZHIHENG_SERVER_URL ?? 'http://127.0.0.1:3100',
    idleLockMs: Number(process.env.ZHIHENG_IDLE_LOCK_MS ?? String(15 * 60 * 1000)),
    offlineWindowDays: 7,
    isWin11: isWindows11Host(),
    enableMica: shouldEnableWindowsMica(),
  };
}
