/* eslint-disable security/detect-non-literal-fs-filename */
import fs from 'node:fs';
import path from 'node:path';
import { v7 as uuidv7 } from 'uuid';
import { decryptMediaBuffer, encryptMediaBuffer, sha256Hex } from '@ad/crypto';
import type { MediaFile, MediaType } from '@ad/shared-types';

export interface StoredEncryptedMediaResult {
  id: string;
  storageKey: string;
  fileSize: number;
  sha256: string;
}

/**
 * 本地离线多媒体 AES-256-GCM 加密存储管理器（复用 @ad/crypto 零膨胀 ADMF 二进制信封）：
 * 音频、纸笔拍照、Canvas 笔迹 JSON 均以独立随机 96-bit IV + 上下文 AAD 加密落盘，
 * 并强制校验路径边界防止目录穿越。
 */
export class EncryptedMediaStore {
  private readonly mediaDir: string;

  constructor(mediaDir: string) {
    this.mediaDir = path.resolve(mediaDir);
    fs.mkdirSync(this.mediaDir, { recursive: true });
  }

  private resolveSafePath(storageKey: string): string {
    if (!/^[a-zA-Z0-9._-]+$/.test(storageKey)) {
      throw new Error('媒体存储键包含非法字符，已拦截');
    }
    const resolved = path.resolve(this.mediaDir, storageKey);
    if (!resolved.startsWith(this.mediaDir + path.sep)) {
      throw new Error('检测到越权路径访问，已拦截');
    }
    return resolved;
  }

  saveEncrypted(params: {
    assessmentId: string;
    itemCode: string;
    mediaType: MediaType;
    base64Content: string;
    dek: Buffer;
  }): StoredEncryptedMediaResult {
    const plainBuf = Buffer.from(params.base64Content, 'base64');
    if (plainBuf.length === 0) {
      throw new Error('媒体内容为空，拒绝保存');
    }
    const id = uuidv7();
    const aad = `media:${params.assessmentId}:${params.itemCode}:${params.mediaType}`;
    const encrypted = encryptMediaBuffer(plainBuf, params.dek, 1, aad);
    const storageKey = `${id}.${params.mediaType}.admf`;
    const filePath = this.resolveSafePath(storageKey);
    fs.writeFileSync(filePath, encrypted.encryptedBuffer, { mode: 0o600 });

    return {
      id,
      storageKey,
      fileSize: plainBuf.length,
      sha256: encrypted.plaintextSha256,
    };
  }

  readDecrypted(record: MediaFile, dek: Buffer): { base64Content: string; mediaType: MediaType } {
    const filePath = this.resolveSafePath(record.storageKey);
    if (!fs.existsSync(filePath)) {
      throw new Error('本地加密媒体文件不存在');
    }
    const encryptedBuf = fs.readFileSync(filePath);
    const expectedAad = `media:${record.assessmentId}:${record.itemCode}:${record.mediaType}`;
    const plainBuf = decryptMediaBuffer(encryptedBuf, dek, expectedAad);
    if (sha256Hex(plainBuf) !== record.sha256) {
      throw new Error('本地加密媒体完整性校验失败（SHA-256 不匹配）');
    }
    return {
      base64Content: plainBuf.toString('base64'),
      mediaType: record.mediaType,
    };
  }
}
