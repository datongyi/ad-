import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type { PgSchema } from './schema.js';

export type AnyPgDrizzleDb = PgDatabase<PgQueryResultHKT, PgSchema>;

/**
 * 全部需要强制行级安全隔离（hospital_id RLS）的 10 张业务表
 */
export const PG_TENANT_RLS_TABLES = [
  'users',
  'patients',
  'patient_pii',
  'visits',
  'assessments',
  'answer_events',
  'assessment_scores',
  'media_files',
  'sync_outbox_conflicts',
  'audit_logs',
] as const;

/**
 * PostgreSQL 17 生产安全加固、单调同步序列、覆盖索引、只增审计锁与行级安全（RLS）DDL
 */
export const PG_RLS_AND_SECURITY_STATEMENTS: readonly string[] = [
  // 1. 服务端单调同步游标序列（支撑 GET /api/v1/sync/pull?cursor=last_seq）
  `CREATE SEQUENCE IF NOT EXISTS ad_sync_seq AS BIGINT START WITH 1 INCREMENT BY 1`,

  // 2. 统计覆盖索引（10 万+ 评估直读无需回表，支撑 DB 索引层 p95 < 100ms）
  `CREATE INDEX IF NOT EXISTS idx_scores_hosp_scale_total_inc
    ON assessment_scores (hospital_id, scale_code, total_score)
    INCLUDE (needs_review, cutoff_flag)`,

  // 3. 不可篡改审计日志触发器（在 PGlite 与生产 PG 17 均彻底封堵 UPDATE / DELETE）
  `CREATE OR REPLACE FUNCTION fn_prevent_audit_log_mutation()
   RETURNS TRIGGER AS $$
   BEGIN
     RAISE EXCEPTION 'audit_logs is append-only: % is forbidden', TG_OP
       USING ERRCODE = '42501';
   END;
   $$ LANGUAGE plpgsql`,

  `DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs`,
  `CREATE TRIGGER trg_audit_logs_immutable
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_audit_log_mutation()`,

  // 4. 创建非超管应用角色 ad_app_user（使 RLS 与只增审计权限在开发/测试/生产全环境真实生效）
  `DO $$
   BEGIN
     IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ad_app_user') THEN
       CREATE ROLE ad_app_user NOLOGIN NOBYPASSRLS;
     END IF;
   END $$`,

  `GRANT USAGE ON SCHEMA public TO ad_app_user`,
  `GRANT USAGE, SELECT ON SEQUENCE ad_sync_seq TO ad_app_user`,
  `GRANT SELECT, INSERT, UPDATE, DELETE ON
    hospitals,
    users,
    patients,
    patient_pii,
    visits,
    scale_versions,
    assessments,
    answer_events,
    assessment_scores,
    media_files,
    sync_outbox_conflicts
   TO ad_app_user`,
  // 审计表仅授 INSERT / SELECT，彻底收回 UPDATE / DELETE / TRUNCATE
  `REVOKE ALL ON TABLE audit_logs FROM ad_app_user`,
  `GRANT SELECT, INSERT ON TABLE audit_logs TO ad_app_user`,

  // 5. 为 10 张分院业务表启用并强制 RLS 策略（按事务内 SET LOCAL app.current_hospital_id 过滤）
  ...PG_TENANT_RLS_TABLES.flatMap((tableName) => [
    `ALTER TABLE ${tableName} ENABLE ROW LEVEL SECURITY`,
    `ALTER TABLE ${tableName} FORCE ROW LEVEL SECURITY`,
    `DROP POLICY IF EXISTS tenant_isolation_policy ON ${tableName}`,
    `CREATE POLICY tenant_isolation_policy ON ${tableName}
      USING (
        current_setting('app.bypass_rls', true) = 'on'
        OR hospital_id = NULLIF(current_setting('app.current_hospital_id', true), '')::uuid
      )
      WITH CHECK (
        current_setting('app.bypass_rls', true) = 'on'
        OR hospital_id = NULLIF(current_setting('app.current_hospital_id', true), '')::uuid
      )`,
  ]),
];

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * 在连接池安全的单事务内绑定当前院区上下文并激活 PostgreSQL 17 RLS（SET LOCAL，事务结束自动归位）
 */
export async function withHospitalTx<T>(
  db: AnyPgDrizzleDb,
  hospitalId: string,
  fn: (tx: AnyPgDrizzleDb) => Promise<T>,
): Promise<T> {
  if (!UUID_REGEX.test(hospitalId)) {
    throw new Error(`非法 hospitalId 格式，拒绝绑定 RLS 上下文: ${hospitalId}`);
  }
  return db.transaction(async (tx) => {
    // 若当前连接为超管（如 PGlite / 本机开发），临时降权至 ad_app_user 使 RLS 真实生效
    await tx.execute(
      sql.raw(`DO $$
        BEGIN
          IF current_user <> 'ad_app_user' AND pg_has_role(current_user, 'ad_app_user', 'MEMBER') THEN
            SET LOCAL ROLE ad_app_user;
          END IF;
        END $$`),
    );
    await tx.execute(sql`SELECT set_config('app.bypass_rls', 'off', true)`);
    await tx.execute(sql`SELECT set_config('app.current_hospital_id', ${hospitalId}, true)`);
    return fn(tx as unknown as AnyPgDrizzleDb);
  });
}

/**
 * 系统级跨院事务（用于登录查账号、管理员建院区、多中心汇总导入等明确放行场景）
 */
export async function withSystemBypassTx<T>(
  db: AnyPgDrizzleDb,
  fn: (tx: AnyPgDrizzleDb) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.bypass_rls', 'on', true)`);
    return fn(tx as unknown as AnyPgDrizzleDb);
  });
}

/**
 * 分配服务端全局单调递增同步序号 sync_seq（供 sync/push 与联网常规 REST 写接口同事务落盘）
 */
export async function allocateSyncSeq(executor: AnyPgDrizzleDb): Promise<number> {
  const result = await executor.execute(sql`SELECT nextval('ad_sync_seq')::bigint AS seq`);
  const rows = (result as unknown as { rows?: Array<{ seq: string | number }> }).rows;
  const first = rows?.[0];
  if (!first) {
    throw new Error('无法分配 ad_sync_seq 单调同步序号');
  }
  return Number(first.seq);
}
