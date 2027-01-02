import { PG_RLS_AND_SECURITY_STATEMENTS } from './rls.js';

export interface PgMigrationRecord {
  id: string;
  description: string;
  statements: readonly string[];
}

/**
 * 与 drizzle/pg 生成结果完全一致的 PostgreSQL 17 版本化迁移脚本（含 RLS 与只增审计）
 */
export const PG_MIGRATIONS: readonly PgMigrationRecord[] = [
  {
    id: '0000_initial_12_tables',
    description: 'Create 12 canonical PostgreSQL 17 tables, constraints, and composite indexes',
    statements: [
      `CREATE TABLE IF NOT EXISTS hospitals (
        id UUID PRIMARY KEY NOT NULL,
        code VARCHAR(32) NOT NULL UNIQUE,
        name VARCHAR(128) NOT NULL,
        public_key TEXT,
        rsa_public_key TEXT,
        status VARCHAR(16) NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY NOT NULL,
        hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        username VARCHAR(64) NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        display_name VARCHAR(64) NOT NULL,
        role_code VARCHAR(32) NOT NULL,
        failed_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TIMESTAMPTZ,
        status VARCHAR(16) NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_users_hosp_role ON users (hospital_id, role_code)`,
      `CREATE TABLE IF NOT EXISTS patients (
        id UUID PRIMARY KEY NOT NULL,
        hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        local_mrn VARCHAR(64) NOT NULL,
        research_code VARCHAR(128) NOT NULL UNIQUE,
        gender VARCHAR(16) NOT NULL,
        birth_year INTEGER NOT NULL,
        edu_years REAL NOT NULL,
        edu_level VARCHAR(32) NOT NULL,
        default_informant_relation VARCHAR(64),
        consent_research BOOLEAN NOT NULL DEFAULT TRUE,
        consent_withdrawn_at TIMESTAMPTZ,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_patients_hosp_mrn ON patients (hospital_id, local_mrn)`,
      `CREATE INDEX IF NOT EXISTS idx_patients_hosp_updated ON patients (hospital_id, updated_at)`,
      `CREATE TABLE IF NOT EXISTS patient_pii (
        patient_id UUID PRIMARY KEY NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
        hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        full_name_enc TEXT NOT NULL,
        birth_date_enc TEXT NOT NULL,
        id_card_enc TEXT,
        phone_enc TEXT,
        address_enc TEXT,
        informant_contact_enc TEXT,
        key_version INTEGER NOT NULL DEFAULT 1,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_patient_pii_hosp ON patient_pii (hospital_id)`,
      `CREATE TABLE IF NOT EXISTS visits (
        id UUID PRIMARY KEY NOT NULL,
        hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
        visit_no INTEGER NOT NULL,
        visit_code VARCHAR(64) NOT NULL,
        visit_date DATE NOT NULL,
        age_at_visit REAL NOT NULL,
        bundle_code VARCHAR(32),
        informant_relation VARCHAR(64),
        status VARCHAR(24) NOT NULL DEFAULT 'in_progress',
        version INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_visits_hosp_pat_no ON visits (hospital_id, patient_id, visit_no)`,
      `CREATE INDEX IF NOT EXISTS idx_visits_hosp_pat_date ON visits (hospital_id, patient_id, visit_date)`,
      `CREATE TABLE IF NOT EXISTS scale_versions (
        id UUID PRIMARY KEY NOT NULL,
        scale_code VARCHAR(64) NOT NULL,
        scale_name VARCHAR(128) NOT NULL,
        version VARCHAR(32) NOT NULL,
        schema_json JSONB NOT NULL,
        scoring_rules_json JSONB NOT NULL,
        checksum_sha256 VARCHAR(64) NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_scale_versions_code_ver ON scale_versions (scale_code, version)`,
      `CREATE TABLE IF NOT EXISTS assessments (
        id UUID PRIMARY KEY NOT NULL,
        hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        visit_id UUID NOT NULL REFERENCES visits(id) ON DELETE RESTRICT,
        patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
        scale_version_id UUID NOT NULL REFERENCES scale_versions(id) ON DELETE RESTRICT,
        scale_code VARCHAR(64) NOT NULL,
        rater_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        second_rater_id UUID REFERENCES users(id) ON DELETE RESTRICT,
        reviewer_id UUID REFERENCES users(id) ON DELETE RESTRICT,
        delivery_mode VARCHAR(32) NOT NULL DEFAULT 'clinician_direct',
        status VARCHAR(24) NOT NULL DEFAULT 'draft',
        last_item_code VARCHAR(64),
        paused_at TIMESTAMPTZ,
        elapsed_ms INTEGER NOT NULL DEFAULT 0,
        signed_hash TEXT,
        signed_signature TEXT,
        signed_at TIMESTAMPTZ,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_assess_hosp_status_upd ON assessments (hospital_id, status, updated_at)`,
      `CREATE INDEX IF NOT EXISTS idx_assess_hosp_pat_upd ON assessments (hospital_id, patient_id, updated_at)`,
      `CREATE INDEX IF NOT EXISTS idx_assess_hosp_visit_scale ON assessments (hospital_id, visit_id, scale_code)`,
      `CREATE TABLE IF NOT EXISTS answer_events (
        id UUID PRIMARY KEY NOT NULL,
        hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        assessment_id UUID NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
        item_code VARCHAR(64) NOT NULL,
        answer_status VARCHAR(32) NOT NULL,
        raw_value JSONB,
        item_score NUMERIC(10, 4),
        prompt_level INTEGER,
        response_ms INTEGER,
        is_current BOOLEAN NOT NULL DEFAULT TRUE,
        actor_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_answer_current ON answer_events (assessment_id, item_code) WHERE is_current = true`,
      `CREATE INDEX IF NOT EXISTS idx_answer_hosp_item ON answer_events (hospital_id, item_code)`,
      `CREATE INDEX IF NOT EXISTS idx_answer_assess_created ON answer_events (assessment_id, created_at)`,
      `CREATE TABLE IF NOT EXISTS assessment_scores (
        id UUID PRIMARY KEY NOT NULL,
        hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        assessment_id UUID NOT NULL UNIQUE REFERENCES assessments(id) ON DELETE CASCADE,
        scale_code VARCHAR(64) NOT NULL,
        total_score NUMERIC(10, 4),
        exact_fraction VARCHAR(64),
        subscores_json JSONB NOT NULL,
        cutoff_flag VARCHAR(64),
        needs_review BOOLEAN NOT NULL DEFAULT FALSE,
        engine_version VARCHAR(32) NOT NULL,
        computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_scores_hosp_scale_total ON assessment_scores (hospital_id, scale_code, total_score)`,
      `CREATE TABLE IF NOT EXISTS media_files (
        id UUID PRIMARY KEY NOT NULL,
        hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        assessment_id UUID NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
        item_code VARCHAR(64) NOT NULL,
        media_type VARCHAR(24) NOT NULL,
        storage_key VARCHAR(512) NOT NULL,
        file_size INTEGER NOT NULL,
        sha256 VARCHAR(64) NOT NULL,
        upload_status VARCHAR(24) NOT NULL DEFAULT 'local_encrypted',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_media_assess_item ON media_files (assessment_id, item_code)`,
      `CREATE INDEX IF NOT EXISTS idx_media_hosp_status ON media_files (hospital_id, upload_status)`,
      `CREATE TABLE IF NOT EXISTS sync_outbox_conflicts (
        id UUID PRIMARY KEY NOT NULL,
        hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        record_type VARCHAR(16) NOT NULL,
        entity_type VARCHAR(24) NOT NULL,
        entity_id UUID NOT NULL,
        assessment_id UUID REFERENCES assessments(id) ON DELETE SET NULL,
        item_code VARCHAR(64),
        idempotency_key UUID NOT NULL UNIQUE,
        sync_seq BIGINT,
        base_version INTEGER NOT NULL DEFAULT 0,
        local_payload_json JSONB NOT NULL,
        server_payload_json JSONB,
        status VARCHAR(24) NOT NULL DEFAULT 'pending',
        retry_count INTEGER NOT NULL DEFAULT 0,
        resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
        resolved_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_sync_hosp_type_status ON sync_outbox_conflicts (hospital_id, record_type, status, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_sync_hosp_seq ON sync_outbox_conflicts (hospital_id, sync_seq)`,
      `CREATE TABLE IF NOT EXISTS audit_logs (
        id UUID PRIMARY KEY NOT NULL,
        hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
        device_id VARCHAR(128),
        action_type VARCHAR(48) NOT NULL,
        target_type VARCHAR(64) NOT NULL,
        target_id VARCHAR(128),
        diff_summary_json JSONB,
        prev_hash VARCHAR(64) NOT NULL,
        record_hash VARCHAR(64) NOT NULL,
        client_ip VARCHAR(64),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_audit_hosp_created ON audit_logs (hospital_id, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_logs (target_type, target_id)`,
    ],
  },
  {
    id: '0001_rls_sync_seq_and_audit_guard',
    description:
      'Create ad_sync_seq, covering index, immutable audit trigger, ad_app_user, and tenant RLS',
    statements: PG_RLS_AND_SECURITY_STATEMENTS,
  },
];

export interface RawPgSqlRunner {
  query(sqlText: string, params?: readonly unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

/**
 * 幂等执行全部 PostgreSQL 17 建表、RLS、单调序列与审计防篡改迁移
 */
export async function applyPgMigrations(runner: RawPgSqlRunner): Promise<string[]> {
  await runner.query(`
    CREATE TABLE IF NOT EXISTS _ad_migrations (
      id VARCHAR(128) PRIMARY KEY NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const appliedRes = await runner.query('SELECT id FROM _ad_migrations');
  const applied = new Set(appliedRes.rows.map((row) => String(row['id'])));
  const newlyApplied: string[] = [];

  for (const migration of PG_MIGRATIONS) {
    if (applied.has(migration.id)) {
      continue;
    }
    await runner.query('BEGIN');
    try {
      for (const stmt of migration.statements) {
        await runner.query(stmt);
      }
      await runner.query('INSERT INTO _ad_migrations (id) VALUES ($1)', [migration.id]);
      await runner.query('COMMIT');
      newlyApplied.push(migration.id);
    } catch (err) {
      await runner.query('ROLLBACK');
      throw err;
    }
  }

  return newlyApplied;
}
