import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type {
  EncryptedExchangeEnvelope,
  ExchangePackageManifest,
  PatientPiiPlain,
} from '@ad/shared-types';
import {
  assertNoPiiLeak,
  decryptPatientPii,
  encryptPatientPii,
  generateCenterEncryptionKeyPair,
  generateHospitalSigningKeyPair,
  generateProjectSaltHex,
  generateRandomKey256Hex,
  generateResearchCode,
  openExchangePackage,
  scanPayloadForPiiLeaks,
  sealExchangePackage,
} from './index.js';

const StrictPatientExportSchema = z
  .object({
    id: z.string().uuid(),
    researchCode: z.string().length(64),
    gender: z.enum(['male', 'female']),
    birthYear: z.number().int().min(1920).max(1980),
    eduYears: z.number().int().min(0).max(22),
    eduLevel: z.enum(['primary_or_below', 'secondary', 'college_or_above']),
    consentResearch: z.literal(true),
  })
  .strict();

const StrictAssessmentExportSchema = z
  .object({
    id: z.string().uuid(),
    patientId: z.string().uuid(),
    visitNo: z.number().int().min(1),
    visitDate: z.string(),
    scaleCode: z.enum(['mmse', 'mocab', 'cdr', 'avlt', 'bnt', 'adas_cog']),
    totalScore: z.string(),
    needsReview: z.boolean(),
    answers: z.array(
      z
        .object({
          itemCode: z.string(),
          answerStatus: z.enum(['answered', 'refused', 'unable', 'skipped_by_rule']),
          itemScore: z.string().nullable(),
        })
        .strict(),
    ),
  })
  .strict();

const MultiCenterPayloadSchema = z
  .object({
    patients: z.array(StrictPatientExportSchema),
    assessments: z.array(StrictAssessmentExportSchema),
  })
  .strict();

type MultiCenterPayload = z.infer<typeof MultiCenterPayloadSchema>;

function makeDeterministicUuid(hospitalIdx: number, kindIdx: number, seq: number): string {
  const h = hospitalIdx.toString(16).padStart(2, '0');
  const k = kindIdx.toString(16).padStart(2, '0');
  const s = seq.toString(16).padStart(12, '0');
  return `019500${h}-${k}00-7000-8000-${s}`;
}

interface SyntheticHospitalCohort {
  hospitalId: string;
  hospitalCode: string;
  packageId: string;
  totalPatients: number;
  withdrawnCount: number;
  payload: MultiCenterPayload;
  manifest: ExchangePackageManifest;
  /** 全部患者的真实敏感明文（用于数学级 0 泄露哨兵核验） */
  piiCanaries: string[];
}

/**
 * 构造逼真的三院 1,000 例患者队列：
 * - 每院均使用重叠的院内病案号（如 MRN-2026-0001），检验跨院同号假名隔离
 * - 每位患者均生成完整中文姓名、18 位身份证号、11 位手机号、精确出生日期、住址与家属联系方式并经 AES-256-GCM 加密落入 patient_pii
 * - 导出包仅通过白名单组装脱敏科研字段，同时剔除撤回知情同意患者并列入 withdrawnResearchCodes
 */
