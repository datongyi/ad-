import { sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type {
  AnswerStatus,
  AssessmentStatus,
  AuditActionType,
  ClinicalBundleCode,
  DeliveryMode,
  EduLevelCode,
  GenderCode,
  MediaType,
  MediaUploadStatus,
  RoleCode,
  SyncEntityType,
  SyncRecordType,
  SyncStatus,
  VisitStatus,
} from '@ad/shared-types';

// 1. hospitals
export const hospitals = sqliteTable('hospitals', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  publicKey: text('public_key'),
  rsaPublicKey: text('rsa_public_key'),
  status: text('status').$type<'active' | 'inactive'>().notNull().default('active'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// 2. users
export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    hospitalId: text('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    username: text('username').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    displayName: text('display_name').notNull(),
    roleCode: text('role_code').$type<RoleCode>().notNull(),
    failedAttempts: integer('failed_attempts').notNull().default(0),
    lockedUntil: text('locked_until'),
    status: text('status').$type<'active' | 'disabled' | 'locked'>().notNull().default('active'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_users_hosp_role').on(t.hospitalId, t.roleCode)],
);

// 3. patients
export const patients = sqliteTable(
  'patients',
  {
    id: text('id').primaryKey(),
    hospitalId: text('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    localMrn: text('local_mrn').notNull(),
    researchCode: text('research_code').notNull().unique(),
    gender: text('gender').$type<GenderCode>().notNull(),
    birthYear: integer('birth_year').notNull(),
    eduYears: real('edu_years').notNull(),
    eduLevel: text('edu_level').$type<EduLevelCode>().notNull(),
    defaultInformantRelation: text('default_informant_relation'),
    consentResearch: integer('consent_research', { mode: 'boolean' }).notNull().default(true),
    consentWithdrawnAt: text('consent_withdrawn_at'),
    version: integer('version').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('uq_patients_hosp_mrn').on(t.hospitalId, t.localMrn),
    index('idx_patients_hosp_updated').on(t.hospitalId, t.updatedAt),
  ],
);

// 4. patient_pii
export const patientPii = sqliteTable(
  'patient_pii',
  {
    patientId: text('patient_id')
      .primaryKey()
      .references(() => patients.id, { onDelete: 'cascade' }),
    hospitalId: text('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    fullNameEnc: text('full_name_enc').notNull(),
    birthDateEnc: text('birth_date_enc').notNull(),
    idCardEnc: text('id_card_enc'),
    phoneEnc: text('phone_enc'),
    addressEnc: text('address_enc'),
    informantContactEnc: text('informant_contact_enc'),
    keyVersion: integer('key_version').notNull().default(1),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_patient_pii_hosp').on(t.hospitalId)],
);

// 5. visits
export const visits = sqliteTable(
  'visits',
  {
    id: text('id').primaryKey(),
    hospitalId: text('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    visitNo: integer('visit_no').notNull(),
    visitCode: text('visit_code').notNull(),
    visitDate: text('visit_date').notNull(),
    ageAtVisit: real('age_at_visit').notNull(),
    bundleCode: text('bundle_code').$type<ClinicalBundleCode>(),
    informantRelation: text('informant_relation'),
    status: text('status').$type<VisitStatus>().notNull().default('in_progress'),
    version: integer('version').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('uq_visits_hosp_pat_no').on(t.hospitalId, t.patientId, t.visitNo),
    index('idx_visits_hosp_pat_date').on(t.hospitalId, t.patientId, t.visitDate),
  ],
);

// 6. scale_versions
export const scaleVersions = sqliteTable(
  'scale_versions',
  {
    id: text('id').primaryKey(),
    scaleCode: text('scale_code').notNull(),
    scaleName: text('scale_name').notNull(),
    version: text('version').notNull(),
    schemaJson: text('schema_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    scoringRulesJson: text('scoring_rules_json', { mode: 'json' })
      .$type<Record<string, unknown>>()
      .notNull(),
    checksumSha256: text('checksum_sha256').notNull(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull(),
  },
  (t) => [uniqueIndex('uq_scale_versions_code_ver').on(t.scaleCode, t.version)],
);

// 7. assessments
export const assessments = sqliteTable(
  'assessments',
  {
    id: text('id').primaryKey(),
    hospitalId: text('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    visitId: text('visit_id')
      .notNull()
      .references(() => visits.id, { onDelete: 'restrict' }),
    patientId: text('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    scaleVersionId: text('scale_version_id')
      .notNull()
      .references(() => scaleVersions.id, { onDelete: 'restrict' }),
    scaleCode: text('scale_code').notNull(),
    raterId: text('rater_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    secondRaterId: text('second_rater_id').references(() => users.id, { onDelete: 'restrict' }),
    reviewerId: text('reviewer_id').references(() => users.id, { onDelete: 'restrict' }),
    deliveryMode: text('delivery_mode').$type<DeliveryMode>().notNull().default('clinician_direct'),
    status: text('status').$type<AssessmentStatus>().notNull().default('draft'),
    lastItemCode: text('last_item_code'),
    pausedAt: text('paused_at'),
    elapsedMs: integer('elapsed_ms').notNull().default(0),
    signedHash: text('signed_hash'),
    signedSignature: text('signed_signature'),
    signedAt: text('signed_at'),
    version: integer('version').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('idx_assess_hosp_status_upd').on(t.hospitalId, t.status, t.updatedAt),
    index('idx_assess_hosp_pat_upd').on(t.hospitalId, t.patientId, t.updatedAt),
    index('idx_assess_hosp_visit_scale').on(t.hospitalId, t.visitId, t.scaleCode),
  ],
);

// 8. answer_events
export const answerEvents = sqliteTable(
  'answer_events',
  {
    id: text('id').primaryKey(),
    hospitalId: text('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    assessmentId: text('assessment_id')
      .notNull()
      .references(() => assessments.id, { onDelete: 'cascade' }),
    itemCode: text('item_code').notNull(),
    answerStatus: text('answer_status').$type<AnswerStatus>().notNull(),
    rawValue: text('raw_value', { mode: 'json' }).$type<unknown>(),
    itemScore: text('item_score'),
    promptLevel: integer('prompt_level'),
    responseMs: integer('response_ms'),
    isCurrent: integer('is_current', { mode: 'boolean' }).notNull().default(true),
    actorId: text('actor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('uq_answer_current')
      .on(t.assessmentId, t.itemCode)
      .where(sql`${t.isCurrent} = 1`),
    index('idx_answer_hosp_item').on(t.hospitalId, t.itemCode),
    index('idx_answer_assess_created').on(t.assessmentId, t.createdAt),
  ],
);

// 9. assessment_scores
export const assessmentScores = sqliteTable(
  'assessment_scores',
  {
    id: text('id').primaryKey(),
    hospitalId: text('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    assessmentId: text('assessment_id')
      .notNull()
      .unique()
      .references(() => assessments.id, { onDelete: 'cascade' }),
    scaleCode: text('scale_code').notNull(),
    totalScore: text('total_score'),
    exactFraction: text('exact_fraction'),
    subscoresJson: text('subscores_json', { mode: 'json' })
      .$type<Record<string, unknown>>()
      .notNull(),
    cutoffFlag: text('cutoff_flag'),
    needsReview: integer('needs_review', { mode: 'boolean' }).notNull().default(false),
    engineVersion: text('engine_version').notNull(),
    computedAt: text('computed_at').notNull(),
  },
  (t) => [index('idx_scores_hosp_scale_total').on(t.hospitalId, t.scaleCode, t.totalScore)],
);

// 10. media_files
export const mediaFiles = sqliteTable(
  'media_files',
  {
    id: text('id').primaryKey(),
    hospitalId: text('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    assessmentId: text('assessment_id')
      .notNull()
      .references(() => assessments.id, { onDelete: 'cascade' }),
    itemCode: text('item_code').notNull(),
    mediaType: text('media_type').$type<MediaType>().notNull(),
    storageKey: text('storage_key').notNull(),
    fileSize: integer('file_size').notNull(),
    sha256: text('sha256').notNull(),
    uploadStatus: text('upload_status')
      .$type<MediaUploadStatus>()
      .notNull()
      .default('local_encrypted'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('idx_media_assess_item').on(t.assessmentId, t.itemCode),
    index('idx_media_hosp_status').on(t.hospitalId, t.uploadStatus),
  ],
);

// 11. sync_outbox_conflicts
export const syncOutboxConflicts = sqliteTable(
  'sync_outbox_conflicts',
  {
    id: text('id').primaryKey(),
    hospitalId: text('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    recordType: text('record_type').$type<SyncRecordType>().notNull(),
    entityType: text('entity_type').$type<SyncEntityType>().notNull(),
    entityId: text('entity_id').notNull(),
    assessmentId: text('assessment_id').references(() => assessments.id, { onDelete: 'set null' }),
    itemCode: text('item_code'),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    syncSeq: integer('sync_seq'),
    baseVersion: integer('base_version').notNull().default(0),
    localPayloadJson: text('local_payload_json', { mode: 'json' })
      .$type<Record<string, unknown>>()
      .notNull(),
    serverPayloadJson: text('server_payload_json', { mode: 'json' }).$type<
      Record<string, unknown>
    >(),
    status: text('status').$type<SyncStatus>().notNull().default('pending'),
    retryCount: integer('retry_count').notNull().default(0),
    resolvedBy: text('resolved_by').references(() => users.id, { onDelete: 'set null' }),
    resolvedAt: text('resolved_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('idx_sync_hosp_type_status').on(t.hospitalId, t.recordType, t.status, t.createdAt),
    index('idx_sync_hosp_seq').on(t.hospitalId, t.syncSeq),
  ],
);

// 12. audit_logs
export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    hospitalId: text('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    actorId: text('actor_id').references(() => users.id, { onDelete: 'set null' }),
    deviceId: text('device_id'),
    actionType: text('action_type').$type<AuditActionType>().notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    diffSummaryJson: text('diff_summary_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    prevHash: text('prev_hash').notNull(),
    recordHash: text('record_hash').notNull(),
    clientIp: text('client_ip'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('idx_audit_hosp_created').on(t.hospitalId, t.createdAt),
    index('idx_audit_target').on(t.targetType, t.targetId),
  ],
);

export const sqliteSchema = {
  hospitals,
  users,
  patients,
  patientPii,
  visits,
  scaleVersions,
  assessments,
  answerEvents,
  assessmentScores,
  mediaFiles,
  syncOutboxConflicts,
  auditLogs,
} as const;

export const SQLITE_CANONICAL_TABLES = [
  hospitals,
  users,
  patients,
  patientPii,
  visits,
  scaleVersions,
  assessments,
  answerEvents,
  assessmentScores,
  mediaFiles,
  syncOutboxConflicts,
  auditLogs,
] as const;

export type SqliteSchema = typeof sqliteSchema;
