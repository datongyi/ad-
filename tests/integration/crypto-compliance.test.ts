import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  GENESIS_AUDIT_HASH,
  LocalDekSession,
  computeAuditRecordHash,
  createLocalUserKeySlot,
  decryptPatientPii,
  encryptPatientPii,
  generateCenterEncryptionKeyPair,
  generateHospitalSigningKeyPair,
  generateProjectSaltHex,
  generateRandomKey256Hex,
  generateResearchCode,
  generateSqlCipherDek,
  openExchangePackage,
  sealExchangePackage,
  unlockLocalUserKeySlot,
  verifyAuditChain,
  type AuditChainRecord,
  type DpapiAdapter,
} from '@ad/crypto';

function createSimulatedMachineDpapi(machineSecretSeed: string): DpapiAdapter {
  const key = crypto.createHash('sha256').update(machineSecretSeed).digest();
  return {
    seal(plaintext: Buffer): Buffer {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const enc = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      const tag = cipher.getAuthTag();
      return Buffer.concat([iv, tag, enc]);
    },
    unseal(sealed: Buffer): Buffer {
      const iv = sealed.subarray(0, 12);
      const tag = sealed.subarray(12, 28);
      const enc = sealed.subarray(28);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(enc), decipher.final()]);
    },
  };
}

