import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INFORMANT_ALLOWED_SCALES,
  OneTimePairingGuard,
  derivePairCodeLookupKey,
  generateRandomKey256Hex,
  issuePairingToken,
  verifyPairingToken,
} from './index.js';

const UUID_HOSP_A = '01950000-0000-7000-8000-000000000001';
const UUID_HOSP_B = '01950000-0000-7000-8000-000000000002';
const UUID_VISIT_1 = '01950000-0000-7000-8000-000000000201';
const UUID_VISIT_2 = '01950000-0000-7000-8000-000000000202';
const UUID_SESS_FAM = '01950000-0000-7000-8000-000000000301';
const UUID_SESS_PAT = '01950000-0000-7000-8000-000000000302';

describe('@ad/crypto — 家属与双屏一次性配对令牌安全校验', () => {
  it('签发与校验家属一次性 HMAC 令牌，强制隔离角色、院区、访视与量表白名单', () => {
    const secret = generateRandomKey256Hex();
    const issuedAt = new Date('2026-06-01T09:00:00.000Z');

    const famIssued = issuePairingToken({
      sessionId: UUID_SESS_FAM,
      hospitalId: UUID_HOSP_A,
      visitId: UUID_VISIT_1,
      role: 'informant',
      signingSecret: secret,
      ttlSeconds: 1800,
      now: issuedAt,
    });

    expect(famIssued.token.startsWith('adp1.')).toBe(true);
    expect(famIssued.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(famIssued.pairCode).toMatch(/^\d{6}$/);
    expect(famIssued.pairCodeLookupKey).toBe(derivePairCodeLookupKey(famIssued.pairCode, secret));
    expect(famIssued.claims.allowedScaleCodes).toEqual([...DEFAULT_INFORMANT_ALLOWED_SCALES]);

    // 正常校验（有效期内、匹配家属角色与允许量表 FAQ）
    const verified = verifyPairingToken({
      token: famIssued.token,
      signingSecret: secret,
      expectedRole: 'informant',
      expectedHospitalId: UUID_HOSP_A,
      expectedVisitId: UUID_VISIT_1,
      expectedScaleCode: 'faq',
      now: new Date('2026-06-01T09:15:00.000Z'),
    });
    expect(verified.claims.sessionId).toBe(UUID_SESS_FAM);
    expect(verified.tokenHash).toBe(famIssued.tokenHash);

    // 攻击 1：篡改令牌载荷或签名任意 1 位 -> TOKEN_INVALID
    const parts = famIssued.token.split('.');
    const tamperedPayload = `${parts[0]}.${parts[1]}A.${parts[2]}`;
    expect(() =>
      verifyPairingToken({
        token: tamperedPayload,
        signingSecret: secret,
        now: new Date('2026-06-01T09:05:00.000Z'),
      }),
    ).toThrow(expect.objectContaining({ code: 'TOKEN_INVALID' }));

    // 攻击 2：伪造签名密钥 -> TOKEN_INVALID
    expect(() =>
      verifyPairingToken({
        token: famIssued.token,
        signingSecret: generateRandomKey256Hex(),
        now: new Date('2026-06-01T09:05:00.000Z'),
      }),
    ).toThrow(expect.objectContaining({ code: 'TOKEN_INVALID' }));

    // 攻击 3：角色越权防火墙（家属令牌严禁接入患者通道，患者令牌严禁提交家属问卷）
    expect(() =>
      verifyPairingToken({
        token: famIssued.token,
        signingSecret: secret,
        expectedRole: 'patient',
        now: new Date('2026-06-01T09:05:00.000Z'),
      }),
    ).toThrow(expect.objectContaining({ code: 'ROLE_MISMATCH' }));

    const patIssued = issuePairingToken({
      sessionId: UUID_SESS_PAT,
      hospitalId: UUID_HOSP_A,
      visitId: UUID_VISIT_1,
      role: 'patient',
      signingSecret: secret,
      now: issuedAt,
    });
    expect(() =>
      verifyPairingToken({
        token: patIssued.token,
        signingSecret: secret,
        expectedRole: 'informant',
        now: new Date('2026-06-01T09:05:00.000Z'),
      }),
    ).toThrow(expect.objectContaining({ code: 'ROLE_MISMATCH' }));

    // 攻击 4：越权提交医护主评量表（如 mmse/adas_cog 不在家属白名单内）-> SCOPE_MISMATCH
    expect(() =>
      verifyPairingToken({
        token: famIssued.token,
        signingSecret: secret,
        expectedRole: 'informant',
        expectedScaleCode: 'adas_cog',
        now: new Date('2026-06-01T09:05:00.000Z'),
      }),
    ).toThrow(expect.objectContaining({ code: 'SCOPE_MISMATCH' }));

    // 攻击 5：跨院区 / 跨访视重绑 -> SCOPE_MISMATCH
    expect(() =>
      verifyPairingToken({
        token: famIssued.token,
        signingSecret: secret,
        expectedHospitalId: UUID_HOSP_B,
        now: new Date('2026-06-01T09:05:00.000Z'),
      }),
    ).toThrow(expect.objectContaining({ code: 'SCOPE_MISMATCH' }));
    expect(() =>
      verifyPairingToken({
        token: famIssued.token,
        signingSecret: secret,
        expectedVisitId: UUID_VISIT_2,
        now: new Date('2026-06-01T09:05:00.000Z'),
      }),
    ).toThrow(expect.objectContaining({ code: 'SCOPE_MISMATCH' }));

    // 攻击 6：超过 30 分钟有效期 -> TOKEN_EXPIRED
    expect(() =>
      verifyPairingToken({
        token: famIssued.token,
        signingSecret: secret,
        expectedRole: 'informant',
        now: new Date('2026-06-01T09:30:01.000Z'),
      }),
    ).toThrow(expect.objectContaining({ code: 'TOKEN_EXPIRED' }));
  });

  it('OneTimePairingGuard 强制 6 位码兑换即毁、5 次猜错锁定防爆破、交卷后原子焚毁防二次读取', () => {
    const secret = generateRandomKey256Hex();
    const guard = new OneTimePairingGuard(secret, 5);
    const t0 = new Date('2026-06-01T10:00:00.000Z');

    // 1) 正常兑换 + 一次性焚毁
    const issued = guard.issue({
      sessionId: UUID_SESS_FAM,
      hospitalId: UUID_HOSP_A,
      visitId: UUID_VISIT_1,
      role: 'informant',
      allowedScaleCodes: ['faq', 'cdr', 'npi'],
      now: t0,
    });

    const redeemed = guard.redeemPairCode({
      pairCode: issued.pairCode,
      sessionId: UUID_SESS_FAM,
      now: new Date('2026-06-01T10:02:00.000Z'),
    });
    expect(redeemed.token).toBe(issued.token);

    // 同一 6 位配对码二次兑换必须立即失败
    expect(() =>
      guard.redeemPairCode({
        pairCode: issued.pairCode,
        now: new Date('2026-06-01T10:02:05.000Z'),
      }),
    ).toThrow(expect.objectContaining({ code: 'TOKEN_INVALID' }));

    // 家属单向交卷后原子焚毁令牌
    const consumed = guard.verifyAndConsume({
      token: redeemed.token,
      expectedRole: 'informant',
      expectedVisitId: UUID_VISIT_1,
      expectedScaleCode: 'cdr',
      now: new Date('2026-06-01T10:10:00.000Z'),
    });
    expect(consumed.claims.sessionId).toBe(UUID_SESS_FAM);
    expect(guard.isRevoked(redeemed.token)).toBe(true);

    // 交卷后再次提交或尝试回读 -> TOKEN_REVOKED
    expect(() =>
      guard.verify({
        token: redeemed.token,
        expectedRole: 'informant',
        now: new Date('2026-06-01T10:10:01.000Z'),
      }),
    ).toThrow(expect.objectContaining({ code: 'TOKEN_REVOKED' }));

    // 2) 6 位码防暴力枚举：连续 5 次猜错后即锁定，哪怕第 6 次输入正确码也被拦截
    const lockedSession = guard.issue({
      sessionId: UUID_SESS_PAT,
      hospitalId: UUID_HOSP_A,
      visitId: UUID_VISIT_2,
      role: 'informant',
      now: t0,
    });
    const wrongCode = lockedSession.pairCode === '000000' ? '999999' : '000000';

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      expect(() =>
        guard.redeemPairCode({
          pairCode: wrongCode,
          sessionId: UUID_SESS_PAT,
          now: t0,
        }),
      ).toThrow(expect.objectContaining({ code: 'TOKEN_INVALID' }));
    }

    // 第 5 次错误触发锁定
    expect(() =>
      guard.redeemPairCode({
        pairCode: wrongCode,
        sessionId: UUID_SESS_PAT,
        now: t0,
      }),
    ).toThrow(expect.objectContaining({ code: 'PAIR_CODE_LOCKED' }));

    // 锁定后输入正确 6 位码同样被拒绝
    expect(() =>
      guard.redeemPairCode({
        pairCode: lockedSession.pairCode,
        sessionId: UUID_SESS_PAT,
        now: t0,
      }),
    ).toThrow(expect.objectContaining({ code: 'PAIR_CODE_LOCKED' }));
  });
});
