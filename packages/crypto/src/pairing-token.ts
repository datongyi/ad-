import crypto from 'node:crypto';
import { z } from 'zod';
import {
  DualScreenRoleSchema,
  IsoDateTimeSchema,
  UuidSchema,
  type DualScreenRole,
} from '@ad/shared-types';
import { CryptoError } from './errors.js';
import {
  canonicalJson,
  generateOpaqueToken,
  generatePairingCode,
  hashOpaqueToken,
  timingSafeEqualStrings,
} from './utils.js';

export const DEFAULT_PAIRING_TTL_SECONDS = 30 * 60; // 30 分钟
export const DEFAULT_MAX_PAIR_ATTEMPTS = 5;
export const MIN_PAIRING_SECRET_BYTES = 16;

export const DEFAULT_INFORMANT_ALLOWED_SCALES = [
  'faq',
  'npi',
  'ecog',
  'scd_q9',
  'cdr',
  'psqi',
  'rbdsq',
] as const;

const TOKEN_PREFIX = 'adp1';

export const PairingSessionClaimsSchema = z.object({
  version: z.literal(1),
  sessionId: UuidSchema,
  hospitalId: UuidSchema,
  visitId: UuidSchema,
  assessmentId: UuidSchema.optional(),
  role: DualScreenRoleSchema,
  allowedScaleCodes: z.array(z.string().min(1).max(64)).optional(),
  nonce: z.string().min(16).max(128),
  issuedAt: IsoDateTimeSchema,
  expiresAt: IsoDateTimeSchema,
});
export type PairingSessionClaims = z.infer<typeof PairingSessionClaimsSchema>;

function normalizeSecret(secret: string | Buffer | Uint8Array): Buffer {
  const buf = typeof secret === 'string' ? Buffer.from(secret, 'utf8') : Buffer.from(secret);
  if (buf.byteLength < MIN_PAIRING_SECRET_BYTES) {
    throw new CryptoError(
      'INVALID_KEY',
      `配对令牌签名密钥长度不得少于 ${MIN_PAIRING_SECRET_BYTES} 字节`,
    );
  }
  return buf;
}

function signTokenPayload(payloadB64Url: string, secretBuf: Buffer): string {
  return crypto
    .createHmac('sha256', secretBuf)
    .update(`${TOKEN_PREFIX}.${payloadB64Url}`, 'utf8')
    .digest('base64url');
}

/**
 * 计算 6 位配对码的带密钥检索摘要（避免在 Redis/内存 Key 中直接暴露明文配对码）
 */
export function derivePairCodeLookupKey(
  pairCode: string,
  signingSecret: string | Buffer | Uint8Array,
): string {
  const trimmed = pairCode.trim();
  if (!/^\d{4,12}$/.test(trimmed)) {
    throw new CryptoError('TOKEN_INVALID', '配对码格式无效，须为数字配对码');
  }
  const secretBuf = normalizeSecret(signingSecret);
  return crypto
    .createHmac('sha256', secretBuf)
    .update(`pair_code:${trimmed}`, 'utf8')
    .digest('hex');
}

export interface IssuePairingTokenParams {
  sessionId: string;
  hospitalId: string;
  visitId: string;
  assessmentId?: string;
  role: DualScreenRole;
  allowedScaleCodes?: readonly string[];
  signingSecret: string | Buffer | Uint8Array;
  ttlSeconds?: number;
  now?: Date;
  pairCodeDigits?: number;
}

export interface IssuedPairingToken {
  /** 紧凑 URL/二维码安全 HMAC-SHA256 防篡改令牌（adp1.<payload>.<mac>） */
  token: string;
  /** 令牌 SHA-256 摘要，用于一次性作废黑名单与缓存索引（严禁在日志落明文令牌） */
  tokenHash: string;
  /** 供人工输入的 6 位一次性配对码 */
  pairCode: string;
  /** 带密钥 HMAC 的配对码检索键 */
  pairCodeLookupKey: string;
  claims: PairingSessionClaims;
}

