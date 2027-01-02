import type Database from 'better-sqlite3-multiple-ciphers';

export interface SqliteMigrationRecord {
  id: string;
  description: string;
  statements: readonly string[];
}

/**
 * 与 drizzle/sqlite 生成结果完全一致的版本化 SQLite DDL（兼顾 Electron ASAR 零路径故障加载）
 */
export const SQLITE_MIGRATIONS: readonly SqliteMigrationRecord[] = [
  {
    id: '0000_initial_12_tables',
    description:
      'Create 12 canonical tables, composite indexes, partial unique index, and audit guard',
    statements: [
      `CREATE TABLE IF NOT EXISTS hospitals (
        id TEXT PRIMARY KEY NOT NULL,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        public_key TEXT,
        rsa_public_key TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY NOT NULL,
        hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        role_code TEXT NOT NULL,
        failed_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_users_hosp_role ON users (hospital_id, role_code)`,
      `CREATE TABLE IF NOT EXISTS patients (
        id TEXT PRIMARY KEY NOT NULL,
        hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        local_mrn TEXT NOT NULL,
        research_code TEXT NOT NULL UNIQUE,
        gender TEXT NOT NULL,
        birth_year INTEGER NOT NULL,
        edu_years REAL NOT NULL,
        edu_level TEXT NOT NULL,
        default_informant_relation TEXT,
        consent_research INTEGER NOT NULL DEFAULT 1,
        consent_withdrawn_at TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_patients_hosp_mrn ON patients (hospital_id, local_mrn)`,
      `CREATE INDEX IF NOT EXISTS idx_patients_hosp_updated ON patients (hospital_id, updated_at)`,
      `CREATE TABLE IF NOT EXISTS patient_pii (
        patient_id TEXT PRIMARY KEY NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
        hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        full_name_enc TEXT NOT NULL,
        birth_date_enc TEXT NOT NULL,
        id_card_enc TEXT,
        phone_enc TEXT,
        address_enc TEXT,
        informant_contact_enc TEXT,
        key_version INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_patient_pii_hosp ON patient_pii (hospital_id)`,
      `CREATE TABLE IF NOT EXISTS visits (
        id TEXT PRIMARY KEY NOT NULL,
        hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
        visit_no INTEGER NOT NULL,
        visit_code TEXT NOT NULL,
        visit_date TEXT NOT NULL,
        age_at_visit REAL NOT NULL,
        bundle_code TEXT,
        informant_relation TEXT,
        status TEXT NOT NULL DEFAULT 'in_progress',
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_visits_hosp_pat_no ON visits (hospital_id, patient_id, visit_no)`,
      `CREATE INDEX IF NOT EXISTS idx_visits_hosp_pat_date ON visits (hospital_id, patient_id, visit_date)`,
      `CREATE TABLE IF NOT EXISTS scale_versions (
        id TEXT PRIMARY KEY NOT NULL,
        scale_code TEXT NOT NULL,
        scale_name TEXT NOT NULL,
        version TEXT NOT NULL,
        schema_json TEXT NOT NULL,
        scoring_rules_json TEXT NOT NULL,
        checksum_sha256 TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_scale_versions_code_ver ON scale_versions (scale_code, version)`,
      `CREATE TABLE IF NOT EXISTS assessments (
        id TEXT PRIMARY KEY NOT NULL,
        hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        visit_id TEXT NOT NULL REFERENCES visits(id) ON DELETE RESTRICT,
        patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
        scale_version_id TEXT NOT NULL REFERENCES scale_versions(id) ON DELETE RESTRICT,
        scale_code TEXT NOT NULL,
        rater_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        second_rater_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
        reviewer_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
        delivery_mode TEXT NOT NULL DEFAULT 'clinician_direct',
        status TEXT NOT NULL DEFAULT 'draft',
        last_item_code TEXT,
        paused_at TEXT,
        elapsed_ms INTEGER NOT NULL DEFAULT 0,
        signed_hash TEXT,
        signed_signature TEXT,
        signed_at TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_assess_hosp_status_upd ON assessments (hospital_id, status, updated_at)`,
      `CREATE INDEX IF NOT EXISTS idx_assess_hosp_pat_upd ON assessments (hospital_id, patient_id, updated_at)`,
      `CREATE INDEX IF NOT EXISTS idx_assess_hosp_visit_scale ON assessments (hospital_id, visit_id, scale_code)`,
      `CREATE TABLE IF NOT EXISTS answer_events (
        id TEXT PRIMARY KEY NOT NULL,
        hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
        item_code TEXT NOT NULL,
        answer_status TEXT NOT NULL,
        raw_value TEXT,
        item_score TEXT,
        prompt_level INTEGER,
        response_ms INTEGER,
        is_current INTEGER NOT NULL DEFAULT 1,
        actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at TEXT NOT NULL
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_answer_current ON answer_events (assessment_id, item_code) WHERE is_current = 1`,
      `CREATE INDEX IF NOT EXISTS idx_answer_hosp_item ON answer_events (hospital_id, item_code)`,
      `CREATE INDEX IF NOT EXISTS idx_answer_assess_created ON answer_events (assessment_id, created_at)`,
      `CREATE TABLE IF NOT EXISTS assessment_scores (
        id TEXT PRIMARY KEY NOT NULL,
        hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        assessment_id TEXT NOT NULL UNIQUE REFERENCES assessments(id) ON DELETE CASCADE,
        scale_code TEXT NOT NULL,
        total_score TEXT,
        exact_fraction TEXT,
        subscores_json TEXT NOT NULL,
        cutoff_flag TEXT,
        needs_review INTEGER NOT NULL DEFAULT 0,
        engine_version TEXT NOT NULL,
        computed_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_scores_hosp_scale_total ON assessment_scores (hospital_id, scale_code, total_score)`,
      `CREATE TABLE IF NOT EXISTS media_files (
        id TEXT PRIMARY KEY NOT NULL,
        hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
        item_code TEXT NOT NULL,
        media_type TEXT NOT NULL,
        storage_key TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        upload_status TEXT NOT NULL DEFAULT 'local_encrypted',
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_media_assess_item ON media_files (assessment_id, item_code)`,
      `CREATE INDEX IF NOT EXISTS idx_media_hosp_status ON media_files (hospital_id, upload_status)`,
      `CREATE TABLE IF NOT EXISTS sync_outbox_conflicts (
        id TEXT PRIMARY KEY NOT NULL,
        hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        record_type TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        assessment_id TEXT REFERENCES assessments(id) ON DELETE SET NULL,
        item_code TEXT,
        idempotency_key TEXT NOT NULL UNIQUE,
        sync_seq INTEGER,
        base_version INTEGER NOT NULL DEFAULT 0,
        local_payload_json TEXT NOT NULL,
        server_payload_json TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        retry_count INTEGER NOT NULL DEFAULT 0,
        resolved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        resolved_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_sync_hosp_type_status ON sync_outbox_conflicts (hospital_id, record_type, status, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_sync_hosp_seq ON sync_outbox_conflicts (hospital_id, sync_seq)`,
      `CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY NOT NULL,
        hospital_id TEXT NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
        actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        device_id TEXT,
        action_type TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT,
        diff_summary_json TEXT,
        prev_hash TEXT NOT NULL,
        record_hash TEXT NOT NULL,
        client_ip TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_audit_hosp_created ON audit_logs (hospital_id, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_logs (target_type, target_id)`,
      `CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
        BEFORE UPDATE ON audit_logs
        BEGIN
          SELECT RAISE(ABORT, 'audit_logs is append-only: UPDATE forbidden');
        END`,
      `CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
        BEFORE DELETE ON audit_logs
        BEGIN
          SELECT RAISE(ABORT, 'audit_logs is append-only: DELETE forbidden');
        END`,
    ],
  },
];

/**
 * 幂等执行全部 SQLite 版本化迁移脚本
 */
export function applySqliteMigrations(raw: Database.Database): string[] {
  raw.exec(`
    CREATE TABLE IF NOT EXISTS _ad_migrations (
      id TEXT PRIMARY KEY NOT NULL,
      applied_at TEXT NOT NULL
    )
  `);

  const appliedRows = raw.prepare('SELECT id FROM _ad_migrations').all() as Array<{ id: string }>;
  const applied = new Set(appliedRows.map((row) => row.id));
  const newlyApplied: string[] = [];

  for (const migration of SQLITE_MIGRATIONS) {
    if (applied.has(migration.id)) {
      continue;
    }
    const run = raw.transaction(() => {
      for (const stmt of migration.statements) {
        raw.exec(stmt);
      }
      raw
        .prepare('INSERT INTO _ad_migrations (id, applied_at) VALUES (?, ?)')
        .run(migration.id, new Date().toISOString());
    });
    run();
    newlyApplied.push(migration.id);
  }

  return newlyApplied;
}
