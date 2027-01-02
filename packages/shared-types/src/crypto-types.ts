import { z } from 'zod';
import { IsoDateTimeSchema, UuidSchema } from './entities.js';

/**
 * 字段级 / 文件级 AES-256-GCM 密文信封
 */
export const AesGcmPayloadSchema = z.object({
  v: z.literal(1),
  alg: z.literal('aes-256-gcm'),
  iv: z.string().min(12),
  tag: z.string().min(16),
  ciphertext: z.string(),
  keyVersion: z.number().int().min(1),
  aad: z.string().optional(),
});
export type AesGcmPayload = z.infer<typeof AesGcmPayloadSchema>;

/**
 * 公用诊室机 SQLCipher 4 逐人双层密钥槽：
 * 医护个人登录口令 -> Argon2id/scrypt KEK -> 封装随机 256-bit DB_DEK
 * 外层再经 Windows DPAPI (Electron safeStorage) 绑定本机防拷盘
 */
export const LocalUserKeySlotSchema = z.object({
  version: z.literal(1),
  userId: UuidSchema,
  hospitalId: UuidSchema,
  username: z.string().min(1),
  kdf: z.enum(['argon2id', 'scrypt']),
  saltBase64: z.string().min(16),
  kdfParams: z.object({
    memoryKiB: z.number().int().positive().optional(),
    iterations: z.number().int().positive().optional(),
    parallelism: z.number().int().positive().optional(),
    costN: z.number().int().positive().optional(),
    blockSizeR: z.number().int().positive().optional(),
  }),
  wrappedDek: AesGcmPayloadSchema,
  dpapiBound: z.boolean(),
  offlineExpiresAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type LocalUserKeySlot = z.infer<typeof LocalUserKeySlotSchema>;

/**
 * 跨医院离线脱敏交换包清单（AAD 绑定防元数据篡改）
 */
export const ExchangePackageManifestSchema = z.object({
  packageId: UuidSchema,
  projectCode: z.string().min(1).max(64),
  sourceHospitalId: UuidSchema,
  sourceHospitalCode: z.string().min(2).max(32),
  exportedAt: IsoDateTimeSchema,
  engineVersion: z.string().min(1),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  recordCounts: z.object({
    patients: z.number().int().min(0),
    visits: z.number().int().min(0),
    assessments: z.number().int().min(0),
    answers: z.number().int().min(0),
  }),
  withdrawnResearchCodes: z.array(z.string()),
});
export type ExchangePackageManifest = z.infer<typeof ExchangePackageManifestSchema>;

/**
 * 跨医院离线信封加密包（纯 Node.js node:crypto 标准原语）：
 * AES-256-GCM 加密载荷 + RSA-OAEP-SHA256 封装 DEK + Ed25519 发送院签名
 */
export const EncryptedExchangeEnvelopeSchema = z.object({
  version: z.literal(1),
  packageId: UuidSchema,
  sourceHospitalCode: z.string().min(2).max(32),
  keyWrapAlg: z.literal('rsa-oaep-sha256'),
  cipherAlg: z.literal('aes-256-gcm'),
  sigAlg: z.literal('ed25519'),
  manifest: ExchangePackageManifestSchema,
  encryptedDekBase64: z.string().min(1),
  ivBase64: z.string().min(12),
  authTagBase64: z.string().min(16),
  ciphertextBase64: z.string().min(1),
  signatureBase64: z.string().min(1),
  signingKeyId: z.string().min(1),
});
export type EncryptedExchangeEnvelope = z.infer<typeof EncryptedExchangeEnvelopeSchema>;

/**
 * 审计日志哈希链输入结构
 */
export const AuditHashInputSchema = z.object({
  prevHash: z.string().length(64),
  hospitalId: UuidSchema,
  actorId: UuidSchema.nullable(),
  actionType: z.string().min(1),
  targetType: z.string().min(1),
  targetId: z.string().nullable(),
  diffSummaryJson: z.record(z.string(), z.unknown()).nullable(),
  createdAt: IsoDateTimeSchema,
});
export type AuditHashInput = z.infer<typeof AuditHashInputSchema>;
