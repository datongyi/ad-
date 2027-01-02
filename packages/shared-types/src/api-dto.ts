import { z } from 'zod';
import {
  AssessmentScoreSchema,
  AssessmentSchema,
  AuditLogSchema,
  HospitalSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  PatientPiiPlainSchema,
  PatientSchema,
  PublicUserSchema,
  SyncOutboxConflictSchema,
  UuidSchema,
  VisitSchema,
} from './entities.js';
import {
  AssessmentStatusSchema,
  AuditActionTypeSchema,
  ClinicalBundleCodeSchema,
  ConflictResolutionSchema,
  DeliveryModeSchema,
  DualScreenRoleSchema,
  EduLevelCodeSchema,
  GenderCodeSchema,
  MediaTypeSchema,
  RoleCodeSchema,
  SyncEntityTypeSchema,
} from './enums.js';
import { AnswerInputSchema, VisitContextSnapshotSchema } from './scale-schema.js';
import { EncryptedExchangeEnvelopeSchema } from './crypto-types.js';

export const API_ERROR_CODES = [
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'VALIDATION_ERROR',
  'ASSESSMENT_ALREADY_SIGNED',
  'REAUTH_REQUIRED',
  'SELF_REVIEW_FORBIDDEN',
  'PACKAGE_REPLAY_DETECTED',
  'SIGNATURE_INVALID',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
] as const;

export const ApiErrorCodeSchema = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export interface ApiSuccessEnvelope<T> {
  code: 'OK';
  data: T;
  message: string;
  requestId: string;
}

export interface ApiErrorEnvelope {
  code: ApiErrorCode;
  message: string;
  details?: Record<string, unknown>;
  requestId: string;
}

