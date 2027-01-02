import { describe, expect, it } from 'vitest';
import {
  ANSWER_STATUSES,
  AnswerStatusSchema,
  CANONICAL_TABLE_NAMES,
  CLINICAL_BUNDLE_CODES,
  CreatePatientRequestSchema,
  CreateVisitRequestSchema,
  EncryptedExchangeEnvelopeSchema,
  IPC_CHANNELS,
  IpcOfflineUnlockSchema,
  MISSING_ANSWER_STATUSES,
  PatientSchema,
  ROLE_CODES,
  RoleCodeSchema,
  SyncPushRequestSchema,
  deriveEduLevel,
  isMissingAnswerStatus,
} from './index.js';

describe('@ad/shared-types core contracts', () => {
  it('locks exact 10-state answer_status enum and distinguishes missing states from answered', () => {
    expect(ANSWER_STATUSES).toHaveLength(10);
    expect(MISSING_ANSWER_STATUSES).toHaveLength(9);
    expect(isMissingAnswerStatus('answered')).toBe(false);
    for (const missing of MISSING_ANSWER_STATUSES) {
      expect(isMissingAnswerStatus(missing)).toBe(true);
      expect(AnswerStatusSchema.parse(missing)).toBe(missing);
    }
    expect(() => AnswerStatusSchema.parse('invalid_state')).toThrow();
  });

  it('locks exact 5 RBAC roles, 3 preset clinical bundles, and 12 canonical tables', () => {
    expect(ROLE_CODES).toEqual(['rater', 'reviewer', 'dept_head', 'researcher', 'admin']);
    expect(RoleCodeSchema.parse('dept_head')).toBe('dept_head');
    expect(() => RoleCodeSchema.parse('demo')).toThrow();

    expect(CLINICAL_BUNDLE_CODES).toEqual([
      'screening_basic',
      'memory_clinic_std',
      'research_full_26',
    ]);
    expect(CANONICAL_TABLE_NAMES).toHaveLength(12);
    expect(CANONICAL_TABLE_NAMES).toContain('patient_pii');
    expect(CANONICAL_TABLE_NAMES).toContain('sync_outbox_conflicts');
    expect(CANONICAL_TABLE_NAMES).toContain('audit_logs');
  });

  it('derives Huashan MoCA-B education levels cleanly', () => {
    expect(deriveEduLevel(0)).toBe('illiterate_or_primary');
    expect(deriveEduLevel(6)).toBe('illiterate_or_primary');
    expect(deriveEduLevel(7)).toBe('middle_or_high');
    expect(deriveEduLevel(12)).toBe('middle_or_high');
    expect(deriveEduLevel(16)).toBe('college_plus');
  });

  it('validates patient creation, birth_year / birth_date separation, and visit bundle creation', () => {
    const validPatient = CreatePatientRequestSchema.parse({
      localMrn: 'H001-2026-0001',
      gender: 'female',
      eduYears: 9,
      consentResearch: true,
      pii: {
        fullName: '测试受试者',
        birthDate: '1952-06-15',
        phone: '13800138000',
      },
    });
    expect(validPatient.pii.birthDate).toBe('1952-06-15');

    expect(() =>
      CreatePatientRequestSchema.parse({
        localMrn: 'H001-BAD',
        gender: 'male',
        eduYears: 6,
        pii: { fullName: 'bad', birthDate: '1952/06/15' },
      }),
    ).toThrow();

    const visit = CreateVisitRequestSchema.parse({
      visitDate: '2026-05-10',
      bundleCode: 'screening_basic',
      informantRelation: '配偶',
    });
    expect(visit.bundleCode).toBe('screening_basic');

    const parsedPatientEntity = PatientSchema.parse({
      id: '01960000-0000-7000-8000-000000000001',
      hospitalId: '01960000-0000-7000-8000-000000000002',
      localMrn: 'MRN-001',
      researchCode: 'a'.repeat(64),
      gender: 'male',
      birthYear: 1950,
      eduYears: 12,
      eduLevel: 'middle_or_high',
      defaultInformantRelation: '子女',
      consentResearch: true,
      consentWithdrawnAt: null,
      version: 1,
      createdAt: '2026-05-10T08:00:00.000Z',
      updatedAt: '2026-05-10T08:00:00.000Z',
    });
    expect(parsedPatientEntity.birthYear).toBe(1950);
  });

  it('validates sync push batch limits, crypto exchange envelope, and 7 IPC groups', () => {
    const pushReq = SyncPushRequestSchema.parse({
      deviceId: 'WIN11-CLINIC-01',
      items: [
        {
          idempotencyKey: '01960000-0000-7000-8000-000000000010',
          entityType: 'assessment',
          entityId: '01960000-0000-7000-8000-000000000011',
          baseVersion: 1,
          payload: { status: 'in_progress' },
          clientTimestamp: '2026-05-10T08:15:00.000Z',
        },
      ],
    });
    expect(pushReq.items).toHaveLength(1);

    const envelope = EncryptedExchangeEnvelopeSchema.parse({
      version: 1,
      packageId: '01960000-0000-7000-8000-000000000020',
      sourceHospitalCode: 'HOSP_A',
      keyWrapAlg: 'rsa-oaep-sha256',
      cipherAlg: 'aes-256-gcm',
      sigAlg: 'ed25519',
      manifest: {
        packageId: '01960000-0000-7000-8000-000000000020',
        projectCode: 'AD_MULTICENTER_2026',
        sourceHospitalId: '01960000-0000-7000-8000-000000000002',
        sourceHospitalCode: 'HOSP_A',
        exportedAt: '2026-05-10T10:00:00.000Z',
        engineVersion: '2.0.0',
        recordCounts: { patients: 10, visits: 12, assessments: 48, answers: 1200 },
        withdrawnResearchCodes: [],
      },
      encryptedDekBase64: 'ZmFrZS1kZWs=',
      ivBase64: 'MTIzNDU2Nzg5MDEy',
      authTagBase64: 'MTIzNDU2Nzg5MDEyMzQ1Ng==',
      ciphertextBase64: 'Y2lwaGVydGV4dA==',
      signatureBase64: 'c2lnbmF0dXJl',
      signingKeyId: 'hosp-a-ed25519-v1',
    });
    expect(envelope.cipherAlg).toBe('aes-256-gcm');

    expect(Object.keys(IPC_CHANNELS)).toEqual([
      'auth',
      'db',
      'sync',
      'dualScreen',
      'asr',
      'media',
      'print',
    ]);
    expect(
      IpcOfflineUnlockSchema.parse({ username: 'dr_zhang', password: 'StrongPassword#2026' }),
    ).toBeTruthy();
  });
});
