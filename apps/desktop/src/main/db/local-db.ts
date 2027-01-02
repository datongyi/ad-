import type Database from 'better-sqlite3-multiple-ciphers';
import { v7 as uuidv7 } from 'uuid';
import { openEncryptedSqlite, type SqliteDatabaseHandle } from '@ad/db/sqlite';
import { CLINICAL_BUNDLE_MAP, getScaleVersionSeed, isScaleCode } from '@ad/scale-engine';
import {
  deriveEduLevel,
  type AnswerInput,
  type Assessment,
  type AssessmentScore,
  type AuditActionType,
  type ClinicalBundleCode,
  type CreatePatientRequest,
  type CreateVisitRequest,
  type IpcDashboardStats,
  type IpcSaveAnswersInput,
  type MediaFile,
  type Patient,
  type PatientPiiPlain,
  type PublicUser,
  type ResolveConflictRequest,
  type ScaleEvaluationResult,
  type SearchAssessmentsQuery,
  type SyncOutboxConflict,
  type Visit,
} from '@ad/shared-types';
import {
  GENESIS_AUDIT_HASH,
  computeAuditRecordHash,
  decryptPatientPii,
  encryptPatientPii,
  generateResearchCode,
  sha256Hex,
} from '@ad/crypto';

const LOCAL_PROJECT_SALT = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

export const PRESET_BUNDLE_SCALES: Record<ClinicalBundleCode, readonly string[]> = {
  screening_basic: CLINICAL_BUNDLE_MAP.screening_basic.scaleCodes,
  memory_clinic_std: CLINICAL_BUNDLE_MAP.memory_clinic_std.scaleCodes,
  research_full_26: CLINICAL_BUNDLE_MAP.research_full_26.scaleCodes,
};

export interface LocalActorContext {
  hospitalId: string;
  actorId: string;
  deviceId: string;
  dek: Buffer;
}

