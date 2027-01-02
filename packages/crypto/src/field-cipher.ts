import crypto from 'node:crypto';
import {
  AesGcmPayloadSchema,
  PatientPiiPlainSchema,
  PatientPiiRecordSchema,
  type AesGcmPayload,
  type PatientPiiPlain,
  type PatientPiiRecord,
} from '@ad/shared-types';
import { CryptoError } from './errors.js';
import {
  AES_GCM_IV_BYTES,
  AES_GCM_TAG_BYTES,
  normalizeAes256Key,
  sha256Hex,
  zeroizeBuffer,
} from './utils.js';

export type SymmetricKeyInput = Buffer | Uint8Array | string;
export type KeyRing = Readonly<Record<number, SymmetricKeyInput>>;

const MEDIA_ENVELOPE_MAGIC = Buffer.from('ADMF', 'ascii');
const MEDIA_HEADER_MAX_BYTES = 16 * 1024;

function isKeyRing(keyOrRing: SymmetricKeyInput | KeyRing): keyOrRing is KeyRing {
  return (
    typeof keyOrRing === 'object' &&
    keyOrRing !== null &&
    !(keyOrRing instanceof Uint8Array) &&
    !Buffer.isBuffer(keyOrRing)
  );
}

function resolveKeyFromRing(keyOrRing: SymmetricKeyInput | KeyRing, keyVersion: number): Buffer {
  if (isKeyRing(keyOrRing)) {
    const raw = keyOrRing[keyVersion];
    if (raw === undefined) {
      throw new CryptoError('UNKNOWN_KEY_VERSION', `未找到密钥版本 keyVersion=${keyVersion}`);
    }
    return normalizeAes256Key(raw);
  }
  return normalizeAes256Key(keyOrRing);
}

/**
 * 标准 AES-256-GCM 加密（随机 96-bit IV + 128-bit AuthTag + 可选 AAD 绑定）
 */
export function encryptAesGcm(
  plaintext: string | Buffer | Uint8Array,
  key: SymmetricKeyInput,
  keyVersion = 1,
  aad?: string,
): AesGcmPayload {
  if (!Number.isInteger(keyVersion) || keyVersion < 1) {
    throw new CryptoError('INVALID_KEY', 'keyVersion 必须为 >= 1 的整数');
  }
  const keyBuf = normalizeAes256Key(key);
  const iv = crypto.randomBytes(AES_GCM_IV_BYTES);
  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, iv, {
      authTagLength: AES_GCM_TAG_BYTES,
    });
    if (aad !== undefined) {
      cipher.setAAD(Buffer.from(aad, 'utf8'));
    }
    const plainBuf = typeof plaintext === 'string' ? Buffer.from(plaintext, 'utf8') : plaintext;
    const encrypted = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
    const tag = cipher.getAuthTag();

    const payload: AesGcmPayload = {
      v: 1,
      alg: 'aes-256-gcm',
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: encrypted.toString('base64'),
      keyVersion,
      ...(aad !== undefined ? { aad } : {}),
    };
    return AesGcmPayloadSchema.parse(payload);
  } finally {
    zeroizeBuffer(keyBuf);
  }
}

/**
 * 标准 AES-256-GCM 解密与完整性认证（支持多版本 KeyRing 轮换解密）
 */
export function decryptAesGcm(
  payload: AesGcmPayload,
  keyOrRing: SymmetricKeyInput | KeyRing,
  expectedAad?: string,
): Buffer {
  const parsed = AesGcmPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new CryptoError('INVALID_CIPHERTEXT', 'AES-256-GCM 密文信封格式无效', parsed.error);
  }
  const data = parsed.data;
  const iv = Buffer.from(data.iv, 'base64');
  const tag = Buffer.from(data.tag, 'base64');
  const ciphertext = Buffer.from(data.ciphertext, 'base64');

  if (iv.length !== AES_GCM_IV_BYTES || tag.length !== AES_GCM_TAG_BYTES) {
    throw new CryptoError('INVALID_CIPHERTEXT', 'AES-256-GCM IV 或 AuthTag 长度非法');
  }

  const effectiveAad = expectedAad ?? data.aad;
  if (expectedAad !== undefined && data.aad !== undefined && data.aad !== expectedAad) {
    throw new CryptoError('DECRYPTION_FAILED', 'AAD 上下文不匹配，拒绝跨实体/跨字段密文移植');
  }

  const keyBuf = resolveKeyFromRing(keyOrRing, data.keyVersion);
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, iv, {
      authTagLength: AES_GCM_TAG_BYTES,
    });
    if (effectiveAad !== undefined) {
      decipher.setAAD(Buffer.from(effectiveAad, 'utf8'));
    }
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch (err) {
    throw new CryptoError('DECRYPTION_FAILED', 'AES-256-GCM 解密或完整性校验失败', err);
  } finally {
    zeroizeBuffer(keyBuf);
  }
}

/**
 * 将敏感字段明文加密为 JSON 字符串（适配 patient_pii 文本列存储）
 */
