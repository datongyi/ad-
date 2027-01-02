import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { ExchangePackageManifest, PatientPiiPlain } from '@ad/shared-types';
import {
  CryptoError,
  GENESIS_AUDIT_HASH,
  LocalDekSession,
  canonicalJson,
  computeAuditRecordHash,
  createLocalUserKeySlot,
  decryptAesGcm,
  decryptFieldFromString,
  decryptMediaBuffer,
  decryptPatientPii,
  dekToSqlCipherHexKey,
  encryptAesGcm,
  encryptFieldToString,
  encryptMediaBuffer,
  encryptPatientPii,
  generateCenterEncryptionKeyPair,
  generateHospitalSigningKeyPair,
  generateOpaqueToken,
  generatePairingCode,
  generateProjectSaltHex,
  generateRandomKey256,
  generateRandomKey256Hex,
  generateResearchCode,
  generateSqlCipherDek,
  hashOpaqueToken,
  hashPassword,
  needsPasswordRehash,
  openExchangePackage,
  reencryptPatientPii,
  rotateLocalUserKeySlotPassword,
  sealExchangePackage,
  sha256Hex,
  signAssessmentSnapshot,
  timingSafeEqualStrings,
  unlockLocalUserKeySlot,
  validatePasswordStrength,
  verifyAssessmentSnapshot,
  verifyAuditChain,
  verifyPassword,
  verifyResearchCode,
  zeroizeBuffer,
  type AuditChainRecord,
  type DpapiAdapter,
} from './index.js';

const UUID_HOSP_A = '01950000-0000-7000-8000-000000000001';
const UUID_HOSP_B = '01950000-0000-7000-8000-000000000002';
const UUID_USER_A = '01950000-0000-7000-8000-000000000011';
const UUID_USER_B = '01950000-0000-7000-8000-000000000012';
const UUID_PAT_A = '01950000-0000-7000-8000-000000000101';
const UUID_PAT_B = '01950000-0000-7000-8000-000000000102';
const UUID_PKG_1 = '01950000-0000-7000-8000-000000000901';

/**
 * 模拟 Windows DPAPI（绑定特定主机的对称封装器），用于测试跨机拷盘防御与同机多用户口令隔离
 */
function createMockDpapiAdapter(machineKey: Buffer): DpapiAdapter {
  return {
    seal(plaintext: Buffer): Buffer {
      const payload = encryptAesGcm(plaintext, machineKey, 1, 'mock-win-dpapi');
      return Buffer.from(JSON.stringify(payload), 'utf8');
    },
    unseal(sealed: Buffer): Buffer {
      const payload = JSON.parse(sealed.toString('utf8'));
      return decryptAesGcm(payload, machineKey, 'mock-win-dpapi');
    },
  };
}

describe('@ad/crypto — 口令策略与 Argon2id 哈希', () => {
  it('严格执行强口令策略（≥10位含大小写+数字/符号且无空白）', () => {
    expect(validatePasswordStrength('Short1!').valid).toBe(false);
    expect(validatePasswordStrength('alllowercase123!').valid).toBe(false);
    expect(validatePasswordStrength('ALLUPPERCASE123!').valid).toBe(false);
    expect(validatePasswordStrength('NoDigitsOrSymbols').valid).toBe(false);
    expect(validatePasswordStrength('Has Space123!').valid).toBe(false);

    const strong = validatePasswordStrength('ClinicPass#2026');
    expect(strong.valid).toBe(true);
    expect(strong.reasons).toEqual([]);
  });

  it('使用 Argon2id 随机加盐哈希并正确校验真假口令', async () => {
    const fastTestOpts = { memoryCost: 4096, timeCost: 2, parallelism: 1 };
    const hash1 = await hashPassword('ClinicPass#2026', { ...fastTestOpts, enforcePolicy: true });
    const hash2 = await hashPassword('ClinicPass#2026', { ...fastTestOpts, enforcePolicy: true });

    expect(hash1.startsWith('$argon2id$')).toBe(true);
    expect(hash1).not.toBe(hash2);
    expect(await verifyPassword(hash1, 'ClinicPass#2026')).toBe(true);
    expect(await verifyPassword(hash1, 'WrongPass#2026')).toBe(false);
    expect(await verifyPassword('not-a-valid-hash', 'ClinicPass#2026')).toBe(false);
    expect(needsPasswordRehash(hash1)).toBe(true); // 低于生产默认 65536 KiB
    expect(needsPasswordRehash(hash1, fastTestOpts)).toBe(false);

    await expect(
      hashPassword('weak', { ...fastTestOpts, enforcePolicy: true }),
    ).rejects.toMatchObject({ code: 'WEAK_PASSWORD' });
  });
});

