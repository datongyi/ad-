import { describe, expect, it } from 'vitest';
import { and, desc, eq, sql } from '@ad/db';
import {
  assessmentScores as pgAssessmentScores,
  assessments as pgAssessments,
  createPgliteClient,
  hospitals as pgHospitals,
  patients as pgPatients,
  syncOutboxConflicts as pgSyncOutboxConflicts,
  withHospitalTx,
  withSystemBypassTx,
} from '@ad/db/pg';
import { seedDemoCohortToPg } from '../../scripts/datasets/pg-seeder.js';

describe('Phase 1 Multi-Hospital 1,000-Patient Longitudinal Demo Cohort & Query Latency Verification', () => {
  it('seeds 1,000+ patients across 3 hospitals via @ad/scale-engine with 0 illegal scores and fast indexed queries (<150ms)', async () => {
    const pgHandle = await createPgliteClient({ runMigrations: true });
    try {
      const report = await seedDemoCohortToPg(pgHandle.db, {
        patientCount: 1000,
        includeGolden: true,
        answerEventMode: 'showcase',
      });

      expect(report.hospitalsSeeded).toBe(3);
      expect(report.patientsInserted).toBeGreaterThanOrEqual(1000);
      expect(report.visitsInserted).toBeGreaterThanOrEqual(2000);
      expect(report.assessmentsInserted).toBeGreaterThanOrEqual(10000);
      expect(report.conflictsInserted).toBeGreaterThanOrEqual(20);
      expect(report.cdrAmb01Inserted).toBeGreaterThanOrEqual(5);

      const allHospitals = await withSystemBypassTx(pgHandle.db, async (tx) =>
        tx.select().from(pgHospitals),
      );
      expect(allHospitals).toHaveLength(3);
      const hosp1 = allHospitals.find((h) => h.code === 'HOSP-001') ?? allHospitals[0]!;

      // 1. Verify zero illegal medical scores (e.g., SCD-Q9 <= 9, MMSE <= 30, MoCA-B <= 30, CDR-SB <= 18)
      const illegalScores = await withSystemBypassTx(pgHandle.db, async (tx) =>
        tx
          .select({
            scaleCode: pgAssessmentScores.scaleCode,
            totalScore: pgAssessmentScores.totalScore,
          })
          .from(pgAssessmentScores)
          .where(
            sql`(${pgAssessmentScores.scaleCode} = 'scd_q9' AND CAST(${pgAssessmentScores.totalScore} AS NUMERIC) > 9)
                OR (${pgAssessmentScores.scaleCode} IN ('mmse', 'mocab') AND CAST(${pgAssessmentScores.totalScore} AS NUMERIC) > 30)
                OR (${pgAssessmentScores.scaleCode} = 'cdr' AND CAST(${pgAssessmentScores.totalScore} AS NUMERIC) > 18)`,
          ),
      );
      expect(illegalScores).toEqual([]);

      // 2. Measure tenant-scoped indexed search latency under PG 17.5 RLS across 11,000+ assessments
      const searchTimings: number[] = [];
      for (let i = 0; i < 10; i += 1) {
        const t0 = performance.now();
        const page = await withHospitalTx(pgHandle.db, hosp1.id, async (tx) =>
          tx
            .select({
              assessmentId: pgAssessments.id,
              status: pgAssessments.status,
              scaleCode: pgAssessmentScores.scaleCode,
              totalScore: pgAssessmentScores.totalScore,
            })
            .from(pgAssessments)
            .innerJoin(pgAssessmentScores, eq(pgAssessmentScores.assessmentId, pgAssessments.id))
            .where(
              and(
                eq(pgAssessments.hospitalId, hosp1.id),
                eq(pgAssessmentScores.scaleCode, 'mocab'),
              ),
            )
            .orderBy(desc(pgAssessments.updatedAt))
            .limit(20),
        );
        searchTimings.push(performance.now() - t0);
        expect(page.length).toBeGreaterThan(0);
      }
      searchTimings.sort((a, b) => a - b);
      const p95Ms = searchTimings[Math.floor(searchTimings.length * 0.95)] ?? searchTimings[0]!;
      expect(p95Ms).toBeLessThan(150);

      // 3. Verify open conflicts & CDR AMB-01 needs_review records are queryable inside Hospital 1 RLS
      const hospStats = await withHospitalTx(pgHandle.db, hosp1.id, async (tx) => {
        const patients = await tx.select({ id: pgPatients.id }).from(pgPatients);
        const openConflicts = await tx
          .select({ id: pgSyncOutboxConflicts.id })
          .from(pgSyncOutboxConflicts)
          .where(
            and(
              eq(pgSyncOutboxConflicts.recordType, 'conflict'),
              eq(pgSyncOutboxConflicts.status, 'conflict'),
            ),
          );
        const needsReview = await tx
          .select({ id: pgAssessmentScores.id })
          .from(pgAssessmentScores)
          .where(eq(pgAssessmentScores.needsReview, true));
        return {
          patientCount: patients.length,
          openConflictCount: openConflicts.length,
          needsReviewCount: needsReview.length,
        };
      });

      expect(hospStats.patientCount).toBeGreaterThan(200);
      expect(hospStats.patientCount).toBeLessThan(report.patientsInserted);
      expect(hospStats.openConflictCount).toBeGreaterThan(0);
      expect(hospStats.needsReviewCount).toBeGreaterThan(0);
    } finally {
      await pgHandle.close();
    }
  }, 60_000);
});
