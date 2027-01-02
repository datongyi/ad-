/* eslint-disable security/detect-non-literal-fs-filename */
import fs from 'node:fs';
import path from 'node:path';
import {
  LocalDekSession,
  createLocalUserKeySlot,
  dekToSqlCipherHexKey,
  generateSqlCipherDek,
  unlockLocalUserKeySlot,
  zeroizeBuffer,
  type DpapiAdapter,
} from '@ad/crypto';
import { LocalUserKeySlotSchema, type LocalUserKeySlot } from '@ad/shared-types';

interface PersistedSlotFile {
  dpapiBound: boolean;
  sealedBlobBase64?: string;
  slot?: LocalUserKeySlot;
}

function sanitizeSlotFilename(username: string): string {
  const safe = username.toLowerCase().replace(/[^a-z0-9._-]/g, '_');
  return `slot-${safe}.json`;
}

/**
 * 公用诊室机 SQLCipher 4 逐人双层密钥槽管理器（复用 @ad/crypto 标准实现）：
 * 1) 医护个人登录口令 -> Argon2id/scrypt KEK -> AES-256-GCM 封装随机 256-bit DB_DEK；
 * 2) 外层叠加 Windows DPAPI（Electron safeStorage）绑定本机防拷盘；
 * 3) 锁屏/注销时立即清零内存 DB_DEK，无个人登录口令绝不可解库。
 */
export class LocalKeySlotManager {
  private readonly keySlotsDir: string;
  private readonly dpapi?: DpapiAdapter;
  private session: LocalDekSession | null = null;
  private activeDekCopy: Buffer | null = null;
  private lastUnlockedUsername: string | null = null;

  constructor(keySlotsDir: string, dpapi?: DpapiAdapter) {
    this.keySlotsDir = keySlotsDir;
    this.dpapi = dpapi;
    fs.mkdirSync(this.keySlotsDir, { recursive: true });
  }

  isUnlocked(): boolean {
    return this.session !== null && this.session.isUnlocked() && this.activeDekCopy !== null;
  }

  getActiveDek(): Buffer {
    if (!this.activeDekCopy || !this.session?.isUnlocked()) {
      throw new Error('本地加密数据库已锁定，请输入个人登录口令解锁');
    }
    return this.activeDekCopy;
  }

  getActiveDekHex(): string {
    if (!this.session) {
      throw new Error('本地加密数据库已锁定，请输入个人登录口令解锁');
    }
    return this.session.getSqlCipherHexKey();
  }

  getLastUnlockedUsername(): string | null {
    return this.lastUnlockedUsername;
  }

  lockAndZeroMemory(): void {
    if (this.session) {
      this.session.lock();
      this.session = null;
    }
    if (this.activeDekCopy) {
      zeroizeBuffer(this.activeDekCopy);
      this.activeDekCopy = null;
    }
  }

  hasSlotForUser(username: string): boolean {
    return fs.existsSync(path.join(this.keySlotsDir, sanitizeSlotFilename(username)));
  }

  async provisionUserSlot(params: {
    userId: string;
    hospitalId: string;
    username: string;
    password: string;
    offlineWindowDays: number;
    existingDek?: Buffer;
  }): Promise<{ slot: LocalUserKeySlot; dekHex: string }> {
    const dek = params.existingDek
      ? Buffer.from(params.existingDek)
      : this.activeDekCopy
        ? Buffer.from(this.activeDekCopy)
        : generateSqlCipherDek();

    const created = await createLocalUserKeySlot({
      userId: params.userId,
      hospitalId: params.hospitalId,
      username: params.username,
      password: params.password,
      dbDek: dek,
      kdf: 'argon2id',
      offlineTtlDays: params.offlineWindowDays,
      dpapi: this.dpapi,
    });

    const persisted: PersistedSlotFile = created.sealedBlobBase64
      ? { dpapiBound: true, sealedBlobBase64: created.sealedBlobBase64 }
      : { dpapiBound: false, slot: created.slot };

    const slotPath = path.join(this.keySlotsDir, sanitizeSlotFilename(params.username));
    fs.writeFileSync(slotPath, JSON.stringify(persisted, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });

    this.lockAndZeroMemory();
    this.session = new LocalDekSession(dek);
    this.activeDekCopy = Buffer.from(dek);
    this.lastUnlockedUsername = params.username;
    const dekHex = dekToSqlCipherHexKey(dek);
    zeroizeBuffer(dek);
    return { slot: created.slot, dekHex };
  }

  async unlockWithPassword(
    username: string,
    password: string,
  ): Promise<{
    slot: LocalUserKeySlot;
    dekHex: string;
  }> {
    const slotPath = path.join(this.keySlotsDir, sanitizeSlotFilename(username));
    if (!fs.existsSync(slotPath)) {
      throw new Error('本机未找到该账号的离线密钥槽，请先在联网状态或初始化时登录一次');
    }

    const persisted = JSON.parse(fs.readFileSync(slotPath, 'utf8')) as PersistedSlotFile;
    const dek = await unlockLocalUserKeySlot({
      slot: persisted.slot,
      sealedBlobBase64: persisted.sealedBlobBase64,
      password,
      dpapi: this.dpapi,
    });

    let resolvedSlot: LocalUserKeySlot;
    if (persisted.dpapiBound && persisted.sealedBlobBase64 && this.dpapi) {
      const unsealed = this.dpapi.unseal(Buffer.from(persisted.sealedBlobBase64, 'base64'));
      resolvedSlot = LocalUserKeySlotSchema.parse(JSON.parse(unsealed.toString('utf8')));
    } else if (persisted.slot) {
      resolvedSlot = LocalUserKeySlotSchema.parse(persisted.slot);
    } else {
      zeroizeBuffer(dek);
      throw new Error('本地密钥槽格式异常');
    }

    this.lockAndZeroMemory();
    this.session = new LocalDekSession(dek);
    this.activeDekCopy = Buffer.from(dek);
    this.lastUnlockedUsername = username;
    const dekHex = dekToSqlCipherHexKey(dek);
    zeroizeBuffer(dek);
    return { slot: resolvedSlot, dekHex };
  }

  async verifyCurrentUserPassword(username: string, password: string): Promise<boolean> {
    const slotPath = path.join(this.keySlotsDir, sanitizeSlotFilename(username));
    if (!fs.existsSync(slotPath)) return false;
    try {
      const persisted = JSON.parse(fs.readFileSync(slotPath, 'utf8')) as PersistedSlotFile;
      const dek = await unlockLocalUserKeySlot({
        slot: persisted.slot,
        sealedBlobBase64: persisted.sealedBlobBase64,
        password,
        dpapi: this.dpapi,
        ignoreExpiry: true,
      });
      zeroizeBuffer(dek);
      return true;
    } catch {
      return false;
    }
  }
}