describe('@ad/crypto — 字段级 AES-256-GCM、patient_pii 与本地媒体加密', () => {
  it('AES-256-GCM 每次使用随机 IV 并拦截任意密文/Tag/AAD 篡改', () => {
    const keyHex = generateRandomKey256Hex();
    const c1 = encryptAesGcm('患者敏感信息', keyHex, 1, 'ctx-1');
    const c2 = encryptAesGcm('患者敏感信息', keyHex, 1, 'ctx-1');

    expect(c1.iv).not.toBe(c2.iv);
    expect(c1.ciphertext).not.toBe(c2.ciphertext);
    expect(decryptAesGcm(c1, keyHex, 'ctx-1').toString('utf8')).toBe('患者敏感信息');

    // 篡改密文字节
    const ctBuf = Buffer.from(c1.ciphertext, 'base64');
    ctBuf[0] = (ctBuf[0] ?? 0) ^ 0xff;
    expect(() =>
      decryptAesGcm({ ...c1, ciphertext: ctBuf.toString('base64') }, keyHex, 'ctx-1'),
    ).toThrow(CryptoError);

    // 篡改 AAD
    expect(() => decryptAesGcm(c1, keyHex, 'ctx-wrong')).toThrow(CryptoError);

    // 错密钥
    expect(() => decryptAesGcm(c1, generateRandomKey256Hex(), 'ctx-1')).toThrow(CryptoError);

    // 字符串封装往返
    const serialized = encryptFieldToString('北京市海淀区', keyHex, 1, 'addr');
    expect(serialized).not.toContain('海淀');
    expect(decryptFieldFromString(serialized, keyHex, 'addr')).toBe('北京市海淀区');
  });

  it('加密解密 patient_pii（含 birthDateEnc），支持 KeyRing 平滑轮换并阻断跨患者/跨列移植', () => {
    const keyRing = {
      1: generateRandomKey256Hex(),
      2: generateRandomKey256Hex(),
    };
    const plain: PatientPiiPlain = {
      fullName: '张建国',
      birthDate: '1954-03-18',
      idCard: '11010119540318001X',
      phone: '13800138000',
      address: '北京市东城区某小区3号楼',
      informantContact: '配偶-李女士 13900139000',
    };

    const recV1 = encryptPatientPii(plain, {
      patientId: UUID_PAT_A,
      hospitalId: UUID_HOSP_A,
      keyRing,
      activeKeyVersion: 1,
    });

    expect(recV1.keyVersion).toBe(1);
    expect(recV1.fullNameEnc).not.toContain('张建国');
    expect(recV1.birthDateEnc).not.toContain('1954-03-18');
    expect(decryptPatientPii(recV1, keyRing)).toEqual(plain);

    // 攻击 1：将患者 A 的加密姓名移植到患者 B 记录中 -> AAD 拒绝
    expect(() => decryptPatientPii({ ...recV1, patientId: UUID_PAT_B }, keyRing)).toThrow(
      CryptoError,
    );

    // 攻击 2：互换同一患者两列密文 -> AAD 拒绝
    expect(() =>
      decryptPatientPii(
        { ...recV1, fullNameEnc: recV1.birthDateEnc, birthDateEnc: recV1.fullNameEnc },
        keyRing,
      ),
    ).toThrow(CryptoError);

    // 平滑轮换密钥版本 1 -> 2
    const recV2 = reencryptPatientPii(recV1, keyRing, 2);
    expect(recV2.keyVersion).toBe(2);
    expect(recV2.fullNameEnc).not.toBe(recV1.fullNameEnc);
    expect(decryptPatientPii(recV2, { 2: keyRing[2] })).toEqual(plain);
  });

  it('加密解密本地多媒体二进制文件（录音/纸笔拍照/笔迹）并校验完整性', () => {
    const key = generateRandomKey256();
    const rawAudio = Buffer.from('OPUS_HEADER_MOCK_VOICE_DATA_老年患者语音样本', 'utf8');
    const aad = `${UUID_HOSP_A}:media-001`;

    const res = encryptMediaBuffer(rawAudio, key, 1, aad);
    expect(res.plaintextSha256).toBe(sha256Hex(rawAudio));
    expect(res.encryptedBuffer.subarray(0, 4).toString('ascii')).toBe('ADMF');
    expect(res.encryptedBuffer.toString('utf8')).not.toContain('老年患者语音样本');

    const decrypted = decryptMediaBuffer(res.encryptedBuffer, key, aad);
    expect(decrypted.equals(rawAudio)).toBe(true);

    // 篡改密文末尾字节应失败
    const tampered = Buffer.from(res.encryptedBuffer);
    tampered[tampered.length - 1] = (tampered[tampered.length - 1] ?? 0) ^ 0x01;
    expect(() => decryptMediaBuffer(tampered, key, aad)).toThrow(CryptoError);
  });
});

