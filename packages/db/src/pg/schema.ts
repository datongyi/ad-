import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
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
export const hospitals = pgTable('hospitals', {
  id: uuid('id').primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 128 }).notNull(),
  publicKey: text('public_key'),
  rsaPublicKey: text('rsa_public_key'),
  status: varchar('status', { length: 16 })
    .$type<'active' | 'inactive'>()
    .notNull()
    .default('active'),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
});

// 2. users
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    hospitalId: uuid('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    username: varchar('username', { length: 64 }).notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    displayName: varchar('display_name', { length: 64 }).notNull(),
    roleCode: varchar('role_code', { length: 32 }).$type<RoleCode>().notNull(),
    failedAttempts: integer('failed_attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true, mode: 'string' }),
    status: varchar('status', { length: 16 })
      .$type<'active' | 'disabled' | 'locked'>()
      .notNull()
      .default('active'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('idx_users_hosp_role').on(t.hospitalId, t.roleCode)],
);

// 3. patients
export const patients = pgTable(
  'patients',
  {
    id: uuid('id').primaryKey(),
    hospitalId: uuid('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    localMrn: varchar('local_mrn', { length: 64 }).notNull(),
    researchCode: varchar('research_code', { length: 128 }).notNull().unique(),
    gender: varchar('gender', { length: 16 }).$type<GenderCode>().notNull(),
    birthYear: integer('birth_year').notNull(),
    eduYears: real('edu_years').notNull(),
    eduLevel: varchar('edu_level', { length: 32 }).$type<EduLevelCode>().notNull(),
    defaultInformantRelation: varchar('default_informant_relation', { length: 64 }),
    consentResearch: boolean('consent_research').notNull().default(true),
    consentWithdrawnAt: timestamp('consent_withdrawn_at', { withTimezone: true, mode: 'string' }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_patients_hosp_mrn').on(t.hospitalId, t.localMrn),
    index('idx_patients_hosp_updated').on(t.hospitalId, t.updatedAt),
  ],
);

// 4. patient_pii
export const patientPii = pgTable(
  'patient_pii',
  {
    patientId: uuid('patient_id')
      .primaryKey()
      .references(() => patients.id, { onDelete: 'cascade' }),
    hospitalId: uuid('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    fullNameEnc: text('full_name_enc').notNull(),
    birthDateEnc: text('birth_date_enc').notNull(),
    idCardEnc: text('id_card_enc'),
    phoneEnc: text('phone_enc'),
    addressEnc: text('address_enc'),
    informantContactEnc: text('informant_contact_enc'),
    keyVersion: integer('key_version').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('idx_patient_pii_hosp').on(t.hospitalId)],
);

// 5. visits
export const visits = pgTable(
  'visits',
  {
    id: uuid('id').primaryKey(),
    hospitalId: uuid('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    visitNo: integer('visit_no').notNull(),
    visitCode: varchar('visit_code', { length: 64 }).notNull(),
    visitDate: date('visit_date', { mode: 'string' }).notNull(),
    ageAtVisit: real('age_at_visit').notNull(),
    bundleCode: varchar('bundle_code', { length: 32 }).$type<ClinicalBundleCode>(),
    informantRelation: varchar('informant_relation', { length: 64 }),
    status: varchar('status', { length: 24 }).$type<VisitStatus>().notNull().default('in_progress'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_visits_hosp_pat_no').on(t.hospitalId, t.patientId, t.visitNo),
    index('idx_visits_hosp_pat_date').on(t.hospitalId, t.patientId, t.visitDate),
  ],
);

// 6. scale_versions
export const scaleVersions = pgTable(
  'scale_versions',
  {
    id: uuid('id').primaryKey(),
    scaleCode: varchar('scale_code', { length: 64 }).notNull(),
    scaleName: varchar('scale_name', { length: 128 }).notNull(),
    version: varchar('version', { length: 32 }).notNull(),
    schemaJson: jsonb('schema_json').$type<Record<string, unknown>>().notNull(),
    scoringRulesJson: jsonb('scoring_rules_json').$type<Record<string, unknown>>().notNull(),
    checksumSha256: varchar('checksum_sha256', { length: 64 }).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex('uq_scale_versions_code_ver').on(t.scaleCode, t.version)],
);

// 7. assessments
export const assessments = pgTable(
  'assessments',
  {
    id: uuid('id').primaryKey(),
    hospitalId: uuid('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    visitId: uuid('visit_id')
      .notNull()
      .references(() => visits.id, { onDelete: 'restrict' }),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    scaleVersionId: uuid('scale_version_id')
      .notNull()
      .references(() => scaleVersions.id, { onDelete: 'restrict' }),
    scaleCode: varchar('scale_code', { length: 64 }).notNull(),
    raterId: uuid('rater_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    secondRaterId: uuid('second_rater_id').references(() => users.id, { onDelete: 'restrict' }),
    reviewerId: uuid('reviewer_id').references(() => users.id, { onDelete: 'restrict' }),
    deliveryMode: varchar('delivery_mode', { length: 32 })
      .$type<DeliveryMode>()
      .notNull()
      .default('clinician_direct'),
    status: varchar('status', { length: 24 }).$type<AssessmentStatus>().notNull().default('draft'),
    lastItemCode: varchar('last_item_code', { length: 64 }),
    pausedAt: timestamp('paused_at', { withTimezone: true, mode: 'string' }),
    elapsedMs: integer('elapsed_ms').notNull().default(0),
    signedHash: text('signed_hash'),
    signedSignature: text('signed_signature'),
    signedAt: timestamp('signed_at', { withTimezone: true, mode: 'string' }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('idx_assess_hosp_status_upd').on(t.hospitalId, t.status, t.updatedAt),
    index('idx_assess_hosp_pat_upd').on(t.hospitalId, t.patientId, t.updatedAt),
    index('idx_assess_hosp_visit_scale').on(t.hospitalId, t.visitId, t.scaleCode),
  ],
);

// 8. answer_events
export const answerEvents = pgTable(
  'answer_events',
  {
    id: uuid('id').primaryKey(),
    hospitalId: uuid('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    assessmentId: uuid('assessment_id')
      .notNull()
      .references(() => assessments.id, { onDelete: 'cascade' }),
    itemCode: varchar('item_code', { length: 64 }).notNull(),
    answerStatus: varchar('answer_status', { length: 32 }).$type<AnswerStatus>().notNull(),
    rawValue: jsonb('raw_value').$type<unknown>(),
    itemScore: numeric('item_score', { precision: 10, scale: 4 }),
    promptLevel: integer('prompt_level'),
    responseMs: integer('response_ms'),
    isCurrent: boolean('is_current').notNull().default(true),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_answer_current')
      .on(t.assessmentId, t.itemCode)
      .where(sql`${t.isCurrent} = true`),
    index('idx_answer_hosp_item').on(t.hospitalId, t.itemCode),
    index('idx_answer_assess_created').on(t.assessmentId, t.createdAt),
  ],
);

// 9. assessment_scores
export const assessmentScores = pgTable(
  'assessment_scores',
  {
    id: uuid('id').primaryKey(),
    hospitalId: uuid('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    assessmentId: uuid('assessment_id')
      .notNull()
      .unique()
      .references(() => assessments.id, { onDelete: 'cascade' }),
    scaleCode: varchar('scale_code', { length: 64 }).notNull(),
    totalScore: numeric('total_score', { precision: 10, scale: 4 }),
    exactFraction: varchar('exact_fraction', { length: 64 }),
    subscoresJson: jsonb('subscores_json').$type<Record<string, unknown>>().notNull(),
    cutoffFlag: varchar('cutoff_flag', { length: 64 }),
    needsReview: boolean('needs_review').notNull().default(false),
    engineVersion: varchar('engine_version', { length: 32 }).notNull(),
    computedAt: timestamp('computed_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('idx_scores_hosp_scale_total').on(t.hospitalId, t.scaleCode, t.totalScore)],
);

// 10. media_files
export const mediaFiles = pgTable(
  'media_files',
  {
    id: uuid('id').primaryKey(),
    hospitalId: uuid('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    assessmentId: uuid('assessment_id')
      .notNull()
      .references(() => assessments.id, { onDelete: 'cascade' }),
    itemCode: varchar('item_code', { length: 64 }).notNull(),
    mediaType: varchar('media_type', { length: 24 }).$type<MediaType>().notNull(),
    storageKey: varchar('storage_key', { length: 512 }).notNull(),
    fileSize: integer('file_size').notNull(),
    sha256: varchar('sha256', { length: 64 }).notNull(),
    uploadStatus: varchar('upload_status', { length: 24 })
      .$type<MediaUploadStatus>()
      .notNull()
      .default('local_encrypted'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('idx_media_assess_item').on(t.assessmentId, t.itemCode),
    index('idx_media_hosp_status').on(t.hospitalId, t.uploadStatus),
  ],
);

// 11. sync_outbox_conflicts
export const syncOutboxConflicts = pgTable(
  'sync_outbox_conflicts',
  {
    id: uuid('id').primaryKey(),
    hospitalId: uuid('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    recordType: varchar('record_type', { length: 16 }).$type<SyncRecordType>().notNull(),
    entityType: varchar('entity_type', { length: 24 }).$type<SyncEntityType>().notNull(),
    entityId: uuid('entity_id').notNull(),
    assessmentId: uuid('assessment_id').references(() => assessments.id, { onDelete: 'set null' }),
    itemCode: varchar('item_code', { length: 64 }),
    idempotencyKey: uuid('idempotency_key').notNull().unique(),
    syncSeq: bigint('sync_seq', { mode: 'number' }),
    baseVersion: integer('base_version').notNull().default(0),
    localPayloadJson: jsonb('local_payload_json').$type<Record<string, unknown>>().notNull(),
    serverPayloadJson: jsonb('server_payload_json').$type<Record<string, unknown>>(),
    status: varchar('status', { length: 24 }).$type<SyncStatus>().notNull().default('pending'),
    retryCount: integer('retry_count').notNull().default(0),
    resolvedBy: uuid('resolved_by').references(() => users.id, { onDelete: 'set null' }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('idx_sync_hosp_type_status').on(t.hospitalId, t.recordType, t.status, t.createdAt),
    index('idx_sync_hosp_seq').on(t.hospitalId, t.syncSeq),
  ],
);

// 12. audit_logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey(),
    hospitalId: uuid('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'restrict' }),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    deviceId: varchar('device_id', { length: 128 }),
    actionType: varchar('action_type', { length: 48 }).$type<AuditActionType>().notNull(),
    targetType: varchar('target_type', { length: 64 }).notNull(),
    targetId: varchar('target_id', { length: 128 }),
    diffSummaryJson: jsonb('diff_summary_json').$type<Record<string, unknown>>(),
    prevHash: varchar('prev_hash', { length: 64 }).notNull(),
    recordHash: varchar('record_hash', { length: 64 }).notNull(),
    clientIp: varchar('client_ip', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('idx_audit_hosp_created').on(t.hospitalId, t.createdAt),
    index('idx_audit_target').on(t.targetType, t.targetId),
  ],
);

export const pgSchema = {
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

export const PG_CANONICAL_TABLES = [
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

export type PgSchema = typeof pgSchema;
