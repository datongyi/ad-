import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { SyncMapper, generateUuidV7, nowIso } from '@ad/db';
import {
  answerEvents,
  assessmentScores,
  assessments,
  hospitals,
  patients,
  scaleVersions,
  users,
  visits,
} from '@ad/db/pg';
import { CryptoError, openExchangePackage, sealExchangePackage } from '@ad/crypto';
import { SCALE_ENGINE_VERSION } from '@ad/scale-engine';
import {
  AnswerStatusSchema,
  AssessmentStatusSchema,
  ClinicalBundleCodeSchema,
  DeliveryModeSchema,
  EduLevelCodeSchema,
  GenderCodeSchema,
  UuidSchema,
  VisitStatusSchema,
  type EncryptedExchangeEnvelope,
  type ExchangePackageManifest,
  type ExportExchangePackageRequest,
  type ImportExchangePackageRequest,
  type ImportExchangePackageResponse,
} from '@ad/shared-types';
import { APP_CONFIG, CACHE_ADAPTER } from '../../common/constants.js';
import { DomainException } from '../../common/errors.js';
import type { AuthenticatedUser } from '../../common/types.js';
import type { AppConfig } from '../../config/env.schema.js';
import type { CacheAdapter } from '../../infrastructure/cache/cache.interface.js';
import { DatabaseService } from '../../infrastructure/database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AuthService } from '../auth/auth.service.js';

/**
 * 严格 Zod 白名单脱敏交换载荷：
 * 物理排除 patient_pii、localMrn、姓名、证件号、手机号、住址及原始音视频/照片
 */
const ExchangePatientWhitelistSchema = z
  .object({
    id: UuidSchema,
    researchCode: z.string().min(16).max(128),
    gender: GenderCodeSchema,
    birthYear: z.number().int().min(1900).max(2100),
    eduYears: z.number().min(0).max(30),
    eduLevel: EduLevelCodeSchema,
    consentResearch: z.boolean(),
  })
  .strict();

const ExchangeVisitWhitelistSchema = z
  .object({
    id: UuidSchema,
    patientId: UuidSchema,
    visitNo: z.number().int().min(1),
    visitCode: z.string().min(1).max(64),
    visitDate: z.string(),
    ageAtVisit: z.number().min(0).max(150),
    bundleCode: ClinicalBundleCodeSchema.nullable(),
    status: VisitStatusSchema,
  })
  .strict();

const ExchangeAssessmentWhitelistSchema = z
  .object({
    id: UuidSchema,
    visitId: UuidSchema,
    patientId: UuidSchema,
    scaleCode: z.string().min(1).max(64),
    scaleVersion: z.string().min(1).max(32),
    deliveryMode: DeliveryModeSchema,
    status: AssessmentStatusSchema,
    signedHash: z.string().nullable(),
    signedAt: z.string().nullable(),
    score: z
      .object({
        totalScore: z.string().nullable(),
        exactFraction: z.string().nullable(),
        subscoresJson: z.record(z.string(), z.unknown()),
        cutoffFlag: z.string().nullable(),
        needsReview: z.boolean(),
        engineVersion: z.string(),
      })
      .nullable(),
    answers: z.array(
      z
        .object({
          itemCode: z.string().min(1).max(64),
          answerStatus: AnswerStatusSchema,
          rawValue: z.unknown().nullable(),
          itemScore: z.string().nullable(),
          promptLevel: z.number().int().nullable(),
          responseMs: z.number().int().nullable(),
        })
        .strict(),
    ),
  })
  .strict();

const ExchangeDatasetPayloadSchema = z
  .object({
    patients: z.array(ExchangePatientWhitelistSchema),
    visits: z.array(ExchangeVisitWhitelistSchema),
    assessments: z.array(ExchangeAssessmentWhitelistSchema),
  })
  .strict();

type ExchangeDatasetPayload = z.infer<typeof ExchangeDatasetPayloadSchema>;

