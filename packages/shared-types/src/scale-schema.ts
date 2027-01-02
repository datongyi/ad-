import { z } from 'zod';
import {
  AnswerStatusSchema,
  ClinicalBundleCodeSchema,
  EduLevelCodeSchema,
  GenderCodeSchema,
  ScaleCategorySchema,
} from './enums.js';

export const ScaleInputTypeSchema = z.enum([
  'single_choice',
  'multi_choice',
  'number',
  'integer',
  'text',
  'boolean',
  'date',
  'time',
  'drawing_canvas',
  'voice_recall',
  'timed_list',
  'computed_readonly',
]);
export type ScaleInputType = z.infer<typeof ScaleInputTypeSchema>;

export const ScaleItemOptionSchema = z.object({
  value: z.union([z.string(), z.number(), z.boolean()]),
  label: z.string().min(1),
  score: z.number().optional(),
  hotkey: z.string().max(8).optional(),
});
export type ScaleItemOption = z.infer<typeof ScaleItemOptionSchema>;

export const SkipConditionSchema = z.object({
  sourceItemCode: z.string().min(1),
  operator: z.enum(['eq', 'neq', 'in', 'not_in', 'gt', 'gte', 'lt', 'lte', 'is_missing']),
  value: z.unknown().optional(),
});
export type SkipCondition = z.infer<typeof SkipConditionSchema>;

export const DelayedTimerConfigSchema = z.object({
  timerId: z.string().min(1),
  label: z.string().min(1),
  triggerAfterItemCode: z.string().min(1),
  targetItemCode: z.string().min(1),
  delaySeconds: z.number().int().positive(),
  advanceWarnSeconds: z.number().int().min(0).default(60),
});
export type DelayedTimerConfig = z.infer<typeof DelayedTimerConfigSchema>;

export const ScaleItemDefinitionSchema = z.object({
  code: z.string().min(1),
  label: z.string().min(1),
  sectionId: z.string().min(1),
  inputType: ScaleInputTypeSchema,
  required: z.boolean().default(true),
  isDerived: z.boolean().default(false),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().optional(),
  unit: z.string().optional(),
  options: z.array(ScaleItemOptionSchema).optional(),
  promptText: z.string().optional(),
  patientVisible: z.boolean().default(false),
  informantOnly: z.boolean().default(false),
  stimulusAssetId: z.string().optional(),
  timeLimitSeconds: z.number().int().positive().optional(),
  allowCanvasUndo: z.boolean().default(false),
  skipWhen: z.array(SkipConditionSchema).optional(),
  sourcePageRef: z.string().optional(),
  scoringDomain: z.string().optional(),
  reverseScored: z.boolean().optional(),
  weight: z.number().optional(),
});
export type ScaleItemDefinition = z.infer<typeof ScaleItemDefinitionSchema>;

export const ScaleSectionDefinitionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().optional(),
  order: z.number().int().min(0),
});
export type ScaleSectionDefinition = z.infer<typeof ScaleSectionDefinitionSchema>;

export const ScaleDefinitionSchema = z.object({
  scaleCode: z.string().min(1),
  scaleName: z.string().min(1),
  shortName: z.string().min(1),
  version: z.string().min(1),
  category: ScaleCategorySchema,
  estimatedMinutes: z.number().int().positive(),
  respondentRole: z.enum(['patient', 'informant', 'clinician', 'mixed']),
  supportsDualBlind: z.boolean().default(false),
  supportsPatientScreen: z.boolean().default(false),
  supportsInformantQr: z.boolean().default(false),
  scoringStrategy: z.enum([
    'none',
    'sum',
    'gds15',
    'mocab_huashan',
    'mmse_serial7',
    'adas_cog',
    'cdr_global',
    'ecog_mean',
    'psqi_global',
    'npi_composite',
    'avlt_huashan',
    'custom',
  ]),
  maxScore: z.number().nullable(),
  sections: z.array(ScaleSectionDefinitionSchema).min(1),
  items: z.array(ScaleItemDefinitionSchema).min(1),
  delayedTimers: z.array(DelayedTimerConfigSchema).default([]),
  sourcePdfPages: z.array(z.string()).default([]),
});
export type ScaleDefinition = z.infer<typeof ScaleDefinitionSchema>;

export const ClinicalBundleDefinitionSchema = z.object({
  bundleCode: ClinicalBundleCodeSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  estimatedMinutesRange: z.string().min(1),
  scaleCodes: z.array(z.string().min(1)).min(1),
});
export type ClinicalBundleDefinition = z.infer<typeof ClinicalBundleDefinitionSchema>;

export const VisitContextSnapshotSchema = z.object({
  visitId: z.string().uuid().optional(),
  visitDate: z.string(),
  ageAtVisit: z.number().min(0).max(150),
  gender: GenderCodeSchema,
  eduYears: z.number().min(0).max(30),
  eduLevel: EduLevelCodeSchema,
  informantRelation: z.string().nullable().optional(),
});
export type VisitContextSnapshot = z.infer<typeof VisitContextSnapshotSchema>;

export const AnswerInputSchema = z.object({
  itemCode: z.string().min(1),
  answerStatus: AnswerStatusSchema,
  rawValue: z.unknown().nullable().optional(),
  promptLevel: z.number().int().min(0).max(5).nullable().optional(),
  responseMs: z.number().int().min(0).nullable().optional(),
});
export type AnswerInput = z.infer<typeof AnswerInputSchema>;

export const ScaleCompletionSummarySchema = z.object({
  isComplete: z.boolean(),
  answeredCount: z.number().int().min(0),
  missingCount: z.number().int().min(0),
  skippedCount: z.number().int().min(0),
  requiredCount: z.number().int().min(0),
  missingRequiredItems: z.array(z.string()),
  skippedItems: z.array(z.string()),
});
export type ScaleCompletionSummary = z.infer<typeof ScaleCompletionSummarySchema>;

export const AmbiguityCandidateSchema = z.object({
  ruleId: z.string().min(1),
  label: z.string().min(1),
  candidateScore: z.string(),
  explanation: z.string().min(1),
});
export type AmbiguityCandidate = z.infer<typeof AmbiguityCandidateSchema>;

export const ScaleEvaluationResultSchema = z.object({
  scaleCode: z.string().min(1),
  scaleVersion: z.string().min(1),
  engineVersion: z.string().min(1),
  totalScore: z.string().nullable(),
  exactFraction: z.string().nullable(),
  subscores: z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
  itemScores: z.record(z.string(), z.string().nullable()),
  cutoffFlag: z.string().nullable(),
  needsReview: z.boolean(),
  ambiguityCandidates: z.array(AmbiguityCandidateSchema),
  completion: ScaleCompletionSummarySchema,
  warnings: z.array(z.string()),
});
export type ScaleEvaluationResult = z.infer<typeof ScaleEvaluationResultSchema>;
