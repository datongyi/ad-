import { z } from 'zod';
import { generateKeyPairSync, randomBytes } from 'node:crypto';

export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DEPLOY_MODE: z.enum(['local_dev', 'hospital', 'center']).default('local_dev'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3100),

  // Pluggable infrastructure drivers
  DB_DRIVER: z.enum(['pglite', 'pg']).default('pglite'),
  DATABASE_URL: z.string().optional(),
  PGLITE_DATA_DIR: z.string().default('memory://'),

  CACHE_DRIVER: z.enum(['memory', 'redis']).default('memory'),
  REDIS_URL: z.string().optional(),

  STORAGE_DRIVER: z.enum(['local', 'minio']).default('local'),
  LOCAL_STORAGE_DIR: z.string().default('./.local-storage'),
  MINIO_ENDPOINT: z.string().default('127.0.0.1'),
  MINIO_PORT: z.coerce.number().int().default(9000),
  MINIO_USE_SSL: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  MINIO_ACCESS_KEY: z.string().default('minioadmin'),
  MINIO_SECRET_KEY: z.string().default('minioadmin'),
  MINIO_BUCKET: z.string().default('ad-media'),

  // Auth & Security
  JWT_ACCESS_SECRET: z.string().min(16).optional(),
  JWT_REFRESH_SECRET: z.string().min(16).optional(),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).default(900), // 15 min
  JWT_REFRESH_TTL_SECONDS: z.coerce.number().int().min(300).default(604800), // 7 days
  OFFLINE_WINDOW_DAYS: z.coerce.number().int().min(1).max(14).default(7),

  // Field-level PII encryption & pseudonyms (base64 32-byte keys in prod; ephemeral dev keys in local_dev/test)
  PII_MASTER_KEY_BASE64: z.string().optional(),
  PII_KEY_VERSION: z.coerce.number().int().min(1).default(1),
  PROJECT_PSEUDONYM_SALT: z.string().optional(),

  // Server signing & multi-hospital exchange keys (PEM strings; auto-generated in local_dev/test)
  HOSPITAL_CODE: z.string().default('HOSP-001'),
  HOSPITAL_NAME: z.string().default('知衡示范神经内科医院'),
  SIGNING_PRIVATE_KEY_PEM: z.string().optional(),
  SIGNING_PUBLIC_KEY_PEM: z.string().optional(),
  SIGNING_KEY_ID: z.string().default('hosp-001-ed25519-v1'),
  EXCHANGE_RSA_PRIVATE_KEY_PEM: z.string().optional(),
  EXCHANGE_RSA_PUBLIC_KEY_PEM: z.string().optional(),

  // Optional CORS & logging
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  SEED_DEFAULT_DATA: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? true : v !== 'false')),
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  deployMode: 'local_dev' | 'hospital' | 'center';
  host: string;
  port: number;
  dbDriver: 'pglite' | 'pg';
  databaseUrl?: string;
  pgliteDataDir: string;
  cacheDriver: 'memory' | 'redis';
  redisUrl?: string;
  storageDriver: 'local' | 'minio';
  localStorageDir: string;
  minio: {
    endpoint: string;
    port: number;
    useSsl: boolean;
    accessKey: string;
    secretKey: string;
    bucket: string;
  };
  jwt: {
    accessSecret: string;
    refreshSecret: string;
    accessTtlSeconds: number;
    refreshTtlSeconds: number;
    offlineWindowDays: number;
  };
  crypto: {
    piiKeyBuffer: Buffer;
    piiKeyVersion: number;
    projectPseudonymSalt: string;
    signingPrivateKeyPem: string;
    signingPublicKeyPem: string;
    signingKeyId: string;
    exchangeRsaPrivateKeyPem: string;
    exchangeRsaPublicKeyPem: string;
  };
  hospital: {
    code: string;
    name: string;
  };
  corsOrigins: string[];
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  seedDefaultData: boolean;
}

