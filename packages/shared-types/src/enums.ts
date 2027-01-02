import { z } from 'zod';

/**
 * 端云唯一 10 态作答/缺失状态枚举：
 * - answered：有效作答（含患者真正答错得的 0 分）
 * - 其余 9 项：临床规范缺失态，严禁折算为 0 分
 */
export const ANSWER_STATUSES = [
  'answered',
  'not_asked',
  'skipped_by_rule',
  'refused',
  'unable',
  'interrupted',
  'not_applicable',
  'no_informant',
  'informant_refused',
  'unknown',
] as const;

export const AnswerStatusSchema = z.enum(ANSWER_STATUSES);
export type AnswerStatus = z.infer<typeof AnswerStatusSchema>;

export const MISSING_ANSWER_STATUSES = [
  'not_asked',
  'skipped_by_rule',
  'refused',
  'unable',
  'interrupted',
  'not_applicable',
  'no_informant',
  'informant_refused',
  'unknown',
] as const;

export type MissingAnswerStatus = (typeof MISSING_ANSWER_STATUSES)[number];

export function isMissingAnswerStatus(status: AnswerStatus): status is MissingAnswerStatus {
  return status !== 'answered';
}

export const ANSWER_STATUS_LABELS: Record<AnswerStatus, string> = {
  answered: '已作答',
  not_asked: '未问',
  skipped_by_rule: '条件跳题',
  refused: '患者拒答',
  unable: '无法作答',
  interrupted: '施测中断',
  not_applicable: '不适用',
  no_informant: '无知情者',
  informant_refused: '知情者拒答',
  unknown: '不详',
};

/**
 * 全系统统一 5 角色 RBAC 编码
 */
export const ROLE_CODES = ['rater', 'reviewer', 'dept_head', 'researcher', 'admin'] as const;
export const RoleCodeSchema = z.enum(ROLE_CODES);
export type RoleCode = z.infer<typeof RoleCodeSchema>;

export const ROLE_LABELS: Record<RoleCode, string> = {
  rater: '评估员',
  reviewer: '复核医师',
  dept_head: '科主任/质控',
  researcher: '多中心研究员',
  admin: '系统/院区管理员',
};

/**
 * 临床量表预设组合套餐编码（3 套）
 */
export const CLINICAL_BUNDLE_CODES = [
  'screening_basic',
  'memory_clinic_std',
  'research_full_26',
] as const;
export const ClinicalBundleCodeSchema = z.enum(CLINICAL_BUNDLE_CODES);
export type ClinicalBundleCode = z.infer<typeof ClinicalBundleCodeSchema>;

export const CLINICAL_BUNDLE_LABELS: Record<ClinicalBundleCode, string> = {
  screening_basic: '门诊初筛包（15–20分钟）',
  memory_clinic_std: '记忆门诊标准包（40–50分钟）',
  research_full_26: '科研基线全套（26张表）',
};

/**
 * 7 大临床主题分类
 */
export const SCALE_CATEGORIES = [
  'baseline_history',
  'scd_screening',
  'core_cognition',
  'neuropsych_specific',
  'mood_neuropsych',
  'function_sleep',
  'handedness_context',
] as const;
export const ScaleCategorySchema = z.enum(SCALE_CATEGORIES);
export type ScaleCategory = z.infer<typeof ScaleCategorySchema>;

export const SCALE_CATEGORY_LABELS: Record<ScaleCategory, string> = {
  baseline_history: '建档病史与诊断',
  scd_screening: 'SCD 主观认知筛查',
  core_cognition: '核心认知筛查与分期',
  neuropsych_specific: '专项神经心理测验',
  mood_neuropsych: '情绪与神经精神评估',
  function_sleep: '日常功能与睡眠评估',
  handedness_context: '利手与情景参照',
};

export const ASSESSMENT_STATUSES = [
  'draft',
  'in_progress',
  'submitted',
  'signed',
  'returned',
  'conflict',
] as const;
export const AssessmentStatusSchema = z.enum(ASSESSMENT_STATUSES);
export type AssessmentStatus = z.infer<typeof AssessmentStatusSchema>;

