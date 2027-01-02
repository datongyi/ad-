import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INFORMANT_ALLOWED_SCALES,
  OneTimePairingGuard,
  generateCenterEncryptionKeyPair,
  generateHospitalSigningKeyPair,
  generateRandomKey256,
  scanPayloadForPiiLeaks,
  sealExchangePackage,
} from '@ad/crypto';
import {
  ADAS_COG_CLINICAL_META,
  AVLT_CLINICAL_META,
  BNT_CLINICAL_META,
  CDR_CLINICAL_META,
  CDR_DEFINITION,
  CORE_8_SCALE_CODES,
  MMSE_CLINICAL_META,
  MOCAB_CLINICAL_META,
  STIMULUS_ASSET_CATALOG,
  evaluateScale,
  formatCdrConflictReadable,
  getCoreScaleMeta,
  scoreAdasQ8FromReminders,
} from '@ad/scale-engine';

describe('Phase 1 Core 8 Scales Metadata, Clinical Rules & Crypto Pairing/PII Guardrails', () => {
  it('validates complete structured clinical metadata for all 8 core scales and 40 offline SVG stimuli', () => {
    expect(CORE_8_SCALE_CODES).toHaveLength(8);
    for (const code of CORE_8_SCALE_CODES) {
      expect(getCoreScaleMeta(code)).toBeDefined();
    }
    expect(STIMULUS_ASSET_CATALOG).toHaveLength(40);

    // 1. BNT-30: 30 cards with semantic + phonemic cues + 3-choice recognition (exact 1 correct)
    expect(BNT_CLINICAL_META.cards).toHaveLength(30);
    for (let i = 0; i < 30; i += 1) {
      const card = BNT_CLINICAL_META.cards[i]!;
      expect(card.stimulusAssetId).toBe(`bnt-${String(i + 1).padStart(2, '0')}`);
      expect(card.semanticCue.length).toBeGreaterThan(0);
      expect(card.phonemicCue.length).toBeGreaterThan(0);
      expect(card.recognitionOptions).toHaveLength(3);
      expect(card.recognitionOptions.filter((o) => o.isCorrect)).toHaveLength(1);
    }

    // 2. MoCA-B: 5 recall words + Huashan cutoffs + NO_EDUCATION_BONUS
    expect(MOCAB_CLINICAL_META.recallWords).toHaveLength(5);
    expect(MOCAB_CLINICAL_META.educationBonusPolicy).toBe('NO_EDUCATION_BONUS');
    expect(MOCAB_CLINICAL_META.stimuli.trail.stimulusAssetId).toBe('mocab-trail');
    expect(MOCAB_CLINICAL_META.stimuli.visual.stimulusAssetId).toBe('mocab-vis');
    expect(MOCAB_CLINICAL_META.stimuli.animals.stimulusAssetId).toBe('mocab-animals');

    // 3. MMSE: serial-7 5 steps + pentagons (allowCanvasUndo = false)
    expect(MMSE_CLINICAL_META.serial7.startValue).toBe(100);
    expect(MMSE_CLINICAL_META.serial7.stepDelta).toBe(7);
    expect(MMSE_CLINICAL_META.serial7.steps).toHaveLength(5);
    expect(MMSE_CLINICAL_META.pentagonDrawing.stimulusAssetId).toBe('mmse-pentagons');
    expect(MMSE_CLINICAL_META.pentagonDrawing.allowCanvasUndo).toBe(false);

    // 4. AVLT-H: 12 words in 3 categories + 5min / 20min delayed trials
    expect(AVLT_CLINICAL_META.words).toHaveLength(12);
    expect(AVLT_CLINICAL_META.categories).toHaveLength(3);
    expect(AVLT_CLINICAL_META.delayedTrials.map((d) => d.delaySeconds)).toEqual([300, 1200]);

    // 5. CDR: 7 dual-compare pairs (all patientFieldStartsBlank=true), 6 domains, AMB-01 readable summary
    expect(CDR_CLINICAL_META.dualComparePairs).toHaveLength(7);
    for (const pair of CDR_CLINICAL_META.dualComparePairs) {
      expect(pair.patientFieldStartsBlank).toBe(true);
    }
    expect(CDR_CLINICAL_META.domains).toHaveLength(6);

    const ambResult = evaluateScale(CDR_DEFINITION, [
      { itemCode: 'memory_level', answerStatus: 'answered', rawValue: 0 },
      { itemCode: 'orientation_level', answerStatus: 'answered', rawValue: 0 },
      { itemCode: 'judgment_level', answerStatus: 'answered', rawValue: 0 },
      { itemCode: 'community_level', answerStatus: 'answered', rawValue: 0 },
      { itemCode: 'home_level', answerStatus: 'answered', rawValue: 1 },
      { itemCode: 'care_level', answerStatus: 'answered', rawValue: 1 },
    ]);
    const readable = formatCdrConflictReadable(ambResult);
    expect(readable?.hasConflict).toBe(true);
    expect(readable?.candidateScores).toEqual(['0', '0.5']);

    // 6. ADAS-Cog: Q1 3x10 words, Q4 4 figures (no undo), Q7 3x24 words, Q8 reminder ladder
    expect(ADAS_COG_CLINICAL_META.q1WordRecall.trials).toHaveLength(3);
    expect(ADAS_COG_CLINICAL_META.q4Constructional.figures).toHaveLength(4);
    for (const fig of ADAS_COG_CLINICAL_META.q4Constructional.figures) {
      expect(fig.allowCanvasUndo).toBe(false);
    }
    expect(ADAS_COG_CLINICAL_META.q7WordRecognition.trials).toHaveLength(3);
    expect(scoreAdasQ8FromReminders(0)).toBe(0);
    expect(scoreAdasQ8FromReminders(1)).toBe(1);
    expect(scoreAdasQ8FromReminders(7)).toBe(5);
  });

  it('enforces OneTimePairingGuard role firewall, scale allowlist, 5-attempt lockout & atomic burn', () => {
    const guard = new OneTimePairingGuard(generateRandomKey256(), 5);
    const hospitalId = '01960000-0000-7000-8000-000000000001';
    const visitId = '01960000-0000-7000-8500-000000000001';

    const issued = guard.issue({
      sessionId: '01960000-0000-7000-8700-000000000001',
      hospitalId,
      visitId,
      role: 'informant',
      allowedScaleCodes: [...DEFAULT_INFORMANT_ALLOWED_SCALES],
    });

    // Wrong 6-digit code 5 times triggers brute-force lockout
    const lockoutGuard = new OneTimePairingGuard(generateRandomKey256(), 5);
    const lockedSessionId = '01960000-0000-7000-8700-000000000002';
    lockoutGuard.issue({
      sessionId: lockedSessionId,
      hospitalId,
      visitId,
      role: 'informant',
      allowedScaleCodes: ['faq'],
    });
    for (let i = 0; i < 5; i += 1) {
      expect(() =>
        lockoutGuard.redeemPairCode({ pairCode: '000000', sessionId: lockedSessionId }),
      ).toThrow();
    }

    // Valid redeem exchanges 6-digit code once; second redeem of same code must fail
    const redeemed = guard.redeemPairCode({
      pairCode: issued.pairCode,
      sessionId: issued.claims.sessionId,
    });
    expect(() =>
      guard.redeemPairCode({ pairCode: issued.pairCode, sessionId: issued.claims.sessionId }),
    ).toThrow();

    // Role firewall: informant token cannot pass as patient role
    expect(() =>
      guard.verify({
        token: redeemed.token,
        expectedRole: 'patient',
        expectedHospitalId: hospitalId,
        expectedVisitId: visitId,
      }),
    ).toThrow();

    // Scale allowlist: informant cannot submit clinician-only MMSE
    expect(() =>
      guard.verifyAndConsume({
        token: redeemed.token,
        expectedRole: 'informant',
        expectedHospitalId: hospitalId,
        expectedVisitId: visitId,
        expectedScaleCode: 'mmse',
      }),
    ).toThrow();

    // Legitimate FAQ submission succeeds & atomically burns token
    const consumed = guard.verifyAndConsume({
      token: redeemed.token,
      expectedRole: 'informant',
      expectedHospitalId: hospitalId,
      expectedVisitId: visitId,
      expectedScaleCode: 'faq',
    });
    expect(consumed.claims.role).toBe('informant');

    // Second submission with burned token MUST be rejected
    expect(() =>
      guard.verifyAndConsume({
        token: redeemed.token,
        expectedRole: 'informant',
        expectedHospitalId: hospitalId,
        expectedVisitId: visitId,
        expectedScaleCode: 'faq',
      }),
    ).toThrow();
  });

  it('blocks PII leaks inside cross-hospital encrypted exchange packages via enforcePiiScan', () => {
    const centerKeys = generateCenterEncryptionKeyPair(3072);
    const hospitalKeys = generateHospitalSigningKeyPair();

    const leakyPayload = {
      patients: [{ researchCode: 'a'.repeat(64), fullName: '张建国', phone: '13800138000' }],
    };
    const scan = scanPayloadForPiiLeaks(leakyPayload);
    expect(scan.clean).toBe(false);
    expect(scan.findings.length).toBeGreaterThan(0);

    expect(() =>
      sealExchangePackage({
        manifest: {
          packageId: '01960000-0000-7000-8600-000000000001',
          projectCode: 'AD-MC-2026',
          sourceHospitalId: '01960000-0000-7000-8000-000000000001',
          sourceHospitalCode: 'HOSP-001',
          exportedAt: '2026-04-20T09:00:00.000Z',
          engineVersion: '2.0.0',
          recordCounts: { patients: 1, visits: 0, assessments: 0, answers: 0 },
          withdrawnResearchCodes: [],
        },
        payload: leakyPayload,
        recipientRsaPublicKeyPem: centerKeys.publicKeyPem,
        senderEd25519PrivateKeyPem: hospitalKeys.privateKeyPem,
        signingKeyId: 'hosp-001-ed25519-v1',
        enforcePiiScan: true,
      }),
    ).toThrow();
  });
});