describe('Cross-Layer Security, Multi-Hospital Envelope & Audit Compliance', () => {
  it('isolates identical local MRNs across 3 hospitals using salted HMAC-SHA256 pseudonyms', () => {
    const projectSalt = generateProjectSaltHex();
    const sharedMrn = 'MRN-2026-0001';
    const codeA = generateResearchCode({
      projectSalt,
      hospitalId: '01960000-0000-7000-8000-000000000001',
      localMrn: sharedMrn,
    });
    const codeB = generateResearchCode({
      projectSalt,
      hospitalId: '01960000-0000-7000-8000-000000000002',
      localMrn: sharedMrn,
    });
    const codeC = generateResearchCode({
      projectSalt,
      hospitalId: '01960000-0000-7000-8000-000000000003',
      localMrn: sharedMrn,
    });

    expect(new Set([codeA, codeB, codeC]).size).toBe(3);
    expect(codeA).toMatch(/^[0-9a-f]{64}$/);
  });

  it('seals and verifies multi-hospital packages while blocking tampering, forgery, and replay', () => {
    const centerKeys = generateCenterEncryptionKeyPair(3072);
    const hospitalAKeys = generateHospitalSigningKeyPair();
    const hospitalBKeys = generateHospitalSigningKeyPair();

    const packageId = '01960000-0000-7000-8100-000000000001';
    const manifest = {
      packageId,
      projectCode: 'AD-MULTICENTER-2026',
      sourceHospitalId: '01960000-0000-7000-8000-000000000001',
      sourceHospitalCode: 'HOSP-A',
      engineVersion: '2.0.0',
      exportedAt: '2026-04-18T08:00:00.000Z',
      recordCounts: {
        patients: 3,
        visits: 5,
        assessments: 12,
        answers: 180,
      },
      withdrawnResearchCodes: ['a'.repeat(64)],
    };

    const envelope = sealExchangePackage({
      manifest,
      payload: {
        patients: [{ researchCode: 'b'.repeat(64), eduLevel: 'middle_or_high' }],
        assessments: [{ scaleCode: 'mocab', totalScore: '22' }],
      },
      recipientRsaPublicKeyPem: centerKeys.publicKeyPem,
      senderEd25519PrivateKeyPem: hospitalAKeys.privateKeyPem,
      signingKeyId: 'hosp-a-ed25519-v1',
    });

    const seenPackages = new Set<string>();
    const opened = openExchangePackage<{
      patients: Array<{ researchCode: string; eduLevel: string }>;
      assessments: Array<{ scaleCode: string; totalScore: string }>;
    }>({
      envelope,
      senderEd25519PublicKeyPem: hospitalAKeys.publicKeyPem,
      recipientRsaPrivateKeyPem: centerKeys.privateKeyPem,
      seenPackageIds: seenPackages,
    });

    expect(opened.manifest.sourceHospitalCode).toBe('HOSP-A');
    expect(opened.payload.assessments[0]?.totalScore).toBe('22');
    seenPackages.add(packageId);

    // Replay attack must be blocked
    expect(() =>
      openExchangePackage({
        envelope,
        senderEd25519PublicKeyPem: hospitalAKeys.publicKeyPem,
        recipientRsaPrivateKeyPem: centerKeys.privateKeyPem,
        seenPackageIds: seenPackages,
      }),
    ).toThrow();

    // Forged sender key must be rejected before RSA decryption
    expect(() =>
      openExchangePackage({
        envelope,
        senderEd25519PublicKeyPem: hospitalBKeys.publicKeyPem,
        recipientRsaPrivateKeyPem: centerKeys.privateKeyPem,
      }),
    ).toThrow();

    // Tampered ciphertext must fail verification
    const tampered = {
      ...envelope,
      ciphertextBase64: Buffer.from('tampered-payload').toString('base64'),
    };
    expect(() =>
      openExchangePackage({
        envelope: tampered,
        senderEd25519PublicKeyPem: hospitalAKeys.publicKeyPem,
        recipientRsaPrivateKeyPem: centerKeys.privateKeyPem,
      }),
    ).toThrow();
  });

  it('protects shared-PC SQLCipher DEK via per-user KEK + machine DPAPI and wipes DEK on lock', async () => {
    const clinicPcDpapi = createSimulatedMachineDpapi('clinic-room-03-win11-dpapi');
    const attackerPcDpapi = createSimulatedMachineDpapi('stolen-laptop-win11-dpapi');
    const dbDek = generateSqlCipherDek();
    const expectedHex = dbDek.toString('hex');

    const created = await createLocalUserKeySlot({
      userId: '01960000-0000-7000-8200-000000000001',
      hospitalId: '01960000-0000-7000-8000-000000000001',
      username: 'dr_li',
      password: 'DrLi#Clinic2026!',
      dbDek,
      kdf: 'scrypt',
      kdfOptions: { costN: 16384, blockSizeR: 8, parallelism: 1 },
      dpapi: clinicPcDpapi,
    });

    // Wrong personal password on SAME Windows PC fails
    await expect(
      unlockLocalUserKeySlot({
        sealedBlobBase64: created.sealedBlobBase64,
        password: 'WrongPassword#2026!',
        dpapi: clinicPcDpapi,
      }),
    ).rejects.toThrow();

    // Correct password on DIFFERENT PC (stolen DB + slot) fails DPAPI
    await expect(
      unlockLocalUserKeySlot({
        sealedBlobBase64: created.sealedBlobBase64,
        password: 'DrLi#Clinic2026!',
        dpapi: attackerPcDpapi,
      }),
    ).rejects.toThrow();

    // Correct password + same PC unlocks DEK, and locking zeroizes session memory
    const unlockedDek = await unlockLocalUserKeySlot({
      sealedBlobBase64: created.sealedBlobBase64,
      password: 'DrLi#Clinic2026!',
      dpapi: clinicPcDpapi,
    });
    expect(unlockedDek.toString('hex')).toBe(expectedHex);

    const session = new LocalDekSession(unlockedDek);
    expect(session.isUnlocked()).toBe(true);
    session.lock();
    expect(session.isUnlocked()).toBe(false);
    expect(() => session.getSqlCipherHexKey()).toThrow();
  });

  it('blocks cross-patient and cross-column PII ciphertext transplantation via column AAD', () => {
    const keyRing = { 1: generateRandomKey256Hex() };
    const hospitalId = '01960000-0000-7000-8000-000000000001';
    const patientA = '01960000-0000-7000-8300-000000000001';
    const patientB = '01960000-0000-7000-8300-000000000002';

    const piiA = encryptPatientPii(
      {
        fullName: '张建国',
        birthDate: '1954-03-15',
        phone: '13800138000',
      },
      { patientId: patientA, hospitalId, keyRing, activeKeyVersion: 1 },
    );

    const decryptedA = decryptPatientPii(piiA, keyRing);
    expect(decryptedA.fullName).toBe('张建国');
    expect(decryptedA.birthDate).toBe('1954-03-15');

    // Transplant Patient A's ciphertext into Patient B's row must throw
    expect(() =>
      decryptPatientPii(
        {
          ...piiA,
          patientId: patientB,
        },
        keyRing,
      ),
    ).toThrow();
  });

  it('verifies append-only audit hash chain and pinpoints tampered or deleted entries', () => {
    const hospitalId = '01960000-0000-7000-8000-000000000001';
    const actorId = '01960000-0000-7000-8200-000000000001';
    const chain: AuditChainRecord[] = [];
    let prevHash = GENESIS_AUDIT_HASH;

    const actions = [
      'auth.login',
      'patient.create',
      'assessment.submit',
      'assessment.sign',
    ] as const;
    for (let i = 0; i < actions.length; i += 1) {
      const actionType = actions[i]!;
      const payload = {
        prevHash,
        hospitalId,
        actorId,
        actionType,
        targetType: 'assessment',
        targetId: `01960000-0000-7000-8400-00000000000${i + 1}`,
        diffSummaryJson: { step: i + 1 },
        createdAt: `2026-04-18T09:0${i}:00.000Z`,
      };
      const recordHash = computeAuditRecordHash(payload);
      chain.push({ id: `audit-${i + 1}`, ...payload, recordHash });
      prevHash = recordHash;
    }

    expect(verifyAuditChain(chain)).toEqual({ valid: true, checkedCount: 4 });

    // Tamper entry #2 (index 2)
    const tamperedChain = chain.map((rec, idx) =>
      idx === 2 ? { ...rec, diffSummaryJson: { step: 999 } } : rec,
    );
    const tamperResult = verifyAuditChain(tamperedChain);
    expect(tamperResult.valid).toBe(false);
    expect(tamperResult.brokenAtIndex).toBe(2);

    // Delete entry #1 (index 1)
    const deletedChain = [chain[0]!, chain[2]!, chain[3]!];
    const deleteResult = verifyAuditChain(deletedChain);
    expect(deleteResult.valid).toBe(false);
    expect(deleteResult.brokenAtIndex).toBe(1);
  });
});
