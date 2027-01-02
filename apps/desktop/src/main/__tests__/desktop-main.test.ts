/* eslint-disable security/detect-non-literal-fs-filename */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { evaluateScaleByCode } from '@ad/scale-engine';
import { v7 as uuidv7 } from 'uuid';
import { LocalKeySlotManager } from '../security/key-slot.js';
import { LocalEncryptedDatabase } from '../db/local-db.js';
import { EncryptedMediaStore } from '../media/encrypted-media.js';
import { AsrSidecarManager } from '../asr/sidecar-manager.js';
import {
  OfflineLanDualScreenGateway,
  sanitizePatientStepPayload,
} from '../dual-screen/lan-gateway.js';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Electron Main 本地安全密钥槽、SQLCipher 4 加密库与 12 表事务闭环', () => {
  it('双层密钥槽支持个人口令解库、多医护共享机独立密钥槽、错口令拦截与锁屏内存清零', async () => {
    const dir = createTempDir('zhiheng-slots-');
    const mockDpapi = {
      seal: (buf: Buffer) => Buffer.concat([Buffer.from('DPAPI:'), buf]),
      unseal: (buf: Buffer) => {
        if (!buf.subarray(0, 6).equals(Buffer.from('DPAPI:'))) {
          throw new Error('bad dpapi');
        }
        return buf.subarray(6);
      },
    };

    const manager = new LocalKeySlotManager(dir, mockDpapi);
    const hospitalId = uuidv7();
    const user1 = uuidv7();
    const user2 = uuidv7();

    const slot1 = await manager.provisionUserSlot({
      userId: user1,
      hospitalId,
      username: 'dr.wang',
      password: 'ClinicPass#2026A',
      offlineWindowDays: 7,
    });
    expect(slot1.slot.dpapiBound).toBe(true);
    expect(manager.isUnlocked()).toBe(true);

    // 同一台公用诊室机为第二位医师复包同一个 DB_DEK
    const slot2 = await manager.provisionUserSlot({
      userId: user2,
      hospitalId,
      username: 'dr.chen',
      password: 'ClinicPass#2026B',
      offlineWindowDays: 7,
    });
    expect(slot2.dekHex).toBe(slot1.dekHex);

    // 锁屏立即清零内存 DEK
    manager.lockAndZeroMemory();
    expect(manager.isUnlocked()).toBe(false);
    expect(() => manager.getActiveDek()).toThrow();

    // 错口令严禁解锁
    await expect(manager.unlockWithPassword('dr.wang', 'WrongPass#9999')).rejects.toThrow();

    // 正确口令成功还原一致 DEK
    const unlocked = await manager.unlockWithPassword('dr.chen', 'ClinicPass#2026B');
    expect(unlocked.dekHex).toBe(slot1.dekHex);
    expect(manager.isUnlocked()).toBe(true);
    manager.lockAndZeroMemory();
  });

  it('SQLCipher 4 磁盘零明文、支持建档/3套餐访视/10态保存/共享引擎算分与审计哈希链', async () => {
    const dir = createTempDir('zhiheng-db-');
    const slots = new LocalKeySlotManager(path.join(dir, 'slots'));
    const hospitalId = uuidv7();
    const userId = uuidv7();
    const { dekHex } = await slots.provisionUserSlot({
      userId,
      hospitalId,
      username: 'dr.li',
      password: 'ClinicPass#2026C',
      offlineWindowDays: 7,
    });

    const dbPath = path.join(dir, 'local.sqlcipher.db');
    const localDb = new LocalEncryptedDatabase(dbPath);
    localDb.open(dekHex);

    try {
      const now = new Date().toISOString();
      localDb.ensureHospitalAndUser({
        hospital: { id: hospitalId, code: 'HOSP-001', name: '第一医院记忆门诊' },
        user: {
          id: userId,
          hospitalId,
          username: 'dr.li',
          displayName: '李医生',
          roleCode: 'reviewer',
          failedAttempts: 0,
          lockedUntil: null,
          status: 'active',
          createdAt: now,
          updatedAt: now,
        },
      });

      const ctx = {
        hospitalId,
        actorId: userId,
        deviceId: 'win11-test-pc',
        dek: slots.getActiveDek(),
      };

      const patient = localDb.createPatient(ctx, {
        localMrn: 'MRN-2026-0001',
        gender: 'male',
        eduYears: 9,
        defaultInformantRelation: '配偶',
        consentResearch: true,
        pii: {
          fullName: '张建国敏感测试名',
          birthDate: '1954-05-12',
          phone: '13800138000',
        },
      });
      expect(patient.eduLevel).toBe('middle_or_high');
      expect(patient.birthYear).toBe(1954);

      // 正确解密 PII 并写入审计日志
      const pii = localDb.getPatientPii(ctx, patient.id);
      expect(pii.fullName).toBe('张建国敏感测试名');
      expect(pii.birthDate).toBe('1954-05-12');

      // 创建门诊初筛包（6 表）
      const { visit, assessments } = localDb.createVisit(ctx, patient.id, {
        visitDate: '2026-04-18',
        bundleCode: 'screening_basic',
      });
      expect(visit.ageAtVisit).toBe(72);
      expect(assessments).toHaveLength(6);

      const gdsAssessment = assessments.find((a) => a.scaleCode === 'gds15');
      expect(gdsAssessment).toBeDefined();

      // 完整 15 题 GDS-15：验证反向题 Q1/Q5/Q7/Q11/Q13（答 0 得 1 分）与正向题得分
      const fullGdsAnswers = Array.from({ length: 15 }, (_, idx) => {
        const qNum = idx + 1;
        const isReverse = [1, 5, 7, 11, 13].includes(qNum);
        return {
          itemCode: `q${qNum}`,
          answerStatus: 'answered' as const,
          // Q1 反向答 0 得 1 分，Q2 正向答 1 得 1 分，其余均不得分
          rawValue: qNum === 1 ? '0' : qNum === 2 ? '1' : isReverse ? '1' : '0',
        };
      });
      const visitCtx = {
        visitDate: visit.visitDate,
        ageAtVisit: visit.ageAtVisit,
        gender: patient.gender,
        eduYears: patient.eduYears,
        eduLevel: patient.eduLevel,
      };
      const evalFull = evaluateScaleByCode('gds15', fullGdsAnswers, visitCtx);
      expect(evalFull.totalScore).toBe('2');

      const saved = localDb.saveAnswers(
        ctx,
        {
          assessmentId: gdsAssessment!.id,
          patch: {
            answers: fullGdsAnswers,
            lastItemCode: 'q15',
            pausedAt: now,
            elapsedMs: 42000,
          },
        },
        evalFull,
      );
      expect(saved.version).toBe(2);

      // 单独验证缺失态（refused）绝不被折算为 0 分
      const faqAssessment = assessments.find((a) => a.scaleCode === 'faq')!;
      localDb.saveAnswers(ctx, {
        assessmentId: faqAssessment.id,
        patch: {
          answers: [{ itemCode: 'q1', answerStatus: 'refused', rawValue: null }],
          lastItemCode: 'q1',
        },
      });
      const loadedFaq = localDb.getAssessment(hospitalId, faqAssessment.id);
      expect(loadedFaq.answers['q1']?.answerStatus).toBe('refused');
      expect(loadedFaq.answers['q1']?.rawValue).toBeNull();

      const loaded = localDb.getAssessment(hospitalId, gdsAssessment!.id);
      expect(loaded.assessment.lastItemCode).toBe('q15');
      expect(loaded.assessment.pausedAt).toBe(now);
      expect(loaded.score?.totalScore).toBe('2');

      // Outbox 队列已有待同步变更
      const pending = localDb.getPendingOutbox(hospitalId, 100);
      expect(pending.length).toBeGreaterThanOrEqual(4);

      // 审计哈希链完整无篡改
      expect(localDb.verifyAuditHashChain(hospitalId)).toBe(true);
    } finally {
      localDb.close();
      slots.lockAndZeroMemory();
    }

    // 验证磁盘原始字节绝对不含明文患者姓名与手机号
    const rawDisk = fs.readFileSync(dbPath);
    expect(rawDisk.includes(Buffer.from('张建国敏感测试名', 'utf8'))).toBe(false);
    expect(rawDisk.includes(Buffer.from('13800138000', 'utf8'))).toBe(false);

    // 错密钥打开 SQLCipher 必须抛异常
    const wrongDb = new LocalEncryptedDatabase(dbPath);
    expect(() => wrongDb.open('f'.repeat(64))).toThrow();
  });
});

