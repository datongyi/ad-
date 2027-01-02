import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, lte, type SQL } from 'drizzle-orm';
import { SyncMapper } from '@ad/db';
import {
  assessmentScores,
  assessments,
  hospitals,
  patients,
  syncOutboxConflicts,
  visits,
  type AnyPgDrizzleDb,
} from '@ad/db/pg';
import { getScaleDefinition } from '@ad/scale-engine';
import type {
  AnalyticsSummaryResponse,
  AssessmentSearchRow,
  EmrSummaryResponse,
  ExportDatasetRequest,
  SearchAssessmentsQuery,
} from '@ad/shared-types';
import { DomainException } from '../../common/errors.js';
import type { AuthenticatedUser } from '../../common/types.js';
import { DatabaseService } from '../../infrastructure/database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  formatEmrSummary,
  renderDatasetExport,
  renderReportPdf,
  type DatasetExportRow,
  type VisitReportInput,
} from './report-renderer.js';

@Injectable()
export class AnalyticsReportsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  async searchAssessments(
    user: AuthenticatedUser,
    query: SearchAssessmentsQuery,
  ): Promise<{ items: AssessmentSearchRow[]; total: number; page: number; pageSize: number }> {
    const crossHospital = user.roleCode === 'researcher' && !query.hospitalId;
    const targetHospitalId =
      user.roleCode === 'researcher' && query.hospitalId ? query.hospitalId : user.hospitalId;

    const runQuery = async (tx: AnyPgDrizzleDb) => {
      const aConditions: SQL[] = [];
      if (!crossHospital) {
        aConditions.push(eq(assessments.hospitalId, targetHospitalId));
      }
      if (query.scaleCode) aConditions.push(eq(assessments.scaleCode, query.scaleCode));
      if (query.status) aConditions.push(eq(assessments.status, query.status));

      const assessRows = await tx
        .select()
        .from(assessments)
        .where(aConditions.length > 0 ? and(...aConditions) : undefined)
        .orderBy(desc(assessments.updatedAt));

      const scoreRows = await tx
        .select()
        .from(assessmentScores)
        .where(!crossHospital ? eq(assessmentScores.hospitalId, targetHospitalId) : undefined);
      const patientRows = await tx
        .select()
        .from(patients)
        .where(!crossHospital ? eq(patients.hospitalId, targetHospitalId) : undefined);
      const visitRows = await tx
        .select()
        .from(visits)
        .where(!crossHospital ? eq(visits.hospitalId, targetHospitalId) : undefined);

      const scoreMap = new Map(
        scoreRows.map((r) => {
          const s = SyncMapper.assessmentScoreToDomain(r as unknown as Record<string, unknown>);
          return [s.assessmentId, s] as const;
        }),
      );
      const patientMap = new Map(
        patientRows.map((r) => {
          const p = SyncMapper.patientToDomain(r as unknown as Record<string, unknown>);
          return [p.id, p] as const;
        }),
      );
      const visitMap = new Map(
        visitRows.map((r) => {
          const v = SyncMapper.visitToDomain(r as unknown as Record<string, unknown>);
          return [v.id, v] as const;
        }),
      );

      const kw = query.keyword?.trim().toLowerCase();
      const matched: AssessmentSearchRow[] = [];

      for (const rawAssess of assessRows) {
        const assessment = SyncMapper.assessmentToDomain(
          rawAssess as unknown as Record<string, unknown>,
        );
        const patient = patientMap.get(assessment.patientId);
        const visit = visitMap.get(assessment.visitId);
        if (!patient || !visit) continue;
        // 研究员视角自动过滤撤回科研授权的患者
        if (user.roleCode === 'researcher' && !patient.consentResearch) continue;

        if (query.dateFrom && visit.visitDate < query.dateFrom) continue;
        if (query.dateTo && visit.visitDate > query.dateTo) continue;

        const score = scoreMap.get(assessment.id) ?? null;
        if (query.minScore !== undefined || query.maxScore !== undefined) {
          if (!score || score.totalScore === null) continue;
          const num = Number(score.totalScore);
          if (Number.isNaN(num)) continue;
          if (query.minScore !== undefined && num < query.minScore) continue;
          if (query.maxScore !== undefined && num > query.maxScore) continue;
        }

        if (kw) {
          const hay =
            user.roleCode === 'researcher'
              ? `${patient.researchCode} ${visit.visitCode} ${assessment.scaleCode}`.toLowerCase()
              : `${patient.localMrn} ${patient.researchCode} ${visit.visitCode} ${assessment.scaleCode}`.toLowerCase();
          if (!hay.includes(kw)) continue;
        }

        matched.push({
          assessment,
          score,
          patient: {
            id: patient.id,
            localMrn: user.roleCode === 'researcher' ? 'DEIDENTIFIED' : patient.localMrn,
            researchCode: patient.researchCode,
            gender: patient.gender,
            birthYear: patient.birthYear,
            eduLevel: patient.eduLevel,
          },
          visit: {
            id: visit.id,
            visitCode: visit.visitCode,
            visitDate: visit.visitDate,
            ageAtVisit: visit.ageAtVisit,
            bundleCode: visit.bundleCode,
          },
        });
      }

      const total = matched.length;
      const offset = (query.page - 1) * query.pageSize;
      return {
        items: matched.slice(offset, offset + query.pageSize),
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    };

    return crossHospital
      ? this.database.withSystemBypassTx(runQuery)
      : this.database.withHospitalTx(targetHospitalId, runQuery);
  }

  async getSummary(
    user: AuthenticatedUser,
    dateFrom?: string,
    dateTo?: string,
  ): Promise<AnalyticsSummaryResponse> {
    const crossHospital = user.roleCode === 'researcher';

    const runSummary = async (tx: AnyPgDrizzleDb): Promise<AnalyticsSummaryResponse> => {
      const hospFilter = !crossHospital ? user.hospitalId : undefined;

      const patRows = await tx
        .select()
        .from(patients)
        .where(hospFilter ? eq(patients.hospitalId, hospFilter) : undefined);
      const validPatients = patRows
        .map((r) => SyncMapper.patientToDomain(r as unknown as Record<string, unknown>))
        .filter((p) => (crossHospital ? p.consentResearch : true));
      const allowedPatientIds = new Set(validPatients.map((p) => p.id));

      const visitConditions: SQL[] = [];
      if (hospFilter) visitConditions.push(eq(visits.hospitalId, hospFilter));
      if (dateFrom) visitConditions.push(gte(visits.visitDate, dateFrom));
      if (dateTo) visitConditions.push(lte(visits.visitDate, dateTo));

      const visitRows = await tx
        .select()
        .from(visits)
        .where(visitConditions.length > 0 ? and(...visitConditions) : undefined);
      const validVisits = visitRows
        .map((r) => SyncMapper.visitToDomain(r as unknown as Record<string, unknown>))
        .filter((v) => allowedPatientIds.has(v.patientId));
      const allowedVisitIds = new Set(validVisits.map((v) => v.id));

      const assessRows = await tx
        .select()
        .from(assessments)
        .where(hospFilter ? eq(assessments.hospitalId, hospFilter) : undefined);
      const validAssess = assessRows
        .map((r) => SyncMapper.assessmentToDomain(r as unknown as Record<string, unknown>))
        .filter((a) => allowedVisitIds.has(a.visitId));

      const scoreRows = await tx
        .select()
        .from(assessmentScores)
        .where(hospFilter ? eq(assessmentScores.hospitalId, hospFilter) : undefined);
      const scoreMap = new Map(
        scoreRows.map((r) => {
          const s = SyncMapper.assessmentScoreToDomain(r as unknown as Record<string, unknown>);
          return [s.assessmentId, s] as const;
        }),
      );

      const conflictRows = await tx
        .select({ id: syncOutboxConflicts.id })
        .from(syncOutboxConflicts)
        .where(
          and(
            ...(hospFilter ? [eq(syncOutboxConflicts.hospitalId, hospFilter)] : []),
            eq(syncOutboxConflicts.recordType, 'conflict'),
            eq(syncOutboxConflicts.status, 'conflict'),
          ),
        );

      let signedAssessments = 0;
      let pendingReviewCount = 0;
      let completedAssessments = 0;
      const byScaleAcc = new Map<
        string,
        { count: number; scoreSum: number; scoreCount: number; needsReviewCount: number }
      >();

      for (const a of validAssess) {
        if (a.status === 'signed') signedAssessments += 1;
        if (a.status === 'submitted') pendingReviewCount += 1;
        if (a.status === 'submitted' || a.status === 'signed') completedAssessments += 1;

        const bucket = byScaleAcc.get(a.scaleCode) ?? {
          count: 0,
          scoreSum: 0,
          scoreCount: 0,
          needsReviewCount: 0,
        };
        bucket.count += 1;
        const sc = scoreMap.get(a.id);
        if (sc) {
          if (sc.totalScore !== null && !Number.isNaN(Number(sc.totalScore))) {
            bucket.scoreSum += Number(sc.totalScore);
            bucket.scoreCount += 1;
          }
          if (sc.needsReview) {
            bucket.needsReviewCount += 1;
          }
        }
        byScaleAcc.set(a.scaleCode, bucket);
      }

      const completionRate =
        validAssess.length > 0 ? Number((completedAssessments / validAssess.length).toFixed(4)) : 0;

      const byScale = Array.from(byScaleAcc.entries())
        .map(([scaleCode, b]) => ({
          scaleCode,
          count: b.count,
          avgScore: b.scoreCount > 0 ? Number((b.scoreSum / b.scoreCount).toFixed(2)) : null,
          needsReviewCount: b.needsReviewCount,
        }))
        .sort((a, b) => b.count - a.count);

      return {
        totalPatients: validPatients.length,
        totalVisits: validVisits.length,
        totalAssessments: validAssess.length,
        signedAssessments,
        pendingReviewCount,
        openConflictCount: conflictRows.length,
        completionRate,
        byScale,
      };
    };

    return crossHospital
      ? this.database.withSystemBypassTx(runSummary)
      : this.database.withHospitalTx(user.hospitalId, runSummary);
  }

  async getVisitEmrSummary(user: AuthenticatedUser, visitId: string): Promise<EmrSummaryResponse> {
    const input = await this.loadVisitReportInput(user.hospitalId, visitId);
    return formatEmrSummary(input);
  }

  async generateVisitPdf(
    user: AuthenticatedUser,
    visitId: string,
    reportType: 'clinical' | 'family_memo',
  ): Promise<Buffer> {
    const input = await this.loadVisitReportInput(user.hospitalId, visitId);
    return renderReportPdf(input, reportType);
  }

  async exportDataset(
    user: AuthenticatedUser,
    dto: ExportDatasetRequest,
    clientIp: string | null,
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    // 研究员导出强制白名单脱敏，绝不放行病案号
    const deidentified = user.roleCode === 'researcher' ? true : dto.deidentified;
    const crossHospital = user.roleCode === 'researcher';

    const rows = await (crossHospital
      ? this.database.withSystemBypassTx((tx) =>
          this.collectExportRows(tx, undefined, dto, deidentified),
        )
      : this.database.withHospitalTx(user.hospitalId, (tx) =>
          this.collectExportRows(tx, user.hospitalId, dto, deidentified),
        ));

    await this.auditService.appendStandalone({
      hospitalId: user.hospitalId,
      actorId: user.userId,
      deviceId: user.deviceId,
      actionType: 'report.export',
      targetType: 'dataset',
      targetId: null,
      diffSummaryJson: {
        format: dto.format,
        deidentified,
        rowCount: rows.length,
      },
      clientIp,
    });

    return renderDatasetExport(rows, dto.format, deidentified);
  }

  private async collectExportRows(
    tx: AnyPgDrizzleDb,
    hospitalId: string | undefined,
    dto: ExportDatasetRequest,
    deidentified: boolean,
  ): Promise<DatasetExportRow[]> {
    const hospRows = await tx
      .select()
      .from(hospitals)
      .where(hospitalId ? eq(hospitals.id, hospitalId) : undefined);
    const hospCodeMap = new Map(hospRows.map((h) => [h.id, h.code]));

    const patRows = await tx
      .select()
      .from(patients)
      .where(hospitalId ? eq(patients.hospitalId, hospitalId) : undefined);
    const patMap = new Map(
      patRows.map((r) => {
        const p = SyncMapper.patientToDomain(r as unknown as Record<string, unknown>);
        return [p.id, p] as const;
      }),
    );

    const visitRows = await tx
      .select()
      .from(visits)
      .where(hospitalId ? eq(visits.hospitalId, hospitalId) : undefined);
    const visitMap = new Map(
      visitRows.map((r) => {
        const v = SyncMapper.visitToDomain(r as unknown as Record<string, unknown>);
        return [v.id, v] as const;
      }),
    );

    const assessRows = await tx
      .select()
      .from(assessments)
      .where(hospitalId ? eq(assessments.hospitalId, hospitalId) : undefined)
      .orderBy(asc(assessments.createdAt));

    const scoreRows = await tx
      .select()
      .from(assessmentScores)
      .where(hospitalId ? eq(assessmentScores.hospitalId, hospitalId) : undefined);
    const scoreMap = new Map(
      scoreRows.map((r) => {
        const s = SyncMapper.assessmentScoreToDomain(r as unknown as Record<string, unknown>);
        return [s.assessmentId, s] as const;
      }),
    );

    const allowedScales = dto.scaleCodes ? new Set(dto.scaleCodes) : null;
    const output: DatasetExportRow[] = [];

    for (const raw of assessRows) {
      const a = SyncMapper.assessmentToDomain(raw as unknown as Record<string, unknown>);
      if (allowedScales && !allowedScales.has(a.scaleCode)) continue;

      const pat = patMap.get(a.patientId);
      const vis = visitMap.get(a.visitId);
      if (!pat || !vis) continue;
      if (deidentified && !pat.consentResearch) continue;
      if (dto.dateFrom && vis.visitDate < dto.dateFrom) continue;
      if (dto.dateTo && vis.visitDate > dto.dateTo) continue;

      const sc = scoreMap.get(a.id);
      output.push({
        hospitalCode: hospCodeMap.get(a.hospitalId) ?? 'UNKNOWN',
        researchCode: pat.researchCode,
        ...(!deidentified ? { localMrn: pat.localMrn } : {}),
        gender: pat.gender,
        birthYear: pat.birthYear,
        eduYears: pat.eduYears,
        eduLevel: pat.eduLevel,
        visitCode: vis.visitCode,
        visitDate: vis.visitDate,
        ageAtVisit: vis.ageAtVisit,
        scaleCode: a.scaleCode,
        status: a.status,
        totalScore: sc?.totalScore ?? null,
        exactFraction: sc?.exactFraction ?? null,
        cutoffFlag: sc?.cutoffFlag ?? null,
        needsReview: sc?.needsReview ?? false,
        signedAt: a.signedAt,
      });
    }

    return output;
  }

  private async loadVisitReportInput(
    hospitalId: string,
    visitId: string,
  ): Promise<VisitReportInput> {
    return this.database.withHospitalTx(hospitalId, async (tx) => {
      const hospRows = await tx
        .select()
        .from(hospitals)
        .where(eq(hospitals.id, hospitalId))
        .limit(1);
      const hospName = hospRows[0]?.name ?? '记忆门诊';

      const vRows = await tx
        .select()
        .from(visits)
        .where(and(eq(visits.hospitalId, hospitalId), eq(visits.id, visitId)))
        .limit(1);
      if (!vRows[0]) {
        throw new DomainException('NOT_FOUND', '访视记录不存在', HttpStatus.NOT_FOUND);
      }
      const visit = SyncMapper.visitToDomain(vRows[0] as unknown as Record<string, unknown>);

      const pRows = await tx
        .select()
        .from(patients)
        .where(and(eq(patients.hospitalId, hospitalId), eq(patients.id, visit.patientId)))
        .limit(1);
      if (!pRows[0]) {
        throw new DomainException('NOT_FOUND', '患者主档不存在', HttpStatus.NOT_FOUND);
      }
      const patient = SyncMapper.patientToDomain(pRows[0] as unknown as Record<string, unknown>);

      const aRows = await tx
        .select()
        .from(assessments)
        .where(and(eq(assessments.hospitalId, hospitalId), eq(assessments.visitId, visitId)))
        .orderBy(asc(assessments.createdAt));

      const scoreRows = await tx
        .select()
        .from(assessmentScores)
        .where(eq(assessmentScores.hospitalId, hospitalId));
      const scoreMap = new Map(
        scoreRows.map((r) => {
          const s = SyncMapper.assessmentScoreToDomain(r as unknown as Record<string, unknown>);
          return [s.assessmentId, s] as const;
        }),
      );

      return {
        hospitalName: hospName,
        patient,
        visit,
        assessments: aRows.map((r) => {
          const assessment = SyncMapper.assessmentToDomain(r as unknown as Record<string, unknown>);
          const def = getScaleDefinition(assessment.scaleCode);
          return {
            assessment,
            scaleName: def?.scaleName ?? assessment.scaleCode,
            score: scoreMap.get(assessment.id) ?? null,
          };
        }),
      };
    });
  }
}