export function loadAppConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.parse(env);
  const isProd = parsed.NODE_ENV === 'production';

  if (isProd) {
    const missing: string[] = [];
    if (!parsed.JWT_ACCESS_SECRET) missing.push('JWT_ACCESS_SECRET');
    if (!parsed.JWT_REFRESH_SECRET) missing.push('JWT_REFRESH_SECRET');
    if (!parsed.PII_MASTER_KEY_BASE64) missing.push('PII_MASTER_KEY_BASE64');
    if (!parsed.PROJECT_PSEUDONYM_SALT) missing.push('PROJECT_PSEUDONYM_SALT');
    if (!parsed.SIGNING_PRIVATE_KEY_PEM || !parsed.SIGNING_PUBLIC_KEY_PEM) {
      missing.push('SIGNING_PRIVATE_KEY_PEM/SIGNING_PUBLIC_KEY_PEM');
    }
    if (parsed.DB_DRIVER === 'pg' && !parsed.DATABASE_URL) {
      missing.push('DATABASE_URL');
    }
    if (missing.length > 0) {
      throw new Error(`生产环境缺少必要安全环境变量: ${missing.join(', ')}`);
    }
  }

  let signingPrivateKeyPem = parsed.SIGNING_PRIVATE_KEY_PEM;
  let signingPublicKeyPem = parsed.SIGNING_PUBLIC_KEY_PEM;
  if (!signingPrivateKeyPem || !signingPublicKeyPem) {
    const ed = generateKeyPairSync('ed25519');
    signingPrivateKeyPem = ed.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    signingPublicKeyPem = ed.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  }

  let exchangeRsaPrivateKeyPem = parsed.EXCHANGE_RSA_PRIVATE_KEY_PEM;
  let exchangeRsaPublicKeyPem = parsed.EXCHANGE_RSA_PUBLIC_KEY_PEM;
  if (!exchangeRsaPrivateKeyPem || !exchangeRsaPublicKeyPem) {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 3072 });
    exchangeRsaPrivateKeyPem = rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    exchangeRsaPublicKeyPem = rsa.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  }

  const piiKeyBuffer = parsed.PII_MASTER_KEY_BASE64
    ? Buffer.from(parsed.PII_MASTER_KEY_BASE64, 'base64')
    : Buffer.from('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', 'hex');

  if (piiKeyBuffer.length !== 32) {
    throw new Error('PII_MASTER_KEY_BASE64 解码后必须为 32 字节（256-bit）');
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    deployMode: parsed.DEPLOY_MODE,
    host: parsed.HOST,
    port: parsed.PORT,
    dbDriver: parsed.DB_DRIVER,
    databaseUrl: parsed.DATABASE_URL,
    pgliteDataDir: parsed.PGLITE_DATA_DIR,
    cacheDriver: parsed.CACHE_DRIVER,
    redisUrl: parsed.REDIS_URL,
    storageDriver: parsed.STORAGE_DRIVER,
    localStorageDir: parsed.LOCAL_STORAGE_DIR,
    minio: {
      endpoint: parsed.MINIO_ENDPOINT,
      port: parsed.MINIO_PORT,
      useSsl: parsed.MINIO_USE_SSL,
      accessKey: parsed.MINIO_ACCESS_KEY,
      secretKey: parsed.MINIO_SECRET_KEY,
      bucket: parsed.MINIO_BUCKET,
    },
    jwt: {
      accessSecret: parsed.JWT_ACCESS_SECRET ?? `dev-access-${randomBytes(24).toString('hex')}`,
      refreshSecret: parsed.JWT_REFRESH_SECRET ?? `dev-refresh-${randomBytes(24).toString('hex')}`,
      accessTtlSeconds: parsed.JWT_ACCESS_TTL_SECONDS,
      refreshTtlSeconds: parsed.JWT_REFRESH_TTL_SECONDS,
      offlineWindowDays: parsed.OFFLINE_WINDOW_DAYS,
    },
    crypto: {
      piiKeyBuffer,
      piiKeyVersion: parsed.PII_KEY_VERSION,
      projectPseudonymSalt: parsed.PROJECT_PSEUDONYM_SALT ?? 'zhiheng-dev-pseudonym-salt-2026',
      signingPrivateKeyPem,
      signingPublicKeyPem,
      signingKeyId: parsed.SIGNING_KEY_ID,
      exchangeRsaPrivateKeyPem,
      exchangeRsaPublicKeyPem,
    },
    hospital: {
      code: parsed.HOSPITAL_CODE,
      name: parsed.HOSPITAL_NAME,
    },
    corsOrigins: parsed.CORS_ORIGINS.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    logLevel: parsed.NODE_ENV === 'test' ? 'silent' : parsed.LOG_LEVEL,
    seedDefaultData: parsed.SEED_DEFAULT_DATA,
  };
}