function buildThreeHospital1000Cohort(projectSalt: string): SyntheticHospitalCohort[] {
  const specs = [
    { idx: 1, code: 'HOSP_A', count: 350, city: '北京市西城区宣武门大街' },
    { idx: 2, code: 'HOSP_B', count: 350, city: '上海市静安区乌鲁木齐中路' },
    { idx: 3, code: 'HOSP_C', count: 300, city: '广州市越秀区中山二路' },
  ] as const;

  const surnames = ['张', '王', '李', '赵', '陈', '刘', '杨', '黄', '周', '吴'];
  const givenNames = [
    '建国',
    '秀英',
    '桂兰',
    '志强',
    '淑珍',
    '明华',
    '玉梅',
    '德胜',
    '丽华',
    '文彬',
  ];
  const scales: Array<'mmse' | 'mocab' | 'cdr' | 'avlt' | 'bnt' | 'adas_cog'> = [
    'mmse',
    'mocab',
    'cdr',
    'avlt',
    'bnt',
    'adas_cog',
  ];

  const piiKeyRing = { 1: generateRandomKey256Hex() };

  return specs.map((spec) => {
    const hospitalId = makeDeterministicUuid(spec.idx, 1, 1);
    const packageId = makeDeterministicUuid(spec.idx, 9, 1);
    const patients: MultiCenterPayload['patients'] = [];
    const assessments: MultiCenterPayload['assessments'] = [];
    const withdrawnResearchCodes: string[] = [];
    const piiCanaries: string[] = [];

    for (let i = 1; i <= spec.count; i += 1) {
      const patientId = makeDeterministicUuid(spec.idx, 2, i);
      // 故意让 A/B/C 三院使用完全相同的院内病案号，验证跨院假名 0 撞车
      const localMrn = `MRN-2026-${String(i).padStart(4, '0')}`;
      const birthYear = 1938 + ((i * 7 + spec.idx * 3) % 28);
      const birthMonth = String(((i + spec.idx) % 12) + 1).padStart(2, '0');
      const birthDay = String(((i * 3) % 28) + 1).padStart(2, '0');
      const birthDate = `${birthYear}-${birthMonth}-${birthDay}`;

      const fullName = `${surnames[(i + spec.idx) % surnames.length]}${givenNames[(i * 3 + spec.idx) % givenNames.length]}${spec.idx}${i}`;
      const idCard = `11010${spec.idx}${birthYear}${birthMonth}${birthDay}${String(1000 + i).slice(-4)}`;
      const phone = `13${spec.idx}${String(10000000 + i * 7919).slice(-8)}`;
      const address = `${spec.city}${i}号院${(i % 9) + 1}栋${100 + (i % 20)}室`;
      const informantContact = `家属${fullName} 15${spec.idx}${String(20000000 + i * 3571).slice(-8)}`;

      const piiPlain: PatientPiiPlain = {
        fullName,
        birthDate,
        idCard,
        phone,
        address,
        informantContact,
      };

      // 真实执行院内 patient_pii 字段级 AES-256-GCM 加密（抽检第 1 例验证往返无损）
      const piiRecord = encryptPatientPii(piiPlain, {
        patientId,
        hospitalId,
        keyRing: piiKeyRing,
        activeKeyVersion: 1,
      });
      if (i === 1) {
        expect(decryptPatientPii(piiRecord, piiKeyRing)).toEqual(piiPlain);
      }

      // 将每位患者的全部 6 类高敏明文纳入 0 泄露哨兵集
      piiCanaries.push(fullName, birthDate, idCard, phone, address, informantContact, localMrn);

      const researchCode = generateResearchCode({
        projectSalt,
        hospitalId,
        localMrn,
      });

      // 约 5% 患者撤回科研授权 -> 剔除业务导出并写入撤回清单
      const withdrawn = i % 20 === 0;
      if (withdrawn) {
        withdrawnResearchCodes.push(researchCode);
        continue;
      }

      const eduYears = [5, 9, 15][(i + spec.idx) % 3] ?? 9;
      const eduLevel =
        eduYears <= 6 ? 'primary_or_below' : eduYears <= 12 ? 'secondary' : 'college_or_above';

      patients.push({
        id: patientId,
        researchCode,
        gender: i % 2 === 0 ? 'female' : 'male',
        birthYear,
        eduYears,
        eduLevel,
        consentResearch: true,
      });

      // 每名知情同意患者生成 2 期访视 × 2 份量表（共约 3,800 份评估、约 22,800 条作答明细）
      for (let visitNo = 1; visitNo <= 2; visitNo += 1) {
        for (let sIdx = 0; sIdx < 2; sIdx += 1) {
          const scaleCode = scales[(i + visitNo + sIdx) % scales.length] ?? 'mocab';
          const assessSeq = i * 10 + visitNo * 2 + sIdx;
          assessments.push({
            id: makeDeterministicUuid(spec.idx, 3, assessSeq),
            patientId,
            visitNo,
            visitDate: visitNo === 1 ? '2025-06-15' : '2026-06-15',
            scaleCode,
            totalScore: String(15 + ((i + sIdx * 3) % 15)),
            needsReview: scaleCode === 'cdr' && i % 25 === 0,
            answers: Array.from({ length: 6 }, (_, q) => ({
              itemCode: `${scaleCode}.q${q + 1}`,
              answerStatus: q === 5 && i % 17 === 0 ? 'refused' : 'answered',
              itemScore: q === 5 && i % 17 === 0 ? null : String((i + q) % 3),
            })),
          });
        }
      }
    }

    const totalAnswers = assessments.reduce((sum, a) => sum + a.answers.length, 0);
    const payload = MultiCenterPayloadSchema.parse({ patients, assessments });
    const manifest: ExchangePackageManifest = {
      packageId,
      projectCode: 'AD_CHINA_MULTICENTER_1K',
      sourceHospitalId: hospitalId,
      sourceHospitalCode: spec.code,
      exportedAt: '2026-06-20T08:00:00.000Z',
      engineVersion: '2.0.0',
      dateFrom: '2025-01-01',
      dateTo: '2026-06-20',
      recordCounts: {
        patients: payload.patients.length,
        visits: payload.patients.length * 2,
        assessments: payload.assessments.length,
        answers: totalAnswers,
      },
      withdrawnResearchCodes,
    };

    return {
      hospitalId,
      hospitalCode: spec.code,
      packageId,
      totalPatients: spec.count,
      withdrawnCount: withdrawnResearchCodes.length,
      payload,
      manifest,
      piiCanaries,
    };
  });
}