describe('本地加密媒体存储、离线 ASR 子进程与断网局域网双屏网关', () => {
  it('AES-256-GCM 加密媒体读写校验完整性并拦截目录穿越攻击', () => {
    const dir = createTempDir('zhiheng-media-');
    const store = new EncryptedMediaStore(dir);
    const dek = Buffer.alloc(32, 0x3b);
    const payloadStr = JSON.stringify({
      strokes: [{ strokeId: 's1', points: [{ x: 1, y: 2, t: 10, pressure: 0.5 }] }],
    });
    const assessmentId = uuidv7();

    const stored = store.saveEncrypted({
      assessmentId,
      itemCode: 'trail',
      mediaType: 'stroke_json',
      base64Content: Buffer.from(payloadStr, 'utf8').toString('base64'),
      dek,
    });

    // 磁盘密文不含明文 JSON
    const rawEncrypted = fs.readFileSync(path.join(dir, stored.storageKey));
    expect(rawEncrypted.includes(Buffer.from('strokeId', 'utf8'))).toBe(false);

    const readBack = store.readDecrypted(
      {
        id: stored.id,
        hospitalId: uuidv7(),
        assessmentId,
        itemCode: 'trail',
        mediaType: 'stroke_json',
        storageKey: stored.storageKey,
        fileSize: stored.fileSize,
        sha256: stored.sha256,
        uploadStatus: 'local_encrypted',
        createdAt: new Date().toISOString(),
      },
      dek,
    );
    expect(Buffer.from(readBack.base64Content, 'base64').toString('utf8')).toBe(payloadStr);

    // 拦截路径穿越
    expect(() =>
      store.readDecrypted(
        {
          id: stored.id,
          hospitalId: uuidv7(),
          assessmentId,
          itemCode: 'trail',
          mediaType: 'stroke_json',
          storageKey: '../secret.txt',
          fileSize: 10,
          sha256: stored.sha256,
          uploadStatus: 'local_encrypted',
          createdAt: new Date().toISOString(),
        },
        dek,
      ),
    ).toThrow();
  });

  it('离线 ASR 子进程未安装模型包时优雅降级，并支持样例验真且强制 requiresClinicianConfirm=true', async () => {
    const dir = createTempDir('zhiheng-empty-asr-');
    const asr = new AsrSidecarManager(dir);
    const status = asr.getStatus();
    expect(status.available).toBe(false);
    expect(status.fallbackMessage).toContain('鼠标或小键盘');
    expect(status.fallbackMessage).toContain('scripts/download-asr-model.ps1');

    const startRes = await asr.startRecording(uuidv7(), 'vft_animals');
    expect(startRes.started).toBe(false);
    const result = await asr.stopAndTranscribe();
    expect(result.requiresClinicianConfirm).toBe(true);

    const wavFallback = await asr.transcribeWavBase64(
      Buffer.from('RIFF0000WAVE').toString('base64'),
      1200,
    );
    expect(wavFallback.requiresClinicianConfirm).toBe(true);

    const sample = asr.runOfflineSamplePreview('avlt');
    expect(sample.requiresClinicianConfirm).toBe(true);
    expect(sample.text.length).toBeGreaterThan(4);
    expect(sample.lowConfidenceTokens.length).toBeGreaterThan(0);
    asr.stopSidecar();
  });

  it('局域网兜底网关提供零 innerHTML /informant 页面、二维码，并将家属作答单向落库供 CDR 对照', async () => {
    const dir = createTempDir('zhiheng-informant-db-');
    const slots = new LocalKeySlotManager(path.join(dir, 'slots'));
    const hospitalId = uuidv7();
    const userId = uuidv7();
    const { dekHex } = await slots.provisionUserSlot({
      userId,
      hospitalId,
      username: 'dr.zhou',
      password: 'ClinicPass#2026D',
      offlineWindowDays: 7,
    });
    const localDb = new LocalEncryptedDatabase(path.join(dir, 'local.sqlcipher.db'));
    localDb.open(dekHex);

    const now = new Date().toISOString();
    localDb.ensureHospitalAndUser({
      hospital: { id: hospitalId, code: 'HOSP-001', name: '第一医院记忆门诊' },
      user: {
        id: userId,
        hospitalId,
        username: 'dr.zhou',
        displayName: '周医生',
        roleCode: 'reviewer',
        failedAttempts: 0,
        lockedUntil: null,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
    });
    const ctx = {
      hospitalId,
      actorId: userId,
      deviceId: 'win11-informant-test',
      dek: slots.getActiveDek(),
    };
    const patient = localDb.createPatient(ctx, {
      localMrn: 'MRN-INF-001',
      gender: 'female',
      eduYears: 12,
      defaultInformantRelation: '女儿',
      consentResearch: false,
      pii: { fullName: '李秀兰', birthDate: '1952-09-01' },
    });
    const { visit, assessments: visitAssessments } = localDb.createVisit(ctx, patient.id, {
      visitDate: '2026-04-18',
      bundleCode: 'memory_clinic_std',
    });

    // 医护端手填 CDR 患者题绝不误触发「家属已提交」状态
    const cdrAssess = visitAssessments.find((a) => a.scaleCode === 'cdr');
    if (cdrAssess) {
      localDb.saveAnswers(ctx, {
        assessmentId: cdrAssess.id,
        patch: {
          answers: [{ itemCode: 'pm_1', answerStatus: 'answered', rawValue: '老人自述记忆尚可' }],
        },
      });
    }
    const beforeInformant = localDb.getVisitInformantAnswers(hospitalId, visit.id);
    expect(beforeInformant.submittedAt).toBeNull();
    expect(Object.keys(beforeInformant.byScale)).toHaveLength(0);

    const receivedInformant: Array<{ visitId: string; scaleCode: string }> = [];
    const gateway = new OfflineLanDualScreenGateway(
      () => {},
      (info) => {
        receivedInformant.push({ visitId: info.visitId, scaleCode: info.scaleCode });
        localDb.saveInformantAnswersForVisit(ctx, {
          visitId: info.visitId,
          scaleCode: info.scaleCode,
          answers: info.answers,
        });
      },
    );
    const { url, informantUrl, pairCode, qrDataUrl } = await gateway.start(visit.id);

    try {
      expect(pairCode).toMatch(/^\d{6}$/);
      expect(informantUrl).toContain('/informant?code=');
      expect(qrDataUrl.startsWith('data:image/png;base64,')).toBe(true);

      // 校验内置家属独立页面（无 innerHTML，含明确隔离提示）
      const pageRes = await fetch(informantUrl);
      expect(pageRes.ok).toBe(true);
      const html = await pageRes.text();
      expect(html).toContain('您填写的内容只会发给医生参考，不会出现在老人的屏幕上');
      expect(html).not.toContain('innerHTML');
      expect(html).not.toContain('痴呆');

      // 净化函数仅保留患者安全字段
      const sanitized = sanitizePatientStepPayload({
        assessmentId: uuidv7(),
        scaleCode: 'scd_q9',
        itemCode: 'q1',
        promptText: '您觉得记忆力有减退吗？',
        inputType: 'single_choice',
        options: [{ value: '1', label: '是' }],
        allowCanvasUndo: false,
        paused: false,
      });
      expect(sanitized.allowCanvasUndo).toBe(false);

      // 使用正确配对码申请家属一次性令牌
      const pairRes = await fetch(`${url}/lan/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pairCode, role: 'informant' }),
      });
      expect(pairRes.ok).toBe(true);
      const paired = (await pairRes.json()) as { token: string; role: string };
      expect(paired.role).toBe('informant');

      // 首次提交 CDR 知情者近期事件成功并落库
      const firstSubmit = await fetch(`${url}/lan/informant-submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionToken: paired.token,
          scaleCode: 'cdr',
          answers: [
            { itemCode: 'im_9_week', answerStatus: 'answered', rawValue: '上周三陪孙子去公园散步' },
          ],
        }),
      });
      expect(firstSubmit.ok).toBe(true);
      expect(receivedInformant).toHaveLength(1);

      // 医护端按 visitId 回读家属提交记录（供 CDR 左栏只读对照）
      const loadedInformant = localDb.getVisitInformantAnswers(hospitalId, visit.id);
      expect(loadedInformant.submittedAt).toBeTruthy();
      expect(loadedInformant.byScale['cdr']?.['im_9_week']).toBe('上周三陪孙子去公园散步');

      // 再次复用同一令牌立即被 403 拒绝（提交即作废）
      const replaySubmit = await fetch(`${url}/lan/informant-submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionToken: paired.token,
          scaleCode: 'faq',
          answers: [{ itemCode: 'q1', answerStatus: 'answered', rawValue: 1 }],
        }),
      });
      expect(replaySubmit.status).toBe(403);
    } finally {
      await gateway.stop();
      localDb.close();
      slots.lockAndZeroMemory();
    }
  });
});
