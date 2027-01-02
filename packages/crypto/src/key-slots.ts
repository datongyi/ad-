import crypto from 'node:crypto';
import argon2 from 'argon2';
import { LocalUserKeySlotSchema, type LocalUserKeySlot } from '@ad/shared-types';
import { CryptoError } from './errors.js';
import { decryptAesGcm, encryptAesGcm } from './field-cipher.js';
import { AES_256_KEY_BYTES, generateRandomKey256, zeroizeBuffer } from './utils.js';

/**
 * Windows DPAPI 适配接口（在 Electron 主进程中直接桥接 safeStorage.encryptString / decryptString）
 */
export interface DpapiAdapter {
  seal(plaintext: Buffer): Buffer;
  unseal(sealed: Buffer): Buffer;
}

export type KeySlotKdf = 'argon2id' | 'scrypt';

export interface KeySlotKdfOptions {
  memoryKiB?: number;
  iterations?: number;
  parallelism?: number;
  costN?: number;
  blockSizeR?: number;
}

export interface CreateLocalUserKeySlotParams {
  userId: string;
  hospitalId: string;
  username: string;
  password: string;
  dbDek: Buffer | Uint8Array;
  kdf?: KeySlotKdf;
  kdfOptions?: KeySlotKdfOptions;
  /** 授权离线窗口天数，默认 7 天 */
  offlineTtlDays?: number;
  now?: Date;
  dpapi?: DpapiAdapter;
}

export interface CreatedLocalKeySlot {
  slot: LocalUserKeySlot;
  /** 启用 DPAPI 时返回经 Windows DPAPI 封装的 Base64 落盘密文 */
  sealedBlobBase64?: string;
}

export interface UnlockLocalUserKeySlotParams {
  slot?: LocalUserKeySlot;
  sealedBlobBase64?: string;
  password: string;
  now?: Date;
  dpapi?: DpapiAdapter;
  /** 仅在明确允许过期后重签/迁移时开启，正常离线登录严禁跳过有效期 */
  ignoreExpiry?: boolean;
}

const DEFAULT_OFFLINE_TTL_DAYS = 7;
const KEY_SLOT_SALT_BYTES = 16;

const DEFAULT_ARGON2_SLOT_PARAMS = {
  memoryKiB: 65536,
  iterations: 3,
  parallelism: 1,
} as const;

const DEFAULT_SCRYPT_SLOT_PARAMS = {
  costN: 32768,
  blockSizeR: 8,
  parallelism: 1,
} as const;

function buildKeySlotAad(hospitalId: string, userId: string, username: string): string {
  return `local_key_slot:v1:${hospitalId}:${userId}:${username}`;
}