// --- 1. Auth DTOs ---
export const LoginRequestSchema = z.object({
  username: z.string().min(3).max(64),
  password: z.string().min(8).max(128),
  deviceId: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const LoginResponseSchema = z.object({
  accessToken: z.string().min(1),
  expiresInSeconds: z.number().int().positive(),
  user: PublicUserSchema,
  hospital: HospitalSchema.pick({ id: true, code: true, name: true }),
  offlineWindowDays: z.number().int().min(1).max(14),
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

export const VerifyPasswordRequestSchema = z.object({
  password: z.string().min(1).max(128),
  purpose: z.enum(['sign_assessment', 'view_pii', 'export_exchange']),
});
export type VerifyPasswordRequest = z.infer<typeof VerifyPasswordRequestSchema>;

export const VerifyPasswordResponseSchema = z.object({
  reauthToken: z.string().min(1),
  expiresAt: IsoDateTimeSchema,
});
export type VerifyPasswordResponse = z.infer<typeof VerifyPasswordResponseSchema>;

// --- 2. Patients & Visits DTOs ---
export const CreatePatientRequestSchema = z.object({
  id: UuidSchema.optional(),
  localMrn: z.string().min(1).max(64),
  gender: GenderCodeSchema,
  eduYears: z.number().min(0).max(30),
  eduLevel: EduLevelCodeSchema.optional(),
  defaultInformantRelation: z.string().max(64).nullable().optional(),
  consentResearch: z.boolean().default(true),
  pii: PatientPiiPlainSchema,
});
export type CreatePatientRequest = z.infer<typeof CreatePatientRequestSchema>;

export const UpdatePatientRequestSchema = z.object({
  gender: GenderCodeSchema.optional(),
  eduYears: z.number().min(0).max(30).optional(),
  eduLevel: EduLevelCodeSchema.optional(),
  defaultInformantRelation: z.string().max(64).nullable().optional(),
  consentResearch: z.boolean().optional(),
  pii: PatientPiiPlainSchema.partial().optional(),
  baseVersion: z.number().int().min(1),
});
export type UpdatePatientRequest = z.infer<typeof UpdatePatientRequestSchema>;

export const CreateVisitRequestSchema = z.object({
  id: UuidSchema.optional(),
  visitDate: IsoDateSchema,
  bundleCode: ClinicalBundleCodeSchema.optional(),
  scaleCodes: z.array(z.string().min(1)).optional(),
  informantRelation: z.string().max(64).nullable().optional(),
});
export type CreateVisitRequest = z.infer<typeof CreateVisitRequestSchema>;

export const VisitContextResponseSchema = z.object({
  visit: VisitSchema,
  patient: PatientSchema,
  context: VisitContextSnapshotSchema,
  assessments: z.array(AssessmentSchema),
});
export type VisitContextResponse = z.infer<typeof VisitContextResponseSchema>;

// --- 3. Assessments DTOs ---
export const CreateAssessmentRequestSchema = z.object({
  id: UuidSchema.optional(),
  scaleCode: z.string().min(1).max(64),
  scaleVersionId: UuidSchema.optional(),
  deliveryMode: DeliveryModeSchema.default('clinician_direct'),
  secondRaterId: UuidSchema.nullable().optional(),
});
export type CreateAssessmentRequest = z.infer<typeof CreateAssessmentRequestSchema>;

export const PatchAnswersRequestSchema = z.object({
  answers: z.array(AnswerInputSchema).min(1),
  lastItemCode: z.string().max(64).optional(),
  elapsedMs: z.number().int().min(0).optional(),
  pausedAt: IsoDateTimeSchema.nullable().optional(),
  baseVersion: z.number().int().min(1).optional(),
});
export type PatchAnswersRequest = z.infer<typeof PatchAnswersRequestSchema>;

export const SubmitAssessmentRequestSchema = z.object({
  baseVersion: z.number().int().min(1),
  allowIncompleteWithReason: z.string().max(256).optional(),
});
export type SubmitAssessmentRequest = z.infer<typeof SubmitAssessmentRequestSchema>;

export const ReviewAssessmentRequestSchema = z.object({
  decision: z.enum(['approve', 'return']),
  reauthToken: z.string().min(1),
  comment: z.string().max(512).optional(),
  resolvedScoreOverride: z.string().optional(),
  baseVersion: z.number().int().min(1),
});
export type ReviewAssessmentRequest = z.infer<typeof ReviewAssessmentRequestSchema>;

// --- 4. Sync & Conflict DTOs ---
export const SyncPushItemSchema = z.object({
  idempotencyKey: UuidSchema,
  entityType: SyncEntityTypeSchema,
  entityId: UuidSchema,
  assessmentId: UuidSchema.nullable().optional(),
  itemCode: z.string().max(64).nullable().optional(),
  baseVersion: z.number().int().min(0),
  payload: z.record(z.string(), z.unknown()),
  clientTimestamp: IsoDateTimeSchema,
});
export type SyncPushItem = z.infer<typeof SyncPushItemSchema>;

export const SyncPushRequestSchema = z.object({
  deviceId: z.string().min(1).max(128),
  items: z.array(SyncPushItemSchema).min(1).max(100),
});
export type SyncPushRequest = z.infer<typeof SyncPushRequestSchema>;

export const SyncPushItemResultSchema = z.object({
  idempotencyKey: UuidSchema,
  entityId: UuidSchema,
  status: z.enum(['applied', 'conflict', 'rejected']),
  syncSeq: z.number().int().min(0).nullable(),
  newVersion: z.number().int().min(1).nullable(),
  conflictId: UuidSchema.nullable().optional(),
  reasonCode: z.string().optional(),
  message: z.string().optional(),
});
export type SyncPushItemResult = z.infer<typeof SyncPushItemResultSchema>;

export const SyncPushResponseSchema = z.object({
  results: z.array(SyncPushItemResultSchema),
  serverTime: IsoDateTimeSchema,
});
export type SyncPushResponse = z.infer<typeof SyncPushResponseSchema>;

export const SyncPullQuerySchema = z.object({
  cursor: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});
export type SyncPullQuery = z.infer<typeof SyncPullQuerySchema>;

export const SyncPullResponseSchema = z.object({
  items: z.array(SyncOutboxConflictSchema),
  nextCursor: z.number().int().min(0),
  hasMore: z.boolean(),
  serverTime: IsoDateTimeSchema,
});
export type SyncPullResponse = z.infer<typeof SyncPullResponseSchema>;

export const ResolveConflictRequestSchema = z.object({
  resolution: ConflictResolutionSchema,
  mergedPayload: z.record(z.string(), z.unknown()).optional(),
  comment: z.string().max(512).optional(),
});
export type ResolveConflictRequest = z.infer<typeof ResolveConflictRequestSchema>;

// --- 5. Media Upload DTOs ---
export const InitMediaUploadRequestSchema = z.object({
  id: UuidSchema.optional(),
  assessmentId: UuidSchema,
  itemCode: z.string().min(1).max(64),
  mediaType: MediaTypeSchema,
  fileSize: z.number().int().positive(),
  sha256: z.string().length(64),
  totalChunks: z.number().int().min(1).max(1000),
});
export type InitMediaUploadRequest = z.infer<typeof InitMediaUploadRequestSchema>;

export const InitMediaUploadResponseSchema = z.object({
  uploadId: UuidSchema,
  mediaFileId: UuidSchema,
  chunkSizeBytes: z.number().int().positive(),
});
export type InitMediaUploadResponse = z.infer<typeof InitMediaUploadResponseSchema>;

export const CompleteMediaUploadRequestSchema = z.object({
  sha256: z.string().length(64),
});
export type CompleteMediaUploadRequest = z.infer<typeof CompleteMediaUploadRequestSchema>;

// --- 6. Dual-Screen & Informant Relay DTOs ---
export const CreateDualScreenSessionRequestSchema = z.object({
  visitId: UuidSchema,
  assessmentId: UuidSchema.optional(),
  role: DualScreenRoleSchema,
  allowedScaleCodes: z.array(z.string().min(1)).optional(),
});
export type CreateDualScreenSessionRequest = z.infer<typeof CreateDualScreenSessionRequestSchema>;

export const CreateDualScreenSessionResponseSchema = z.object({
  sessionId: UuidSchema,
  pairCode: z.string().length(6),
  qrPath: z.string().min(1),
  role: DualScreenRoleSchema,
  expiresAt: IsoDateTimeSchema,
});
export type CreateDualScreenSessionResponse = z.infer<typeof CreateDualScreenSessionResponseSchema>;

export const PairDualScreenRequestSchema = z.object({
  pairCode: z.string().length(6),
  deviceLabel: z.string().max(64).optional(),
});
export type PairDualScreenRequest = z.infer<typeof PairDualScreenRequestSchema>;

export const DualScreenStepPayloadSchema = z.object({
  assessmentId: UuidSchema,
  scaleCode: z.string().min(1),
  itemCode: z.string().min(1),
  promptText: z.string().min(1),
  inputType: z.string().min(1),
  options: z
    .array(
      z.object({
        value: z.union([z.string(), z.number(), z.boolean()]),
        label: z.string(),
      }),
    )
    .optional(),
  stimulusAssetId: z.string().optional(),
  allowCanvasUndo: z.boolean().default(false),
  paused: z.boolean().default(false),
});
export type DualScreenStepPayload = z.infer<typeof DualScreenStepPayloadSchema>;

export const InformantSubmitRequestSchema = z.object({
  sessionToken: z.string().min(1),
  scaleCode: z.string().min(1),
  answers: z.array(AnswerInputSchema).min(1),
});
export type InformantSubmitRequest = z.infer<typeof InformantSubmitRequestSchema>;

// --- 7. Search, Analytics, EMR Summary & Reports DTOs ---
export const SearchAssessmentsQuerySchema = z.object({
  hospitalId: UuidSchema.optional(),
  scaleCode: z.string().max(64).optional(),
  status: AssessmentStatusSchema.optional(),
  dateFrom: IsoDateSchema.optional(),
  dateTo: IsoDateSchema.optional(),
  minScore: z.coerce.number().optional(),
  maxScore: z.coerce.number().optional(),
  keyword: z.string().max(64).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type SearchAssessmentsQuery = z.infer<typeof SearchAssessmentsQuerySchema>;

export const AssessmentSearchRowSchema = z.object({
  assessment: AssessmentSchema,
  score: AssessmentScoreSchema.nullable(),
  patient: PatientSchema.pick({
    id: true,
    localMrn: true,
    researchCode: true,
    gender: true,
    birthYear: true,
    eduLevel: true,
  }),
  visit: VisitSchema.pick({
    id: true,
    visitCode: true,
    visitDate: true,
    ageAtVisit: true,
    bundleCode: true,
  }),
});
export type AssessmentSearchRow = z.infer<typeof AssessmentSearchRowSchema>;

export const AnalyticsSummaryResponseSchema = z.object({
  totalPatients: z.number().int().min(0),
  totalVisits: z.number().int().min(0),
  totalAssessments: z.number().int().min(0),
  signedAssessments: z.number().int().min(0),
  pendingReviewCount: z.number().int().min(0),
  openConflictCount: z.number().int().min(0),
  completionRate: z.number().min(0).max(1),
  byScale: z.array(
    z.object({
      scaleCode: z.string(),
      count: z.number().int().min(0),
      avgScore: z.number().nullable(),
      needsReviewCount: z.number().int().min(0),
    }),
  ),
});
export type AnalyticsSummaryResponse = z.infer<typeof AnalyticsSummaryResponseSchema>;

export const EmrSummaryResponseSchema = z.object({
  visitId: UuidSchema,
  generatedAt: IsoDateTimeSchema,
  plainText: z.string(),
  familyMemoText: z.string(),
});
export type EmrSummaryResponse = z.infer<typeof EmrSummaryResponseSchema>;

export const ExportDatasetRequestSchema = z.object({
  format: z.enum(['csv', 'xlsx', 'spss_csv']),
  scaleCodes: z.array(z.string().min(1)).optional(),
  dateFrom: IsoDateSchema.optional(),
  dateTo: IsoDateSchema.optional(),
  deidentified: z.boolean().default(true),
});
export type ExportDatasetRequest = z.infer<typeof ExportDatasetRequestSchema>;

// --- 8. Multi-Hospital Exchange DTOs ---
export const ExportExchangePackageRequestSchema = z.object({
  projectCode: z.string().min(1).max(64),
  recipientHospitalCode: z.string().min(2).max(32),
  dateFrom: IsoDateSchema.optional(),
  dateTo: IsoDateSchema.optional(),
  reauthToken: z.string().min(1),
});
export type ExportExchangePackageRequest = z.infer<typeof ExportExchangePackageRequestSchema>;

export const ImportExchangePackageRequestSchema = z.object({
  envelope: EncryptedExchangeEnvelopeSchema,
});
export type ImportExchangePackageRequest = z.infer<typeof ImportExchangePackageRequestSchema>;

export const ImportExchangePackageResponseSchema = z.object({
  packageId: UuidSchema,
  sourceHospitalCode: z.string(),
  importedPatients: z.number().int().min(0),
  importedVisits: z.number().int().min(0),
  importedAssessments: z.number().int().min(0),
  withdrawnCount: z.number().int().min(0),
  importedAt: IsoDateTimeSchema,
});
export type ImportExchangePackageResponse = z.infer<typeof ImportExchangePackageResponseSchema>;

// --- 9. Admin, Audit & Health DTOs ---
export const CreateUserRequestSchema = z.object({
  hospitalId: UuidSchema.optional(),
  username: z.string().min(3).max(64),
  password: z.string().min(10).max(128),
  displayName: z.string().min(1).max(64),
  roleCode: RoleCodeSchema,
});
export type CreateUserRequest = z.infer<typeof CreateUserRequestSchema>;

export const CreateHospitalRequestSchema = z.object({
  code: z.string().min(2).max(32),
  name: z.string().min(1).max(128),
  publicKey: z.string().optional(),
  rsaPublicKey: z.string().optional(),
});
export type CreateHospitalRequest = z.infer<typeof CreateHospitalRequestSchema>;

export const AuditLogQuerySchema = z.object({
  actionType: AuditActionTypeSchema.optional(),
  actorId: UuidSchema.optional(),
  targetType: z.string().max(64).optional(),
  dateFrom: IsoDateSchema.optional(),
  dateTo: IsoDateSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type AuditLogQuery = z.infer<typeof AuditLogQuerySchema>;

export const AuditLogListResponseSchema = z.object({
  items: z.array(AuditLogSchema),
  total: z.number().int().min(0),
  hashChainValid: z.boolean(),
});
export type AuditLogListResponse = z.infer<typeof AuditLogListResponseSchema>;

export const HealthStatusResponseSchema = z.object({
  status: z.enum(['ok', 'degraded', 'error']),
  deployMode: z.enum(['hospital', 'center', 'local_dev']),
  timestamp: IsoDateTimeSchema,
  components: z.object({
    database: z.enum(['up', 'down']),
    cache: z.enum(['up', 'down']),
    storage: z.enum(['up', 'down']),
  }),
});
export type HealthStatusResponse = z.infer<typeof HealthStatusResponseSchema>;

// --- 10. WebSocket Event Contracts ---
export const HospitalWsEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('sync.available'),
    hospitalId: UuidSchema,
    latestSyncSeq: z.number().int().min(0),
  }),
  z.object({
    type: z.literal('conflict.created'),
    hospitalId: UuidSchema,
    conflictId: UuidSchema,
    assessmentId: UuidSchema,
    itemCode: z.string(),
  }),
  z.object({
    type: z.literal('hamd.blind_ready'),
    hospitalId: UuidSchema,
    visitId: UuidSchema,
    assessmentId: UuidSchema,
  }),
  z.object({
    type: z.literal('assessment.returned'),
    hospitalId: UuidSchema,
    assessmentId: UuidSchema,
    raterId: UuidSchema,
    comment: z.string().optional(),
  }),
]);
export type HospitalWsEvent = z.infer<typeof HospitalWsEventSchema>;

export const DualScreenWsEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('dualScreen.pushStep'),
    payload: DualScreenStepPayloadSchema,
  }),
  z.object({
    type: z.literal('dualScreen.pause'),
    assessmentId: UuidSchema,
    paused: z.boolean(),
    calmMessage: z.string(),
  }),
  z.object({
    type: z.literal('dualScreen.patientAnswer'),
    assessmentId: UuidSchema,
    itemCode: z.string(),
    rawValue: z.unknown(),
    responseMs: z.number().int().min(0),
  }),
  z.object({
    type: z.literal('dualScreen.strokeComplete'),
    assessmentId: UuidSchema,
    itemCode: z.string(),
    strokeCount: z.number().int().min(0),
    strokeJson: z.string(),
  }),
]);
export type DualScreenWsEvent = z.infer<typeof DualScreenWsEventSchema>;