interface PatientRow {
  id: string;
  hospital_id: string;
  local_mrn: string;
  research_code: string;
  gender: Patient['gender'];
  birth_year: number;
  edu_years: number;
  edu_level: Patient['eduLevel'];
  default_informant_relation: string | null;
  consent_research: number;
  consent_withdrawn_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

interface VisitRow {
  id: string;
  hospital_id: string;
  patient_id: string;
  visit_no: number;
  visit_code: string;
  visit_date: string;
  age_at_visit: number;
  bundle_code: ClinicalBundleCode | null;
  informant_relation: string | null;
  status: Visit['status'];
  version: number;
  created_at: string;
  updated_at: string;
}

interface AssessmentRow {
  id: string;
  hospital_id: string;
  visit_id: string;
  patient_id: string;
  scale_version_id: string;
  scale_code: string;
  rater_id: string;
  second_rater_id: string | null;
  reviewer_id: string | null;
  delivery_mode: Assessment['deliveryMode'];
  status: Assessment['status'];
  last_item_code: string | null;
  paused_at: string | null;
  elapsed_ms: number;
  signed_hash: string | null;
  signed_signature: string | null;
  signed_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

interface AssessmentScoreRow {
  id: string;
  hospital_id: string;
  assessment_id: string;
  scale_code: string;
  total_score: string | null;
  exact_fraction: string | null;
  subscores_json: string;
  cutoff_flag: string | null;
  needs_review: number;
  engine_version: string;
  computed_at: string;
}

interface SyncRow {
  id: string;
  hospital_id: string;
  record_type: SyncOutboxConflict['recordType'];
  entity_type: SyncOutboxConflict['entityType'];
  entity_id: string;
  assessment_id: string | null;
  item_code: string | null;
  idempotency_key: string;
  sync_seq: number | null;
  base_version: number;
  local_payload_json: string;
  server_payload_json: string | null;
  status: SyncOutboxConflict['status'];
  retry_count: number;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

interface MediaRow {
  id: string;
  hospital_id: string;
  assessment_id: string;
  item_code: string;
  media_type: MediaFile['mediaType'];
  storage_key: string;
  file_size: number;
  sha256: string;
  upload_status: MediaFile['uploadStatus'];
  created_at: string;
}

interface PiiRow {
  patient_id: string;
  hospital_id: string;
  full_name_enc: string;
  birth_date_enc: string;
  id_card_enc: string | null;
  phone_enc: string | null;
  address_enc: string | null;
  informant_contact_enc: string | null;
  key_version: number;
  updated_at: string;
}

function mapPatientRow(r: PatientRow): Patient {
  return {
    id: r.id,
    hospitalId: r.hospital_id,
    localMrn: r.local_mrn,
    researchCode: r.research_code,
    gender: r.gender,
    birthYear: r.birth_year,
    eduYears: r.edu_years,
    eduLevel: r.edu_level,
    defaultInformantRelation: r.default_informant_relation,
    consentResearch: r.consent_research === 1,
    consentWithdrawnAt: r.consent_withdrawn_at,
    version: r.version,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapVisitRow(r: VisitRow): Visit {
  return {
    id: r.id,
    hospitalId: r.hospital_id,
    patientId: r.patient_id,
    visitNo: r.visit_no,
    visitCode: r.visit_code,
    visitDate: r.visit_date,
    ageAtVisit: r.age_at_visit,
    bundleCode: r.bundle_code,
    informantRelation: r.informant_relation,
    status: r.status,
    version: r.version,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapAssessmentRow(r: AssessmentRow): Assessment {
  return {
    id: r.id,
    hospitalId: r.hospital_id,
    visitId: r.visit_id,
    patientId: r.patient_id,
    scaleVersionId: r.scale_version_id,
    scaleCode: r.scale_code,
    raterId: r.rater_id,
    secondRaterId: r.second_rater_id,
    reviewerId: r.reviewer_id,
    deliveryMode: r.delivery_mode,
    status: r.status,
    lastItemCode: r.last_item_code,
    pausedAt: r.paused_at,
    elapsedMs: r.elapsed_ms,
    signedHash: r.signed_hash,
    signedSignature: r.signed_signature,
    signedAt: r.signed_at,
    version: r.version,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapScoreRow(r: AssessmentScoreRow): AssessmentScore {
  return {
    id: r.id,
    hospitalId: r.hospital_id,
    assessmentId: r.assessment_id,
    scaleCode: r.scale_code,
    totalScore: r.total_score,
    exactFraction: r.exact_fraction,
    subscoresJson: JSON.parse(r.subscores_json) as Record<string, unknown>,
    cutoffFlag: r.cutoff_flag,
    needsReview: r.needs_review === 1,
    engineVersion: r.engine_version,
    computedAt: r.computed_at,
  };
}

function mapSyncRow(r: SyncRow): SyncOutboxConflict {
  return {
    id: r.id,
    hospitalId: r.hospital_id,
    recordType: r.record_type,
    entityType: r.entity_type,
    entityId: r.entity_id,
    assessmentId: r.assessment_id,
    itemCode: r.item_code,
    idempotencyKey: r.idempotency_key,
    syncSeq: r.sync_seq,
    baseVersion: r.base_version,
    localPayloadJson: JSON.parse(r.local_payload_json) as Record<string, unknown>,
    serverPayloadJson: r.server_payload_json
      ? (JSON.parse(r.server_payload_json) as Record<string, unknown>)
      : null,
    status: r.status,
    retryCount: r.retry_count,
    resolvedBy: r.resolved_by,
    resolvedAt: r.resolved_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapMediaRow(r: MediaRow): MediaFile {
  return {
    id: r.id,
    hospitalId: r.hospital_id,
    assessmentId: r.assessment_id,
    itemCode: r.item_code,
    mediaType: r.media_type,
    storageKey: r.storage_key,
    fileSize: r.file_size,
    sha256: r.sha256,
    uploadStatus: r.upload_status,
    createdAt: r.created_at,
  };
}

/**
 * Windows 11 客户端本地 SQLCipher 4 加密数据库封装（直接复用 @ad/db/sqlite）：
 * 严格落地 12 张规范表结构、UUID v7 主键、单事务 Outbox、不可篡改审计触发器与哈希链。
 */
export class LocalEncryptedDatabase {
  private handle: SqliteDatabaseHandle | null = null;
  private db: Database.Database | null = null;
  private readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  open(dekHex: string): void {
    if (this.handle) {
      this.close();
    }
    const handle = openEncryptedSqlite({
      filePath: this.dbPath,
      encryptionKeyHex: dekHex,
      runMigrations: true,
    });
    this.handle = handle;
    this.db = handle.raw;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS local_sync_state (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  isOpen(): boolean {
    return this.db !== null;
  }

  close(): void {
    if (this.handle) {
      this.handle.close();
      this.handle = null;
      this.db = null;
    }
  }

  private requireDb(): Database.Database {
    if (!this.db) {
      throw new Error('本地加密数据库尚未解锁');
    }
    return this.db;
  }

  ensureHospitalAndUser(params: {
    hospital: { id: string; code: string; name: string };
    user: PublicUser;
  }): void {
    const db = this.requireDb();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO hospitals (id, code, name, status, created_at, updated_at)
       VALUES (?, ?, ?, 'active', ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`,
    ).run(params.hospital.id, params.hospital.code, params.hospital.name, now, now);

    db.prepare(
      `INSERT INTO users (id, hospital_id, username, password_hash, display_name, role_code, failed_attempts, status, created_at, updated_at)
       VALUES (?, ?, ?, 'offline-slot-bound', ?, ?, 0, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET display_name = excluded.display_name, role_code = excluded.role_code, updated_at = excluded.updated_at`,
    ).run(
      params.user.id,
      params.user.hospitalId,
      params.user.username,
      params.user.displayName,
      params.user.roleCode,
      params.user.status,
      params.user.createdAt,
      now,
    );
  }

  getCachedUserByUsername(username: string): { user: PublicUser; hospitalName: string } | null {
    const db = this.requireDb();
    const row = db
      .prepare(
        `SELECT u.id, u.hospital_id, u.username, u.display_name, u.role_code,
                u.failed_attempts, u.locked_until, u.status, u.created_at, u.updated_at,
                h.name AS hospital_name
         FROM users u
         JOIN hospitals h ON h.id = u.hospital_id
         WHERE u.username = ?`,
      )
      .get(username) as
      | {
          id: string;
          hospital_id: string;
          username: string;
          display_name: string;
          role_code: PublicUser['roleCode'];
          failed_attempts: number;
          locked_until: string | null;
          status: PublicUser['status'];
          created_at: string;
          updated_at: string;
          hospital_name: string;
        }
      | undefined;

    if (!row) return null;
    return {
      user: {
        id: row.id,
        hospitalId: row.hospital_id,
        username: row.username,
        displayName: row.display_name,
        roleCode: row.role_code,
        failedAttempts: row.failed_attempts,
        lockedUntil: row.locked_until,
        status: row.status,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
      hospitalName: row.hospital_name,
    };
  }

  private ensureScaleVersion(scaleCode: string): string {
    const db = this.requireDb();
    const existing = db
      .prepare(
        `SELECT id FROM scale_versions WHERE scale_code = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1`,
      )
      .get(scaleCode) as { id: string } | undefined;
    if (existing) return existing.id;

    const id = uuidv7();
    const now = new Date().toISOString();
    if (isScaleCode(scaleCode)) {
      const seed = getScaleVersionSeed(scaleCode);
      db.prepare(
        `INSERT INTO scale_versions (id, scale_code, scale_name, version, schema_json, scoring_rules_json, checksum_sha256, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      ).run(
        id,
        seed.scaleCode,
        seed.scaleName,
        seed.version,
        JSON.stringify(seed.schemaJson),
        JSON.stringify(seed.scoringRulesJson),
        seed.checksumSha256,
        now,
      );
      return id;
    }

    const checksum = sha256Hex(`${scaleCode}:2.0.0`);
    db.prepare(
      `INSERT INTO scale_versions (id, scale_code, scale_name, version, schema_json, scoring_rules_json, checksum_sha256, is_active, created_at)
       VALUES (?, ?, ?, '2.0.0', '{}', '{}', ?, 1, ?)`,
    ).run(id, scaleCode, scaleCode.toUpperCase(), checksum, now);
    return id;
  }

  appendAuditLog(
    ctx: Pick<LocalActorContext, 'hospitalId' | 'actorId' | 'deviceId'>,
    actionType: AuditActionType,
    targetType: string,
    targetId: string | null,
    diffSummaryJson: Record<string, unknown> | null,
  ): void {
    const db = this.requireDb();
    const prevRow = db
      .prepare(
        `SELECT record_hash FROM audit_logs WHERE hospital_id = ? ORDER BY rowid DESC LIMIT 1`,
      )
      .get(ctx.hospitalId) as { record_hash: string } | undefined;
    const prevHash = prevRow?.record_hash ?? GENESIS_AUDIT_HASH;
    const createdAt = new Date().toISOString();
    const recordHash = computeAuditRecordHash({
      prevHash,
      hospitalId: ctx.hospitalId,
      actorId: ctx.actorId,
      actionType,
      targetType,
      targetId,
      diffSummaryJson,
      createdAt,
    });

    db.prepare(
      `INSERT INTO audit_logs (
         id, hospital_id, actor_id, device_id, action_type, target_type, target_id,
         diff_summary_json, prev_hash, record_hash, client_ip, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '127.0.0.1', ?)`,
    ).run(
      uuidv7(),
      ctx.hospitalId,
      ctx.actorId,
      ctx.deviceId,
      actionType,
      targetType,
      targetId,
      diffSummaryJson ? JSON.stringify(diffSummaryJson) : null,
      prevHash,
      recordHash,
      createdAt,
    );
  }

  verifyAuditHashChain(hospitalId: string): boolean {
    const db = this.requireDb();
    const rows = db
      .prepare(
        `SELECT hospital_id, actor_id, action_type, target_type, target_id,
                diff_summary_json, prev_hash, record_hash, created_at
         FROM audit_logs WHERE hospital_id = ? ORDER BY rowid ASC`,
      )
      .all(hospitalId) as Array<{
      hospital_id: string;
      actor_id: string | null;
      action_type: string;
      target_type: string;
      target_id: string | null;
      diff_summary_json: string | null;
      prev_hash: string;
      record_hash: string;
      created_at: string;
    }>;

    let expectedPrev = GENESIS_AUDIT_HASH;
    for (const r of rows) {
      if (r.prev_hash !== expectedPrev) return false;
      const computed = computeAuditRecordHash({
        prevHash: r.prev_hash,
        hospitalId: r.hospital_id,
        actorId: r.actor_id,
        actionType: r.action_type,
        targetType: r.target_type,
        targetId: r.target_id,
        diffSummaryJson: r.diff_summary_json
          ? (JSON.parse(r.diff_summary_json) as Record<string, unknown>)
          : null,
        createdAt: r.created_at,
      });
      if (computed !== r.record_hash) return false;
      expectedPrev = r.record_hash;
    }
    return true;
  }

  private enqueueOutbox(params: {
    hospitalId: string;
    entityType: SyncOutboxConflict['entityType'];
    entityId: string;
    assessmentId?: string | null;
    itemCode?: string | null;
    baseVersion: number;
    payload: Record<string, unknown>;
  }): void {
    const db = this.requireDb();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO sync_outbox_conflicts (
         id, hospital_id, record_type, entity_type, entity_id, assessment_id, item_code,
         idempotency_key, sync_seq, base_version, local_payload_json, server_payload_json,
         status, retry_count, resolved_by, resolved_at, created_at, updated_at
       ) VALUES (?, ?, 'outbox', ?, ?, ?, ?, ?, NULL, ?, ?, NULL, 'pending', 0, NULL, NULL, ?, ?)`,
    ).run(
      uuidv7(),
      params.hospitalId,
      params.entityType,
      params.entityId,
      params.assessmentId ?? null,
      params.itemCode ?? null,
      uuidv7(),
      params.baseVersion,
      JSON.stringify(params.payload),
      now,
      now,
    );
  }

  getPatients(hospitalId: string, keyword?: string): Patient[] {
    const db = this.requireDb();
    const trimmed = keyword?.trim();
    if (!trimmed) {
      const rows = db
        .prepare(`SELECT * FROM patients WHERE hospital_id = ? ORDER BY updated_at DESC LIMIT 200`)
        .all(hospitalId) as PatientRow[];
      return rows.map(mapPatientRow);
    }
    const like = `%${trimmed}%`;
    const rows = db
      .prepare(
        `SELECT * FROM patients
         WHERE hospital_id = ? AND (local_mrn LIKE ? OR research_code LIKE ? OR CAST(birth_year AS TEXT) LIKE ?)
         ORDER BY updated_at DESC LIMIT 200`,
      )
      .all(hospitalId, like, like, like) as PatientRow[];
    return rows.map(mapPatientRow);
  }

  createPatient(ctx: LocalActorContext, input: CreatePatientRequest): Patient {
    const db = this.requireDb();
    const now = new Date().toISOString();
    const patientId = input.id ?? uuidv7();
    const birthYear = Number(input.pii.birthDate.slice(0, 4));
    const eduLevel = input.eduLevel ?? deriveEduLevel(input.eduYears);
    const researchCode = generateResearchCode({
      projectSalt: LOCAL_PROJECT_SALT,
      hospitalId: ctx.hospitalId,
      localMrn: input.localMrn,
    });
    const encryptedPii = encryptPatientPii(input.pii, {
      patientId,
      hospitalId: ctx.hospitalId,
      keyRing: { 1: ctx.dek },
      activeKeyVersion: 1,
      updatedAt: now,
    });

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO patients (
           id, hospital_id, local_mrn, research_code, gender, birth_year, edu_years, edu_level,
           default_informant_relation, consent_research, consent_withdrawn_at, version, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, ?, ?)`,
      ).run(
        patientId,
        ctx.hospitalId,
        input.localMrn,
        researchCode,
        input.gender,
        birthYear,
        input.eduYears,
        eduLevel,
        input.defaultInformantRelation ?? null,
        input.consentResearch ? 1 : 0,
        now,
        now,
      );

      db.prepare(
        `INSERT INTO patient_pii (
           patient_id, hospital_id, full_name_enc, birth_date_enc, id_card_enc, phone_enc,
           address_enc, informant_contact_enc, key_version, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      ).run(
        patientId,
        ctx.hospitalId,
        encryptedPii.fullNameEnc,
        encryptedPii.birthDateEnc,
        encryptedPii.idCardEnc,
        encryptedPii.phoneEnc,
        encryptedPii.addressEnc,
        encryptedPii.informantContactEnc,
        now,
      );

      this.enqueueOutbox({
        hospitalId: ctx.hospitalId,
        entityType: 'patient',
        entityId: patientId,
        baseVersion: 0,
        payload: {
          id: patientId,
          localMrn: input.localMrn,
          gender: input.gender,
          eduYears: input.eduYears,
          eduLevel,
          defaultInformantRelation: input.defaultInformantRelation ?? null,
          consentResearch: input.consentResearch,
          pii: input.pii,
        },
      });

      this.appendAuditLog(ctx, 'patient.create', 'patient', patientId, {
        localMrn: input.localMrn,
        eduLevel,
      });
    });

    tx();
    const row = db
      .prepare(`SELECT * FROM patients WHERE id = ? AND hospital_id = ?`)
      .get(patientId, ctx.hospitalId) as PatientRow;
    return mapPatientRow(row);
  }

  getPatientPii(ctx: LocalActorContext, patientId: string): PatientPiiPlain {
    const db = this.requireDb();
    const row = db
      .prepare(`SELECT * FROM patient_pii WHERE patient_id = ? AND hospital_id = ?`)
      .get(patientId, ctx.hospitalId) as PiiRow | undefined;
    if (!row) {
      throw new Error('未找到该患者的隐私档案');
    }
    this.appendAuditLog(ctx, 'patient_pii.view', 'patient', patientId, {
      reason: 'clinician_view',
    });
    return decryptPatientPii(
      {
        patientId: row.patient_id,
        hospitalId: row.hospital_id,
        fullNameEnc: row.full_name_enc,
        birthDateEnc: row.birth_date_enc,
        idCardEnc: row.id_card_enc,
        phoneEnc: row.phone_enc,
        addressEnc: row.address_enc,
        informantContactEnc: row.informant_contact_enc,
        keyVersion: row.key_version,
        updatedAt: row.updated_at,
      },
      { [row.key_version]: ctx.dek },
    );
  }

  getVisits(hospitalId: string, patientId: string): Visit[] {
    const db = this.requireDb();
    const rows = db
      .prepare(
        `SELECT * FROM visits WHERE hospital_id = ? AND patient_id = ? ORDER BY visit_date DESC, visit_no DESC`,
      )
      .all(hospitalId, patientId) as VisitRow[];
    return rows.map(mapVisitRow);
  }

  createVisit(
    ctx: LocalActorContext,
    patientId: string,
    input: CreateVisitRequest,
  ): { visit: Visit; assessments: Assessment[] } {
    const db = this.requireDb();
    const patientRow = db
      .prepare(`SELECT * FROM patients WHERE id = ? AND hospital_id = ?`)
      .get(patientId, ctx.hospitalId) as PatientRow | undefined;
    if (!patientRow) {
      throw new Error('患者不存在或不属于当前院区');
    }

    const now = new Date().toISOString();
    const visitId = input.id ?? uuidv7();
    const countRow = db
      .prepare(`SELECT count(*) AS cnt FROM visits WHERE hospital_id = ? AND patient_id = ?`)
      .get(ctx.hospitalId, patientId) as { cnt: number };
    const visitNo = countRow.cnt + 1;
    const visitCode = visitNo === 1 ? 'bl' : `v${String(visitNo).padStart(2, '0')}`;
    const visitYear = Number(input.visitDate.slice(0, 4));
    const ageAtVisit = Math.max(0, visitYear - patientRow.birth_year);
    const bundleCode = input.bundleCode ?? null;
    const scaleCodes =
      input.scaleCodes && input.scaleCodes.length > 0
        ? input.scaleCodes
        : bundleCode
          ? [...PRESET_BUNDLE_SCALES[bundleCode]]
          : [...PRESET_BUNDLE_SCALES.screening_basic];

    const createdAssessmentIds: string[] = [];

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO visits (
           id, hospital_id, patient_id, visit_no, visit_code, visit_date, age_at_visit,
           bundle_code, informant_relation, status, version, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', 1, ?, ?)`,
      ).run(
        visitId,
        ctx.hospitalId,
        patientId,
        visitNo,
        visitCode,
        input.visitDate,
        ageAtVisit,
        bundleCode,
        input.informantRelation ?? patientRow.default_informant_relation,
        now,
        now,
      );

      this.enqueueOutbox({
        hospitalId: ctx.hospitalId,
        entityType: 'visit',
        entityId: visitId,
        baseVersion: 0,
        payload: {
          id: visitId,
          patientId,
          visitDate: input.visitDate,
          bundleCode,
          scaleCodes,
          informantRelation: input.informantRelation ?? patientRow.default_informant_relation,
        },
      });

      for (const scaleCode of scaleCodes) {
        const assessmentId = uuidv7();
        const scaleVersionId = this.ensureScaleVersion(scaleCode);
        db.prepare(
          `INSERT INTO assessments (
             id, hospital_id, visit_id, patient_id, scale_version_id, scale_code,
             rater_id, delivery_mode, status, elapsed_ms, version, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, 'clinician_direct', 'draft', 0, 1, ?, ?)`,
        ).run(
          assessmentId,
          ctx.hospitalId,
          visitId,
          patientId,
          scaleVersionId,
          scaleCode,
          ctx.actorId,
          now,
          now,
        );
        createdAssessmentIds.push(assessmentId);

        this.enqueueOutbox({
          hospitalId: ctx.hospitalId,
          entityType: 'assessment',
          entityId: assessmentId,
          assessmentId,
          baseVersion: 0,
          payload: { id: assessmentId, visitId, scaleCode, deliveryMode: 'clinician_direct' },
        });
      }

      this.appendAuditLog(ctx, 'visit.create', 'visit', visitId, {
        patientId,
        bundleCode,
        scaleCount: scaleCodes.length,
      });
    });

    tx();
    const visitRow = db
      .prepare(`SELECT * FROM visits WHERE id = ? AND hospital_id = ?`)
      .get(visitId, ctx.hospitalId) as VisitRow;
    const assessmentRows = db
      .prepare(
        `SELECT * FROM assessments WHERE visit_id = ? AND hospital_id = ? ORDER BY rowid ASC`,
      )
      .all(visitId, ctx.hospitalId) as AssessmentRow[];

    return {
      visit: mapVisitRow(visitRow),
      assessments: assessmentRows.map(mapAssessmentRow),
    };
  }

  getAssessment(
    hospitalId: string,
    assessmentId: string,
  ): {
    assessment: Assessment;
    score: AssessmentScore | null;
    answers: Record<string, AnswerInput>;
  } {
    const db = this.requireDb();
    const assessmentRow = db
      .prepare(`SELECT * FROM assessments WHERE id = ? AND hospital_id = ?`)
      .get(assessmentId, hospitalId) as AssessmentRow | undefined;
    if (!assessmentRow) {
      throw new Error('评估记录不存在');
    }

    const scoreRow = db
      .prepare(`SELECT * FROM assessment_scores WHERE assessment_id = ? AND hospital_id = ?`)
      .get(assessmentId, hospitalId) as AssessmentScoreRow | undefined;

    const answerRows = db
      .prepare(
        `SELECT item_code, answer_status, raw_value, prompt_level, response_ms
         FROM answer_events
         WHERE assessment_id = ? AND hospital_id = ? AND is_current = 1`,
      )
      .all(assessmentId, hospitalId) as Array<{
      item_code: string;
      answer_status: AnswerInput['answerStatus'];
      raw_value: string | null;
      prompt_level: number | null;
      response_ms: number | null;
    }>;

    const answers: Record<string, AnswerInput> = {};
    for (const r of answerRows) {
      answers[r.item_code] = {
        itemCode: r.item_code,
        answerStatus: r.answer_status,
        rawValue: r.raw_value !== null ? JSON.parse(r.raw_value) : null,
        promptLevel: r.prompt_level,
        responseMs: r.response_ms,
      };
    }

    return {
      assessment: mapAssessmentRow(assessmentRow),
      score: scoreRow ? mapScoreRow(scoreRow) : null,
      answers,
    };
  }

  saveAnswers(
    ctx: LocalActorContext,
    input: IpcSaveAnswersInput,
    previewEvaluation?: ScaleEvaluationResult,
  ): { savedAt: string; version: number } {
    const db = this.requireDb();
    const current = db
      .prepare(`SELECT * FROM assessments WHERE id = ? AND hospital_id = ?`)
      .get(input.assessmentId, ctx.hospitalId) as AssessmentRow | undefined;
    if (!current) {
      throw new Error('评估记录不存在或无权操作');
    }
    if (current.status === 'signed') {
      throw new Error('已复核签核的评估不可直接修改');
    }

    const now = new Date().toISOString();
    const nextVersion = current.version + 1;

    const tx = db.transaction(() => {
      for (const ans of input.patch.answers) {
        db.prepare(
          `UPDATE answer_events SET is_current = 0
           WHERE assessment_id = ? AND item_code = ? AND is_current = 1`,
        ).run(input.assessmentId, ans.itemCode);

        const itemScore = previewEvaluation?.itemScores[ans.itemCode] ?? null;
        db.prepare(
          `INSERT INTO answer_events (
             id, hospital_id, assessment_id, item_code, answer_status, raw_value,
             item_score, prompt_level, response_ms, is_current, actor_id, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        ).run(
          uuidv7(),
          ctx.hospitalId,
          input.assessmentId,
          ans.itemCode,
          ans.answerStatus,
          ans.rawValue !== undefined && ans.rawValue !== null ? JSON.stringify(ans.rawValue) : null,
          itemScore,
          ans.promptLevel ?? null,
          ans.responseMs ?? null,
          ctx.actorId,
          now,
        );

        this.enqueueOutbox({
          hospitalId: ctx.hospitalId,
          entityType: 'answer_event',
          entityId: input.assessmentId,
          assessmentId: input.assessmentId,
          itemCode: ans.itemCode,
          baseVersion: current.version,
          payload: {
            assessmentId: input.assessmentId,
            answer: ans,
            lastItemCode: input.patch.lastItemCode ?? current.last_item_code,
          },
        });
      }

      db.prepare(
        `UPDATE assessments
         SET status = CASE WHEN status = 'draft' THEN 'in_progress' ELSE status END,
             last_item_code = COALESCE(?, last_item_code),
             elapsed_ms = COALESCE(?, elapsed_ms),
             paused_at = CASE WHEN ? IS NOT NULL THEN ? ELSE paused_at END,
             version = ?,
             updated_at = ?
         WHERE id = ? AND hospital_id = ?`,
      ).run(
        input.patch.lastItemCode ?? null,
        input.patch.elapsedMs ?? null,
        input.patch.pausedAt === undefined ? null : 'set',
        input.patch.pausedAt ?? null,
        nextVersion,
        now,
        input.assessmentId,
        ctx.hospitalId,
      );

      if (previewEvaluation) {
        this.upsertScoreInternal(ctx.hospitalId, input.assessmentId, previewEvaluation, now);
      }

      this.appendAuditLog(ctx, 'assessment.answer', 'assessment', input.assessmentId, {
        itemCount: input.patch.answers.length,
        lastItemCode: input.patch.lastItemCode ?? null,
      });
    });

    tx();
    return { savedAt: now, version: nextVersion };
  }

  private upsertScoreInternal(
    hospitalId: string,
    assessmentId: string,
    evalResult: ScaleEvaluationResult,
    computedAt: string,
  ): void {
    const db = this.requireDb();
    db.prepare(
      `INSERT INTO assessment_scores (
         id, hospital_id, assessment_id, scale_code, total_score, exact_fraction,
         subscores_json, cutoff_flag, needs_review, engine_version, computed_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(assessment_id) DO UPDATE SET
         total_score = excluded.total_score,
         exact_fraction = excluded.exact_fraction,
         subscores_json = excluded.subscores_json,
         cutoff_flag = excluded.cutoff_flag,
         needs_review = excluded.needs_review,
         engine_version = excluded.engine_version,
         computed_at = excluded.computed_at`,
    ).run(
      uuidv7(),
      hospitalId,
      assessmentId,
      evalResult.scaleCode,
      evalResult.totalScore,
      evalResult.exactFraction,
      JSON.stringify(evalResult.subscores),
      evalResult.cutoffFlag,
      evalResult.needsReview ? 1 : 0,
      evalResult.engineVersion,
      computedAt,
    );
  }

  submitAssessment(
    ctx: LocalActorContext,
    assessmentId: string,
    evalResult: ScaleEvaluationResult,
  ): { assessment: Assessment; score: AssessmentScore } {
    const db = this.requireDb();
    const current = db
      .prepare(`SELECT * FROM assessments WHERE id = ? AND hospital_id = ?`)
      .get(assessmentId, ctx.hospitalId) as AssessmentRow | undefined;
    if (!current) {
      throw new Error('评估记录不存在');
    }
    const now = new Date().toISOString();
    const nextVersion = current.version + 1;

    const tx = db.transaction(() => {
      this.upsertScoreInternal(ctx.hospitalId, assessmentId, evalResult, now);
      db.prepare(
        `UPDATE assessments
         SET status = 'submitted', paused_at = NULL, version = ?, updated_at = ?
         WHERE id = ? AND hospital_id = ?`,
      ).run(nextVersion, now, assessmentId, ctx.hospitalId);

      this.enqueueOutbox({
        hospitalId: ctx.hospitalId,
        entityType: 'assessment',
        entityId: assessmentId,
        assessmentId,
        baseVersion: current.version,
        payload: {
          assessmentId,
          status: 'submitted',
          totalScore: evalResult.totalScore,
          needsReview: evalResult.needsReview,
        },
      });

      this.appendAuditLog(ctx, 'assessment.submit', 'assessment', assessmentId, {
        scaleCode: evalResult.scaleCode,
        totalScore: evalResult.totalScore,
        needsReview: evalResult.needsReview,
      });
    });

    tx();
    const loaded = this.getAssessment(ctx.hospitalId, assessmentId);
    if (!loaded.score) {
      throw new Error('保存计分结果失败');
    }
    return { assessment: loaded.assessment, score: loaded.score };
  }

  getDashboardStats(hospitalId: string): IpcDashboardStats {
    const db = this.requireDb();
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todayQueueCount = (
      db
        .prepare(`SELECT count(*) AS cnt FROM visits WHERE hospital_id = ? AND visit_date = ?`)
        .get(hospitalId, todayPrefix) as { cnt: number }
    ).cnt;
    const inProgressCount = (
      db
        .prepare(
          `SELECT count(*) AS cnt FROM assessments WHERE hospital_id = ? AND status IN ('draft', 'in_progress')`,
        )
        .get(hospitalId) as { cnt: number }
    ).cnt;
    const pendingReviewCount = (
      db
        .prepare(
          `SELECT count(*) AS cnt FROM assessments WHERE hospital_id = ? AND status = 'submitted'`,
        )
        .get(hospitalId) as { cnt: number }
    ).cnt;
    const pendingSyncCount = (
      db
        .prepare(
          `SELECT count(*) AS cnt FROM sync_outbox_conflicts WHERE hospital_id = ? AND record_type = 'outbox' AND status = 'pending'`,
        )
        .get(hospitalId) as { cnt: number }
    ).cnt;

    return {
      todayQueueCount,
      inProgressCount,
      pendingReviewCount,
      pendingSyncCount,
    };
  }

  searchAssessments(hospitalId: string, query: SearchAssessmentsQuery): Assessment[] {
    const db = this.requireDb();
    const conditions: string[] = ['a.hospital_id = ?'];
    const params: Array<string | number> = [hospitalId];

    if (query.scaleCode) {
      conditions.push('a.scale_code = ?');
      params.push(query.scaleCode);
    }
    if (query.status) {
      conditions.push('a.status = ?');
      params.push(query.status);
    }
    if (query.dateFrom) {
      conditions.push('v.visit_date >= ?');
      params.push(query.dateFrom);
    }
    if (query.dateTo) {
      conditions.push('v.visit_date <= ?');
      params.push(query.dateTo);
    }
    if (query.minScore !== undefined) {
      conditions.push('CAST(s.total_score AS REAL) >= ?');
      params.push(query.minScore);
    }
    if (query.maxScore !== undefined) {
      conditions.push('CAST(s.total_score AS REAL) <= ?');
      params.push(query.maxScore);
    }
    if (query.keyword?.trim()) {
      const like = `%${query.keyword.trim()}%`;
      conditions.push('(p.local_mrn LIKE ? OR a.scale_code LIKE ?)');
      params.push(like, like);
    }

    const offset = (query.page - 1) * query.pageSize;
    params.push(query.pageSize, offset);

    const rows = db
      .prepare(
        `SELECT a.*
         FROM assessments a
         JOIN visits v ON v.id = a.visit_id
         JOIN patients p ON p.id = a.patient_id
         LEFT JOIN assessment_scores s ON s.assessment_id = a.id
         WHERE ${conditions.join(' AND ')}
         ORDER BY a.updated_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(...params) as AssessmentRow[];

    return rows.map(mapAssessmentRow);
  }

  getPendingOutbox(hospitalId: string, limit = 100): SyncOutboxConflict[] {
    const db = this.requireDb();
    const rows = db
      .prepare(
        `SELECT * FROM sync_outbox_conflicts
         WHERE hospital_id = ? AND record_type = 'outbox' AND status = 'pending'
         ORDER BY created_at ASC LIMIT ?`,
      )
      .all(hospitalId, limit) as SyncRow[];
    return rows.map(mapSyncRow);
  }

  getConflicts(hospitalId: string): SyncOutboxConflict[] {
    const db = this.requireDb();
    const rows = db
      .prepare(
        `SELECT * FROM sync_outbox_conflicts
         WHERE hospital_id = ? AND record_type = 'conflict' AND status = 'conflict'
         ORDER BY created_at DESC`,
      )
      .all(hospitalId) as SyncRow[];
    return rows.map(mapSyncRow);
  }

  markOutboxItemResult(params: {
    idempotencyKey: string;
    status: 'synced' | 'conflict' | 'rejected';
    syncSeq: number | null;
    serverPayload?: Record<string, unknown> | null;
  }): void {
    const db = this.requireDb();
    const now = new Date().toISOString();
    if (params.status === 'conflict') {
      db.prepare(
        `UPDATE sync_outbox_conflicts
         SET record_type = 'conflict', status = 'conflict', sync_seq = ?,
             server_payload_json = ?, updated_at = ?
         WHERE idempotency_key = ?`,
      ).run(
        params.syncSeq,
        params.serverPayload ? JSON.stringify(params.serverPayload) : null,
        now,
        params.idempotencyKey,
      );
      return;
    }
    db.prepare(
      `UPDATE sync_outbox_conflicts
       SET status = ?, sync_seq = ?, retry_count = retry_count + 1, updated_at = ?
       WHERE idempotency_key = ?`,
    ).run(params.status, params.syncSeq, now, params.idempotencyKey);
  }

  resolveConflict(ctx: LocalActorContext, conflictId: string, input: ResolveConflictRequest): void {
    const db = this.requireDb();
    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE sync_outbox_conflicts
         SET status = 'resolved', resolved_by = ?, resolved_at = ?, updated_at = ?
         WHERE id = ? AND hospital_id = ?`,
      ).run(ctx.actorId, now, now, conflictId, ctx.hospitalId);

      this.appendAuditLog(ctx, 'sync.conflict_resolve', 'sync_conflict', conflictId, {
        resolution: input.resolution,
        comment: input.comment ?? null,
      });
    });
    tx();
  }

  getSyncCursor(): number {
    const db = this.requireDb();
    const row = db
      .prepare(`SELECT value FROM local_sync_state WHERE key = 'sync_pull_cursor'`)
      .get() as { value: string } | undefined;
    return row ? Number(row.value) : 0;
  }

  setSyncCursor(cursor: number): void {
    const db = this.requireDb();
    db.prepare(
      `INSERT INTO local_sync_state (key, value) VALUES ('sync_pull_cursor', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).run(String(cursor));
  }

  saveMediaMetadata(
    ctx: LocalActorContext,
    params: {
      id: string;
      assessmentId: string;
      itemCode: string;
      mediaType: MediaFile['mediaType'];
      storageKey: string;
      fileSize: number;
      sha256: string;
    },
  ): MediaFile {
    const db = this.requireDb();
    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO media_files (
           id, hospital_id, assessment_id, item_code, media_type, storage_key,
           file_size, sha256, upload_status, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'local_encrypted', ?)`,
      ).run(
        params.id,
        ctx.hospitalId,
        params.assessmentId,
        params.itemCode,
        params.mediaType,
        params.storageKey,
        params.fileSize,
        params.sha256,
        now,
      );

      this.enqueueOutbox({
        hospitalId: ctx.hospitalId,
        entityType: 'media_file',
        entityId: params.id,
        assessmentId: params.assessmentId,
        itemCode: params.itemCode,
        baseVersion: 0,
        payload: {
          mediaFileId: params.id,
          assessmentId: params.assessmentId,
          itemCode: params.itemCode,
          mediaType: params.mediaType,
          fileSize: params.fileSize,
          sha256: params.sha256,
        },
      });
    });
    tx();
    const row = db
      .prepare(`SELECT * FROM media_files WHERE id = ? AND hospital_id = ?`)
      .get(params.id, ctx.hospitalId) as MediaRow;
    return mapMediaRow(row);
  }

  getMediaMetadata(hospitalId: string, mediaFileId: string): MediaFile | null {
    const db = this.requireDb();
    const row = db
      .prepare(`SELECT * FROM media_files WHERE id = ? AND hospital_id = ?`)
      .get(mediaFileId, hospitalId) as MediaRow | undefined;
    return row ? mapMediaRow(row) : null;
  }

  getVisitReportSnapshot(
    hospitalId: string,
    visitId: string,
  ): {
    visit: Visit;
    patient: Patient;
    items: Array<{ assessment: Assessment; score: AssessmentScore | null }>;
  } {
    const db = this.requireDb();
    const visitRow = db
      .prepare(`SELECT * FROM visits WHERE id = ? AND hospital_id = ?`)
      .get(visitId, hospitalId) as VisitRow | undefined;
    if (!visitRow) {
      throw new Error('访视记录不存在');
    }
    const patientRow = db
      .prepare(`SELECT * FROM patients WHERE id = ? AND hospital_id = ?`)
      .get(visitRow.patient_id, hospitalId) as PatientRow;
    const assessmentRows = db
      .prepare(
        `SELECT * FROM assessments WHERE visit_id = ? AND hospital_id = ? ORDER BY rowid ASC`,
      )
      .all(visitId, hospitalId) as AssessmentRow[];

    const items = assessmentRows.map((a) => {
      const s = db
        .prepare(`SELECT * FROM assessment_scores WHERE assessment_id = ? AND hospital_id = ?`)
        .get(a.id, hospitalId) as AssessmentScoreRow | undefined;
      return {
        assessment: mapAssessmentRow(a),
        score: s ? mapScoreRow(s) : null,
      };
    });

    return {
      visit: mapVisitRow(visitRow),
      patient: mapPatientRow(patientRow),
      items,
    };
  }

  /**
   * 写入家属独立提交的知情者答案（若当前访视尚未建立该量表，自动建草稿并同事务落库 + Outbox）
   */
  saveInformantAnswersForVisit(
    ctx: LocalActorContext,
    params: { visitId: string; scaleCode: string; answers: AnswerInput[] },
  ): { assessmentId: string; savedCount: number } {
    const db = this.requireDb();
    const visitRow = db
      .prepare(`SELECT * FROM visits WHERE id = ? AND hospital_id = ?`)
      .get(params.visitId, ctx.hospitalId) as VisitRow | undefined;
    if (!visitRow) {
      throw new Error('访视记录不存在，无法保存家属填报内容');
    }

    let assessRow = db
      .prepare(
        `SELECT * FROM assessments WHERE visit_id = ? AND scale_code = ? AND hospital_id = ? ORDER BY rowid ASC LIMIT 1`,
      )
      .get(params.visitId, params.scaleCode, ctx.hospitalId) as AssessmentRow | undefined;

    const now = new Date().toISOString();
    if (!assessRow) {
      const newId = uuidv7();
      const scaleVersionId = this.ensureScaleVersion(params.scaleCode);
      db.prepare(
        `INSERT INTO assessments (
           id, hospital_id, visit_id, patient_id, scale_version_id, scale_code,
           rater_id, delivery_mode, status, elapsed_ms, version, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'informant_qr', 'in_progress', 0, 1, ?, ?)`,
      ).run(
        newId,
        ctx.hospitalId,
        params.visitId,
        visitRow.patient_id,
        scaleVersionId,
        params.scaleCode,
        ctx.actorId,
        now,
        now,
      );
      assessRow = db
        .prepare(`SELECT * FROM assessments WHERE id = ? AND hospital_id = ?`)
        .get(newId, ctx.hospitalId) as AssessmentRow;
    }

    this.saveAnswers(ctx, {
      assessmentId: assessRow.id,
      patch: {
        answers: params.answers,
        lastItemCode: params.answers[params.answers.length - 1]?.itemCode,
      },
    });

    // 通过审计记录精确登记家属独立入口提交的字段集合，彻底隔离医护手填 CDR 患者题与家属交卷状态
    this.appendAuditLog(ctx, 'assessment.submit', 'informant_submission', params.visitId, {
      assessmentId: assessRow.id,
      scaleCode: params.scaleCode,
      itemCodes: params.answers.map((a) => a.itemCode),
      submittedAt: now,
    });

    return { assessmentId: assessRow.id, savedCount: params.answers.length };
  }

  /**
   * 仅读取经由家属独立填写入口（audit_logs.entity_type = 'informant_submission'）提交的知情者记录，
   * 严格避免医护在医生端手填 CDR 患者题时误触发「家属已提交」绿标
   */
  getVisitInformantAnswers(
    hospitalId: string,
    visitId: string,
  ): { submittedAt: string | null; byScale: Record<string, Record<string, unknown>> } {
    const db = this.requireDb();
    const auditRows = db
      .prepare(
        `SELECT diff_summary_json, created_at
         FROM audit_logs
         WHERE hospital_id = ? AND target_type = 'informant_submission' AND target_id = ?
         ORDER BY rowid ASC`,
      )
      .all(hospitalId, visitId) as Array<{ diff_summary_json: string | null; created_at: string }>;

    if (auditRows.length === 0) {
      return { submittedAt: null, byScale: {} };
    }

    const allowedKeys = new Set<string>();
    let latestAt: string | null = null;
    for (const ar of auditRows) {
      latestAt = ar.created_at;
      if (!ar.diff_summary_json) continue;
      try {
        const parsed = JSON.parse(ar.diff_summary_json) as {
          scaleCode?: string;
          itemCodes?: string[];
        };
        if (parsed.scaleCode && Array.isArray(parsed.itemCodes)) {
          for (const code of parsed.itemCodes) {
            allowedKeys.add(`${parsed.scaleCode}:${code}`);
          }
        }
      } catch {
        // 忽略非结构化详情
      }
    }

    const rows = db
      .prepare(
        `SELECT a.scale_code, e.item_code, e.raw_value, e.created_at
         FROM answer_events e
         JOIN assessments a ON a.id = e.assessment_id
         WHERE a.hospital_id = ? AND a.visit_id = ? AND e.is_current = 1 AND e.answer_status = 'answered'
         ORDER BY e.created_at ASC`,
      )
      .all(hospitalId, visitId) as Array<{
      scale_code: string;
      item_code: string;
      raw_value: string | null;
      created_at: string;
    }>;

    const byScale: Record<string, Record<string, unknown>> = {};
    for (const r of rows) {
      if (!allowedKeys.has(`${r.scale_code}:${r.item_code}`)) continue;
      const bucket = byScale[r.scale_code] ?? {};
      bucket[r.item_code] = r.raw_value !== null ? JSON.parse(r.raw_value) : null;
      byScale[r.scale_code] = bucket;
      latestAt = r.created_at;
    }

    return { submittedAt: latestAt, byScale };
  }
}