/**
 * 签发诊室双屏/家属独立端一次性防篡改配对令牌：
 * 1) 强制绑定 hospitalId、visitId、role 与家属允许填报量表白名单
 * 2) 附加高熵 nonce 与 HMAC-SHA256 防篡改签名，防止伪造角色或篡改访视范围
 */
export function issuePairingToken(params: IssuePairingTokenParams): IssuedPairingToken {
  const secretBuf = normalizeSecret(params.signingSecret);
  const now = params.now ?? new Date();
  const ttlSeconds = params.ttlSeconds ?? DEFAULT_PAIRING_TTL_SECONDS;
  if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0 || ttlSeconds > 24 * 3600) {
    throw new CryptoError('INVALID_KEY', '配对令牌有效期须在 1 秒至 24 小时之间');
  }

  const resolvedAllowedScales =
    params.role === 'informant'
      ? [...(params.allowedScaleCodes ?? DEFAULT_INFORMANT_ALLOWED_SCALES)]
      : params.allowedScaleCodes
        ? [...params.allowedScaleCodes]
        : undefined;

  const claims = PairingSessionClaimsSchema.parse({
    version: 1,
    sessionId: params.sessionId,
    hospitalId: params.hospitalId,
    visitId: params.visitId,
    ...(params.assessmentId ? { assessmentId: params.assessmentId } : {}),
    role: params.role,
    ...(resolvedAllowedScales ? { allowedScaleCodes: resolvedAllowedScales } : {}),
    nonce: generateOpaqueToken(24),
    issuedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + ttlSeconds * 1000).toISOString(),
  });

  const payloadB64Url = Buffer.from(canonicalJson(claims), 'utf8').toString('base64url');
  const macB64Url = signTokenPayload(payloadB64Url, secretBuf);
  const token = `${TOKEN_PREFIX}.${payloadB64Url}.${macB64Url}`;
  const pairCode = generatePairingCode(params.pairCodeDigits ?? 6);
  const pairCodeLookupKey = derivePairCodeLookupKey(pairCode, secretBuf);

  return {
    token,
    tokenHash: hashOpaqueToken(token),
    pairCode,
    pairCodeLookupKey,
    claims,
  };
}

export interface VerifyPairingTokenParams {
  token: string;
  signingSecret: string | Buffer | Uint8Array;
  expectedRole?: DualScreenRole;
  expectedHospitalId?: string;
  expectedVisitId?: string;
  expectedScaleCode?: string;
  now?: Date;
  /** 已提交作废或主动吊销的 tokenHash 集合或校验回调 */
  revokedTokenHashes?: ReadonlySet<string> | ((tokenHash: string) => boolean);
}

export interface VerifiedPairingToken {
  claims: PairingSessionClaims;
  tokenHash: string;
}

/**
 * 强校验双屏/家属端一次性令牌：
 * 常量时间验 HMAC -> 校验过期 -> 校验一次性作废名单 -> 强隔离 role / hospitalId / visitId / scaleCode 白名单
 */