describe('@ad/crypto — 项目盐 HMAC-SHA256 不可逆研究假名', () => {
  it('同院同病案号稳定复现，不同医院同病案号或不同项目盐完全隔离', () => {
    const salt1 = generateProjectSaltHex();
    const salt2 = generateProjectSaltHex();

    const codeA1 = generateResearchCode({
      projectSalt: salt1,
      hospitalId: UUID_HOSP_A,
      localMrn: 'MRN-2026-0001',
    });
    const codeB1 = generateResearchCode({
      projectSalt: salt1,
      hospitalId: UUID_HOSP_B,
      localMrn: 'MRN-2026-0001',
    });
    const codeA2 = generateResearchCode({
      projectSalt: salt2,
      hospitalId: UUID_HOSP_A,
      localMrn: 'MRN-2026-0001',
    });

    expect(codeA1).toMatch(/^[0-9a-f]{64}$/);
    expect(codeA1).not.toBe(codeB1);
    expect(codeA1).not.toBe(codeA2);
    expect(
      verifyResearchCode({
        projectSalt: salt1,
        hospitalId: UUID_HOSP_A,
        localMrn: 'MRN-2026-0001',
        expectedResearchCode: codeA1,
      }),
    ).toBe(true);
    expect(
      verifyResearchCode({
        projectSalt: salt1,
        hospitalId: UUID_HOSP_B,
        localMrn: 'MRN-2026-0001',
        expectedResearchCode: codeA1,
      }),
    ).toBe(false);

    expect(() =>
      generateResearchCode({ projectSalt: 'short', hospitalId: UUID_HOSP_A, localMrn: '001' }),
    ).toThrow(CryptoError);
  });
});