async function deriveKek(
  password: string,
  salt: Buffer,
  kdf: KeySlotKdf,
  params: LocalUserKeySlot['kdfParams'],
): Promise<Buffer> {
  if (!password) {
    throw new CryptoError('INVALID_PASSWORD', '个人登录口令不能为空，无口令禁止解锁本地数据库');
  }

  if (kdf === 'argon2id') {
    const memoryCost = params.memoryKiB ?? DEFAULT_ARGON2_SLOT_PARAMS.memoryKiB;
    const timeCost = params.iterations ?? DEFAULT_ARGON2_SLOT_PARAMS.iterations;
    const parallelism = params.parallelism ?? DEFAULT_ARGON2_SLOT_PARAMS.parallelism;
    return argon2.hash(password, {
      type: argon2.argon2id,
      raw: true,
      salt,
      hashLength: AES_256_KEY_BYTES,
      memoryCost,
      timeCost,
      parallelism,
    });
  }

  const costN = params.costN ?? DEFAULT_SCRYPT_SLOT_PARAMS.costN;
  const blockSizeR = params.blockSizeR ?? DEFAULT_SCRYPT_SLOT_PARAMS.blockSizeR;
  const parallelism = params.parallelism ?? DEFAULT_SCRYPT_SLOT_PARAMS.parallelism;
  const maxmem = Math.max(64 * 1024 * 1024, 256 * costN * blockSizeR);

  return new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      AES_256_KEY_BYTES,
      { N: costN, r: blockSizeR, p: parallelism, maxmem },
      (err, derivedKey) => {
        if (err) {
          reject(new CryptoError('INVALID_KEY', 'scrypt 派生个人 KEK 失败', err));
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

/**
 * 生成 256-bit 随机本地 SQLCipher 4 数据库主密钥（DB_DEK）
 */
export function generateSqlCipherDek(): Buffer {
  return generateRandomKey256();
}

/**
 * 将 32 字节 DB_DEK 格式化为 SQLCipher 4 原始十六进制密钥字符串
 */
export function dekToSqlCipherHexKey(dek: Buffer | Uint8Array): string {
  if (dek.byteLength !== AES_256_KEY_BYTES) {
    throw new CryptoError('INVALID_KEY', 'SQLCipher DB_DEK 长度必须为 32 字节');
  }
  return Buffer.from(dek).toString('hex');
}

/**
 * 为诊室单名医护创建双层个人密钥槽：
 * 1) 个人登录口令 -> Argon2id/scrypt KEK -> AES-256-GCM 封装 DB_DEK（防公用 Windows 账号裸解）
 * 2) 若提供 Windows DPAPI 适配器，外层再经 DPAPI 封装绑定本机（防拷盘离线破解）
 */
export async function createLocalUserKeySlot(
  params: CreateLocalUserKeySlotParams,
): Promise<CreatedLocalKeySlot> {
  if (params.dbDek.byteLength !== AES_256_KEY_BYTES) {
    throw new CryptoError('INVALID_KEY', 'DB_DEK 必须为 32 字节随机密钥');
  }
  if (!params.password) {
    throw new CryptoError('INVALID_PASSWORD', '创建个人密钥槽必须提供医护个人登录口令');
  }

  const kdf: KeySlotKdf = params.kdf ?? 'argon2id';
  const salt = crypto.randomBytes(KEY_SLOT_SALT_BYTES);
  const kdfParams: LocalUserKeySlot['kdfParams'] =
    kdf === 'argon2id'
      ? {
          memoryKiB: params.kdfOptions?.memoryKiB ?? DEFAULT_ARGON2_SLOT_PARAMS.memoryKiB,
          iterations: params.kdfOptions?.iterations ?? DEFAULT_ARGON2_SLOT_PARAMS.iterations,
          parallelism: params.kdfOptions?.parallelism ?? DEFAULT_ARGON2_SLOT_PARAMS.parallelism,
        }
      : {
          costN: params.kdfOptions?.costN ?? DEFAULT_SCRYPT_SLOT_PARAMS.costN,
          blockSizeR: params.kdfOptions?.blockSizeR ?? DEFAULT_SCRYPT_SLOT_PARAMS.blockSizeR,
          parallelism: params.kdfOptions?.parallelism ?? DEFAULT_SCRYPT_SLOT_PARAMS.parallelism,
        };

  const now = params.now ?? new Date();
  const ttlDays = params.offlineTtlDays ?? DEFAULT_OFFLINE_TTL_DAYS;
  const offlineExpiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000).toISOString();

  const kek = await deriveKek(params.password, salt, kdf, kdfParams);
  try {
    const aad = buildKeySlotAad(params.hospitalId, params.userId, params.username);
    const wrappedDek = encryptAesGcm(Buffer.from(params.dbDek), kek, 1, aad);

    const slot = LocalUserKeySlotSchema.parse({
      version: 1,
      userId: params.userId,
      hospitalId: params.hospitalId,
      username: params.username,
      kdf,
      saltBase64: salt.toString('base64'),
      kdfParams,
      wrappedDek,
      dpapiBound: params.dpapi !== undefined,
      offlineExpiresAt,
      updatedAt: now.toISOString(),
    });

    if (params.dpapi) {
      let sealed: Buffer;
      try {
        sealed = params.dpapi.seal(Buffer.from(JSON.stringify(slot), 'utf8'));
      } catch (err) {
        throw new CryptoError('DPAPI_FAILED', 'Windows DPAPI 封装个人密钥槽失败', err);
      }
      return {
        slot,
        sealedBlobBase64: sealed.toString('base64'),
      };
    }

    return { slot };
  } finally {
    zeroizeBuffer(kek);
  }
}

/**
 * 解锁个人密钥槽并还原 32 字节 SQLCipher DB_DEK：
 * 先解外层 DPAPI（如已绑定本机）-> 校验离线授权有效期 -> 用个人登录口令派生 KEK 解开 DB_DEK
 */
export async function unlockLocalUserKeySlot(
  params: UnlockLocalUserKeySlotParams,
): Promise<Buffer> {
  if (!params.password) {
    throw new CryptoError('INVALID_PASSWORD', '无个人登录口令绝不可解锁本地加密数据库');
  }

  let rawSlot: unknown = params.slot;

  if (params.sealedBlobBase64 !== undefined) {
    if (!params.dpapi) {
      throw new CryptoError('DPAPI_REQUIRED', '当前密钥槽已绑定本机 DPAPI，缺少 DPAPI 解封适配器');
    }
    try {
      const unsealed = params.dpapi.unseal(Buffer.from(params.sealedBlobBase64, 'base64'));
      rawSlot = JSON.parse(unsealed.toString('utf8'));
    } catch (err) {
      throw new CryptoError(
        'DPAPI_FAILED',
        'Windows DPAPI 解封失败（疑似跨机拷贝或凭据损坏）',
        err,
      );
    }
  }

  const parsed = LocalUserKeySlotSchema.safeParse(rawSlot);
  if (!parsed.success) {
    throw new CryptoError('INVALID_CIPHERTEXT', '本地密钥槽结构无效', parsed.error);
  }
  const slot = parsed.data;

  if (slot.dpapiBound && params.sealedBlobBase64 === undefined && !params.dpapi) {
    throw new CryptoError('DPAPI_REQUIRED', '密钥槽标记为 dpapiBound=true，请通过 DPAPI 密文解封');
  }

  const now = params.now ?? new Date();
  const expiresAtMs = Date.parse(slot.offlineExpiresAt);
  if (!params.ignoreExpiry && (!Number.isFinite(expiresAtMs) || now.getTime() > expiresAtMs)) {
    throw new CryptoError(
      'KEY_SLOT_EXPIRED',
      '本地离线授权窗口已过期，请连接医院内网重新验证登录后刷新密钥槽',
    );
  }

  const salt = Buffer.from(slot.saltBase64, 'base64');
  const kek = await deriveKek(params.password, salt, slot.kdf, slot.kdfParams);
  try {
    const expectedAad = buildKeySlotAad(slot.hospitalId, slot.userId, slot.username);
    const dek = decryptAesGcm(slot.wrappedDek, kek, expectedAad);
    if (dek.length !== AES_256_KEY_BYTES) {
      zeroizeBuffer(dek);
      throw new CryptoError('INVALID_KEY', '解封出的 DB_DEK 长度非法');
    }
    return dek;
  } catch (err) {
    if (err instanceof CryptoError && err.code === 'DECRYPTION_FAILED') {
      throw new CryptoError('INVALID_PASSWORD', '个人登录口令错误，拒绝解锁本地数据库', err);
    }
    throw err;
  } finally {
    zeroizeBuffer(kek);
  }
}

/**
 * 在不重加密 SQLCipher 数据库的前提下，使用新个人口令重签该医护的密钥槽
 */
export async function rotateLocalUserKeySlotPassword(params: {
  slot?: LocalUserKeySlot;
  sealedBlobBase64?: string;
  oldPassword: string;
  newPassword: string;
  offlineTtlDays?: number;
  now?: Date;
  dpapi?: DpapiAdapter;
  kdfOptions?: KeySlotKdfOptions;
}): Promise<CreatedLocalKeySlot> {
  const dek = await unlockLocalUserKeySlot({
    slot: params.slot,
    sealedBlobBase64: params.sealedBlobBase64,
    password: params.oldPassword,
    now: params.now,
    dpapi: params.dpapi,
    ignoreExpiry: true,
  });

  let resolvedSlot: LocalUserKeySlot;
  if (params.slot) {
    resolvedSlot = LocalUserKeySlotSchema.parse(params.slot);
  } else if (params.sealedBlobBase64 && params.dpapi) {
    const unsealed = params.dpapi.unseal(Buffer.from(params.sealedBlobBase64, 'base64'));
    resolvedSlot = LocalUserKeySlotSchema.parse(JSON.parse(unsealed.toString('utf8')));
  } else {
    zeroizeBuffer(dek);
    throw new CryptoError('INVALID_CIPHERTEXT', '缺少有效原密钥槽');
  }

  try {
    return await createLocalUserKeySlot({
      userId: resolvedSlot.userId,
      hospitalId: resolvedSlot.hospitalId,
      username: resolvedSlot.username,
      password: params.newPassword,
      dbDek: dek,
      kdf: resolvedSlot.kdf,
      kdfOptions: params.kdfOptions ?? resolvedSlot.kdfParams,
      offlineTtlDays: params.offlineTtlDays,
      now: params.now,
      dpapi: params.dpapi,
    });
  } finally {
    zeroizeBuffer(dek);
  }
}

/**
 * 运行期内存 DB_DEK 会话句柄：供 Electron 主进程托管，支持空闲 15 分钟锁屏 / Ctrl+L 一键清零内存
 */
export class LocalDekSession {
  private dek: Buffer | null;

  public constructor(dek: Buffer) {
    if (dek.byteLength !== AES_256_KEY_BYTES) {
      throw new CryptoError('INVALID_KEY', 'DB_DEK 必须为 32 字节');
    }
    this.dek = Buffer.from(dek);
  }

  public isUnlocked(): boolean {
    return this.dek !== null;
  }

  public getSqlCipherHexKey(): string {
    if (!this.dek) {
      throw new CryptoError('INVALID_KEY', '本地会话已锁定，内存 DB_DEK 已清零，请重新输密解锁');
    }
    return dekToSqlCipherHexKey(this.dek);
  }

  /**
   * 锁屏或切换医护时立即覆写清零内存中的明文 DB_DEK
   */
  public lock(): void {
    if (this.dek) {
      zeroizeBuffer(this.dek);
      this.dek = null;
    }
  }
}
