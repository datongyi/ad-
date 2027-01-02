import Database from 'better-sqlite3-multiple-ciphers';
import { BetterSQLiteSession } from 'drizzle-orm/better-sqlite3/session';
import {
  createTableRelationsHelpers,
  extractTablesRelationalConfig,
  type ExtractTablesWithRelations,
  type RelationalSchemaConfig,
} from 'drizzle-orm/relations';
import { BaseSQLiteDatabase, SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';
import { applySqliteMigrations } from './migrations.js';
import { sqliteSchema, type SqliteSchema } from './schema.js';

export type SqlcipherDrizzleDb = BaseSQLiteDatabase<'sync', Database.RunResult, SqliteSchema>;

export class SqlcipherAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SqlcipherAuthError';
  }
}

export interface OpenEncryptedSqliteOptions {
  /** SQLite 文件路径，或 ':memory:' 用于纯内存测试 */
  filePath: string;
  /** 256-bit (64位十六进制) SQLCipher 4 加密主密钥 */
  encryptionKeyHex: string;
  /** 是否以只读模式打开（默认 false） */
  readonly?: boolean;
  /** 是否自动执行 12 表版本化迁移（默认 true，只读模式下自动跳过） */
  runMigrations?: boolean;
  /** 锁等待超时毫秒数（默认 5000ms） */
  busyTimeoutMs?: number;
}

export interface SqliteDatabaseHandle {
  readonly db: SqlcipherDrizzleDb;
  readonly raw: Database.Database;
  readonly appliedMigrations: readonly string[];
  /** 安全更换 SQLCipher 4 主密钥（用于密钥轮换） */
  rekey(newEncryptionKeyHex: string): void;
  /** 刷盘并关闭本地加密库连接 */
  close(): void;
}

const HEX_KEY_REGEX = /^[0-9a-fA-F]{64}$/;

function assertValidHexKey(hexKey: string): string {
  const normalized = hexKey.trim().toLowerCase();
  if (!HEX_KEY_REGEX.test(normalized)) {
    throw new SqlcipherAuthError('SQLCipher 4 主密钥格式无效：必须为 256-bit（64 位十六进制字符）');
  }
  return normalized;
}

/**
 * 打开并校验 Windows 11/10 本地 SQLCipher 4（AES-256-CBC + HMAC-SHA512）加密 SQLite 数据库
 */
export function openEncryptedSqlite(options: OpenEncryptedSqliteOptions): SqliteDatabaseHandle {
  const keyHex = assertValidHexKey(options.encryptionKeyHex);
  const raw = new Database(options.filePath, {
    readonly: options.readonly ?? false,
  });

  try {
    // 严格锁定 SQLCipher 4 加密算法（AES-256 + HMAC-SHA512 + PBKDF2-HMAC-SHA512）
    raw.pragma("cipher='sqlcipher'");
    raw.pragma('legacy=4');
    raw.pragma(`key="x'${keyHex}'"`);

    // 立即验证密钥有效性（错误密钥在此处立刻失败，避免后续静默异常）
    raw.prepare('SELECT count(*) AS cnt FROM sqlite_master').get();

    raw.pragma('foreign_keys = ON');
    raw.pragma(`busy_timeout = ${options.busyTimeoutMs ?? 5000}`);
    if (options.filePath !== ':memory:' && !options.readonly) {
      raw.pragma('journal_mode = WAL');
      raw.pragma('synchronous = NORMAL');
    }

    const appliedMigrations =
      options.runMigrations !== false && !options.readonly ? applySqliteMigrations(raw) : [];

    const dialect = new SQLiteSyncDialect();
    const tablesConfig = extractTablesRelationalConfig(sqliteSchema, createTableRelationsHelpers);
    const relationalSchema: RelationalSchemaConfig<ExtractTablesWithRelations<SqliteSchema>> = {
      fullSchema: sqliteSchema,
      schema: tablesConfig.tables as ExtractTablesWithRelations<SqliteSchema>,
      tableNamesMap: tablesConfig.tableNamesMap,
    };
    const session = new BetterSQLiteSession<SqliteSchema, ExtractTablesWithRelations<SqliteSchema>>(
      raw,
      dialect,
      relationalSchema,
    );
    const db: SqlcipherDrizzleDb = new BaseSQLiteDatabase<
      'sync',
      Database.RunResult,
      SqliteSchema,
      ExtractTablesWithRelations<SqliteSchema>
    >('sync', dialect, session, relationalSchema);

    return {
      db,
      raw,
      appliedMigrations,
      rekey(newEncryptionKeyHex: string) {
        const nextHex = assertValidHexKey(newEncryptionKeyHex);
        raw.pragma(`rekey="x'${nextHex}'"`);
      },
      close() {
        if (raw.open) {
          raw.close();
        }
      },
    };
  } catch (err) {
    if (raw.open) {
      raw.close();
    }
    const detail = err instanceof Error ? err.message : String(err);
    throw new SqlcipherAuthError(`SQLCipher 4 打开或校验密钥失败: ${detail}`);
  }
}
