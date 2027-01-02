import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { generateUuidV7, nowIso } from '@ad/db';
import { generateOpaqueToken, generatePairingCode } from '@ad/crypto';
import { getScaleDefinition } from '@ad/scale-engine';
import {
  AnswerInputSchema,
  DualScreenStepPayloadSchema,
  type AnswerInput,
  type CreateDualScreenSessionRequest,
  type CreateDualScreenSessionResponse,
  type DualScreenStepPayload,
  type PairDualScreenRequest,
} from '@ad/shared-types';
import { CACHE_ADAPTER } from '../../common/constants.js';
import { DomainException } from '../../common/errors.js';
import type { AuthenticatedUser } from '../../common/types.js';
import type { CacheAdapter } from '../../infrastructure/cache/cache.interface.js';
import {
  RealtimeService,
  type DualScreenTokenRecord,
} from '../../infrastructure/realtime/realtime.service.js';
import { AssessmentsService } from '../assessments/assessments.service.js';

const DUAL_SCREEN_TTL_SECONDS = 30 * 60; // 30 minutes
const DEFAULT_INFORMANT_SCALES = ['faq', 'npi', 'cdr', 'scd_q9', 'structured_interview', 'ecog'];

const INFORMANT_DISPLAY_TITLES: Record<string, string> = {
  faq: '日常活动能力观察',
  npi: '近期情绪与行为观察',
  cdr: '家属记忆与生活访谈',
  scd_q9: '家属对记忆变化的感受',
  structured_interview: '家属补充情况说明',
  ecog: '日常记忆与思维变化',
};

export const InformantFlexibleSubmitSchema = z.union([
  z.object({
    sessionToken: z.string().min(1),
    scaleCode: z.string().min(1),
    answers: z.array(AnswerInputSchema).min(1),
  }),
  z.object({
    sessionToken: z.string().min(1),
    submissions: z
      .array(
        z.object({
          scaleCode: z.string().min(1),
          answers: z.array(AnswerInputSchema).min(1),
        }),
      )
      .min(1),
  }),
]);
export type InformantFlexibleSubmitRequest = z.infer<typeof InformantFlexibleSubmitSchema>;

export interface SessionStatusSnapshot {
  sessionId: string;
  hospitalId: string;
  visitId: string;
  role: DualScreenTokenRecord['role'];
  status: 'waiting' | 'paired' | 'submitted';
  submittedScales: string[];
  submittedAt: string | null;
  expiresAt: string;
}

export interface InformantFormScaleItem {
  code: string;
  label: string;
  inputType: string;
  options?: Array<{ value: string | number | boolean; label: string }>;
}

export interface InformantFormScale {
  scaleCode: string;
  displayTitle: string;
  items: InformantFormScaleItem[];
}

@Injectable()
export class DualScreenService {
  constructor(
    @Inject(CACHE_ADAPTER) private readonly cache: CacheAdapter,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
    @Inject(AssessmentsService) private readonly assessmentsService: AssessmentsService,
  ) {}

  async createSession(
    user: AuthenticatedUser,
    dto: CreateDualScreenSessionRequest,
  ): Promise<CreateDualScreenSessionResponse> {
    const sessionId = generateUuidV7();
    const pairCode = generatePairingCode(6);
    const expiresAt = new Date(Date.now() + DUAL_SCREEN_TTL_SECONDS * 1000).toISOString();

    const allowedScaleCodes =
      dto.allowedScaleCodes ?? (dto.role === 'informant' ? DEFAULT_INFORMANT_SCALES : undefined);

    const record: DualScreenTokenRecord = {
      sessionId,
      hospitalId: user.hospitalId,
      visitId: dto.visitId,
      assessmentId: dto.assessmentId,
      role: dto.role,
      allowedScaleCodes,
      expiresAt,
    };

    const statusSnapshot: SessionStatusSnapshot = {
      sessionId,
      hospitalId: user.hospitalId,
      visitId: dto.visitId,
      role: dto.role,
      status: 'waiting',
      submittedScales: [],
      submittedAt: null,
      expiresAt,
    };

    const serialized = JSON.stringify(record);
    await this.cache.set(`dual_screen:session:${sessionId}`, serialized, DUAL_SCREEN_TTL_SECONDS);
    await this.cache.set(`dual_screen:pair:${pairCode}`, serialized, DUAL_SCREEN_TTL_SECONDS);
    await this.cache.set(
      `dual_screen:status:${sessionId}`,
      JSON.stringify(statusSnapshot),
      DUAL_SCREEN_TTL_SECONDS,
    );

    const qrPath =
      dto.role === 'informant'
        ? `/informant?session=${sessionId}&code=${pairCode}`
        : `/dual-screen/patient?session=${sessionId}&code=${pairCode}`;

    return {
      sessionId,
      pairCode,
      qrPath,
      role: dto.role,
      expiresAt,
    };
  }

