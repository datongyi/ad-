import { describe, expect, it } from 'vitest';
import {
  ANSWER_STATUSES,
  ANSWER_STATUS_LABELS,
  CANONICAL_TABLE_NAMES,
  CLINICAL_BUNDLE_CODES,
  CreatePatientRequestSchema,
  CreateVisitRequestSchema,
  IPC_CHANNELS,
  LoginRequestSchema,
  MISSING_ANSWER_STATUSES,
  ROLE_CODES,
  ROLE_LABELS,
  SyncPushRequestSchema,
  deriveEduLevel,
  isMissingAnswerStatus,
} from '@ad/shared-types';

describe('Shared Architecture & Clinical Contracts (@ad/shared-types)', () => {
  it('locks the 12 canonical table names identically across client and server', () => {
    expect(CANONICAL_TABLE_NAMES).toEqual([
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
    ]);
    expect(CANONICAL_TABLE_NAMES).toHaveLength(12);
  });

  it('locks the exact 10-state AnswerStatus enum and never conflates missing with answered', () => {
    expect(ANSWER_STATUSES).toHaveLength(10);
    expect(MISSING_ANSWER_STATUSES).toHaveLength(9);
    expect(ANSWER_STATUSES).toContain('answered');
    expect(ANSWER_STATUSES).toContain('informant_refused');
    expect(ANSWER_STATUSES).toContain('no_informant');
    expect(ANSWER_STATUSES).toContain('skipped_by_rule');

    expect(isMissingAnswerStatus('answered')).toBe(false);
    for (const status of MISSING_ANSWER_STATUSES) {
      expect(isMissingAnswerStatus(status)).toBe(true);
      expect(ANSWER_STATUS_LABELS[status].length).toBeGreaterThan(0);
    }
  });

  it('locks the exact 5 RBAC role codes aligned with assessments.rater_id', () => {
    expect(ROLE_CODES).toEqual(['rater', 'reviewer', 'dept_head', 'researcher', 'admin']);
    for (const role of ROLE_CODES) {
      expect(ROLE_LABELS[role].length).toBeGreaterThan(0);
    }
  });

  it('locks the 3 preset clinical bundles and Huashan MoCA-B education cutoffs', () => {
    expect(CLINICAL_BUNDLE_CODES).toEqual([
      'screening_basic',
      'memory_clinic_std',
      'research_full_26',
    ]);
    expect(deriveEduLevel(0)).toBe('illiterate_or_primary');
    expect(deriveEduLevel(6)).toBe('illiterate_or_primary');
    expect(deriveEduLevel(7)).toBe('middle_or_high');
    expect(deriveEduLevel(12)).toBe('middle_or_high');
    expect(deriveEduLevel(13)).toBe('college_plus');
    expect(deriveEduLevel(16)).toBe('college_plus');
  });

  it('exposes exactly 7 whitelisted Electron IPC channel namespaces', () => {
    expect(Object.keys(IPC_CHANNELS).sort()).toEqual([
      'asr',
      'auth',
      'db',
      'dualScreen',
      'media',
      'print',
      'sync',
    ]);
    expect(IPC_CHANNELS.auth.unlockOffline).toBe('auth:unlockOffline');
    expect(IPC_CHANNELS.dualScreen.openWiredPatientWindow).toBe(
      'dualScreen:openWiredPatientWindow',
    );
    expect(IPC_CHANNELS.print.copyEmrSummary).toBe('print:copyEmrSummary');
  });

  it('enforces DTO validation boundaries on auth, patient, visit bundle, and sync push', () => {
    expect(
      LoginRequestSchema.safeParse({ username: 'ab', password: '123', deviceId: '' }).success,
    ).toBe(false);

    expect(
      CreateVisitRequestSchema.safeParse({
        visitDate: '2026-04-18',
        bundleCode: 'screening_basic',
      }).success,
    ).toBe(true);

    expect(
      CreatePatientRequestSchema.safeParse({
        localMrn: 'H01-20260001',
        gender: 'male',
        eduYears: 9,
        consentResearch: true,
        pii: {
          fullName: '张测试',
          birthDate: '1954-05-10',
        },
      }).success,
    ).toBe(true);

    expect(
      SyncPushRequestSchema.safeParse({
        deviceId: 'win11-clinic-01',
        items: [],
      }).success,
    ).toBe(false);
  });
});
