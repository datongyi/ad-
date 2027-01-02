import crypto from 'node:crypto';
import zlib from 'node:zlib';
import type { ZodType } from 'zod';
import {
  EncryptedExchangeEnvelopeSchema,
  ExchangePackageManifestSchema,
  type EncryptedExchangeEnvelope,
  type ExchangePackageManifest,
} from '@ad/shared-types';
import { CryptoError } from './errors.js';
import { assertNoPiiLeak } from './pii-guard.js';
import {
  AES_GCM_IV_BYTES,
  AES_GCM_TAG_BYTES,
  canonicalJson,
  generateRandomKey256,
  sha256Hex,
  timingSafeEqualStrings,
  zeroizeBuffer,
} from './utils.js';

export const MIN_RSA_MODULUS_BITS = 3072;
const DEFAULT_MAX_UNZIPPED_BYTES = 128 * 1024 * 1024; // 128 MiB 防压缩炸弹上限

export interface KeyPairPem {
  publicKeyPem: string;
  privateKeyPem: string;
  keyFingerprint: string;
}

/**
 * 生成发送医院 Ed25519 签名密钥对（仅存于发件院服务器，公钥登记于 hospitals.public_key）
 */
export function generateHospitalSigningKeyPair(): KeyPairPem {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
    keyFingerprint: sha256Hex(publicKey),
  };
}

/**
 * 生成多中心汇总端 RSA-OAEP-SHA256 加密密钥对（≥3072-bit，私钥严禁拷贝至任何发件医院）
 */
export function generateCenterEncryptionKeyPair(modulusLength = MIN_RSA_MODULUS_BITS): KeyPairPem {
  if (!Number.isInteger(modulusLength) || modulusLength < MIN_RSA_MODULUS_BITS) {
    throw new CryptoError('INVALID_KEY', `RSA-OAEP 密钥长度不得低于 ${MIN_RSA_MODULUS_BITS} 位`);
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
    keyFingerprint: sha256Hex(publicKey),
  };
}

function assertRsaKeyStrength(keyObject: crypto.KeyObject): void {
  if (keyObject.asymmetricKeyType !== 'rsa') {
    throw new CryptoError('INVALID_KEY', '封装会话密钥必须使用 RSA 公私钥');
  }
  const modulusLength = keyObject.asymmetricKeyDetails?.modulusLength ?? 0;
  if (modulusLength < MIN_RSA_MODULUS_BITS) {
    throw new CryptoError(
      'INVALID_KEY',
      `RSA 密钥位数（${modulusLength}）低于安全基线 ${MIN_RSA_MODULUS_BITS} 位`,
    );
  }
}

function buildEnvelopeSigningTranscript(params: {
  version: number;
  packageId: string;
  sourceHospitalCode: string;
  signingKeyId: string;
  manifestCanonical: string;
  encryptedDekBase64: string;
  ivBase64: string;
  authTagBase64: string;
  ciphertextBase64: string;
}): Buffer {
  const parts = [
    `v${params.version}`,
    'rsa-oaep-sha256',
    'aes-256-gcm',
    'ed25519',
    params.packageId,
    params.sourceHospitalCode,
    params.signingKeyId,
    sha256Hex(params.manifestCanonical),
    sha256Hex(params.encryptedDekBase64),
    sha256Hex(params.ivBase64),
    sha256Hex(params.authTagBase64),
    sha256Hex(params.ciphertextBase64),
  ];
  return Buffer.from(parts.join('|'), 'utf8');
}

export interface SealExchangePackageParams<T> {
  manifest: ExchangePackageManifest;
  payload: T;
  /** 仅需汇总中心 RSA 公钥，发件医院绝不持有中心私钥 */
  recipientRsaPublicKeyPem: string;
  /** 发件医院独立 Ed25519 签名私钥 */
  senderEd25519PrivateKeyPem: string;
  signingKeyId: string;
  /** 可选开启封包前二次 PII 泄露扫描兜底（防误放行姓名/证件号/手机号/住址/病案号） */
  enforcePiiScan?: boolean;
}