  async getSessionStatus(
    user: AuthenticatedUser,
    sessionId: string,
  ): Promise<SessionStatusSnapshot> {
    const raw = await this.cache.get(`dual_screen:status:${sessionId}`);
    if (!raw) {
      throw new DomainException('NOT_FOUND', '配对会话不存在或已过期', HttpStatus.NOT_FOUND);
    }
    const status = JSON.parse(raw) as SessionStatusSnapshot;
    if (status.hospitalId !== user.hospitalId) {
      throw new DomainException('FORBIDDEN', '无权查看他院配对会话', HttpStatus.FORBIDDEN);
    }
    return status;
  }

  async pairSession(dto: PairDualScreenRequest): Promise<{
    sessionToken: string;
    sessionId: string;
    visitId: string;
    role: DualScreenTokenRecord['role'];
    allowedScaleCodes?: string[];
    expiresAt: string;
    wsPath: string;
  }> {
    const rateKey = `dual_screen:pair_fail:${dto.deviceLabel ?? 'anon'}`;
    const locked = await this.cache.get(`${rateKey}:locked`);
    if (locked) {
      throw new DomainException(
        'RATE_LIMITED',
        '配对码尝试错误次数过多，请稍后再试或向医生重新获取',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const raw = await this.cache.get(`dual_screen:pair:${dto.pairCode}`);
    if (!raw) {
      const fails = await this.cache.incr(rateKey, 300);
      if (fails >= 5) {
        await this.cache.set(`${rateKey}:locked`, '1', 300);
      }
      throw new DomainException(
        'UNAUTHORIZED',
        '6 位配对码无效、已使用或已过期',
        HttpStatus.UNAUTHORIZED,
      );
    }
    await this.cache.del(rateKey);

    // 一次性配对码换取令牌后立即焚毁
    await this.cache.del(`dual_screen:pair:${dto.pairCode}`);

    const record = JSON.parse(raw) as DualScreenTokenRecord;
    const sessionToken = generateOpaqueToken(32);
    await this.cache.set(`dual_screen:token:${sessionToken}`, raw, DUAL_SCREEN_TTL_SECONDS);

    const rawStatus = await this.cache.get(`dual_screen:status:${record.sessionId}`);
    if (rawStatus) {
      const status = JSON.parse(rawStatus) as SessionStatusSnapshot;
      status.status = 'paired';
      await this.cache.set(
        `dual_screen:status:${record.sessionId}`,
        JSON.stringify(status),
        DUAL_SCREEN_TTL_SECONDS,
      );
    }

    this.realtime.emitDualScreenClinicianEvent(record.sessionId, {
      type: 'dualScreen.paired',
      sessionId: record.sessionId,
      visitId: record.visitId,
      role: record.role,
      pairedAt: nowIso(),
    });

    return {
      sessionToken,
      sessionId: record.sessionId,
      visitId: record.visitId,
      role: record.role,
      ...(record.allowedScaleCodes ? { allowedScaleCodes: record.allowedScaleCodes } : {}),
      expiresAt: record.expiresAt,
      wsPath: `/ws/dual-screen?sessionToken=${sessionToken}`,
    };
  }

  /**
   * 仅向有效家属令牌下发脱敏他评题干，绝不暴露患者姓名、病案号、历史答卷或临床分值；
   * 若患者令牌尝试调用此接口，严格返回 403 FORBIDDEN。
   */
  async getInformantForm(sessionToken: string): Promise<{
    role: 'informant';
    privacyNotice: string;
    scales: InformantFormScale[];
  }> {
    const record = await this.loadTokenRecord(sessionToken);
    if (record.role !== 'informant') {
      throw new DomainException(
        'FORBIDDEN',
        '患者端禁止访问家属他评问卷接口',
        HttpStatus.FORBIDDEN,
      );
    }

    const scaleCodes =
      record.allowedScaleCodes && record.allowedScaleCodes.length > 0
        ? record.allowedScaleCodes
        : DEFAULT_INFORMANT_SCALES;

    const scales: InformantFormScale[] = [];
    for (const scaleCode of scaleCodes) {
      const def = getScaleDefinition(scaleCode);
      if (!def) continue;

      const filteredItems = def.items.filter((item) => {
        if (item.isDerived) return false;
        if (scaleCode === 'cdr') {
          return item.sectionId === 'informant_interview' || item.informantOnly;
        }
        if (scaleCode === 'scd_q9' || scaleCode === 'structured_interview') {
          return item.informantOnly || !item.patientVisible;
        }
        return true;
      });

      const itemsToExpose = (
        filteredItems.length > 0 ? filteredItems : def.items.filter((i) => !i.isDerived)
      ).slice(0, 40);

      scales.push({
        scaleCode,
        displayTitle: INFORMANT_DISPLAY_TITLES[scaleCode] ?? def.shortName,
        items: itemsToExpose.map((item) => ({
          code: item.code,
          label: item.label,
          inputType: item.inputType,
          ...(item.options
            ? {
                options: item.options.map((opt) => ({
                  value: opt.value,
                  label: opt.label,
                })),
              }
            : {}),
        })),
      });
    }

    return {
      role: 'informant',
      privacyNotice: '您填写的内容只会发给医生参考，不会出现在老人的屏幕上',
      scales,
    };
  }

  /**
   * 医护端向患者副屏推送安全净化后的当前题目（严禁含分值或家属记录）
   */
  async pushPatientStep(
    user: AuthenticatedUser,
    sessionId: string,
    rawStep: DualScreenStepPayload,
  ): Promise<{ pushed: true }> {
    const rawSession = await this.cache.get(`dual_screen:session:${sessionId}`);
    if (!rawSession) {
      throw new DomainException('NOT_FOUND', '双屏会话不存在或已过期', HttpStatus.NOT_FOUND);
    }
    const session = JSON.parse(rawSession) as DualScreenTokenRecord;
    if (session.hospitalId !== user.hospitalId) {
      throw new DomainException('FORBIDDEN', '无权向他院双屏推送题目', HttpStatus.FORBIDDEN);
    }
    if (session.role !== 'patient') {
      throw new DomainException(
        'VALIDATION_ERROR',
        '该会话为家属端，不支持推送患者施测题',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const sanitized = DualScreenStepPayloadSchema.parse(rawStep);
    await this.cache.set(
      `dual_screen:patient_step:${sessionId}`,
      JSON.stringify(sanitized),
      DUAL_SCREEN_TTL_SECONDS,
    );
    return { pushed: true };
  }

  /**
   * 患者端安全状态接口（强信息防火墙）：
   * 仅返回医生推送的净化题干，绝不返回任何家属填报内容、家属提交状态或临床分值！
   */
  async getPatientState(sessionToken: string): Promise<{
    role: 'patient';
    currentStep: DualScreenStepPayload | null;
  }> {
    const record = await this.loadTokenRecord(sessionToken);
    if (record.role !== 'patient') {
      throw new DomainException(
        'FORBIDDEN',
        '仅限患者端令牌访问患者施测状态',
        HttpStatus.FORBIDDEN,
      );
    }

    const rawStep = await this.cache.get(`dual_screen:patient_step:${record.sessionId}`);
    const currentStep = rawStep
      ? DualScreenStepPayloadSchema.parse(JSON.parse(rawStep) as unknown)
      : null;

    return {
      role: 'patient',
      currentStep,
    };
  }

  /**
   * 家属背对背单向提交他评问卷（支持单表或批量多表提交）：
   * 落库对应评估 + 实时通知医护端 WebSocket 刷新 + 立即销毁令牌并严禁回显患者屏
   */
  async submitInformantQuestionnaire(dto: InformantFlexibleSubmitRequest): Promise<{
    submitted: true;
    assessmentId: string;
    assessmentIds: string[];
    submittedScales: string[];
    savedCount: number;
  }> {
    const record = await this.loadTokenRecord(dto.sessionToken);
    if (record.role !== 'informant') {
      throw new DomainException(
        'FORBIDDEN',
        '仅限知情者/家属会话令牌提交他评量表',
        HttpStatus.FORBIDDEN,
      );
    }

    const batch: Array<{ scaleCode: string; answers: AnswerInput[] }> =
      'submissions' in dto ? dto.submissions : [{ scaleCode: dto.scaleCode, answers: dto.answers }];

    for (const sub of batch) {
      if (
        record.allowedScaleCodes &&
        record.allowedScaleCodes.length > 0 &&
        !record.allowedScaleCodes.includes(sub.scaleCode)
      ) {
        throw new DomainException(
          'FORBIDDEN',
          `当前家属会话未授权填报量表 ${sub.scaleCode}`,
          HttpStatus.FORBIDDEN,
        );
      }
    }

    const assessmentIds: string[] = [];
    const submittedScales: string[] = [];
    let totalSaved = 0;
    let latestSyncSeq = 0;

    for (const sub of batch) {
      const result = await this.assessmentsService.applyInformantAnswers({
        hospitalId: record.hospitalId,
        visitId: record.visitId,
        scaleCode: sub.scaleCode,
        answers: sub.answers,
      });
      assessmentIds.push(result.assessmentId);
      submittedScales.push(sub.scaleCode);
      totalSaved += result.savedCount;
      if (result.syncSeq > latestSyncSeq) {
        latestSyncSeq = result.syncSeq;
      }
    }

    const submittedAt = nowIso();

    // 单向提交后立即销毁令牌，防止他人复用查看
    await this.cache.del(`dual_screen:token:${dto.sessionToken}`);
    await this.cache.del(`dual_screen:session:${record.sessionId}`);

    const statusSnapshot: SessionStatusSnapshot = {
      sessionId: record.sessionId,
      hospitalId: record.hospitalId,
      visitId: record.visitId,
      role: 'informant',
      status: 'submitted',
      submittedScales,
      submittedAt,
      expiresAt: record.expiresAt,
    };
    await this.cache.set(
      `dual_screen:status:${record.sessionId}`,
      JSON.stringify(statusSnapshot),
      DUAL_SCREEN_TTL_SECONDS,
    );

    // 实时通知医护端（仅推送给医护通道，绝不向任何患者连接推送）
    if (latestSyncSeq > 0) {
      this.realtime.emitHospitalEvent({
        type: 'sync.available',
        hospitalId: record.hospitalId,
        latestSyncSeq,
      });
    }
    this.realtime.emitDualScreenClinicianEvent(record.sessionId, {
      type: 'dualScreen.informantSubmitted',
      sessionId: record.sessionId,
      visitId: record.visitId,
      scaleCodes: submittedScales,
      assessmentIds,
      submittedAt,
    });
    this.realtime.closeDualScreenSession(record.sessionId);

    return {
      submitted: true,
      assessmentId: assessmentIds[0] ?? '',
      assessmentIds,
      submittedScales,
      savedCount: totalSaved,
    };
  }

  private async loadTokenRecord(sessionToken: string): Promise<DualScreenTokenRecord> {
    if (!sessionToken) {
      throw new DomainException(
        'UNAUTHORIZED',
        '会话令牌缺失，请重新扫码配对',
        HttpStatus.UNAUTHORIZED,
      );
    }
    const raw = await this.cache.get(`dual_screen:token:${sessionToken}`);
    if (!raw) {
      throw new DomainException(
        'UNAUTHORIZED',
        '填写令牌无效、已提交作废或已超时',
        HttpStatus.UNAUTHORIZED,
      );
    }
    return JSON.parse(raw) as DualScreenTokenRecord;
  }
}