export const VISIT_STATUSES = ['scheduled', 'in_progress', 'completed', 'cancelled'] as const;
export const VisitStatusSchema = z.enum(VISIT_STATUSES);
export type VisitStatus = z.infer<typeof VisitStatusSchema>;

export const DELIVERY_MODES = [
  'clinician_direct',
  'dual_wired',
  'dual_relay',
  'dual_lan',
  'informant_qr',
  'paper_photo',
] as const;
export const DeliveryModeSchema = z.enum(DELIVERY_MODES);
export type DeliveryMode = z.infer<typeof DeliveryModeSchema>;

export const MEDIA_TYPES = ['audio', 'paper_photo', 'stroke_json'] as const;
export const MediaTypeSchema = z.enum(MEDIA_TYPES);
export type MediaType = z.infer<typeof MediaTypeSchema>;

export const MEDIA_UPLOAD_STATUSES = [
  'local_encrypted',
  'uploading',
  'uploaded',
  'failed',
] as const;
export const MediaUploadStatusSchema = z.enum(MEDIA_UPLOAD_STATUSES);
export type MediaUploadStatus = z.infer<typeof MediaUploadStatusSchema>;

export const SYNC_RECORD_TYPES = ['outbox', 'conflict'] as const;
export const SyncRecordTypeSchema = z.enum(SYNC_RECORD_TYPES);
export type SyncRecordType = z.infer<typeof SyncRecordTypeSchema>;

export const SYNC_ENTITY_TYPES = [
  'patient',
  'visit',
  'assessment',
  'answer_event',
  'media_file',
] as const;
export const SyncEntityTypeSchema = z.enum(SYNC_ENTITY_TYPES);
export type SyncEntityType = z.infer<typeof SyncEntityTypeSchema>;

export const SYNC_STATUSES = ['pending', 'synced', 'conflict', 'rejected', 'resolved'] as const;
export const SyncStatusSchema = z.enum(SYNC_STATUSES);
export type SyncStatus = z.infer<typeof SyncStatusSchema>;

export const CONFLICT_RESOLUTIONS = ['keep_local', 'keep_server', 'manual_merge'] as const;
export const ConflictResolutionSchema = z.enum(CONFLICT_RESOLUTIONS);
export type ConflictResolution = z.infer<typeof ConflictResolutionSchema>;

export const GENDER_CODES = ['male', 'female', 'unknown'] as const;
export const GenderCodeSchema = z.enum(GENDER_CODES);
export type GenderCode = z.infer<typeof GenderCodeSchema>;

/**
 * 华山 MoCA-B 教育分层口径：
 * - illiterate_or_primary: <= 6 年（截断 19）
 * - middle_or_high: 7–12 年（截断 22）
 * - college_plus: > 12 年（截断 24）
 */
export const EDU_LEVEL_CODES = [
  'illiterate_or_primary',
  'middle_or_high',
  'college_plus',
] as const;
export const EduLevelCodeSchema = z.enum(EDU_LEVEL_CODES);
export type EduLevelCode = z.infer<typeof EduLevelCodeSchema>;

export function deriveEduLevel(eduYears: number): EduLevelCode {
  if (eduYears <= 6) return 'illiterate_or_primary';
  if (eduYears <= 12) return 'middle_or_high';
  return 'college_plus';
}

export const DUAL_SCREEN_ROLES = ['patient', 'informant'] as const;
export const DualScreenRoleSchema = z.enum(DUAL_SCREEN_ROLES);
export type DualScreenRole = z.infer<typeof DualScreenRoleSchema>;

export const AUDIT_ACTION_TYPES = [
  'auth.login',
  'auth.login_failed',
  'auth.logout',
  'auth.reauth',
  'patient.create',
  'patient.update',
  'patient_pii.view',
  'visit.create',
  'visit.update',
  'assessment.create',
  'assessment.answer',
  'assessment.submit',
  'assessment.sign',
  'assessment.return',
  'sync.push',
  'sync.conflict_resolve',
  'report.export',
  'exchange.export',
  'exchange.import',
  'consent.withdraw',
  'admin.user_manage',
  'admin.hospital_manage',
  'admin.scale_publish',
] as const;
export const AuditActionTypeSchema = z.enum(AUDIT_ACTION_TYPES);
export type AuditActionType = z.infer<typeof AuditActionTypeSchema>;