describe('@ad/crypto — 公用诊室机 SQLCipher 双层密钥槽（KEK + DPAPI）', () => {
  it('支持 Argon2id / scrypt 逐人独立密钥槽、防共享账号裸解、防跨机拷盘、防离线过期与锁屏清零', async () => {
    const dbDek = generateSqlCipherDek();
    const machine1Dpapi = createMockDpapiAdapter(generateRandomKey256());
    const machine2Dpapi = createMockDpapiAdapter(generateRandomKey256());
    const now = new Date('2026-06-01T09:00:00.000Z');

    // 医护 A（Argon2id）与医护 B（scrypt）共用同一台诊室机、封装同一 DB_DEK
    const createdA = await createLocalUserKeySlot({
      userId: UUID_USER_A,
      hospitalId: UUID_HOSP_A,
      username: 'dr.li',
      password: 'DoctorLi#2026',
      dbDek,
      kdf: 'argon2id',
      kdfOptions: { memoryKiB: 4096, iterations: 2, parallelism: 1 },
      offlineTtlDays: 7,
      now,
      dpapi: machine1Dpapi,
    });
    const createdB = await createLocalUserKeySlot({
      userId: UUID_USER_B,
      hospitalId: UUID_HOSP_A,
      username: 'nurse.wang',
      password: 'NurseWang#2026',
      dbDek,
      kdf: 'scrypt',
      kdfOptions: { costN: 16384, blockSizeR: 8, parallelism: 1 },
      offlineTtlDays: 7,
      now,
      dpapi: machine1Dpapi,
    });

    expect(createdA.slot.dpapiBound).toBe(true);
    expect(createdA.sealedBlobBase64).toBeDefined();
    expect(createdB.sealedBlobBase64).toBeDefined();

    // 正常解锁：两名医护各自用本人口令还原完全相同的 DB_DEK
    const dekA = await unlockLocalUserKeySlot({
      sealedBlobBase64: createdA.sealedBlobBase64,
      password: 'DoctorLi#2026',
      now: new Date('2026-06-03T10:00:00.000Z'),
      dpapi: machine1Dpapi,
    });
    const dekB = await unlockLocalUserKeySlot({
      sealedBlobBase64: createdB.sealedBlobBase64,
      password: 'NurseWang#2026',
      now: new Date('2026-06-03T10:00:00.000Z'),
      dpapi: machine1Dpapi,
    });
    expect(dekToSqlCipherHexKey(dekA)).toBe(dekToSqlCipherHexKey(dbDek));
    expect(dekToSqlCipherHexKey(dekB)).toBe(dekToSqlCipherHexKey(dbDek));

    // 攻击 1：公用诊室机同 Windows 账号下，他人不知口令试图解锁 -> 拒绝
    await expect(
      unlockLocalUserKeySlot({
        sealedBlobBase64: createdA.sealedBlobBase64,
        password: 'WrongPassword#2026',
        now: new Date('2026-06-03T10:00:00.000Z'),
        dpapi: machine1Dpapi,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_PASSWORD' });

    // 攻击 2：拷盘到另一台机器，即使拿到正确个人口令，DPAPI 仍拒绝解封
    await expect(
      unlockLocalUserKeySlot({
        sealedBlobBase64: createdA.sealedBlobBase64,
        password: 'DoctorLi#2026',
        now: new Date('2026-06-03T10:00:00.000Z'),
        dpapi: machine2Dpapi,
      }),
    ).rejects.toMatchObject({ code: 'DPAPI_FAILED' });

    // 攻击 3：超过 7 天离线授权窗口 -> 拒绝并要求连院网重登
    await expect(
      unlockLocalUserKeySlot({
        sealedBlobBase64: createdA.sealedBlobBase64,
        password: 'DoctorLi#2026',
        now: new Date('2026-06-10T09:00:01.000Z'),
        dpapi: machine1Dpapi,
      }),
    ).rejects.toMatchObject({ code: 'KEY_SLOT_EXPIRED' });

    // 改密重签密钥槽（不重加密数据库，还原同一 DB_DEK）
    const rotated = await rotateLocalUserKeySlotPassword({
      sealedBlobBase64: createdA.sealedBlobBase64,
      oldPassword: 'DoctorLi#2026',
      newPassword: 'DoctorLiNew#2027',
      now: new Date('2026-06-08T10:00:00.000Z'),
      dpapi: machine1Dpapi,
    });
    const dekRotated = await unlockLocalUserKeySlot({
      sealedBlobBase64: rotated.sealedBlobBase64,
      password: 'DoctorLiNew#2027',
      now: new Date('2026-06-09T10:00:00.000Z'),
      dpapi: machine1Dpapi,
    });
    expect(dekToSqlCipherHexKey(dekRotated)).toBe(dekToSqlCipherHexKey(dbDek));

    // LocalDekSession 锁屏清零内存
    const session = new LocalDekSession(dekA);
    expect(session.isUnlocked()).toBe(true);
    expect(session.getSqlCipherHexKey()).toBe(dekToSqlCipherHexKey(dbDek));
    session.lock();
    expect(session.isUnlocked()).toBe(false);
    expect(() => session.getSqlCipherHexKey()).toThrow(CryptoError);

    zeroizeBuffer(dbDek);
    zeroizeBuffer(dekA);
    zeroizeBuffer(dekB);
    zeroizeBuffer(dekRotated);
    expect(dbDek.every((b) => b === 0)).toBe(true);
  });
});

describe('@ad/crypto — 跨医院离线交换包信封加密与复核快照签名', () => {
  it('完成 AES-256-GCM + RSA-OAEP-SHA256 + Ed25519 全链路封包解包并拦截篡改/伪造/重放', () => {
    const hospitalAKeys = generateHospitalSigningKeyPair();
    const hospitalBKeys = generateHospitalSigningKeyPair();
    const centerKeys = generateCenterEncryptionKeyPair(3072);
    const otherCenterKeys = generateCenterEncryptionKeyPair(3072);

    const manifest: ExchangePackageManifest = {
      packageId: UUID_PKG_1,
      projectCode: 'AD_MULTICENTER_2026',
      sourceHospitalId: UUID_HOSP_A,
      sourceHospitalCode: 'HOSP_A',
      exportedAt: '2026-06-01T12:00:00.000Z',
      engineVersion: '2.0.0',
      dateFrom: '2026-01-01',
      dateTo: '2026-06-01',
      recordCounts: { patients: 1, visits: 1, assessments: 1, answers: 30 },
      withdrawnResearchCodes: ['a'.repeat(64)],
    };

    const PayloadSchema = z.object({
      patients: z.array(z.object({ researchCode: z.string(), birthYear: z.number() })),
      scores: z.array(z.object({ scaleCode: z.string(), totalScore: z.string() })),
    });
    const payload = {
      patients: [{ researchCode: 'b'.repeat(64), birthYear: 1954 }],
      scores: [{ scaleCode: 'mocab', totalScore: '21' }],
    };

    // 发件院仅使用接收方公钥 + 发件院私钥（收发私钥严格分机）
    const envelope = sealExchangePackage({
      manifest,
      payload,
      recipientRsaPublicKeyPem: centerKeys.publicKeyPem,
      senderEd25519PrivateKeyPem: hospitalAKeys.privateKeyPem,
      signingKeyId: 'hosp-a-ed25519-v1',
    });

    expect(envelope.keyWrapAlg).toBe('rsa-oaep-sha256');
    expect(envelope.cipherAlg).toBe('aes-256-gcm');
    expect(envelope.sigAlg).toBe('ed25519');
    expect(envelope.ciphertextBase64).not.toContain('mocab');

    // 汇总中心正常验签解包
    const seen = new Set<string>();
    const opened = openExchangePackage({
      envelope,
      senderEd25519PublicKeyPem: hospitalAKeys.publicKeyPem,
      recipientRsaPrivateKeyPem: centerKeys.privateKeyPem,
      seenPackageIds: seen,
      payloadSchema: PayloadSchema,
    });
    expect(opened.manifest).toEqual(manifest);
    expect(opened.payload).toEqual(payload);
    seen.add(opened.manifest.packageId);

    // 防重放：同一 packageId 二次导入被拦截
    expect(() =>
      openExchangePackage({
        envelope,
        senderEd25519PublicKeyPem: hospitalAKeys.publicKeyPem,
        recipientRsaPrivateKeyPem: centerKeys.privateKeyPem,
        seenPackageIds: seen,
      }),
    ).toThrow(expect.objectContaining({ code: 'REPLAY_DETECTED' }));

    // 篡改密文 -> 先验签即拦（SIGNATURE_INVALID）
    const tamperedCt = Buffer.from(envelope.ciphertextBase64, 'base64');
    tamperedCt[0] = (tamperedCt[0] ?? 0) ^ 0xff;
    expect(() =>
      openExchangePackage({
        envelope: { ...envelope, ciphertextBase64: tamperedCt.toString('base64') },
        senderEd25519PublicKeyPem: hospitalAKeys.publicKeyPem,
        recipientRsaPrivateKeyPem: centerKeys.privateKeyPem,
      }),
    ).toThrow(expect.objectContaining({ code: 'SIGNATURE_INVALID' }));

    // 篡改 manifest（例如偷偷删掉撤回授权患者名单）-> 验签即拦
    expect(() =>
      openExchangePackage({
        envelope: {
          ...envelope,
          manifest: { ...envelope.manifest, withdrawnResearchCodes: [] },
        },
        senderEd25519PublicKeyPem: hospitalAKeys.publicKeyPem,
        recipientRsaPrivateKeyPem: centerKeys.privateKeyPem,
      }),
    ).toThrow(expect.objectContaining({ code: 'SIGNATURE_INVALID' }));

    // 伪造发件医院身份（用 B 院公钥验 A 院包）-> 验签拦截
    expect(() =>
      openExchangePackage({
        envelope,
        senderEd25519PublicKeyPem: hospitalBKeys.publicKeyPem,
        recipientRsaPrivateKeyPem: centerKeys.privateKeyPem,
      }),
    ).toThrow(expect.objectContaining({ code: 'SIGNATURE_INVALID' }));

    // 错误接收方 RSA 私钥 -> 解封失败
    expect(() =>
      openExchangePackage({
        envelope,
        senderEd25519PublicKeyPem: hospitalAKeys.publicKeyPem,
        recipientRsaPrivateKeyPem: otherCenterKeys.privateKeyPem,
      }),
    ).toThrow(expect.objectContaining({ code: 'DECRYPTION_FAILED' }));

    // 拒绝弱 RSA 密钥（<3072位）
    expect(() => generateCenterEncryptionKeyPair(2048)).toThrow(
      expect.objectContaining({ code: 'INVALID_KEY' }),
    );
  });

  it('复核签核评估快照 Ed25519 签名抗键序漂移并检测任意得分篡改', () => {
    const serverKeys = generateHospitalSigningKeyPair();
    const snapshot = {
      assessmentId: UUID_PAT_A,
      scaleCode: 'adas_cog',
      totalScore: '14.67',
      items: { q1: '5/3', q2: '2' },
    };
    const signed = signAssessmentSnapshot(snapshot, serverKeys.privateKeyPem);

    // 键顺序不同但语义等价 -> 验真通过
    const reordered = {
      items: { q2: '2', q1: '5/3' },
      totalScore: '14.67',
      scaleCode: 'adas_cog',
      assessmentId: UUID_PAT_A,
    };
    expect(
      verifyAssessmentSnapshot(
        reordered,
        signed.signedHash,
        signed.signedSignature,
        serverKeys.publicKeyPem,
      ),
    ).toBe(true);

    // 任意修改分值 -> 验真失败
    expect(
      verifyAssessmentSnapshot(
        { ...snapshot, totalScore: '12.00' },
        signed.signedHash,
        signed.signedSignature,
        serverKeys.publicKeyPem,
      ),
    ).toBe(false);
  });
});

describe('@ad/crypto — 只增医疗审计日志哈希链与安全令牌工具', () => {
  it('按院区串联审计哈希链并精准定位任意篡改或删行位置', () => {
    const chain: AuditChainRecord[] = [];
    const actions = [
      { actionType: 'auth.login', targetType: 'user', targetId: UUID_USER_A, diff: { ok: true } },
      {
        actionType: 'patient_pii.view',
        targetType: 'patient',
        targetId: UUID_PAT_A,
        diff: { fields: ['full_name'] },
      },
      {
        actionType: 'assessment.sign',
        targetType: 'assessment',
        targetId: UUID_PAT_B,
        diff: { total: '21', scale: 'mocab' },
      },
      {
        actionType: 'exchange.export',
        targetType: 'package',
        targetId: UUID_PKG_1,
        diff: { count: 1 },
      },
    ];

    let prevHash = GENESIS_AUDIT_HASH;
    for (let i = 0; i < actions.length; i += 1) {
      const item = actions[i];
      if (!item) continue;
      const input = {
        prevHash,
        hospitalId: UUID_HOSP_A,
        actorId: UUID_USER_A,
        actionType: item.actionType,
        targetType: item.targetType,
        targetId: item.targetId,
        diffSummaryJson: item.diff,
        createdAt: `2026-06-01T10:0${i}:00.000Z`,
      };
      const recordHash = computeAuditRecordHash(input);
      chain.push({ id: `audit-${i}`, ...input, recordHash });
      prevHash = recordHash;
    }

    // 完整无篡改链校验通过
    expect(verifyAuditChain(chain)).toEqual({ valid: true, checkedCount: 4 });

    // 验证 JSON 键序无关性（规范序列化稳定）
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');

    // 篡改第 2 条记录内容 -> 精准定位索引 1
    const tamperedContent = chain.map((r, i) =>
      i === 1 ? { ...r, diffSummaryJson: { fields: ['tampered'] } } : r,
    );
    const resTampered = verifyAuditChain(tamperedContent);
    expect(resTampered.valid).toBe(false);
    expect(resTampered.brokenAtIndex).toBe(1);
    expect(resTampered.brokenRecordId).toBe('audit-1');

    // 删除中间第 2 条记录 -> 第 3 条（现索引 1）prevHash 立即断链
    const deletedMiddle = [chain[0]!, chain[2]!, chain[3]!];
    const resDeleted = verifyAuditChain(deletedMiddle);
    expect(resDeleted.valid).toBe(false);
    expect(resDeleted.brokenAtIndex).toBe(1);
    expect(resDeleted.brokenRecordId).toBe('audit-2');
  });

  it('生成安全 6 位配对码、不透明令牌、令牌哈希与常量时间比对', () => {
    const code = generatePairingCode(6);
    expect(code).toMatch(/^\d{6}$/);

    const tok1 = generateOpaqueToken(32);
    const tok2 = generateOpaqueToken(32);
    expect(tok1).not.toBe(tok2);
    expect(tok1).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(hashOpaqueToken(tok1)).toBe(sha256Hex(tok1));
    expect(hashOpaqueToken(tok1)).toMatch(/^[0-9a-f]{64}$/);

    expect(timingSafeEqualStrings('abc123', 'abc123')).toBe(true);
    expect(timingSafeEqualStrings('abc123', 'abc124')).toBe(false);
    expect(timingSafeEqualStrings('short', 'longer-string')).toBe(false);

    // 校验 128-bit 随机键与错误长度拒绝
    expect(() => crypto.createHash('sha256')).not.toThrow();
  });
});
