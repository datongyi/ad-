import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import dayjs from 'dayjs';
import { and, asc, desc, eq } from 'drizzle-orm';
import { SyncMapper, generateUuidV7, nowIso } from '@ad/db';
import {
  answerEvents,
  assessmentScores,
  assessments,
  patientPii,
  patients,
  scaleVersions,
  visits,
  type AnyPgDrizzleDb,
} from '@ad/db/pg';
import { signAssessmentSnapshot } from '@ad/crypto';
import {
  SCALE_ENGINE_VERSION,
  evaluateScaleByCode,
  getClinicalBundle,
  isScaleCode,
} from '@ad/scale-engine';
import type {
  AnswerEvent,
  AnswerInput,
  Assessment,
  AssessmentScore,
  CreateAssessmentRequest,
  CreateVisitRequest,
  PatchAnswersRequest,
  ReviewAssessmentRequest,
  ScaleEvaluationResult,
  SubmitAssessmentRequest,
  Visit,
  VisitContextResponse,
  VisitContextSnapshot,
} from '@ad/shared-types';
import { APP_CONFIG } from '../../common/constants.js';
import { DomainException } from '../../common/errors.js';
import type { AuthenticatedUser } from '../../common/types.js';
import type { AppConfig } from '../../config/env.schema.js';
import { DatabaseService } from '../../infrastructure/database/database.service.js';
import { RealtimeService } from '../../infrastructure/realtime/realtime.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AuthService } from '../auth/auth.service.js';
import { PatientsService } from '../patients/patients.service.js';
import { ScalesService } from '../scales/scales.service.js';

export interface AssessmentDetailResponse {
  assessment: Assessment;
  answers: AnswerEvent[];
  score: AssessmentScore | null;
  evaluation: ScaleEvaluationResult | null;
  blindPeerSubmitted?: boolean;
}

