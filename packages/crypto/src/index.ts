export { CryptoError, type CryptoErrorCode } from './errors.js';

export {
  AES_256_KEY_BYTES,
  AES_GCM_IV_BYTES,
  AES_GCM_TAG_BYTES,
  canonicalJson,
  generateOpaqueToken,
  generatePairingCode,
  generateRandomKey256,
  generateRandomKey256Hex,
  hashOpaqueToken,
  normalizeAes256Key,
  sha256Buffer,
  sha256Hex,
  timingSafeEqualStrings,
  zeroizeBuffer,
} from './utils.js';

export {
  DEFAULT_PASSWORD_HASH_OPTIONS,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  hashPassword,
  needsPasswordRehash,
  validatePasswordStrength,
  verifyPassword,
  type PasswordHashOptions,
  type PasswordStrengthResult,
} from './password.js';

export {
  decryptAesGcm,
  decryptFieldFromString,
  decryptMediaBuffer,
  decryptPatientPii,
  encryptAesGcm,
  encryptFieldToString,
  encryptMediaBuffer,
  encryptPatientPii,
  reencryptPatientPii,
  type EncryptPatientPiiParams,
  type EncryptedMediaResult,
  type KeyRing,
  type SymmetricKeyInput,
} from './field-cipher.js';

export {
  MIN_PROJECT_SALT_BYTES,
  generateProjectSaltHex,
  generateResearchCode,
  verifyResearchCode,
  type ResearchCodeParams,
} from './pseudonym.js';

export {
  LocalDekSession,
  createLocalUserKeySlot,
  dekToSqlCipherHexKey,
  generateSqlCipherDek,
  rotateLocalUserKeySlotPassword,
  unlockLocalUserKeySlot,
  type CreateLocalUserKeySlotParams,
  type CreatedLocalKeySlot,
  type DpapiAdapter,
  type KeySlotKdf,
  type KeySlotKdfOptions,
  type UnlockLocalUserKeySlotParams,
} from './key-slots.js';

export {
  MIN_RSA_MODULUS_BITS,
  generateCenterEncryptionKeyPair,
  generateHospitalSigningKeyPair,
  openExchangePackage,
  sealExchangePackage,
  signAssessmentSnapshot,
  verifyAssessmentSnapshot,
  type KeyPairPem,
  type OpenExchangePackageParams,
  type OpenedExchangePackage,
  type SealExchangePackageParams,
  type SignedSnapshotResult,
} from './envelope.js';

export {
  GENESIS_AUDIT_HASH,
  computeAuditRecordHash,
  verifyAuditChain,
  type AuditChainRecord,
  type AuditChainVerificationResult,
} from './audit-chain.js';

export {
  DEFAULT_INFORMANT_ALLOWED_SCALES,
  DEFAULT_MAX_PAIR_ATTEMPTS,
  DEFAULT_PAIRING_TTL_SECONDS,
  MIN_PAIRING_SECRET_BYTES,
  OneTimePairingGuard,
  PairingSessionClaimsSchema,
  derivePairCodeLookupKey,
  issuePairingToken,
  verifyPairingToken,
  type IssuePairingTokenParams,
  type IssuedPairingToken,
  type PairingSessionClaims,
  type VerifiedPairingToken,
  type VerifyPairingTokenParams,
} from './pairing-token.js';

export {
  FORBIDDEN_PII_FIELD_NAMES,
  assertNoPiiLeak,
  scanPayloadForPiiLeaks,
  type PiiLeakFinding,
  type PiiScanResult,
  type ScanPiiLeaksOptions,
} from './pii-guard.js';