export function verifyPairingToken(params: VerifyPairingTokenParams): VerifiedPairingToken {
  const secretBuf = normalizeSecret(params.signingSecret);
  const parts = params.token.trim().split('.');
  if (parts.length !== 3) {
    throw new CryptoError('TOKEN_INVALID', '配对令牌格式无效');
  }
  const [prefix, payloadB64Url, macB64Url] = parts;
  if (prefix !== TOKEN_PREFIX || !payloadB64Url || !macB64Url) {
    throw new CryptoError('TOKEN_INVALID', '配对令牌版本标识无效');
  }

  const expectedMac = signTokenPayload(payloadB64Url, secretBuf);
  if (!timingSafeEqualStrings(expectedMac, macB64Url)) {
    throw new CryptoError('TOKEN_INVALID', '配对令牌签名校验失败，疑似被篡改或伪造');
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(Buffer.from(payloadB64Url, 'base64url').toString('utf8'));
  } catch (err) {
    throw new CryptoError('TOKEN_INVALID', '配对令牌载荷解析失败', err);
  }

  const parsed = PairingSessionClaimsSchema.safeParse(parsedRaw);
  if (!parsed.success) {
    throw new CryptoError('TOKEN_INVALID', '配对令牌声明字段无效', parsed.error);
  }
  const claims = parsed.data;
  const tokenHash = hashOpaqueToken(params.token.trim());

  // 1. 一次性作废检查（家属提交后立即焚毁，严禁重用或回读）
  if (params.revokedTokenHashes !== undefined) {
    const isRevoked =
      typeof params.revokedTokenHashes === 'function'
        ? params.revokedTokenHashes(tokenHash)
        : params.revokedTokenHashes.has(tokenHash);
    if (isRevoked) {
      throw new CryptoError('TOKEN_REVOKED', '该一次性配对令牌已提交作废或已吊销');
    }
  }

  // 2. 有效期校验
  const now = params.now ?? new Date();
  const expiresAtMs = Date.parse(claims.expiresAt);
  if (!Number.isFinite(expiresAtMs) || now.getTime() > expiresAtMs) {
    throw new CryptoError('TOKEN_EXPIRED', '配对令牌已超过有效期，请向医生重新获取二维码或配对码');
  }

  // 3. 角色信息防火墙（患者端与家属端令牌绝不可互用）
  if (params.expectedRole !== undefined && claims.role !== params.expectedRole) {
    throw new CryptoError(
      'ROLE_MISMATCH',
      `令牌角色（${claims.role}）无权访问 ${params.expectedRole} 通道`,
    );
  }

  // 4. 院区与访视范围隔离
  if (params.expectedHospitalId !== undefined && claims.hospitalId !== params.expectedHospitalId) {
    throw new CryptoError('SCOPE_MISMATCH', '令牌所属院区与目标请求不匹配');
  }
  if (params.expectedVisitId !== undefined && claims.visitId !== params.expectedVisitId) {
    throw new CryptoError('SCOPE_MISMATCH', '令牌所属访视与目标请求不匹配');
  }

  // 5. 家属可填量表白名单强校验
  if (params.expectedScaleCode !== undefined) {
    if (
      !claims.allowedScaleCodes ||
      claims.allowedScaleCodes.length === 0 ||
      !claims.allowedScaleCodes.includes(params.expectedScaleCode)
    ) {
      throw new CryptoError('SCOPE_MISMATCH', `当前会话未授权填报量表 ${params.expectedScaleCode}`);
    }
  }

  return { claims, tokenHash };
}

interface PendingPairEntry {
  issued: IssuedPairingToken;
  failedAttempts: number;
  locked: boolean;
  redeemed: boolean;
}

/**
 * 一次性配对码与家属令牌内存防重放/防爆破管理器（适用于 Electron 本地离线网关与服务端单机模式）：
 * - 6 位配对码仅可兑换一次（兑换即焚毁）
 * - 连续猜错超过上限（默认 5 次）自动锁定防暴力枚举
 * - 家属交卷后立即焚毁 tokenHash，彻底阻断重放与二次读取
 */
export class OneTimePairingGuard {
  private readonly signingSecret: Buffer;
  private readonly maxPairAttempts: number;
  private readonly pendingByLookup = new Map<string, PendingPairEntry>();
  private readonly sessionLookupById = new Map<string, string>();
  private readonly revokedTokenHashes = new Set<string>();

  public constructor(
    signingSecret: string | Buffer | Uint8Array,
    maxPairAttempts = DEFAULT_MAX_PAIR_ATTEMPTS,
  ) {
    this.signingSecret = normalizeSecret(signingSecret);
    this.maxPairAttempts = Math.max(1, maxPairAttempts);
  }

  public issue(params: Omit<IssuePairingTokenParams, 'signingSecret'>): IssuedPairingToken {
    const issued = issuePairingToken({
      ...params,
      signingSecret: this.signingSecret,
    });
    this.pendingByLookup.set(issued.pairCodeLookupKey, {
      issued,
      failedAttempts: 0,
      locked: false,
      redeemed: false,
    });
    this.sessionLookupById.set(issued.claims.sessionId, issued.pairCodeLookupKey);
    return issued;
  }

