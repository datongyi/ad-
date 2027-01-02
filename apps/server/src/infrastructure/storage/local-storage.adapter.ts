import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, normalize, resolve, sep } from 'node:path';
import type { StorageAdapter } from './storage.interface.js';

export class LocalStorageAdapter implements StorageAdapter {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = resolve(rootDir);
  }

  private resolveSafePath(storageKey: string): string {
    const cleaned = normalize(storageKey).replace(/^(\.\.(\/|\\|$))+/, '');
    const fullPath = resolve(this.rootDir, cleaned);
    if (fullPath !== this.rootDir && !fullPath.startsWith(this.rootDir + sep)) {
      throw new Error('非法的存储路径：检测到路径穿越');
    }
    return fullPath;
  }

  async putObject(storageKey: string, data: Buffer): Promise<void> {
    const filePath = this.resolveSafePath(storageKey);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- 已由 resolveSafePath 校验沙箱根边界
    await mkdir(dirname(filePath), { recursive: true });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- 已由 resolveSafePath 校验沙箱根边界
    await writeFile(filePath, data);
  }

  async getObject(storageKey: string): Promise<Buffer | null> {
    const filePath = this.resolveSafePath(storageKey);
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- 已由 resolveSafePath 校验沙箱根边界
      return await readFile(filePath);
    } catch {
      return null;
    }
  }

  async deleteObject(storageKey: string): Promise<void> {
    const filePath = this.resolveSafePath(storageKey);
    await rm(filePath, { force: true });
  }

  async healthCheck(): Promise<boolean> {
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- 受控根目录初始化检查
      await mkdir(this.rootDir, { recursive: true });
      return true;
    } catch {
      return false;
    }
  }
}
