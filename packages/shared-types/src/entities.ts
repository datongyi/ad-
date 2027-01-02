import { z } from 'zod';
import {
  AnswerStatusSchema,
  AssessmentStatusSchema,
  AuditActionTypeSchema,
  ClinicalBundleCodeSchema,
  DeliveryModeSchema,
  EduLevelCodeSchema,
  GenderCodeSchema,
  MediaTypeSchema,
  MediaUploadStatusSchema,
  RoleCodeSchema,
  SyncEntityTypeSchema,
  SyncRecordTypeSchema,
  SyncStatusSchema,
  VisitStatusSchema,
} from './enums.js';

/**
 * 全库 12 张规范实体表名真源（端侧 SQLite 与服务端 PostgreSQL 17 严格对齐）
 */
export const CANONICAL_TABLE_NAMES = [
  'hospitals',
  'users',
  'patients',
  'patient_pii',
  'visits',
  'scale_versions',
  'assessments',
  'answer_events',
  'assessment_scores',
  'media_files',
  'sync_outbox_conflicts',
  'audit_logs',
] as const;

export type CanonicalTableName = (typeof CANONICAL_TABLE_NAMES)[number];

export const UuidSchema = z.string().uuid();
export const IsoDateTimeSchema = z.string().min(10);
export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式须为 YYYY-MM-DD');