export function encryptFieldToString(
  plaintext: string,
  key: SymmetricKeyInput,
  keyVersion = 1,
  aad?: string,
): string {
  const payload = encryptAesGcm(plaintext, key, keyVersion, aad);
  return JSON.stringify(payload);
}

/**
 * 将数据库存储的加密 JSON 字符串解密为明文
 */
export function decryptFieldFromString(
  serialized: string,
  keyOrRing: SymmetricKeyInput | KeyRing,
  expectedAad?: string,
): string {
  let raw: unknown;
  try {
    raw = JSON.parse(serialized);
  } catch (err) {
    throw new CryptoError('INVALID_CIPHERTEXT', '密文字段不是合法 JSON 结构', err);
  }
  const parsed = AesGcmPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new CryptoError('INVALID_CIPHERTEXT', '密文字段不符合 AesGcmPayloadSchema', parsed.error);
  }
  return decryptAesGcm(parsed.data, keyOrRing, expectedAad).toString('utf8');
}

function buildPiiFieldAad(hospitalId: string, patientId: string, fieldName: string): string {
  return `patient_pii:${hospitalId}:${patientId}:${fieldName}`;
}

export interface EncryptPatientPiiParams {
  patientId: string;
  hospitalId: string;
  keyRing: KeyRing;
  activeKeyVersion: number;
  updatedAt?: string;
}

/**
 * 批量加密患者隐私扩展表（patient_pii）全高敏字段，每列绑定独立上下文 AAD 防密文互换
 */
export function encryptPatientPii(
  plain: PatientPiiPlain,
  params: EncryptPatientPiiParams,
): PatientPiiRecord {
  const validatedPlain = PatientPiiPlainSchema.parse(plain);
  const activeKey = params.keyRing[params.activeKeyVersion];
  if (activeKey === undefined) {
    throw new CryptoError(
      'UNKNOWN_KEY_VERSION',
      `KeyRing 中缺少当前生效密钥版本 activeKeyVersion=${params.activeKeyVersion}`,
    );
  }

  const encRequired = (value: string, fieldName: string): string =>
    encryptFieldToString(
      value,
      activeKey,
      params.activeKeyVersion,
      buildPiiFieldAad(params.hospitalId, params.patientId, fieldName),
    );

  const encOptional = (value: string | null | undefined, fieldName: string): string | null => {
    if (value === null || value === undefined || value.length === 0) {
      return null;
    }
    return encRequired(value, fieldName);
  };

  return PatientPiiRecordSchema.parse({
    patientId: params.patientId,
    hospitalId: params.hospitalId,
    fullNameEnc: encRequired(validatedPlain.fullName, 'full_name'),
    birthDateEnc: encRequired(validatedPlain.birthDate, 'birth_date'),
    idCardEnc: encOptional(validatedPlain.idCard, 'id_card'),
    phoneEnc: encOptional(validatedPlain.phone, 'phone'),
    addressEnc: encOptional(validatedPlain.address, 'address'),
    informantContactEnc: encOptional(validatedPlain.informantContact, 'informant_contact'),
    keyVersion: params.activeKeyVersion,
    updatedAt: params.updatedAt ?? new Date().toISOString(),
  });
}

/**
 * 解密患者隐私扩展表（patient_pii）记录，严格校验每列上下文 AAD
 */
export function decryptPatientPii(
  record: PatientPiiRecord,
  keyOrRing: SymmetricKeyInput | KeyRing,
): PatientPiiPlain {
  const validated = PatientPiiRecordSchema.parse(record);

  const decRequired = (serialized: string, fieldName: string): string =>
    decryptFieldFromString(
      serialized,
      keyOrRing,
      buildPiiFieldAad(validated.hospitalId, validated.patientId, fieldName),
    );

  const decOptional = (serialized: string | null, fieldName: string): string | null => {
    if (serialized === null) {
      return null;
    }
    return decRequired(serialized, fieldName);
  };

  return PatientPiiPlainSchema.parse({
    fullName: decRequired(validated.fullNameEnc, 'full_name'),
    birthDate: decRequired(validated.birthDateEnc, 'birth_date'),
    idCard: decOptional(validated.idCardEnc, 'id_card'),
    phone: decOptional(validated.phoneEnc, 'phone'),
    address: decOptional(validated.addressEnc, 'address'),
    informantContact: decOptional(validated.informantContactEnc, 'informant_contact'),
  });
}

/**
 * 平滑轮换 patient_pii 主密钥版本（支持按 key_version 无停机重加密）
 */
export function reencryptPatientPii(
  record: PatientPiiRecord,
  keyRing: KeyRing,
  targetKeyVersion: number,
  updatedAt?: string,
): PatientPiiRecord {
  const plain = decryptPatientPii(record, keyRing);
  return encryptPatientPii(plain, {
    patientId: record.patientId,
    hospitalId: record.hospitalId,
    keyRing,
    activeKeyVersion: targetKeyVersion,
    updatedAt: updatedAt ?? new Date().toISOString(),
  });
}