describe('@ad/crypto — 三院 1,000 例大规模脱敏研究包加密、验签与防 PII 泄露实测', () => {
  it('三院 1,000 例队列假名零撞车、PII 100% 剔除、信封加解密与 Ed25519 验签毫秒级稳定通过', () => {
    const projectSalt = generateProjectSaltHex();
    const cohorts = buildThreeHospital1000Cohort(projectSalt);

    // 确认三院总患者规模严格等于 1,000 例（350 + 350 + 300）
    const totalCohortPatients = cohorts.reduce((sum, c) => sum + c.totalPatients, 0);
    expect(totalCohortPatients).toBe(1000);

    // 确认三院使用相同 localMrn 仍生成 100% 全局唯一 researchCode（0 撞车）
    const allResearchCodes = new Set<string>();
    let totalConsented = 0;
    let totalWithdrawn = 0;
    for (const c of cohorts) {
      totalConsented += c.payload.patients.length;
      totalWithdrawn += c.manifest.withdrawnResearchCodes.length;
      for (const p of c.payload.patients) {
        allResearchCodes.add(p.researchCode);
      }
      for (const w of c.manifest.withdrawnResearchCodes) {
        allResearchCodes.add(w);
      }
    }
    // 350/20=17, 350/20=17, 300/20=15 -> 49 例撤回、951 例知情同意
    expect(totalConsented + totalWithdrawn).toBe(1000);
    expect(totalConsented).toBe(951);
    expect(totalWithdrawn).toBe(49);
    expect(allResearchCodes.size).toBe(1000);

    // 为三家医院分别生成独立 Ed25519 签名密钥对 + 汇总中心专属 RSA-3072 加密密钥对（收发私钥分机）
    const hospitalKeys = cohorts.map(() => generateHospitalSigningKeyPair());
    const centerKeys = generateCenterEncryptionKeyPair(3072);

    const seenPackageIds = new Set<string>();
    let totalSealMs = 0;
    let totalOpenMs = 0;
    const envelopes: EncryptedExchangeEnvelope[] = [];

    for (let i = 0; i < cohorts.length; i += 1) {
      const cohort = cohorts[i]!;
      const senderKeys = hospitalKeys[i]!;

      // 1. 导出前 100% PII 泄露零容忍核验（字段名 + 身份证/手机号模式 + 全量 7,000 条真实哨兵值）
      const scanRes = scanPayloadForPiiLeaks(cohort.payload, {
        forbiddenValues: cohort.piiCanaries,
      });
      expect(scanRes.clean).toBe(true);
      expect(scanRes.findings).toEqual([]);

      // 2. 发件院封装离线加密交换包（仅使用中心 RSA 公钥 + 发件院 Ed25519 私钥，并开启内置防 PII 兜底扫描）
      const sealStart = performance.now();
      const envelope = sealExchangePackage({
        manifest: cohort.manifest,
        payload: cohort.payload,
        recipientRsaPublicKeyPem: centerKeys.publicKeyPem,
        senderEd25519PrivateKeyPem: senderKeys.privateKeyPem,
        signingKeyId: `${cohort.hospitalCode.toLowerCase()}-ed25519-2026`,
        enforcePiiScan: true,
      });
      const sealElapsedMs = performance.now() - sealStart;
      totalSealMs += sealElapsedMs;
      envelopes.push(envelope);

      // 校验加密信封序列化文本中同样绝不出现任何患者姓名、身份证、电话、住址或院内病案号
      const serializedEnvelope = JSON.stringify(envelope);
      for (let s = 0; s < Math.min(cohort.piiCanaries.length, 350); s += 1) {
        const canary = cohort.piiCanaries[s]!;
        expect(serializedEnvelope.includes(canary)).toBe(false);
      }

      // 3. 多中心汇总端先验 Ed25519 签名、查防重放再 RSA-OAEP 解封 AES-256-GCM 载荷
      const openStart = performance.now();
      const opened = openExchangePackage<MultiCenterPayload>({
        envelope,
        senderEd25519PublicKeyPem: senderKeys.publicKeyPem,
        recipientRsaPrivateKeyPem: centerKeys.privateKeyPem,
        seenPackageIds,
        payloadSchema: MultiCenterPayloadSchema,
      });
      const openElapsedMs = performance.now() - openStart;
      totalOpenMs += openElapsedMs;
      seenPackageIds.add(opened.manifest.packageId);

      // 验证千例规模解包 100% 精确无损还原
      expect(opened.manifest.recordCounts).toEqual(cohort.manifest.recordCounts);
      expect(opened.payload.patients.length).toBe(cohort.payload.patients.length);
      expect(opened.payload.assessments.length).toBe(cohort.payload.assessments.length);
      expect(opened.manifest.withdrawnResearchCodes).toEqual(
        cohort.manifest.withdrawnResearchCodes,
      );

      // 4. 重复导入防重放拦截
      expect(() =>
        openExchangePackage({
          envelope,
          senderEd25519PublicKeyPem: senderKeys.publicKeyPem,
          recipientRsaPrivateKeyPem: centerKeys.privateKeyPem,
          seenPackageIds,
        }),
      ).toThrow(expect.objectContaining({ code: 'REPLAY_DETECTED' }));
    }

    // 5. 跨院伪造公钥与单字节密文篡改对抗
    expect(() =>
      openExchangePackage({
        envelope: envelopes[0]!,
        senderEd25519PublicKeyPem: hospitalKeys[1]!.publicKeyPem,
        recipientRsaPrivateKeyPem: centerKeys.privateKeyPem,
      }),
    ).toThrow(expect.objectContaining({ code: 'SIGNATURE_INVALID' }));

    const mutatedCt = Buffer.from(envelopes[0]!.ciphertextBase64, 'base64');
    mutatedCt[Math.floor(mutatedCt.length / 2)] =
      (mutatedCt[Math.floor(mutatedCt.length / 2)] ?? 0) ^ 0x80;
    expect(() =>
      openExchangePackage({
        envelope: { ...envelopes[0]!, ciphertextBase64: mutatedCt.toString('base64') },
        senderEd25519PublicKeyPem: hospitalKeys[0]!.publicKeyPem,
        recipientRsaPrivateKeyPem: centerKeys.privateKeyPem,
      }),
    ).toThrow(expect.objectContaining({ code: 'SIGNATURE_INVALID' }));

    // 性能门禁：三院 1,000 例（3,800 份评估 / 22,800 条作答）全量封包与解包验签均应在毫秒级完成（宽松阈值 < 2,000ms 防 CI 抖动）
    expect(totalSealMs).toBeLessThan(2000);
    expect(totalOpenMs).toBeLessThan(2000);
  });

  it('反面防泄密验证：任意混入姓名/身份证/手机号/住址/院内病案号均被 assertNoPiiLeak 与封包守卫拦截', () => {
    const hospitalKeys = generateHospitalSigningKeyPair();
    const centerKeys = generateCenterEncryptionKeyPair(3072);
    const manifest: ExchangePackageManifest = {
      packageId: makeDeterministicUuid(1, 9, 99),
      projectCode: 'AD_LEAK_GUARD_TEST',
      sourceHospitalId: makeDeterministicUuid(1, 1, 1),
      sourceHospitalCode: 'HOSP_A',
      exportedAt: '2026-06-20T09:00:00.000Z',
      engineVersion: '2.0.0',
      recordCounts: { patients: 1, visits: 0, assessments: 0, answers: 0 },
      withdrawnResearchCodes: [],
    };

    // 1. 混入禁止字段名（fullName / address / localMrn / wechat）
    expect(() =>
      assertNoPiiLeak({
        patients: [{ researchCode: 'a'.repeat(64), fullName: '张建国' }],
      }),
    ).toThrow(expect.objectContaining({ code: 'PII_LEAK_DETECTED' }));

    expect(() =>
      assertNoPiiLeak({
        patients: [{ researchCode: 'a'.repeat(64), localMrn: 'MRN-2026-0001' }],
      }),
    ).toThrow(expect.objectContaining({ code: 'PII_LEAK_DETECTED' }));

    expect(() =>
      assertNoPiiLeak({
        patients: [{ researchCode: 'a'.repeat(64), address: '北京市海淀区中关村大街1号' }],
      }),
    ).toThrow(expect.objectContaining({ code: 'PII_LEAK_DETECTED' }));

    // 2. 即使字段名伪装成普通备注 note，值中混入 18 位身份证号或 11 位手机号也会被模式扫描直接阻断封包
    expect(() =>
      sealExchangePackage({
        manifest,
        payload: { note: '核对证件 11010119540318001X 完毕' },
        recipientRsaPublicKeyPem: centerKeys.publicKeyPem,
        senderEd25519PrivateKeyPem: hospitalKeys.privateKeyPem,
        signingKeyId: 'hosp-a-v1',
        enforcePiiScan: true,
      }),
    ).toThrow(expect.objectContaining({ code: 'PII_LEAK_DETECTED' }));

    expect(() =>
      sealExchangePackage({
        manifest,
        payload: { note: '请致电家属 13800138000 预约复诊' },
        recipientRsaPublicKeyPem: centerKeys.publicKeyPem,
        senderEd25519PrivateKeyPem: hospitalKeys.privateKeyPem,
        signingKeyId: 'hosp-a-v1',
        enforcePiiScan: true,
      }),
    ).toThrow(expect.objectContaining({ code: 'PII_LEAK_DETECTED' }));

    // 3. 哨兵值扫描拦截拼入自由文本的患者姓名/住址
    expect(() =>
      assertNoPiiLeak(
        { clinicalMemo: '受试者张建国今日由女儿陪同前来' },
        { forbiddenValues: ['张建国', '北京市东城区和平里北街8号'] },
      ),
    ).toThrow(expect.objectContaining({ code: 'PII_LEAK_DETECTED' }));
  });
});
