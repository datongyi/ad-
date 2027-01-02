import argon2 from 'argon2';
import { CryptoError } from './errors.js';

export interface PasswordHashOptions {
  /** 内存成本（KiB），生产默认 65536（64 MiB） */
  memoryCost?: number;
  /** 迭代次数，生产默认 3 */
  timeCost?: number;
  /** 并行度，默认 1 */
  parallelism?: number;
  /** 输出长度（字节），默认 32 */
  hashLength?: number;
}

export interface PasswordStrengthResult {
  valid: boolean;
  reasons: string[];
}

export const DEFAULT_PASSWORD_HASH_OPTIONS: Required<PasswordHashOptions> = {
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
  hashLength: 32,
};

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/**
 * 强口令合规策略校验（≥10 位，同时包含大写字母、小写字母与数字或符号，限制最大 128 位防 DoS）
 */
export function validatePasswordStrength(password: string): PasswordStrengthResult {
  const reasons: string[] = [];

  if (password.length < PASSWORD_MIN_LENGTH) {
    reasons.push(`口令长度至少为 ${PASSWORD_MIN_LENGTH} 位`);
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    reasons.push(`口令长度不能超过 ${PASSWORD_MAX_LENGTH} 位`);
  }
  if (!/[A-Z]/.test(password)) {
    reasons.push('口令必须包含至少 1 个大写字母');
  }
  if (!/[a-z]/.test(password)) {
    reasons.push('口令必须包含至少 1 个小写字母');
  }
  if (!/[0-9]/.test(password) && !/[^A-Za-z0-9]/.test(password)) {
    reasons.push('口令必须包含至少 1 个数字或特殊符号');
  }
  if (/\s/.test(password)) {
    reasons.push('口令不能包含空白字符');
  }

  return {
    valid: reasons.length === 0,
    reasons,
  };
}

/**
 * 使用 Argon2id 加盐哈希用户口令
 */
export async function hashPassword(
  password: string,
  options?: PasswordHashOptions & { enforcePolicy?: boolean },
): Promise<string> {
  if (!password || password.length === 0) {
    throw new CryptoError('WEAK_PASSWORD', '口令不能为空');
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    throw new CryptoError('WEAK_PASSWORD', `口令长度不能超过 ${PASSWORD_MAX_LENGTH} 位`);
  }
  if (options?.enforcePolicy) {
    const check = validatePasswordStrength(password);
    if (!check.valid) {
      throw new CryptoError('WEAK_PASSWORD', check.reasons.join('；'));
    }
  }

  const resolved: Required<PasswordHashOptions> = {
    memoryCost: options?.memoryCost ?? DEFAULT_PASSWORD_HASH_OPTIONS.memoryCost,
    timeCost: options?.timeCost ?? DEFAULT_PASSWORD_HASH_OPTIONS.timeCost,
    parallelism: options?.parallelism ?? DEFAULT_PASSWORD_HASH_OPTIONS.parallelism,
    hashLength: options?.hashLength ?? DEFAULT_PASSWORD_HASH_OPTIONS.hashLength,
  };

  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: resolved.memoryCost,
    timeCost: resolved.timeCost,
    parallelism: resolved.parallelism,
    hashLength: resolved.hashLength,
  });
}

/**
 * 验证候选明文口令与 Argon2id 哈希是否匹配
 */
export async function verifyPassword(
  passwordHash: string,
  candidatePassword: string,
): Promise<boolean> {
  if (
    !passwordHash ||
    !passwordHash.startsWith('$argon2id$') ||
    !candidatePassword ||
    candidatePassword.length > PASSWORD_MAX_LENGTH
  ) {
    return false;
  }
  try {
    return await argon2.verify(passwordHash, candidatePassword);
  } catch {
    return false;
  }
}

/**
 * 判断存量哈希是否需要按最新 Argon2id 成本参数升级重算
 */
export function needsPasswordRehash(passwordHash: string, options?: PasswordHashOptions): boolean {
  if (!passwordHash.startsWith('$argon2id$')) {
    return true;
  }
  return argon2.needsRehash(passwordHash, {
    memoryCost: options?.memoryCost ?? DEFAULT_PASSWORD_HASH_OPTIONS.memoryCost,
    timeCost: options?.timeCost ?? DEFAULT_PASSWORD_HASH_OPTIONS.timeCost,
    parallelism: options?.parallelism ?? DEFAULT_PASSWORD_HASH_OPTIONS.parallelism,
  });
}
