import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import { Pool, type PoolConfig } from 'pg';
import { applyPgMigrations, type RawPgSqlRunner } from './migrations.js';
import type { AnyPgDrizzleDb } from './rls.js';
import { pgSchema, type PgSchema } from './schema.js';

export interface CreatePgPoolOptions {
  connectionString: string;
  maxConnections?: number;
  ssl?: PoolConfig['ssl'];
  runMigrations?: boolean;
}

export interface CreatePgliteOptions {
  /** 目录路径（持久化本机零 Docker 开发库），留空或 'memory://' 为纯内存 */
  dataDir?: string;
  runMigrations?: boolean;
}

export interface PgDatabaseHandle {
  readonly kind: 'pg' | 'pglite';
  readonly db: AnyPgDrizzleDb;
  readonly appliedMigrations: readonly string[];
  /** 执行原始只读/运维 SQL（如健康检查） */
  executeRaw(sqlText: string, params?: readonly unknown[]): Promise<Record<string, unknown>[]>;
  /** 释放连接池或关闭嵌入式 PGlite 实例 */
  close(): Promise<void>;
}

export interface PgPoolHandle extends PgDatabaseHandle {
  readonly kind: 'pg';
  readonly db: NodePgDatabase<PgSchema>;
  readonly pool: Pool;
}

export interface PgliteHandle extends PgDatabaseHandle {
  readonly kind: 'pglite';
  readonly db: PgliteDatabase<PgSchema>;
  readonly pglite: PGlite;
}

/**
 * 创建标准医院生产 PostgreSQL 17（兼容 16）连接池客户端
 */
export async function createPgPoolClient(options: CreatePgPoolOptions): Promise<PgPoolHandle> {
  const pool = new Pool({
    connectionString: options.connectionString,
    max: options.maxConnections ?? 20,
    ssl: options.ssl,
  });

  const runner: RawPgSqlRunner = {
    async query(sqlText: string, params?: readonly unknown[]) {
      const res = await pool.query(sqlText, params ? [...params] : undefined);
      return { rows: res.rows as Record<string, unknown>[] };
    },
  };

  try {
    const appliedMigrations =
      options.runMigrations !== false ? await applyPgMigrations(runner) : [];
    const db = drizzlePg(pool, { schema: pgSchema });
    return {
      kind: 'pg',
      db,
      pool,
      appliedMigrations,
      async executeRaw(sqlText: string, params?: readonly unknown[]) {
        const res = await runner.query(sqlText, params);
        return res.rows;
      },
      async close() {
        await pool.end();
      },
    };
  } catch (err) {
    await pool.end();
    throw err;
  }
}

/**
 * 创建零 Docker 本机开发/测试用嵌入式 PostgreSQL 17.5（PGlite）客户端
 */
export async function createPgliteClient(options: CreatePgliteOptions = {}): Promise<PgliteHandle> {
  const pglite =
    options.dataDir && options.dataDir !== 'memory://' ? new PGlite(options.dataDir) : new PGlite();
  await pglite.waitReady;

  const runner: RawPgSqlRunner = {
    async query(sqlText: string, params?: readonly unknown[]) {
      const res = await pglite.query(sqlText, params ? [...params] : undefined);
      return { rows: res.rows as Record<string, unknown>[] };
    },
  };

  try {
    const appliedMigrations =
      options.runMigrations !== false ? await applyPgMigrations(runner) : [];
    const db = drizzlePglite(pglite, { schema: pgSchema });
    return {
      kind: 'pglite',
      db,
      pglite,
      appliedMigrations,
      async executeRaw(sqlText: string, params?: readonly unknown[]) {
        const res = await runner.query(sqlText, params);
        return res.rows;
      },
      async close() {
        await pglite.close();
      },
    };
  } catch (err) {
    await pglite.close();
    throw err;
  }
}

export type CreatePgClientConfig =
  ({ mode: 'pg' } & CreatePgPoolOptions) | ({ mode: 'pglite' } & CreatePgliteOptions);

/**
 * 可插拔 PostgreSQL 工厂：按配置无缝切换生产 PostgreSQL 17 或零 Docker PGlite 17.5
 */
export async function createPgClient(config: CreatePgClientConfig): Promise<PgDatabaseHandle> {
  if (config.mode === 'pg') {
    return createPgPoolClient(config);
  }
  return createPgliteClient(config);
}