@Injectable()
export class ExchangeService {
  private readonly importedPackageIds = new Set<string>();

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CACHE_ADAPTER) private readonly cache: CacheAdapter,
    @Inject(AuthService) private readonly authService: AuthService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async exportPackage(
    user: AuthenticatedUser,
    dto: ExportExchangePackageRequest,
    clientIp: string | null,
  ): Promise<EncryptedExchangeEnvelope> {
    await this.authService.verifyReauthToken(dto.reauthToken, user, 'export_exchange');

    const { sourceHospital, recipientHospital } = await this.database.withSystemBypassTx(
      async (tx) => {
        const srcRows = await tx
          .select()
          .from(hospitals)
          .where(eq(hospitals.id, user.hospitalId))
          .limit(1);
        const dstRows = await tx
          .select()
          .from(hospitals)
          .where(eq(hospitals.code, dto.recipientHospitalCode))
          .limit(1);
        return {
          sourceHospital: srcRows[0]
            ? SyncMapper.hospitalToDomain(srcRows[0] as unknown as Record<string, unknown>)
            : null,
          recipientHospital: dstRows[0]
            ? SyncMapper.hospitalToDomain(dstRows[0] as unknown as Record<string, unknown>)
            : null,
        };
      },
    );

    if (!sourceHospital) {
      throw new DomainException('NOT_FOUND', '发送院区信息不存在', HttpStatus.NOT_FOUND);
    }
    if (!recipientHospital || !recipientHospital.rsaPublicKey) {
      throw new DomainException(
        'NOT_FOUND',
        `接收院区/汇总中心（${dto.recipientHospitalCode}）未登记 RSA-OAEP 加密公钥`,
        HttpStatus.NOT_FOUND,
      );
    }

    const { payload, withdrawnResearchCodes } = await this.database.withHospitalTx(
      user.hospitalId,
      async (tx) => {
        const allPatRows = await tx
          .select()
          .from(patients)
          .where(eq(patients.hospitalId, user.hospitalId));
        const allPats = allPatRows.map((r) =>
          SyncMapper.patientToDomain(r as unknown as Record<string, unknown>),
        );

        const withdrawn = allPats.filter((p) => !p.consentResearch).map((p) => p.researchCode);
        const consentedPats = allPats.filter((p) => p.consentResearch);
        const consentedPatIds = new Set(consentedPats.map((p) => p.id));

        const allVisitRows = await tx
          .select()
          .from(visits)
          .where(eq(visits.hospitalId, user.hospitalId));
        const filteredVisits = allVisitRows
          .map((r) => SyncMapper.visitToDomain(r as unknown as Record<string, unknown>))
          .filter((v) => {
            if (!consentedPatIds.has(v.patientId)) return false;
            if (dto.dateFrom && v.visitDate < dto.dateFrom) return false;
            if (dto.dateTo && v.visitDate > dto.dateTo) return false;
            return true;
          });
        const validVisitIds = new Set(filteredVisits.map((v) => v.id));

        const allAssessRows = await tx
          .select()
          .from(assessments)
          .where(eq(assessments.hospitalId, user.hospitalId));
        const filteredAssess = allAssessRows
          .map((r) => SyncMapper.assessmentToDomain(r as unknown as Record<string, unknown>))
          .filter((a) => validVisitIds.has(a.visitId));

        const svRows = await tx.select().from(scaleVersions);
        const svMap = new Map(svRows.map((s) => [s.id, s.version]));

        const scoreRows = await tx
          .select()
          .from(assessmentScores)
          .where(eq(assessmentScores.hospitalId, user.hospitalId));
        const scoreMap = new Map(
          scoreRows.map((r) => {
            const s = SyncMapper.assessmentScoreToDomain(r as unknown as Record<string, unknown>);
            return [s.assessmentId, s] as const;
          }),
        );

        const ansRows = await tx
          .select()
          .from(answerEvents)
          .where(
            and(eq(answerEvents.hospitalId, user.hospitalId), eq(answerEvents.isCurrent, true)),
          );
        const answersByAssess = new Map<
          string,
          ExchangeDatasetPayload['assessments'][number]['answers']
        >();
        for (const r of ansRows) {
          const ev = SyncMapper.answerEventToDomain(r as unknown as Record<string, unknown>);
          if (ev.itemCode.startsWith('__')) continue;
          const list = answersByAssess.get(ev.assessmentId) ?? [];
          list.push({
            itemCode: ev.itemCode,
            answerStatus: ev.answerStatus,
            rawValue: ev.rawValue,
            itemScore: ev.itemScore,
            promptLevel: ev.promptLevel,
            responseMs: ev.responseMs,
          });
          answersByAssess.set(ev.assessmentId, list);
        }

        // 强制经 Zod strict 白名单过滤，彻底杜绝任何 PII 漏网
        const whitelistedPayload: ExchangeDatasetPayload = ExchangeDatasetPayloadSchema.parse({
          patients: consentedPats.map((p) => ({
            id: p.id,
            researchCode: p.researchCode,
            gender: p.gender,
            birthYear: p.birthYear,
            eduYears: p.eduYears,
            eduLevel: p.eduLevel,
            consentResearch: p.consentResearch,
          })),
          visits: filteredVisits.map((v) => ({
            id: v.id,
            patientId: v.patientId,
            visitNo: v.visitNo,
            visitCode: v.visitCode,
            visitDate: v.visitDate,
            ageAtVisit: v.ageAtVisit,
            bundleCode: v.bundleCode,
            status: v.status,
          })),
          assessments: filteredAssess.map((a) => {
            const sc = scoreMap.get(a.id);
            return {
              id: a.id,
              visitId: a.visitId,
              patientId: a.patientId,
              scaleCode: a.scaleCode,
              scaleVersion: svMap.get(a.scaleVersionId) ?? '2.0.0',
              deliveryMode: a.deliveryMode,
              status: a.status,
              signedHash: a.signedHash,
              signedAt: a.signedAt,
              score: sc
                ? {
                    totalScore: sc.totalScore,
                    exactFraction: sc.exactFraction,
                    subscoresJson: sc.subscoresJson,
                    cutoffFlag: sc.cutoffFlag,
                    needsReview: sc.needsReview,
                    engineVersion: sc.engineVersion,
                  }
                : null,
              answers: answersByAssess.get(a.id) ?? [],
            };
          }),
        });

        return { payload: whitelistedPayload, withdrawnResearchCodes: withdrawn };
      },
    );

    const packageId = generateUuidV7();
    const totalAnswers = payload.assessments.reduce((acc, a) => acc + a.answers.length, 0);
    const manifest: ExchangePackageManifest = {
      packageId,
      projectCode: dto.projectCode,
      sourceHospitalId: sourceHospital.id,
      sourceHospitalCode: sourceHospital.code,
      exportedAt: nowIso(),
      engineVersion: SCALE_ENGINE_VERSION,
      ...(dto.dateFrom ? { dateFrom: dto.dateFrom } : {}),
      ...(dto.dateTo ? { dateTo: dto.dateTo } : {}),
      recordCounts: {
        patients: payload.patients.length,
        visits: payload.visits.length,
        assessments: payload.assessments.length,
        answers: totalAnswers,
      },
      withdrawnResearchCodes,
    };

    const envelope = sealExchangePackage({
      manifest,
      payload,
      recipientRsaPublicKeyPem: recipientHospital.rsaPublicKey,
      senderEd25519PrivateKeyPem: this.config.crypto.signingPrivateKeyPem,
      signingKeyId: this.config.crypto.signingKeyId,
      enforcePiiScan: true,
    });

    await this.auditService.appendStandalone({
      hospitalId: user.hospitalId,
      actorId: user.userId,
      deviceId: user.deviceId,
      actionType: 'exchange.export',
      targetType: 'exchange_package',
      targetId: packageId,
      diffSummaryJson: {
        recipientHospitalCode: dto.recipientHospitalCode,
        recordCounts: manifest.recordCounts,
        withdrawnCount: withdrawnResearchCodes.length,
      },
      clientIp,
    });

    return envelope;
  }

  async importPackage(
    user: AuthenticatedUser,
    dto: ImportExchangePackageRequest,
    clientIp: string | null,
  ): Promise<ImportExchangePackageResponse> {
    const env = dto.envelope;

    // 1. 检查发件院区登记的 Ed25519 验签公钥
    const sourceHospital = await this.database.withSystemBypassTx(async (tx) => {
      const rows = await tx
        .select()
        .from(hospitals)
        .where(eq(hospitals.code, env.sourceHospitalCode))
        .limit(1);
      return rows[0]
        ? SyncMapper.hospitalToDomain(rows[0] as unknown as Record<string, unknown>)
        : null;
    });

    if (!sourceHospital || !sourceHospital.publicKey) {
      throw new DomainException(
        'SIGNATURE_INVALID',
        `未知或未登记 Ed25519 验签公钥的发送院区：${env.sourceHospitalCode}`,
        HttpStatus.FORBIDDEN,
      );
    }

    // 2. 防重放检查（Cache + 内存集合）
    const replayKey = `exchange:imported:${env.packageId}`;
    const alreadySeenInCache = await this.cache.get(replayKey);
    if (alreadySeenInCache || this.importedPackageIds.has(env.packageId)) {
      throw new DomainException(
        'PACKAGE_REPLAY_DETECTED',
        `交换包 packageId=${env.packageId} 已导入过，拒绝重放`,
        HttpStatus.CONFLICT,
      );
    }

    // 3. 先验 Ed25519 签名再解密（防篡改、防伪造、防压缩炸弹 + 白名单校验）
    let opened;
    try {
      opened = openExchangePackage<ExchangeDatasetPayload>({
        envelope: env,
        senderEd25519PublicKeyPem: sourceHospital.publicKey,
        recipientRsaPrivateKeyPem: this.config.crypto.exchangeRsaPrivateKeyPem,
        seenPackageIds: this.importedPackageIds,
        payloadSchema: ExchangeDatasetPayloadSchema,
      });
    } catch (err) {
      if (err instanceof CryptoError) {
        if (err.code === 'REPLAY_DETECTED') {
          throw new DomainException('PACKAGE_REPLAY_DETECTED', err.message, HttpStatus.CONFLICT);
        }
        if (err.code === 'SIGNATURE_INVALID') {
          throw new DomainException('SIGNATURE_INVALID', err.message, HttpStatus.FORBIDDEN);
        }
        throw new DomainException('VALIDATION_ERROR', err.message, HttpStatus.UNPROCESSABLE_ENTITY);
      }
      throw err;
    }

    const now = nowIso();
    const { manifest, payload } = opened;

    // 4. 在系统事务内按源院区 hospitalId 幂等合并脱敏记录，隔离病案号绝不串人
    const counts = await this.database.withSystemBypassTx(async (tx) => {
      // 获取一个归属源院或当前操作者的合法用户作为导入外键锚点
      const srcUsers = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.hospitalId, sourceHospital.id))
        .limit(1);
      const importActorId = srcUsers[0]?.id ?? user.userId;

      const svRows = await tx.select().from(scaleVersions);
      const svIdByCodeVer = new Map(svRows.map((s) => [`${s.scaleCode}@${s.version}`, s.id]));
      const svIdByCode = new Map(svRows.map((s) => [s.scaleCode, s.id]));

      let importedPatients = 0;
      for (const pat of payload.patients) {
        // 以 researchCode 派生跨院隔离占位 localMrn，保证绝不与本院真实病案号冲突
        const syntheticMrn = `EXT-${sourceHospital.code}-${pat.researchCode.slice(0, 12)}`;
        await tx
          .insert(patients)
          .values({
            id: pat.id,
            hospitalId: sourceHospital.id,
            localMrn: syntheticMrn,
            researchCode: pat.researchCode,
            gender: pat.gender,
            birthYear: pat.birthYear,
            eduYears: pat.eduYears,
            eduLevel: pat.eduLevel,
            defaultInformantRelation: null,
            consentResearch: pat.consentResearch,
            consentWithdrawnAt: null,
            version: 1,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing({ target: patients.id });
        importedPatients += 1;
      }

      // 应用撤回研究授权清单：将撤回患者逻辑移出多中心科研统计口径
      let withdrawnCount = 0;
      for (const researchCode of manifest.withdrawnResearchCodes) {
        await tx
          .update(patients)
          .set({
            consentResearch: false,
            consentWithdrawnAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(patients.hospitalId, sourceHospital.id),
              eq(patients.researchCode, researchCode),
            ),
          );
        withdrawnCount += 1;
      }

      let importedVisits = 0;
      for (const vis of payload.visits) {
        await tx
          .insert(visits)
          .values({
            id: vis.id,
            hospitalId: sourceHospital.id,
            patientId: vis.patientId,
            visitNo: vis.visitNo,
            visitCode: vis.visitCode,
            visitDate: vis.visitDate,
            ageAtVisit: vis.ageAtVisit,
            bundleCode: vis.bundleCode,
            informantRelation: null,
            status: vis.status,
            version: 1,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing({ target: visits.id });
        importedVisits += 1;
      }

      let importedAssessments = 0;
      for (const assess of payload.assessments) {
        const scaleVersionId =
          svIdByCodeVer.get(`${assess.scaleCode}@${assess.scaleVersion}`) ??
          svIdByCode.get(assess.scaleCode);
        if (!scaleVersionId) continue;

        await tx
          .insert(assessments)
          .values({
            id: assess.id,
            hospitalId: sourceHospital.id,
            visitId: assess.visitId,
            patientId: assess.patientId,
            scaleVersionId,
            scaleCode: assess.scaleCode,
            raterId: importActorId,
            secondRaterId: null,
            reviewerId: null,
            deliveryMode: assess.deliveryMode,
            status: assess.status,
            lastItemCode: null,
            pausedAt: null,
            elapsedMs: 0,
            signedHash: assess.signedHash,
            signedSignature: null,
            signedAt: assess.signedAt,
            version: 1,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing({ target: assessments.id });

        if (assess.score) {
          await tx
            .insert(assessmentScores)
            .values({
              id: generateUuidV7(),
              hospitalId: sourceHospital.id,
              assessmentId: assess.id,
              scaleCode: assess.scaleCode,
              totalScore: assess.score.totalScore,
              exactFraction: assess.score.exactFraction,
              subscoresJson: assess.score.subscoresJson,
              cutoffFlag: assess.score.cutoffFlag,
              needsReview: assess.score.needsReview,
              engineVersion: assess.score.engineVersion,
              computedAt: now,
            })
            .onConflictDoNothing({ target: assessmentScores.assessmentId });
        }

        for (const ans of assess.answers) {
          const existingAns = await tx
            .select({ id: answerEvents.id })
            .from(answerEvents)
            .where(
              and(
                eq(answerEvents.assessmentId, assess.id),
                eq(answerEvents.itemCode, ans.itemCode),
                eq(answerEvents.isCurrent, true),
              ),
            )
            .limit(1);
          if (!existingAns[0]) {
            await tx.insert(answerEvents).values({
              id: generateUuidV7(),
              hospitalId: sourceHospital.id,
              assessmentId: assess.id,
              itemCode: ans.itemCode,
              answerStatus: ans.answerStatus,
              rawValue: ans.rawValue,
              itemScore: ans.itemScore,
              promptLevel: ans.promptLevel,
              responseMs: ans.responseMs,
              isCurrent: true,
              actorId: importActorId,
              createdAt: now,
            });
          }
        }
        importedAssessments += 1;
      }

      return { importedPatients, importedVisits, importedAssessments, withdrawnCount };
    });

    this.importedPackageIds.add(env.packageId);
    await this.cache.set(replayKey, now, 30 * 24 * 3600);

    await this.auditService.appendStandalone({
      hospitalId: user.hospitalId,
      actorId: user.userId,
      deviceId: user.deviceId,
      actionType: 'exchange.import',
      targetType: 'exchange_package',
      targetId: env.packageId,
      diffSummaryJson: {
        sourceHospitalCode: env.sourceHospitalCode,
        ...counts,
      },
      clientIp,
    });

    return {
      packageId: env.packageId,
      sourceHospitalCode: env.sourceHospitalCode,
      ...counts,
      importedAt: now,
    };
  }
}