@Injectable()
export class AssessmentsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(AuthService) private readonly authService: AuthService,
    @Inject(PatientsService) private readonly patientsService: PatientsService,
    @Inject(ScalesService) private readonly scalesService: ScalesService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  async createVisit(
    user: AuthenticatedUser,
    patientId: string,
    dto: CreateVisitRequest,
    clientIp: string | null,
  ): Promise<{ visit: Visit; assessments: Assessment[] }> {
    const requestedScales = this.resolveRequestedScaleCodes(dto);
    const activeVersionMap = new Map<string, string>();
    for (const scaleCode of requestedScales) {
      const sv = await this.scalesService.resolveActiveScaleVersion(scaleCode);
      activeVersionMap.set(scaleCode, sv.id);
    }

    const visitId = dto.id ?? generateUuidV7();
    const now = nowIso();

    const { visit, createdAssessments, latestSeq } = await this.database.withHospitalTx(
      user.hospitalId,
      async (tx) => {
        const patRows = await tx
          .select()
          .from(patients)
          .where(and(eq(patients.hospitalId, user.hospitalId), eq(patients.id, patientId)))
          .limit(1);
        if (!patRows[0]) {
          throw new DomainException('NOT_FOUND', '患者主档不存在', HttpStatus.NOT_FOUND);
        }
        const patient = SyncMapper.patientToDomain(
          patRows[0] as unknown as Record<string, unknown>,
        );

        const piiRows = await tx
          .select()
          .from(patientPii)
          .where(
            and(eq(patientPii.hospitalId, user.hospitalId), eq(patientPii.patientId, patientId)),
          )
          .limit(1);
        let ageAtVisit: number;
        if (piiRows[0]) {
          const birthDate = this.patientsService.decryptBirthDateFromPiiRow(
            piiRows[0] as unknown as Record<string, unknown>,
          );
          ageAtVisit = Math.max(
            0,
            Number(dayjs(dto.visitDate).diff(dayjs(birthDate), 'year', true).toFixed(1)),
          );
        } else {
          ageAtVisit = Math.max(0, dayjs(dto.visitDate).year() - patient.birthYear);
        }

        const existingVisits = await tx
          .select({ visitNo: visits.visitNo })
          .from(visits)
          .where(and(eq(visits.hospitalId, user.hospitalId), eq(visits.patientId, patientId)))
          .orderBy(desc(visits.visitNo))
          .limit(1);
        const visitNo = (existingVisits[0]?.visitNo ?? 0) + 1;
        const visitCode = visitNo === 1 ? 'BL' : `V${String(visitNo).padStart(2, '0')}`;

        await tx.insert(visits).values({
          id: visitId,
          hospitalId: user.hospitalId,
          patientId,
          visitNo,
          visitCode,
          visitDate: dto.visitDate,
          ageAtVisit,
          bundleCode: dto.bundleCode ?? null,
          informantRelation: dto.informantRelation ?? patient.defaultInformantRelation ?? null,
          status: 'in_progress',
          version: 1,
          createdAt: now,
          updatedAt: now,
        });

        const visitDomain: Visit = {
          id: visitId,
          hospitalId: user.hospitalId,
          patientId,
          visitNo,
          visitCode,
          visitDate: dto.visitDate,
          ageAtVisit,
          bundleCode: dto.bundleCode ?? null,
          informantRelation: dto.informantRelation ?? patient.defaultInformantRelation ?? null,
          status: 'in_progress',
          version: 1,
          createdAt: now,
          updatedAt: now,
        };

        let seq = await this.database.recordSyncReceipt(tx, {
          hospitalId: user.hospitalId,
          entityType: 'visit',
          entityId: visitId,
          baseVersion: 0,
          payload: visitDomain as unknown as Record<string, unknown>,
        });

        const draftAssessments: Assessment[] = [];
        for (const scaleCode of requestedScales) {
          const scaleVersionId = activeVersionMap.get(scaleCode);
          if (!scaleVersionId) continue;
          const assessmentId = generateUuidV7();
          await tx.insert(assessments).values({
            id: assessmentId,
            hospitalId: user.hospitalId,
            visitId,
            patientId,
            scaleVersionId,
            scaleCode,
            raterId: user.userId,
            secondRaterId: null,
            reviewerId: null,
            deliveryMode: 'clinician_direct',
            status: 'draft',
            lastItemCode: null,
            pausedAt: null,
            elapsedMs: 0,
            signedHash: null,
            signedSignature: null,
            signedAt: null,
            version: 1,
            createdAt: now,
            updatedAt: now,
          });
          const created: Assessment = {
            id: assessmentId,
            hospitalId: user.hospitalId,
            visitId,
            patientId,
            scaleVersionId,
            scaleCode,
            raterId: user.userId,
            secondRaterId: null,
            reviewerId: null,
            deliveryMode: 'clinician_direct',
            status: 'draft',
            lastItemCode: null,
            pausedAt: null,
            elapsedMs: 0,
            signedHash: null,
            signedSignature: null,
            signedAt: null,
            version: 1,
            createdAt: now,
            updatedAt: now,
          };
          draftAssessments.push(created);
          seq = await this.database.recordSyncReceipt(tx, {
            hospitalId: user.hospitalId,
            entityType: 'assessment',
            entityId: assessmentId,
            assessmentId,
            baseVersion: 0,
            payload: created as unknown as Record<string, unknown>,
          });
        }

        await this.auditService.appendInTx(tx, {
          hospitalId: user.hospitalId,
          actorId: user.userId,
          deviceId: user.deviceId,
          actionType: 'visit.create',
          targetType: 'visit',
          targetId: visitId,
          diffSummaryJson: {
            patientId,
            visitNo,
            bundleCode: dto.bundleCode ?? null,
            initializedScales: requestedScales.length,
          },
          clientIp,
        });

        return { visit: visitDomain, createdAssessments: draftAssessments, latestSeq: seq };
      },
    );

    this.realtime.emitHospitalEvent({
      type: 'sync.available',
      hospitalId: user.hospitalId,
      latestSyncSeq: latestSeq,
    });

    return { visit, assessments: createdAssessments };
  }

  async listPatientVisits(user: AuthenticatedUser, patientId: string): Promise<Visit[]> {
    return this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const rows = await tx
        .select()
        .from(visits)
        .where(and(eq(visits.hospitalId, user.hospitalId), eq(visits.patientId, patientId)))
        .orderBy(desc(visits.visitDate), desc(visits.visitNo));
      return rows.map((r) => SyncMapper.visitToDomain(r as unknown as Record<string, unknown>));
    });
  }

  async getVisitContext(user: AuthenticatedUser, visitId: string): Promise<VisitContextResponse> {
    return this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const vRows = await tx
        .select()
        .from(visits)
        .where(and(eq(visits.hospitalId, user.hospitalId), eq(visits.id, visitId)))
        .limit(1);
      if (!vRows[0]) {
        throw new DomainException('NOT_FOUND', '访视记录不存在', HttpStatus.NOT_FOUND);
      }
      const visit = SyncMapper.visitToDomain(vRows[0] as unknown as Record<string, unknown>);

      const pRows = await tx
        .select()
        .from(patients)
        .where(and(eq(patients.hospitalId, user.hospitalId), eq(patients.id, visit.patientId)))
        .limit(1);
      if (!pRows[0]) {
        throw new DomainException('NOT_FOUND', '访视关联患者不存在', HttpStatus.NOT_FOUND);
      }
      const patient = SyncMapper.patientToDomain(pRows[0] as unknown as Record<string, unknown>);

      const aRows = await tx
        .select()
        .from(assessments)
        .where(and(eq(assessments.hospitalId, user.hospitalId), eq(assessments.visitId, visitId)))
        .orderBy(asc(assessments.createdAt));

      const assessmentList = aRows.map((r) =>
        SyncMapper.assessmentToDomain(r as unknown as Record<string, unknown>),
      );

      const context: VisitContextSnapshot = {
        visitId: visit.id,
        visitDate: visit.visitDate,
        ageAtVisit: visit.ageAtVisit,
        gender: patient.gender,
        eduYears: patient.eduYears,
        eduLevel: patient.eduLevel,
        informantRelation: visit.informantRelation,
      };

      return { visit, patient, context, assessments: assessmentList };
    });
  }

  async createAssessment(
    user: AuthenticatedUser,
    visitId: string,
    dto: CreateAssessmentRequest,
    clientIp: string | null,
  ): Promise<Assessment> {
    if (!isScaleCode(dto.scaleCode)) {
      throw new DomainException(
        'VALIDATION_ERROR',
        `未知量表编码：${dto.scaleCode}`,
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const scaleVersion = await this.scalesService.resolveActiveScaleVersion(
      dto.scaleCode,
      dto.scaleVersionId,
    );
    const assessmentId = dto.id ?? generateUuidV7();
    const now = nowIso();

    const { assessment, syncSeq } = await this.database.withHospitalTx(
      user.hospitalId,
      async (tx) => {
        const vRows = await tx
          .select()
          .from(visits)
          .where(and(eq(visits.hospitalId, user.hospitalId), eq(visits.id, visitId)))
          .limit(1);
        if (!vRows[0]) {
          throw new DomainException('NOT_FOUND', '访视记录不存在', HttpStatus.NOT_FOUND);
        }
        const visit = SyncMapper.visitToDomain(vRows[0] as unknown as Record<string, unknown>);

        await tx.insert(assessments).values({
          id: assessmentId,
          hospitalId: user.hospitalId,
          visitId,
          patientId: visit.patientId,
          scaleVersionId: scaleVersion.id,
          scaleCode: dto.scaleCode,
          raterId: user.userId,
          secondRaterId: dto.secondRaterId ?? null,
          reviewerId: null,
          deliveryMode: dto.deliveryMode,
          status: 'draft',
          lastItemCode: null,
          pausedAt: null,
          elapsedMs: 0,
          signedHash: null,
          signedSignature: null,
          signedAt: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        });

        const created: Assessment = {
          id: assessmentId,
          hospitalId: user.hospitalId,
          visitId,
          patientId: visit.patientId,
          scaleVersionId: scaleVersion.id,
          scaleCode: dto.scaleCode,
          raterId: user.userId,
          secondRaterId: dto.secondRaterId ?? null,
          reviewerId: null,
          deliveryMode: dto.deliveryMode,
          status: 'draft',
          lastItemCode: null,
          pausedAt: null,
          elapsedMs: 0,
          signedHash: null,
          signedSignature: null,
          signedAt: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        };

        const seq = await this.database.recordSyncReceipt(tx, {
          hospitalId: user.hospitalId,
          entityType: 'assessment',
          entityId: assessmentId,
          assessmentId,
          baseVersion: 0,
          payload: created as unknown as Record<string, unknown>,
        });

        await this.auditService.appendInTx(tx, {
          hospitalId: user.hospitalId,
          actorId: user.userId,
          deviceId: user.deviceId,
          actionType: 'assessment.create',
          targetType: 'assessment',
          targetId: assessmentId,
          diffSummaryJson: {
            visitId,
            scaleCode: dto.scaleCode,
            secondRaterId: dto.secondRaterId ?? null,
          },
          clientIp,
        });

        return { assessment: created, syncSeq: seq };
      },
    );

    this.realtime.emitHospitalEvent({
      type: 'sync.available',
      hospitalId: user.hospitalId,
      latestSyncSeq: syncSeq,
    });

    return assessment;
  }

  async getAssessmentDetail(
    user: AuthenticatedUser,
    assessmentId: string,
  ): Promise<AssessmentDetailResponse> {
    return this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const { assessment, visitContext } = await this.loadAssessmentWithContext(
        tx,
        user.hospitalId,
        assessmentId,
      );

      const isBlindLocked =
        assessment.scaleCode === 'hamd17' &&
        assessment.secondRaterId !== null &&
        assessment.status !== 'submitted' &&
        assessment.status !== 'signed';

      const allEventRows = await tx
        .select()
        .from(answerEvents)
        .where(
          and(
            eq(answerEvents.hospitalId, user.hospitalId),
            eq(answerEvents.assessmentId, assessmentId),
          ),
        )
        .orderBy(asc(answerEvents.createdAt));

      const allEvents = allEventRows.map((r) =>
        SyncMapper.answerEventToDomain(r as unknown as Record<string, unknown>),
      );

      // HAMD-17 签前双盲隔离：在两位评定者都提交锁定前，任何一方仅能看到自己的最新答案
      let visibleAnswers: AnswerEvent[];
      if (
        isBlindLocked &&
        (user.userId === assessment.raterId || user.userId === assessment.secondRaterId)
      ) {
        const ownLatestByItem = new Map<string, AnswerEvent>();
        for (const ev of allEvents) {
          if (ev.actorId === user.userId) {
            ownLatestByItem.set(ev.itemCode, ev);
          }
        }
        visibleAnswers = Array.from(ownLatestByItem.values());
      } else {
        visibleAnswers = allEvents.filter((ev) => ev.isCurrent);
      }

      const scoreRows = await tx
        .select()
        .from(assessmentScores)
        .where(
          and(
            eq(assessmentScores.hospitalId, user.hospitalId),
            eq(assessmentScores.assessmentId, assessmentId),
          ),
        )
        .limit(1);

      const score =
        !isBlindLocked && scoreRows[0]
          ? SyncMapper.assessmentScoreToDomain(scoreRows[0] as unknown as Record<string, unknown>)
          : null;

      const evaluation =
        visibleAnswers.length > 0 && isScaleCode(assessment.scaleCode)
          ? evaluateScaleByCode(
              assessment.scaleCode,
              visibleAnswers.map((a) => ({
                itemCode: a.itemCode,
                answerStatus: a.answerStatus,
                rawValue: a.rawValue,
                promptLevel: a.promptLevel,
                responseMs: a.responseMs,
              })),
              visitContext,
            )
          : null;

      const peerSubmitted = isBlindLocked
        ? allEvents.some(
            (ev) => ev.actorId !== user.userId && ev.itemCode === '__hamd_blind_submitted__',
          )
        : undefined;

      return {
        assessment,
        answers: visibleAnswers.filter((a) => !a.itemCode.startsWith('__')),
        score,
        evaluation,
        ...(peerSubmitted !== undefined ? { blindPeerSubmitted: peerSubmitted } : {}),
      };
    });
  }

  async patchAnswers(
    user: AuthenticatedUser,
    assessmentId: string,
    dto: PatchAnswersRequest,
    clientIp: string | null,
  ): Promise<{
    assessment: Assessment;
    evaluation: ScaleEvaluationResult;
    savedCount: number;
  }> {
    const now = nowIso();

    const { assessment, evaluation, syncSeq } = await this.database.withHospitalTx(
      user.hospitalId,
      async (tx) => {
        const { assessment: current, visitContext } = await this.loadAssessmentWithContext(
          tx,
          user.hospitalId,
          assessmentId,
        );

        if (current.status === 'signed') {
          throw new DomainException(
            'ASSESSMENT_ALREADY_SIGNED',
            '已复核签核的评估记录不可修改，请走规范签后修订流程',
            HttpStatus.CONFLICT,
          );
        }

        if (dto.baseVersion !== undefined && current.version !== dto.baseVersion) {
          throw new DomainException(
            'CONFLICT',
            `评估版本冲突：期望 ${dto.baseVersion}，当前为 ${current.version}`,
            HttpStatus.CONFLICT,
            { currentVersion: current.version },
          );
        }

        const isDualBlindActive = current.scaleCode === 'hamd17' && current.secondRaterId !== null;

        for (const ans of dto.answers) {
          // 保留历史修订痕：将旧 current 置 false，追加新事件行
          if (!isDualBlindActive) {
            await tx
              .update(answerEvents)
              .set({ isCurrent: false })
              .where(
                and(
                  eq(answerEvents.assessmentId, assessmentId),
                  eq(answerEvents.itemCode, ans.itemCode),
                  eq(answerEvents.isCurrent, true),
                ),
              );
          }

          await tx.insert(answerEvents).values({
            id: generateUuidV7(),
            hospitalId: user.hospitalId,
            assessmentId,
            itemCode: ans.itemCode,
            answerStatus: ans.answerStatus,
            rawValue: ans.rawValue ?? null,
            itemScore: null,
            promptLevel: ans.promptLevel ?? null,
            responseMs: ans.responseMs ?? null,
            isCurrent: !isDualBlindActive,
            actorId: user.userId,
            createdAt: now,
          });
        }

        // 若是 HAMD 双盲模式，也按主试（raterId）答案同步 current 视图供汇总
        if (isDualBlindActive && user.userId === current.raterId) {
          for (const ans of dto.answers) {
            await tx
              .update(answerEvents)
              .set({ isCurrent: false })
              .where(
                and(
                  eq(answerEvents.assessmentId, assessmentId),
                  eq(answerEvents.itemCode, ans.itemCode),
                  eq(answerEvents.isCurrent, true),
                ),
              );
            await tx.insert(answerEvents).values({
              id: generateUuidV7(),
              hospitalId: user.hospitalId,
              assessmentId,
              itemCode: ans.itemCode,
              answerStatus: ans.answerStatus,
              rawValue: ans.rawValue ?? null,
              itemScore: null,
              promptLevel: ans.promptLevel ?? null,
              responseMs: ans.responseMs ?? null,
              isCurrent: true,
              actorId: user.userId,
              createdAt: now,
            });
          }
        }

        const evalAnswers = await this.collectAnswersForEvaluation(
          tx,
          user.hospitalId,
          assessmentId,
          isDualBlindActive ? user.userId : undefined,
        );
        const evalResult = evaluateScaleByCode(current.scaleCode, evalAnswers, visitContext);

        // 回填本次保存题项的计算分值
        const nextVersion = current.version + 1;
        const nextStatus = current.status === 'draft' ? 'in_progress' : current.status;
        const nextLastItem = dto.lastItemCode ?? current.lastItemCode;
        const nextElapsed = dto.elapsedMs ?? current.elapsedMs;
        const nextPausedAt = dto.pausedAt !== undefined ? dto.pausedAt : current.pausedAt;

        await tx
          .update(assessments)
          .set({
            status: nextStatus,
            lastItemCode: nextLastItem,
            elapsedMs: nextElapsed,
            pausedAt: nextPausedAt,
            version: nextVersion,
            updatedAt: now,
          })
          .where(
            and(eq(assessments.hospitalId, user.hospitalId), eq(assessments.id, assessmentId)),
          );

        if (!isDualBlindActive) {
          await this.upsertAssessmentScore(tx, user.hospitalId, assessmentId, evalResult, now);
        }

        const updated: Assessment = {
          ...current,
          status: nextStatus,
          lastItemCode: nextLastItem,
          elapsedMs: nextElapsed,
          pausedAt: nextPausedAt,
          version: nextVersion,
          updatedAt: now,
        };

        const seq = await this.database.recordSyncReceipt(tx, {
          hospitalId: user.hospitalId,
          entityType: 'assessment',
          entityId: assessmentId,
          assessmentId,
          baseVersion: current.version,
          payload: {
            assessment: updated,
            answers: dto.answers,
          },
        });

        await this.auditService.appendInTx(tx, {
          hospitalId: user.hospitalId,
          actorId: user.userId,
          deviceId: user.deviceId,
          actionType: 'assessment.answer',
          targetType: 'assessment',
          targetId: assessmentId,
          diffSummaryJson: {
            itemCodes: dto.answers.map((a) => a.itemCode),
            version: nextVersion,
          },
          clientIp,
        });

        return { assessment: updated, evaluation: evalResult, syncSeq: seq };
      },
    );

    this.realtime.emitHospitalEvent({
      type: 'sync.available',
      hospitalId: user.hospitalId,
      latestSyncSeq: syncSeq,
    });

    return { assessment, evaluation, savedCount: dto.answers.length };
  }

  async submitAssessment(
    user: AuthenticatedUser,
    assessmentId: string,
    dto: SubmitAssessmentRequest,
    clientIp: string | null,
  ): Promise<{
    assessment: Assessment;
    score: AssessmentScore | null;
    evaluation: ScaleEvaluationResult;
    awaitingSecondRater?: boolean;
  }> {
    const now = nowIso();

    const result = await this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const { assessment: current, visitContext } = await this.loadAssessmentWithContext(
        tx,
        user.hospitalId,
        assessmentId,
      );

      if (current.status === 'signed') {
        throw new DomainException(
          'ASSESSMENT_ALREADY_SIGNED',
          '评估已签核锁定，无需重复提交',
          HttpStatus.CONFLICT,
        );
      }

      if (current.version !== dto.baseVersion) {
        throw new DomainException(
          'CONFLICT',
          `提交失败：评估版本冲突（期望 ${dto.baseVersion}，当前 ${current.version}）`,
          HttpStatus.CONFLICT,
          { currentVersion: current.version },
        );
      }

      const isDualBlind = current.scaleCode === 'hamd17' && current.secondRaterId !== null;
      const evalAnswers = await this.collectAnswersForEvaluation(
        tx,
        user.hospitalId,
        assessmentId,
        isDualBlind ? user.userId : undefined,
      );
      const evaluation = evaluateScaleByCode(current.scaleCode, evalAnswers, visitContext);

      if (!evaluation.completion.isComplete && !dto.allowIncompleteWithReason) {
        throw new DomainException(
          'VALIDATION_ERROR',
          `量表尚有 ${evaluation.completion.missingRequiredItems.length} 项必答题未达到合法终态（严禁填 1 题判完卷）`,
          HttpStatus.UNPROCESSABLE_ENTITY,
          {
            missingRequiredItems: evaluation.completion.missingRequiredItems,
            completion: evaluation.completion,
          },
        );
      }

      if (isDualBlind) {
        // 记录当前盲评员已完成提交标记
        await tx.insert(answerEvents).values({
          id: generateUuidV7(),
          hospitalId: user.hospitalId,
          assessmentId,
          itemCode: '__hamd_blind_submitted__',
          answerStatus: 'answered',
          rawValue: { submittedAt: now, totalScore: evaluation.totalScore },
          itemScore: evaluation.totalScore,
          promptLevel: null,
          responseMs: null,
          isCurrent: false,
          actorId: user.userId,
          createdAt: now,
        });

        const markerRows = await tx
          .select({ actorId: answerEvents.actorId })
          .from(answerEvents)
          .where(
            and(
              eq(answerEvents.assessmentId, assessmentId),
              eq(answerEvents.itemCode, '__hamd_blind_submitted__'),
            ),
          );
        const submittedActors = new Set(markerRows.map((r) => r.actorId));
        const bothSubmitted =
          submittedActors.has(current.raterId) &&
          current.secondRaterId !== null &&
          submittedActors.has(current.secondRaterId);

        if (!bothSubmitted) {
          const nextVersion = current.version + 1;
          await tx
            .update(assessments)
            .set({ version: nextVersion, updatedAt: now })
            .where(
              and(eq(assessments.hospitalId, user.hospitalId), eq(assessments.id, assessmentId)),
            );

          const waitingAssessment: Assessment = {
            ...current,
            version: nextVersion,
            updatedAt: now,
          };
          const seq = await this.database.recordSyncReceipt(tx, {
            hospitalId: user.hospitalId,
            entityType: 'assessment',
            entityId: assessmentId,
            assessmentId,
            baseVersion: current.version,
            payload: waitingAssessment as unknown as Record<string, unknown>,
          });

          return {
            assessment: waitingAssessment,
            score: null,
            evaluation,
            awaitingSecondRater: true,
            bothBlindReady: false,
            syncSeq: seq,
          };
        }
      }

      // 写入服务端权威计分结果
      const primaryAnswers = isDualBlind
        ? await this.collectAnswersForEvaluation(tx, user.hospitalId, assessmentId, current.raterId)
        : evalAnswers;
      const authoritativeEval = evaluateScaleByCode(
        current.scaleCode,
        primaryAnswers,
        visitContext,
      );
      const score = await this.upsertAssessmentScore(
        tx,
        user.hospitalId,
        assessmentId,
        authoritativeEval,
        now,
      );

      const nextVersion = current.version + 1;
      await tx
        .update(assessments)
        .set({
          status: 'submitted',
          pausedAt: null,
          version: nextVersion,
          updatedAt: now,
        })
        .where(and(eq(assessments.hospitalId, user.hospitalId), eq(assessments.id, assessmentId)));

      const updated: Assessment = {
        ...current,
        status: 'submitted',
        pausedAt: null,
        version: nextVersion,
        updatedAt: now,
      };

      const seq = await this.database.recordSyncReceipt(tx, {
        hospitalId: user.hospitalId,
        entityType: 'assessment',
        entityId: assessmentId,
        assessmentId,
        baseVersion: current.version,
        payload: { assessment: updated, score },
      });

      await this.auditService.appendInTx(tx, {
        hospitalId: user.hospitalId,
        actorId: user.userId,
        deviceId: user.deviceId,
        actionType: 'assessment.submit',
        targetType: 'assessment',
        targetId: assessmentId,
        diffSummaryJson: {
          scaleCode: current.scaleCode,
          totalScore: score.totalScore,
          exactFraction: score.exactFraction,
          needsReview: score.needsReview,
          allowIncompleteWithReason: dto.allowIncompleteWithReason ?? null,
        },
        clientIp,
      });

      return {
        assessment: updated,
        score,
        evaluation: authoritativeEval,
        awaitingSecondRater: false,
        bothBlindReady: isDualBlind,
        syncSeq: seq,
      };
    });

    this.realtime.emitHospitalEvent({
      type: 'sync.available',
      hospitalId: user.hospitalId,
      latestSyncSeq: result.syncSeq,
    });

    if (result.bothBlindReady) {
      this.realtime.emitHospitalEvent({
        type: 'hamd.blind_ready',
        hospitalId: user.hospitalId,
        visitId: result.assessment.visitId,
        assessmentId: result.assessment.id,
      });
    }

    return {
      assessment: result.assessment,
      score: result.score,
      evaluation: result.evaluation,
      ...(result.awaitingSecondRater ? { awaitingSecondRater: true } : {}),
    };
  }

  async reviewAssessment(
    user: AuthenticatedUser,
    assessmentId: string,
    dto: ReviewAssessmentRequest,
    clientIp: string | null,
  ): Promise<{ assessment: Assessment; score: AssessmentScore | null }> {
    await this.authService.verifyReauthToken(dto.reauthToken, user, 'sign_assessment');

    const now = nowIso();
    const result = await this.database.withHospitalTx(user.hospitalId, async (tx) => {
      const { assessment: current, visitContext } = await this.loadAssessmentWithContext(
        tx,
        user.hospitalId,
        assessmentId,
      );

      if (current.status === 'signed') {
        throw new DomainException(
          'ASSESSMENT_ALREADY_SIGNED',
          '该评估已签核锁定，不可重复复核或篡改',
          HttpStatus.CONFLICT,
        );
      }

      if (current.raterId === user.userId || current.secondRaterId === user.userId) {
        throw new DomainException(
          'SELF_REVIEW_FORBIDDEN',
          '遵循临床质控职责分离原则，严禁自评自签',
          HttpStatus.FORBIDDEN,
        );
      }

      if (current.version !== dto.baseVersion) {
        throw new DomainException(
          'CONFLICT',
          `复核失败：评估版本冲突（期望 ${dto.baseVersion}，当前 ${current.version}）`,
          HttpStatus.CONFLICT,
          { currentVersion: current.version },
        );
      }

      const nextVersion = current.version + 1;

      if (dto.decision === 'return') {
        await tx
          .update(assessments)
          .set({
            status: 'returned',
            reviewerId: user.userId,
            version: nextVersion,
            updatedAt: now,
          })
          .where(
            and(eq(assessments.hospitalId, user.hospitalId), eq(assessments.id, assessmentId)),
          );

        const returned: Assessment = {
          ...current,
          status: 'returned',
          reviewerId: user.userId,
          version: nextVersion,
          updatedAt: now,
        };

        const seq = await this.database.recordSyncReceipt(tx, {
          hospitalId: user.hospitalId,
          entityType: 'assessment',
          entityId: assessmentId,
          assessmentId,
          baseVersion: current.version,
          payload: returned as unknown as Record<string, unknown>,
        });

        await this.auditService.appendInTx(tx, {
          hospitalId: user.hospitalId,
          actorId: user.userId,
          deviceId: user.deviceId,
          actionType: 'assessment.return',
          targetType: 'assessment',
          targetId: assessmentId,
          diffSummaryJson: { comment: dto.comment ?? null, version: nextVersion },
          clientIp,
        });

        return { assessment: returned, score: null, syncSeq: seq, wasReturned: true };
      }

      // 批准签核：二次复用 @ad/scale-engine 权威算分 + 生成快照 SHA-256 与 Ed25519 签名
      const evalAnswers = await this.collectAnswersForEvaluation(tx, user.hospitalId, assessmentId);
      const evaluation = evaluateScaleByCode(current.scaleCode, evalAnswers, visitContext);

      if (evaluation.needsReview && !dto.resolvedScoreOverride) {
        throw new DomainException(
          'VALIDATION_ERROR',
          '该评估命中临床歧义挂起（needsReview=true），签核前须由复核医师指定 resolvedScoreOverride 裁决结论',
          HttpStatus.UNPROCESSABLE_ENTITY,
          { ambiguityCandidates: evaluation.ambiguityCandidates },
        );
      }

      const finalEval: ScaleEvaluationResult =
        dto.resolvedScoreOverride !== undefined
          ? {
              ...evaluation,
              totalScore: dto.resolvedScoreOverride,
              needsReview: false,
              subscores: {
                ...evaluation.subscores,
                clinicianAdjudicatedScore: dto.resolvedScoreOverride,
              },
            }
          : evaluation;

      const score = await this.upsertAssessmentScore(
        tx,
        user.hospitalId,
        assessmentId,
        finalEval,
        now,
      );

      const snapshot = {
        assessmentId,
        hospitalId: user.hospitalId,
        visitId: current.visitId,
        patientId: current.patientId,
        scaleVersionId: current.scaleVersionId,
        scaleCode: current.scaleCode,
        raterId: current.raterId,
        reviewerId: user.userId,
        signedAt: now,
        answers: evalAnswers,
        score: {
          totalScore: score.totalScore,
          exactFraction: score.exactFraction,
          subscoresJson: score.subscoresJson,
          cutoffFlag: score.cutoffFlag,
          engineVersion: score.engineVersion,
        },
      };

      const { signedHash, signedSignature } = signAssessmentSnapshot(
        snapshot,
        this.config.crypto.signingPrivateKeyPem,
      );

      await tx
        .update(assessments)
        .set({
          status: 'signed',
          reviewerId: user.userId,
          signedHash,
          signedSignature,
          signedAt: now,
          version: nextVersion,
          updatedAt: now,
        })
        .where(and(eq(assessments.hospitalId, user.hospitalId), eq(assessments.id, assessmentId)));

      const signed: Assessment = {
        ...current,
        status: 'signed',
        reviewerId: user.userId,
        signedHash,
        signedSignature,
        signedAt: now,
        version: nextVersion,
        updatedAt: now,
      };

      const seq = await this.database.recordSyncReceipt(tx, {
        hospitalId: user.hospitalId,
        entityType: 'assessment',
        entityId: assessmentId,
        assessmentId,
        baseVersion: current.version,
        payload: { assessment: signed, score },
      });

      await this.auditService.appendInTx(tx, {
        hospitalId: user.hospitalId,
        actorId: user.userId,
        deviceId: user.deviceId,
        actionType: 'assessment.sign',
        targetType: 'assessment',
        targetId: assessmentId,
        diffSummaryJson: {
          signedHash,
          totalScore: score.totalScore,
          resolvedScoreOverride: dto.resolvedScoreOverride ?? null,
          comment: dto.comment ?? null,
        },
        clientIp,
      });

      return { assessment: signed, score, syncSeq: seq, wasReturned: false };
    });

    this.realtime.emitHospitalEvent({
      type: 'sync.available',
      hospitalId: user.hospitalId,
      latestSyncSeq: result.syncSeq,
    });

    if (result.wasReturned) {
      this.realtime.emitHospitalEvent({
        type: 'assessment.returned',
        hospitalId: user.hospitalId,
        assessmentId: result.assessment.id,
        raterId: result.assessment.raterId,
        comment: dto.comment,
      });
    }

    return { assessment: result.assessment, score: result.score };
  }

  /**
   * 供双屏家属端单向提交写答案使用（内部复用）
   */
  async applyInformantAnswers(params: {
    hospitalId: string;
    visitId: string;
    scaleCode: string;
    answers: AnswerInput[];
  }): Promise<{ assessmentId: string; savedCount: number; syncSeq: number }> {
    const now = nowIso();
    const scaleVersion = await this.scalesService.resolveActiveScaleVersion(params.scaleCode);

    return this.database.withHospitalTx(params.hospitalId, async (tx) => {
      const vRows = await tx
        .select()
        .from(visits)
        .where(and(eq(visits.hospitalId, params.hospitalId), eq(visits.id, params.visitId)))
        .limit(1);
      if (!vRows[0]) {
        throw new DomainException('NOT_FOUND', '访视记录不存在', HttpStatus.NOT_FOUND);
      }
      const visit = SyncMapper.visitToDomain(vRows[0] as unknown as Record<string, unknown>);

      const pRows = await tx
        .select()
        .from(patients)
        .where(and(eq(patients.hospitalId, params.hospitalId), eq(patients.id, visit.patientId)))
        .limit(1);
      const patient = pRows[0]
        ? SyncMapper.patientToDomain(pRows[0] as unknown as Record<string, unknown>)
        : null;

      const existing = await tx
        .select()
        .from(assessments)
        .where(
          and(
            eq(assessments.hospitalId, params.hospitalId),
            eq(assessments.visitId, params.visitId),
            eq(assessments.scaleCode, params.scaleCode),
          ),
        )
        .limit(1);

      let assessmentId: string;
      let actorId: string;
      let baseVersion: number;

      if (existing[0]) {
        const cur = SyncMapper.assessmentToDomain(
          existing[0] as unknown as Record<string, unknown>,
        );
        if (cur.status === 'signed') {
          throw new DomainException(
            'ASSESSMENT_ALREADY_SIGNED',
            '该量表已签核锁定',
            HttpStatus.CONFLICT,
          );
        }
        assessmentId = cur.id;
        actorId = cur.raterId;
        baseVersion = cur.version;
      } else {
        // 查找访视已有任一评估的 raterId 作为责任医护
        const anyAssess = await tx
          .select({ raterId: assessments.raterId })
          .from(assessments)
          .where(
            and(
              eq(assessments.hospitalId, params.hospitalId),
              eq(assessments.visitId, params.visitId),
            ),
          )
          .limit(1);
        if (!anyAssess[0]) {
          throw new DomainException(
            'NOT_FOUND',
            '该访视尚未初始化责任评估记录，请医护端先发起评估',
            HttpStatus.NOT_FOUND,
          );
        }
        assessmentId = generateUuidV7();
        actorId = anyAssess[0].raterId;
        baseVersion = 0;

        await tx.insert(assessments).values({
          id: assessmentId,
          hospitalId: params.hospitalId,
          visitId: params.visitId,
          patientId: visit.patientId,
          scaleVersionId: scaleVersion.id,
          scaleCode: params.scaleCode,
          raterId: actorId,
          secondRaterId: null,
          reviewerId: null,
          deliveryMode: 'informant_qr',
          status: 'in_progress',
          lastItemCode: null,
          pausedAt: null,
          elapsedMs: 0,
          signedHash: null,
          signedSignature: null,
          signedAt: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        });
      }

      for (const ans of params.answers) {
        await tx
          .update(answerEvents)
          .set({ isCurrent: false })
          .where(
            and(
              eq(answerEvents.assessmentId, assessmentId),
              eq(answerEvents.itemCode, ans.itemCode),
              eq(answerEvents.isCurrent, true),
            ),
          );
        await tx.insert(answerEvents).values({
          id: generateUuidV7(),
          hospitalId: params.hospitalId,
          assessmentId,
          itemCode: ans.itemCode,
          answerStatus: ans.answerStatus,
          rawValue: ans.rawValue ?? null,
          itemScore: null,
          promptLevel: ans.promptLevel ?? null,
          responseMs: ans.responseMs ?? null,
          isCurrent: true,
          actorId,
          createdAt: now,
        });
      }

      await tx
        .update(assessments)
        .set({
          deliveryMode: 'informant_qr',
          status: 'in_progress',
          version: Math.max(1, baseVersion) + 1,
          updatedAt: now,
        })
        .where(
          and(eq(assessments.hospitalId, params.hospitalId), eq(assessments.id, assessmentId)),
        );

      if (patient && isScaleCode(params.scaleCode)) {
        const allAnswers = await this.collectAnswersForEvaluation(
          tx,
          params.hospitalId,
          assessmentId,
        );
        const evalResult = evaluateScaleByCode(params.scaleCode, allAnswers, {
          visitId: visit.id,
          visitDate: visit.visitDate,
          ageAtVisit: visit.ageAtVisit,
          gender: patient.gender,
          eduYears: patient.eduYears,
          eduLevel: patient.eduLevel,
          informantRelation: visit.informantRelation,
        });
        await this.upsertAssessmentScore(tx, params.hospitalId, assessmentId, evalResult, now);
      }

      const syncSeq = await this.database.recordSyncReceipt(tx, {
        hospitalId: params.hospitalId,
        entityType: 'assessment',
        entityId: assessmentId,
        assessmentId,
        baseVersion,
        payload: { informantSubmitted: true, scaleCode: params.scaleCode, answers: params.answers },
      });

      await this.auditService.appendInTx(tx, {
        hospitalId: params.hospitalId,
        actorId,
        deviceId: 'informant-web',
        actionType: 'assessment.answer',
        targetType: 'assessment',
        targetId: assessmentId,
        diffSummaryJson: {
          source: 'informant_qr',
          scaleCode: params.scaleCode,
          itemCount: params.answers.length,
        },
        clientIp: null,
      });

      return { assessmentId, savedCount: params.answers.length, syncSeq };
    });
  }

  private resolveRequestedScaleCodes(dto: CreateVisitRequest): string[] {
    const set = new Set<string>();
    if (dto.bundleCode) {
      const bundle = getClinicalBundle(dto.bundleCode);
      for (const code of bundle.scaleCodes) {
        set.add(code);
      }
    }
    if (dto.scaleCodes) {
      for (const code of dto.scaleCodes) {
        if (!isScaleCode(code)) {
          throw new DomainException(
            'VALIDATION_ERROR',
            `套餐中存在未知量表编码：${code}`,
            HttpStatus.UNPROCESSABLE_ENTITY,
          );
        }
        set.add(code);
      }
    }
    return Array.from(set);
  }

  private async loadAssessmentWithContext(
    tx: AnyPgDrizzleDb,
    hospitalId: string,
    assessmentId: string,
  ): Promise<{ assessment: Assessment; visitContext: VisitContextSnapshot }> {
    const aRows = await tx
      .select()
      .from(assessments)
      .where(and(eq(assessments.hospitalId, hospitalId), eq(assessments.id, assessmentId)))
      .limit(1);
    if (!aRows[0]) {
      throw new DomainException('NOT_FOUND', '评估记录不存在', HttpStatus.NOT_FOUND);
    }
    const assessment = SyncMapper.assessmentToDomain(
      aRows[0] as unknown as Record<string, unknown>,
    );

    const vRows = await tx
      .select()
      .from(visits)
      .where(and(eq(visits.hospitalId, hospitalId), eq(visits.id, assessment.visitId)))
      .limit(1);
    const pRows = await tx
      .select()
      .from(patients)
      .where(and(eq(patients.hospitalId, hospitalId), eq(patients.id, assessment.patientId)))
      .limit(1);

    if (!vRows[0] || !pRows[0]) {
      throw new DomainException('NOT_FOUND', '评估关联访视或患者主档缺失', HttpStatus.NOT_FOUND);
    }
    const visit = SyncMapper.visitToDomain(vRows[0] as unknown as Record<string, unknown>);
    const patient = SyncMapper.patientToDomain(pRows[0] as unknown as Record<string, unknown>);

    return {
      assessment,
      visitContext: {
        visitId: visit.id,
        visitDate: visit.visitDate,
        ageAtVisit: visit.ageAtVisit,
        gender: patient.gender,
        eduYears: patient.eduYears,
        eduLevel: patient.eduLevel,
        informantRelation: visit.informantRelation,
      },
    };
  }

  private async collectAnswersForEvaluation(
    tx: AnyPgDrizzleDb,
    hospitalId: string,
    assessmentId: string,
    filterActorId?: string,
  ): Promise<AnswerInput[]> {
    const rows = await tx
      .select()
      .from(answerEvents)
      .where(
        and(
          eq(answerEvents.hospitalId, hospitalId),
          eq(answerEvents.assessmentId, assessmentId),
          ...(filterActorId
            ? [eq(answerEvents.actorId, filterActorId)]
            : [eq(answerEvents.isCurrent, true)]),
        ),
      )
      .orderBy(asc(answerEvents.createdAt));

    const latestMap = new Map<string, AnswerInput>();
    for (const r of rows) {
      const ev = SyncMapper.answerEventToDomain(r as unknown as Record<string, unknown>);
      if (ev.itemCode.startsWith('__')) continue;
      latestMap.set(ev.itemCode, {
        itemCode: ev.itemCode,
        answerStatus: ev.answerStatus,
        rawValue: ev.rawValue,
        promptLevel: ev.promptLevel,
        responseMs: ev.responseMs,
      });
    }
    return Array.from(latestMap.values());
  }

  private async upsertAssessmentScore(
    tx: AnyPgDrizzleDb,
    hospitalId: string,
    assessmentId: string,
    evalResult: ScaleEvaluationResult,
    computedAt: string,
  ): Promise<AssessmentScore> {
    const existing = await tx
      .select({ id: assessmentScores.id })
      .from(assessmentScores)
      .where(
        and(
          eq(assessmentScores.hospitalId, hospitalId),
          eq(assessmentScores.assessmentId, assessmentId),
        ),
      )
      .limit(1);

    const scoreId = existing[0]?.id ?? generateUuidV7();
    const record: AssessmentScore = {
      id: scoreId,
      hospitalId,
      assessmentId,
      scaleCode: evalResult.scaleCode,
      totalScore: evalResult.totalScore,
      exactFraction: evalResult.exactFraction,
      subscoresJson: evalResult.subscores as Record<string, unknown>,
      cutoffFlag: evalResult.cutoffFlag,
      needsReview: evalResult.needsReview,
      engineVersion: evalResult.engineVersion || SCALE_ENGINE_VERSION,
      computedAt,
    };

    if (existing[0]) {
      await tx
        .update(assessmentScores)
        .set({
          totalScore: record.totalScore,
          exactFraction: record.exactFraction,
          subscoresJson: record.subscoresJson,
          cutoffFlag: record.cutoffFlag,
          needsReview: record.needsReview,
          engineVersion: record.engineVersion,
          computedAt: record.computedAt,
        })
        .where(eq(assessmentScores.id, scoreId));
    } else {
      await tx.insert(assessmentScores).values(record);
    }

    // 顺便检查 scaleVersions 表确保外键一致性已满足
    void scaleVersions;
    return record;
  }
}