  /**
   * 凭 6 位配对码换取一次性会话令牌（兑换成功即销毁配对码；传 sessionId 时对猜错次数做防爆破锁定）
   */
  public redeemPairCode(params: {
    pairCode: string;
    sessionId?: string;
    now?: Date;
  }): IssuedPairingToken {
    const now = params.now ?? new Date();
    const lookupKey = derivePairCodeLookupKey(params.pairCode, this.signingSecret);
    const entry = this.pendingByLookup.get(lookupKey);

    // 若指定了 sessionId 且配对码不匹配，按该会话累加失败次数防 6 位码爆破
    if (!entry) {
      if (params.sessionId) {
        const expectedLookup = this.sessionLookupById.get(params.sessionId);
        const sessionEntry = expectedLookup ? this.pendingByLookup.get(expectedLookup) : undefined;
        if (sessionEntry) {
          if (sessionEntry.locked) {
            throw new CryptoError(
              'PAIR_CODE_LOCKED',
              '配对码尝试错误次数过多，该配对会话已自动锁定',
            );
          }
          sessionEntry.failedAttempts += 1;
          if (sessionEntry.failedAttempts >= this.maxPairAttempts) {
            sessionEntry.locked = true;
            throw new CryptoError(
              'PAIR_CODE_LOCKED',
              '配对码尝试错误次数过多，该配对会话已自动锁定',
            );
          }
        }
      }
      throw new CryptoError('TOKEN_INVALID', '6 位配对码无效、已使用或已过期');
    }

    if (params.sessionId && entry.issued.claims.sessionId !== params.sessionId) {
      throw new CryptoError('SCOPE_MISMATCH', '配对码与目标会话不匹配');
    }
    if (entry.locked) {
      throw new CryptoError('PAIR_CODE_LOCKED', '配对码尝试错误次数过多，该配对会话已自动锁定');
    }
    if (entry.redeemed) {
      throw new CryptoError('TOKEN_REVOKED', '该 6 位配对码已被兑换，不可重复使用');
    }

    const expiresAtMs = Date.parse(entry.issued.claims.expiresAt);
    if (!Number.isFinite(expiresAtMs) || now.getTime() > expiresAtMs) {
      this.pendingByLookup.delete(lookupKey);
      this.sessionLookupById.delete(entry.issued.claims.sessionId);
      throw new CryptoError('TOKEN_EXPIRED', '6 位配对码已过期，请向医生重新获取');
    }

    // 兑换即焚毁，防止同码二次配对
    entry.redeemed = true;
    this.pendingByLookup.delete(lookupKey);
    this.sessionLookupById.delete(entry.issued.claims.sessionId);
    return entry.issued;
  }

  /**
   * 校验令牌（含防篡改、有效期、角色、访视与量表白名单）
   */
  public verify(
    params: Omit<VerifyPairingTokenParams, 'signingSecret' | 'revokedTokenHashes'>,
  ): VerifiedPairingToken {
    return verifyPairingToken({
      ...params,
      signingSecret: this.signingSecret,
      revokedTokenHashes: this.revokedTokenHashes,
    });
  }

  /**
   * 校验并立即原子焚毁一次性令牌（用于家属单向交卷后立即作废，防止二次提交或回读）
   */
  public verifyAndConsume(
    params: Omit<VerifyPairingTokenParams, 'signingSecret' | 'revokedTokenHashes'>,
  ): VerifiedPairingToken {
    const verified = this.verify(params);
    this.revokedTokenHashes.add(verified.tokenHash);
    return verified;
  }

  public revokeToken(token: string): void {
    this.revokedTokenHashes.add(hashOpaqueToken(token.trim()));
  }

  public isRevoked(token: string): boolean {
    return this.revokedTokenHashes.has(hashOpaqueToken(token.trim()));
  }
}