/**
 * 封装跨医院离线加密交换包（纯 Node.js node:crypto 标准数字信封）：
 * 1) Gzip 压缩脱敏载荷
 * 2) 随机 256-bit DEK + AES-256-GCM 加密（AAD 绑定规范化 manifest）
 * 3) 接收方 RSA-OAEP-SHA256 公钥封装会话 DEK
 * 4) 发送医院 Ed25519 私钥签名信封头与密文摘要
 */
export function sealExchangePackage<T>(
  params: SealExchangePackageParams<T>,
): EncryptedExchangeEnvelope {
  const manifest = ExchangePackageManifestSchema.parse(params.manifest);
  if (params.enforcePiiScan) {
    assertNoPiiLeak(params.payload);
  }
  const manifestCanonical = canonicalJson(manifest);

  let recipientPubKey: crypto.KeyObject;
  let senderPrivKey: crypto.KeyObject;
  try {
    recipientPubKey = crypto.createPublicKey(params.recipientRsaPublicKeyPem);
    assertRsaKeyStrength(recipientPubKey);
  } catch (err) {
    if (err instanceof CryptoError) throw err;
    throw new CryptoError('INVALID_KEY', '接收方 RSA 公钥格式无效', err);
  }

  try {
    senderPrivKey = crypto.createPrivateKey(params.senderEd25519PrivateKeyPem);
    if (senderPrivKey.asymmetricKeyType !== 'ed25519') {
      throw new CryptoError('INVALID_KEY', '发件院签名私钥必须为 Ed25519 类型');
    }
  } catch (err) {
    if (err instanceof CryptoError) throw err;
    throw new CryptoError('INVALID_KEY', '发件院 Ed25519 私钥格式无效', err);
  }

  const dek = generateRandomKey256();
  const iv = crypto.randomBytes(AES_GCM_IV_BYTES);

  try {
    const payloadJson = Buffer.from(JSON.stringify(params.payload), 'utf8');
    const compressed = zlib.gzipSync(payloadJson);

    const cipher = crypto.createCipheriv('aes-256-gcm', dek, iv, {
      authTagLength: AES_GCM_TAG_BYTES,
    });
    cipher.setAAD(Buffer.from(manifestCanonical, 'utf8'));
    const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const encryptedDek = crypto.publicEncrypt(
      {
        key: recipientPubKey,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      dek,
    );

    const encryptedDekBase64 = encryptedDek.toString('base64');
    const ivBase64 = iv.toString('base64');
    const authTagBase64 = authTag.toString('base64');
    const ciphertextBase64 = ciphertext.toString('base64');

    const transcript = buildEnvelopeSigningTranscript({
      version: 1,
      packageId: manifest.packageId,
      sourceHospitalCode: manifest.sourceHospitalCode,
      signingKeyId: params.signingKeyId,
      manifestCanonical,
      encryptedDekBase64,
      ivBase64,
      authTagBase64,
      ciphertextBase64,
    });
    const signature = crypto.sign(null, transcript, senderPrivKey);

    return EncryptedExchangeEnvelopeSchema.parse({
      version: 1,
      packageId: manifest.packageId,
      sourceHospitalCode: manifest.sourceHospitalCode,
      keyWrapAlg: 'rsa-oaep-sha256',
      cipherAlg: 'aes-256-gcm',
      sigAlg: 'ed25519',
      manifest,
      encryptedDekBase64,
      ivBase64,
      authTagBase64,
      ciphertextBase64,
      signatureBase64: signature.toString('base64'),
      signingKeyId: params.signingKeyId,
    });
  } finally {
    zeroizeBuffer(dek);
  }
}

export interface OpenExchangePackageParams<T = unknown> {
  envelope: EncryptedExchangeEnvelope;
  /** 汇总端登记的发件院 Ed25519 公钥（hospitals.public_key） */
  senderEd25519PublicKeyPem: string;
  /** 汇总中心专属 RSA 解密私钥 */
  recipientRsaPrivateKeyPem: string;
  /** 防重放检查：已导入过的 packageId 集合或查询回调 */
  seenPackageIds?: ReadonlySet<string> | ((packageId: string) => boolean);
  /** 可选载荷 Zod Schema 强校验 */
  payloadSchema?: ZodType<T>;
  maxUnzippedBytes?: number;
}

export interface OpenedExchangePackage<T = unknown> {
  manifest: ExchangePackageManifest;
  payload: T;
}

/**
 * 解封跨医院离线加密交换包（严格防重放 + 先验签再解密）：
 * 1) 校验结构与 packageId 幂等防重放
 * 2) 先验 Ed25519 签名（篡改/伪造立即拒收，绝不先碰 RSA 解密）
 * 3) 用中心 RSA-OAEP-SHA256 私钥解封 DEK
 * 4) AES-256-GCM 解密并校验 manifest AAD 与 AuthTag -> 安全 Gunzip -> 可选 Zod 校验
 */
export function openExchangePackage<T = unknown>(
  params: OpenExchangePackageParams<T>,
): OpenedExchangePackage<T> {
  const parsed = EncryptedExchangeEnvelopeSchema.safeParse(params.envelope);
  if (!parsed.success) {
    throw new CryptoError('INVALID_ENVELOPE', '跨院加密交换包信封结构无效', parsed.error);
  }
  const env = parsed.data;

  if (
    env.packageId !== env.manifest.packageId ||
    env.sourceHospitalCode !== env.manifest.sourceHospitalCode
  ) {
    throw new CryptoError('INVALID_ENVELOPE', '信封头与 manifest 元数据不一致');
  }

  // Step 1: 防重放检查
  if (params.seenPackageIds !== undefined) {
    const isReplay =
      typeof params.seenPackageIds === 'function'
        ? params.seenPackageIds(env.packageId)
        : params.seenPackageIds.has(env.packageId);
    if (isReplay) {
      throw new CryptoError('REPLAY_DETECTED', `检测到重复导入的交换包 packageId=${env.packageId}`);
    }
  }

  // Step 2: 强制先验 Ed25519 签名（篡改或伪造来源在接触 RSA 解密前即被拦截）
  let senderPubKey: crypto.KeyObject;
  try {
    senderPubKey = crypto.createPublicKey(params.senderEd25519PublicKeyPem);
    if (senderPubKey.asymmetricKeyType !== 'ed25519') {
      throw new CryptoError('INVALID_KEY', '发件院验签公钥必须为 Ed25519 类型');
    }
  } catch (err) {
    if (err instanceof CryptoError) throw err;
    throw new CryptoError('INVALID_KEY', '发件院 Ed25519 公钥格式无效', err);
  }

  const manifestCanonical = canonicalJson(env.manifest);
  const transcript = buildEnvelopeSigningTranscript({
    version: env.version,
    packageId: env.packageId,
    sourceHospitalCode: env.sourceHospitalCode,
    signingKeyId: env.signingKeyId,
    manifestCanonical,
    encryptedDekBase64: env.encryptedDekBase64,
    ivBase64: env.ivBase64,
    authTagBase64: env.authTagBase64,
    ciphertextBase64: env.ciphertextBase64,
  });

  const sigBuf = Buffer.from(env.signatureBase64, 'base64');
  const sigValid = crypto.verify(null, transcript, senderPubKey, sigBuf);
  if (!sigValid) {
    throw new CryptoError('SIGNATURE_INVALID', '跨院交换包 Ed25519 数字签名校验失败，拒绝解密');
  }

  // Step 3: RSA-OAEP-SHA256 解封会话 DEK
  let recipientPrivKey: crypto.KeyObject;
  try {
    recipientPrivKey = crypto.createPrivateKey(params.recipientRsaPrivateKeyPem);
    assertRsaKeyStrength(recipientPrivKey);
  } catch (err) {
    if (err instanceof CryptoError) throw err;
    throw new CryptoError('INVALID_KEY', '接收方 RSA 私钥格式无效', err);
  }

  let dek: Buffer;
  try {
    dek = crypto.privateDecrypt(
      {
        key: recipientPrivKey,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      Buffer.from(env.encryptedDekBase64, 'base64'),
    );
  } catch (err) {
    throw new CryptoError('DECRYPTION_FAILED', 'RSA-OAEP-SHA256 解封会话密钥失败', err);
  }

  // Step 4: AES-256-GCM 解密 + AAD 校验 + 安全解压
  try {
    const iv = Buffer.from(env.ivBase64, 'base64');
    const authTag = Buffer.from(env.authTagBase64, 'base64');
    const ciphertext = Buffer.from(env.ciphertextBase64, 'base64');
    if (iv.length !== AES_GCM_IV_BYTES || authTag.length !== AES_GCM_TAG_BYTES) {
      throw new CryptoError('INVALID_ENVELOPE', '信封 IV 或 AuthTag 长度非法');
    }

    const decipher = crypto.createDecipheriv('aes-256-gcm', dek, iv, {
      authTagLength: AES_GCM_TAG_BYTES,
    });
    decipher.setAAD(Buffer.from(manifestCanonical, 'utf8'));
    decipher.setAuthTag(authTag);

    const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const unzipped = zlib.gunzipSync(compressed, {
      maxOutputLength: params.maxUnzippedBytes ?? DEFAULT_MAX_UNZIPPED_BYTES,
    });
    const rawPayload = JSON.parse(unzipped.toString('utf8')) as unknown;
    const payload = params.payloadSchema
      ? params.payloadSchema.parse(rawPayload)
      : (rawPayload as T);

    return {
      manifest: env.manifest,
      payload,
    };
  } catch (err) {
    if (err instanceof CryptoError) throw err;
    throw new CryptoError('DECRYPTION_FAILED', '交换包载荷解密或解压校验失败', err);
  } finally {
    zeroizeBuffer(dek);
  }
}

export interface SignedSnapshotResult {
  signedHash: string;
  signedSignature: string;
}

/**
 * 临床复核签核：对冻结评估快照计算规范 SHA-256 摘要并加签服务端 Ed25519 数字签名
 */
export function signAssessmentSnapshot(
  snapshot: unknown,
  serverEd25519PrivateKeyPem: string,
): SignedSnapshotResult {
  let privKey: crypto.KeyObject;
  try {
    privKey = crypto.createPrivateKey(serverEd25519PrivateKeyPem);
    if (privKey.asymmetricKeyType !== 'ed25519') {
      throw new CryptoError('INVALID_KEY', '评估签核私钥必须为 Ed25519 类型');
    }
  } catch (err) {
    if (err instanceof CryptoError) throw err;
    throw new CryptoError('INVALID_KEY', '评估签核私钥格式无效', err);
  }

  const canonical = canonicalJson(snapshot);
  const signedHash = sha256Hex(canonical);
  const signature = crypto.sign(null, Buffer.from(signedHash, 'utf8'), privKey);
  return {
    signedHash,
    signedSignature: signature.toString('base64'),
  };
}

/**
 * 验真临床评估复核签核快照的哈希与 Ed25519 数字签名
 */
export function verifyAssessmentSnapshot(
  snapshot: unknown,
  signedHash: string,
  signedSignature: string,
  serverEd25519PublicKeyPem: string,
): boolean {
  const computedHash = sha256Hex(canonicalJson(snapshot));
  if (!timingSafeEqualStrings(computedHash, signedHash.toLowerCase())) {
    return false;
  }
  try {
    const pubKey = crypto.createPublicKey(serverEd25519PublicKeyPem);
    if (pubKey.asymmetricKeyType !== 'ed25519') {
      return false;
    }
    return crypto.verify(
      null,
      Buffer.from(computedHash, 'utf8'),
      pubKey,
      Buffer.from(signedSignature, 'base64'),
    );
  } catch {
    return false;
  }
}