interface MediaBinaryHeader {
  v: 1;
  alg: 'aes-256-gcm';
  iv: string;
  tag: string;
  keyVersion: number;
  aad?: string;
}

export interface EncryptedMediaResult {
  encryptedBuffer: Buffer;
  plaintextSha256: string;
  ciphertextSha256: string;
}

/**
 * 加密本地离线多媒体文件（录音、纸笔照片、手写轨迹 JSON），采用零 Base64 膨胀的二进制信封格式：
 * [4B Magic "ADMF"][4B UInt32BE HeaderLen][Header JSON][Raw Ciphertext]
 */
export function encryptMediaBuffer(
  data: Buffer | Uint8Array,
  key: SymmetricKeyInput,
  keyVersion = 1,
  aad?: string,
): EncryptedMediaResult {
  if (!Number.isInteger(keyVersion) || keyVersion < 1) {
    throw new CryptoError('INVALID_KEY', 'keyVersion 必须为 >= 1 的整数');
  }
  const plainBuf = Buffer.from(data);
  const plaintextSha256 = sha256Hex(plainBuf);
  const keyBuf = normalizeAes256Key(key);
  const iv = crypto.randomBytes(AES_GCM_IV_BYTES);

  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, iv, {
      authTagLength: AES_GCM_TAG_BYTES,
    });
    if (aad !== undefined) {
      cipher.setAAD(Buffer.from(aad, 'utf8'));
    }
    const ciphertext = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
    const tag = cipher.getAuthTag();

    const headerObj: MediaBinaryHeader = {
      v: 1,
      alg: 'aes-256-gcm',
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      keyVersion,
      ...(aad !== undefined ? { aad } : {}),
    };
    const headerBuf = Buffer.from(JSON.stringify(headerObj), 'utf8');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(headerBuf.length, 0);

    const encryptedBuffer = Buffer.concat([MEDIA_ENVELOPE_MAGIC, lenBuf, headerBuf, ciphertext]);
    return {
      encryptedBuffer,
      plaintextSha256,
      ciphertextSha256: sha256Hex(encryptedBuffer),
    };
  } finally {
    zeroizeBuffer(keyBuf);
  }
}

/**
 * 解密本地加密多媒体二进制信封并验证完整性
 */
export function decryptMediaBuffer(
  encryptedBuffer: Buffer | Uint8Array,
  keyOrRing: SymmetricKeyInput | KeyRing,
  expectedAad?: string,
): Buffer {
  const buf = Buffer.from(encryptedBuffer);
  if (buf.length < 8 || !buf.subarray(0, 4).equals(MEDIA_ENVELOPE_MAGIC)) {
    throw new CryptoError('INVALID_CIPHERTEXT', '本地加密媒体文件头标识无效');
  }
  const headerLen = buf.readUInt32BE(4);
  if (headerLen === 0 || headerLen > MEDIA_HEADER_MAX_BYTES || 8 + headerLen > buf.length) {
    throw new CryptoError('INVALID_CIPHERTEXT', '本地加密媒体头长度非法');
  }

  let parsedHeader: MediaBinaryHeader;
  try {
    parsedHeader = JSON.parse(buf.subarray(8, 8 + headerLen).toString('utf8')) as MediaBinaryHeader;
  } catch (err) {
    throw new CryptoError('INVALID_CIPHERTEXT', '本地加密媒体头 JSON 解析失败', err);
  }

  if (
    parsedHeader.v !== 1 ||
    parsedHeader.alg !== 'aes-256-gcm' ||
    typeof parsedHeader.iv !== 'string' ||
    typeof parsedHeader.tag !== 'string' ||
    !Number.isInteger(parsedHeader.keyVersion)
  ) {
    throw new CryptoError('INVALID_CIPHERTEXT', '本地加密媒体头结构无效');
  }

  const iv = Buffer.from(parsedHeader.iv, 'base64');
  const tag = Buffer.from(parsedHeader.tag, 'base64');
  if (iv.length !== AES_GCM_IV_BYTES || tag.length !== AES_GCM_TAG_BYTES) {
    throw new CryptoError('INVALID_CIPHERTEXT', '本地加密媒体 IV 或 AuthTag 长度非法');
  }

  const effectiveAad = expectedAad ?? parsedHeader.aad;
  if (
    expectedAad !== undefined &&
    parsedHeader.aad !== undefined &&
    parsedHeader.aad !== expectedAad
  ) {
    throw new CryptoError('DECRYPTION_FAILED', '本地加密媒体 AAD 上下文不匹配');
  }

  const ciphertext = buf.subarray(8 + headerLen);
  const keyBuf = resolveKeyFromRing(keyOrRing, parsedHeader.keyVersion);
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, iv, {
      authTagLength: AES_GCM_TAG_BYTES,
    });
    if (effectiveAad !== undefined) {
      decipher.setAAD(Buffer.from(effectiveAad, 'utf8'));
    }
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch (err) {
    throw new CryptoError('DECRYPTION_FAILED', '本地加密媒体解密或完整性校验失败', err);
  } finally {
    zeroizeBuffer(keyBuf);
  }
}