// 1. hospitals
export const HospitalSchema = z.object({
  id: UuidSchema,
  code: z.string().min(2).max(32),
  name: z.string().min(1).max(128),
  publicKey: z.string().nullable(),
  rsaPublicKey: z.string().nullable(),
  status: z.enum(['active', 'inactive']),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type Hospital = z.infer<typeof HospitalSchema>;

// 2. users
export const UserSchema = z.object({
  id: UuidSchema,
  hospitalId: UuidSchema,
  username: z.string().min(3).max(64),
  passwordHash: z.string().min(1),
  displayName: z.string().min(1).max(64),
  roleCode: RoleCodeSchema,
  failedAttempts: z.number().int().min(0),
  lockedUntil: IsoDateTimeSchema.nullable(),
  status: z.enum(['active', 'disabled', 'locked']),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type User = z.infer<typeof UserSchema>;

export const PublicUserSchema = UserSchema.omit({ passwordHash: true });
export type PublicUser = z.infer<typeof PublicUserSchema>;

// 3. patients（脱敏主档表，绝不存直接姓名或完整生日）
export const PatientSchema = z.object({
  id: UuidSchema,
  hospitalId: UuidSchema,
  localMrn: z.string().min(1).max(64),
  researchCode: z.string().min(16).max(128),
  gender: GenderCodeSchema,
  birthYear: z.number().int().min(1900).max(2100),
  eduYears: z.number().min(0).max(30),
  eduLevel: EduLevelCodeSchema,
  defaultInformantRelation: z.string().max(64).nullable(),
  consentResearch: z.boolean(),
  consentWithdrawnAt: IsoDateTimeSchema.nullable(),
  version: z.number().int().min(1),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type Patient = z.infer<typeof PatientSchema>;

// 4. patient_pii（高敏隐私加密表）
export const PatientPiiRecordSchema = z.object({
  patientId: UuidSchema,
  hospitalId: UuidSchema,
  fullNameEnc: z.string().min(1),
  birthDateEnc: z.string().min(1),
  idCardEnc: z.string().nullable(),
  phoneEnc: z.string().nullable(),
  addressEnc: z.string().nullable(),
  informantContactEnc: z.string().nullable(),
  keyVersion: z.number().int().min(1),
  updatedAt: IsoDateTimeSchema,
});
export type PatientPiiRecord = z.infer<typeof PatientPiiRecordSchema>;

export const PatientPiiPlainSchema = z.object({
  fullName: z.string().min(1).max(64),
  birthDate: IsoDateSchema,
  idCard: z.string().max(32).nullable().optional(),
  phone: z.string().max(32).nullable().optional(),
  address: z.string().max(256).nullable().optional(),
  informantContact: z.string().max(128).nullable().optional(),
});
export type PatientPiiPlain = z.infer<typeof PatientPiiPlainSchema>;

// 5. visits
export const VisitSchema = z.object({
  id: UuidSchema,
  hospitalId: UuidSchema,
  patientId: UuidSchema,
  visitNo: z.number().int().min(1),
  visitCode: z.string().min(1).max(64),
  visitDate: IsoDateSchema,
  ageAtVisit: z.number().min(0).max(150),
  bundleCode: ClinicalBundleCodeSchema.nullable(),
  informantRelation: z.string().max(64).nullable(),
  status: VisitStatusSchema,
  version: z.number().int().min(1),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type Visit = z.infer<typeof VisitSchema>;

// 6. scale_versions
export const ScaleVersionSchema = z.object({
  id: UuidSchema,
  scaleCode: z.string().min(1).max(64),
  scaleName: z.string().min(1).max(128),
  version: z.string().min(1).max(32),
  schemaJson: z.record(z.string(), z.unknown()),
  scoringRulesJson: z.record(z.string(), z.unknown()),
  checksumSha256: z.string().length(64),
  isActive: z.boolean(),
  createdAt: IsoDateTimeSchema,
});
export type ScaleVersion = z.infer<typeof ScaleVersionSchema>;

// 7. assessments
export const AssessmentSchema = z.object({
  id: UuidSchema,
  hospitalId: UuidSchema,
  visitId: UuidSchema,
  patientId: UuidSchema,
  scaleVersionId: UuidSchema,
  scaleCode: z.string().min(1).max(64),
  raterId: UuidSchema,
  secondRaterId: UuidSchema.nullable(),
  reviewerId: UuidSchema.nullable(),
  deliveryMode: DeliveryModeSchema,
  status: AssessmentStatusSchema,
  lastItemCode: z.string().max(64).nullable(),
  pausedAt: IsoDateTimeSchema.nullable(),
  elapsedMs: z.number().int().min(0),
  signedHash: z.string().nullable(),
  signedSignature: z.string().nullable(),
  signedAt: IsoDateTimeSchema.nullable(),
  version: z.number().int().min(1),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type Assessment = z.infer<typeof AssessmentSchema>;

// 8. answer_events
export const AnswerEventSchema = z.object({
  id: UuidSchema,
  hospitalId: UuidSchema,
  assessmentId: UuidSchema,
  itemCode: z.string().min(1).max(64),
  answerStatus: AnswerStatusSchema,
  rawValue: z.unknown().nullable(),
  itemScore: z.string().nullable(),
  promptLevel: z.number().int().min(0).max(5).nullable(),
  responseMs: z.number().int().min(0).nullable(),
  isCurrent: z.boolean(),
  actorId: UuidSchema,
  createdAt: IsoDateTimeSchema,
});
export type AnswerEvent = z.infer<typeof AnswerEventSchema>;

// 9. assessment_scores
export const AssessmentScoreSchema = z.object({
  id: UuidSchema,
  hospitalId: UuidSchema,
  assessmentId: UuidSchema,
  scaleCode: z.string().min(1).max(64),
  totalScore: z.string().nullable(),
  exactFraction: z.string().nullable(),
  subscoresJson: z.record(z.string(), z.unknown()),
  cutoffFlag: z.string().max(64).nullable(),
  needsReview: z.boolean(),
  engineVersion: z.string().min(1).max(32),
  computedAt: IsoDateTimeSchema,
});
export type AssessmentScore = z.infer<typeof AssessmentScoreSchema>;

// 10. media_files
export const MediaFileSchema = z.object({
  id: UuidSchema,
  hospitalId: UuidSchema,
  assessmentId: UuidSchema,
  itemCode: z.string().min(1).max(64),
  mediaType: MediaTypeSchema,
  storageKey: z.string().min(1).max(512),
  fileSize: z.number().int().min(0),
  sha256: z.string().length(64),
  uploadStatus: MediaUploadStatusSchema,
  createdAt: IsoDateTimeSchema,
});
export type MediaFile = z.infer<typeof MediaFileSchema>;

// 11. sync_outbox_conflicts
export const SyncOutboxConflictSchema = z.object({
  id: UuidSchema,
  hospitalId: UuidSchema,
  recordType: SyncRecordTypeSchema,
  entityType: SyncEntityTypeSchema,
  entityId: UuidSchema,
  assessmentId: UuidSchema.nullable(),
  itemCode: z.string().max(64).nullable(),
  idempotencyKey: UuidSchema,
  syncSeq: z.number().int().min(0).nullable(),
  baseVersion: z.number().int().min(0),
  localPayloadJson: z.record(z.string(), z.unknown()),
  serverPayloadJson: z.record(z.string(), z.unknown()).nullable(),
  status: SyncStatusSchema,
  retryCount: z.number().int().min(0),
  resolvedBy: UuidSchema.nullable(),
  resolvedAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type SyncOutboxConflict = z.infer<typeof SyncOutboxConflictSchema>;

// 12. audit_logs
export const AuditLogSchema = z.object({
  id: UuidSchema,
  hospitalId: UuidSchema,
  actorId: UuidSchema.nullable(),
  deviceId: z.string().max(128).nullable(),
  actionType: AuditActionTypeSchema,
  targetType: z.string().min(1).max(64),
  targetId: z.string().max(128).nullable(),
  diffSummaryJson: z.record(z.string(), z.unknown()).nullable(),
  prevHash: z.string().length(64),
  recordHash: z.string().length(64),
  clientIp: z.string().max(64).nullable(),
  createdAt: IsoDateTimeSchema,
});
export type AuditLog = z.infer<typeof AuditLogSchema>;
