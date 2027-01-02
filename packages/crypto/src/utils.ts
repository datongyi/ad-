import crypto from 'node:crypto';
import { CryptoError } from './errors.js';

export const AES_256_KEY_BYTES = 32;
export const AES_GCM_IV_BYTES = 12;
export const AES_GCM_TAG_BYTES = 16;

export function sha256Buffer(data: string | Uint8Array): Buffer {
  return crypto.createHash('sha256').update(data).digest();
}

export function sha256Hex(data: string | Uint8Array): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function generateRandomKey256(): Buffer {
  return crypto.randomBytes(AES_256_KEY_BYTES);
}

export function generateRandomKey256Hex(): string {
  return generateRandomKey256().toString('hex');
}

/**
 * 归一化 256-bit 对称密钥（支持 32 字节 Buffer/Uint8Array、64 位 Hex 或 32 字节 Base64）
 */
export function normalizeAes256Key(key: Buffer | Uint8Array | string): Buffer {
  if (typeof key === 'string') {
    const trimmed = key.trim();
    if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
      return Buffer.from(trimmed, 'hex');
    }
    const base64Buf = Buffer.from(trimmed, 'base64');
    if (base64Buf.length === AES_256_KEY_BYTES && base64Buf.toString('base64') === trimmed) {
      return base64Buf;
    }
    throw new CryptoError(
      'INVALID_KEY',
      'AES-256 密钥字符串须为 64 位 Hex 或 32 字节标准 Base64 编码',
    );
  }

  if (key.byteLength !== AES_256_KEY_BYTES) {
    throw new CryptoError(
      'INVALID_KEY',
      `AES-256 密钥长度必须为 ${AES_256_KEY_BYTES} 字节，实际为 ${key.byteLength} 字节`,
    );
  }
  return Buffer.from(key);
}

/**
 * 安全清零敏感内存缓冲（用于锁屏、释放临时 KEK/DEK）
 */
export function zeroizeBuffer(buf: Buffer | Uint8Array | null | undefined): void {
  if (buf && buf.byteLength > 0) {
    buf.fill(0);
  }
}

/**
 * 常量时间字符串比对，防止计时侧信道泄露
 */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // 仍执行一次固定长度对比避免过早返回暴露信息
    crypto.timingSafeEqual(sha256Buffer(bufA), sha256Buffer(bufB));
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : canonicalizeValue(item)));
  }
  const sorted: Record<string, unknown> = {};
  const entries = Object.entries(value as Record<string, unknown>).sort(([k1], [k2]) =>
    k1 < k2 ? -1 : k1 > k2 ? 1 : 0,
  );
  for (const [key, val] of entries) {
    if (val !== undefined) {
      sorted[key] = canonicalizeValue(val);
    }
  }
  return sorted;
}

/**
 * 确定性规范 JSON 序列化（按 UTF-16 码点递归排序对象键名），
 * 保证签名、AAD 与审计哈希链在跨运行时/跨键序下完全一致。
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalizeValue(value));
}

/**
 * 生成加密安全随机数字配对码（用于诊室双屏 6 位一次性配对）
 */
export function generatePairingCode(digits = 6): string {
  if (!Number.isInteger(digits) || digits < 4 || digits > 12) {
    throw new CryptoError('INVALID_KEY', '配对码位数须在 4–12 之间');
  }
  let code = '';
  for (let i = 0; i < digits; i += 1) {
    code += crypto.randomInt(0, 10).toString();
  }
  return code;
}

/**
 * 生成加密安全 URL-safe 不透明令牌（用于本地语音子进程一次性令牌、家属二维码令牌、Refresh Token）
 */
export function generateOpaqueToken(bytes = 32): string {
  if (!Number.isInteger(bytes) || bytes < 16 || bytes > 128) {
    throw new CryptoError('INVALID_KEY', '令牌熵长度须在 16–128 字节之间');
  }
  return crypto.randomBytes(bytes).toString('base64url');
}

/**
 * 计算令牌的 SHA-256 摘要，供 Redis 吊销列表或数据库安全存储（绝不落明文令牌）
 */
export function hashOpaqueToken(token: string): string {
  return sha256Hex(token);
}
