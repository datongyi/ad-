export type CryptoErrorCode =
  | 'INVALID_KEY'
  | 'INVALID_CIPHERTEXT'
  | 'DECRYPTION_FAILED'
  | 'UNKNOWN_KEY_VERSION'
  | 'INVALID_PASSWORD'
  | 'WEAK_PASSWORD'
  | 'KEY_SLOT_EXPIRED'
  | 'DPAPI_REQUIRED'
  | 'DPAPI_FAILED'
  | 'INVALID_ENVELOPE'
  | 'SIGNATURE_INVALID'
  | 'REPLAY_DETECTED'
  | 'INVALID_SALT'
  | 'AUDIT_CHAIN_BROKEN'
  | 'TOKEN_INVALID'
  | 'TOKEN_EXPIRED'
  | 'TOKEN_REVOKED'
  | 'ROLE_MISMATCH'
  | 'SCOPE_MISMATCH'
  | 'PAIR_CODE_LOCKED'
  | 'PII_LEAK_DETECTED';

export class CryptoError extends Error {
  public readonly code: CryptoErrorCode;

  public constructor(code: CryptoErrorCode, message: string, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'CryptoError';
    this.code = code;
  }
}
