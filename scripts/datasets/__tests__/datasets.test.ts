import { describe, expect, it } from 'vitest';
import { decryptPatientPii, verifyAuditChain } from '@ad/crypto';
import { SyncMapper, eq } from '@ad/db';
import {
  assessmentScores,
  auditLogs,
  createPgliteClient,
  hospitals,
  patientPii,
  patients,
  syncOutboxConflicts,
  withHospitalTx,
  withSystemBypassTx,
} from '@ad/db/pg';
import { SCALE_CODES, SCALE_ENGINE_VERSION, evaluateScaleByCode } from '@ad/scale-engine';
import { ANSWER_STATUSES, type VisitContextSnapshot } from '@ad/shared-types';
import { parseAuthoritativeCohortCsv } from '../cohort-importer.js';
import { CANONICAL_26_SCALES } from '../norms.js';
import { DEFAULT_DEV_PII_KEY, seedDemoCohortToPg } from '../pg-seeder.js';
import { generateDemoCohortDataset, generateGolden60Dataset } from '../synthetic-generator.js';

describe('Phase 1 clinical datasets, @ad/scale-engine scoring & PGlite 17.5 bulk seeder', () => {
  it('generates 60 golden assessments covering all 26 scales, 10 answer statuses & exact clinical ambiguities via @ad/scale-engine', () => {
    const golden = generateGolden60Dataset();
    expect(golden.engineVersion).toBe(SCALE_ENGINE_VERSION);
    expect(golden.stats.assessmentCount).toBe(60);
    expect(golden.stats.coveredScaleCodes).toHaveLength(SCALE_CODES.length);

    const seenStatuses = new Set<string>();
    const byTag = new Map<
      string,
      (typeof golden.patients)[number]['visits'][number]['assessments'][number]
    >();

    for (const p of golden.patients) {
      for (const v of p.visits) {
        for (const a of v.assessments) {
          expect(a.engineVersion).toBe(SCALE_ENGINE_VERSION);
          byTag.set(a.caseTag, a);
          for (const ans of a.answers) {
            seenStatuses.add(ans.answerStatus);
          }
        }
      }
    }

    for (const st of ANSWER_STATUSES) {
      expect(seenStatuses.has(st)).toBe(true);
    }

    // 校验 @ad/scale-engine 正向计算出的精确临床边界
    const cdrAmb01 = byTag.get('G27_cdr_amb01_conflict');
    expect(cdrAmb01?.totalScore).toBe('2');
    expect(cdrAmb01?.needsReview).toBe(true);
    expect(cdrAmb01?.cutoffFlag).toBe('needs_review_amb01');

    const gdsRev = byTag.get('G28_gds15_reverse_items');
    expect(gdsRev?.totalScore).toBe('5');

    const ecogZero = byTag.get('G29_ecog_zero_denominator');
    expect(ecogZero?.totalScore).toBeNull();
    expect(ecogZero?.cutoffFlag).toBe('insufficient_items');

    const adasFrac = byTag.get('G31_adas_exact_fraction_conflict');
    expect(adasFrac?.subscoresJson['q1_exact_fraction']).toBe('5/3');
    expect(adasFrac?.exactFraction).not.toBeNull();
    expect(adasFrac?.hasConflict).toBe(true);
    expect(adasFrac?.conflictDetail?.localPayloadJson).not.toEqual(
      adasFrac?.conflictDetail?.serverPayloadJson,
    );

    const moca19 = byTag.get('G32_mocab_cutoff_primary_19');
    const moca22 = byTag.get('G33_mocab_cutoff_middle_22');
    const moca24 = byTag.get('G34_mocab_cutoff_college_24');
    expect(moca19?.totalScore).toBe('19');
    expect(moca19?.subscoresJson['education_bonus']).toBe(0);
    expect(moca19?.cutoffFlag).toBe('impaired');
    expect(moca22?.totalScore).toBe('22');
    expect(moca22?.cutoffFlag).toBe('impaired');
    expect(moca24?.totalScore).toBe('24');
    expect(moca24?.cutoffFlag).toBe('impaired');
  });

  it('generates 1,000 multi-hospital longitudinal patients with 100% @ad/scale-engine parity and zero illegal scores', () => {
    const demo = generateDemoCohortDataset({ patientCount: 1000 });
    expect(demo.stats.patientCount).toBe(1000);
    expect(demo.stats.visitCount).toBeGreaterThan(1800);
    expect(demo.stats.assessmentCount).toBeGreaterThan(10000);
    expect(demo.stats.cdrAmb01Count).toBeGreaterThan(0);
    expect(demo.stats.conflictCount).toBeGreaterThan(0);

    const hospitalCounts = new Map<string, number>();
    const metaMap = new Map(CANONICAL_26_SCALES.map((m) => [m.scaleCode, m]));

    for (let pIdx = 0; pIdx < demo.patients.length; pIdx += 1) {
      const p = demo.patients[pIdx]!;
      hospitalCounts.set(p.hospitalCode, (hospitalCounts.get(p.hospitalCode) ?? 0) + 1);

      for (const v of p.visits) {
        const ctx: VisitContextSnapshot = {
          visitDate: v.visitDate,
          ageAtVisit: v.ageAtVisit,
          gender: p.gender,
          eduYears: p.eduYears,
          eduLevel: p.eduLevel,
          informantRelation: v.informantRelation,
        };

        for (const a of v.assessments) {
          const meta = metaMap.get(a.scaleCode);
          expect(meta).toBeDefined();
          if (a.totalScore !== null && meta && meta.maxScore !== null) {
            const num = Number(a.totalScore);
            expect(Number.isFinite(num)).toBe(true);
            expect(num).toBeGreaterThanOrEqual(meta.minScore);
            expect(num).toBeLessThanOrEqual(meta.maxScore);
            if (a.scaleCode === 'cdr') {
              expect(Math.round(num * 2) / 2).toBe(num);
            }
          }

          // 对前 25 位患者的全部评估独立重跑 evaluateScaleByCode 核验 100% 一致
          if (pIdx < 25) {
            const reEval = evaluateScaleByCode(
              a.scaleCode,
              a.answers.map((item) => ({
                itemCode: item.itemCode,
                answerStatus: item.answerStatus,
                rawValue: item.rawValue,
                promptLevel: item.promptLevel,
                responseMs: item.responseMs,
              })),
              ctx,
            );
            expect(a.totalScore).toBe(reEval.totalScore);
            expect(a.exactFraction).toBe(reEval.exactFraction);
            expect(a.cutoffFlag).toBe(reEval.cutoffFlag);
            expect(a.needsReview).toBe(reEval.needsReview);
          }
        }
      }
    }

    // 验证 3 家模拟医院均有合理患者分布
    expect(hospitalCounts.get('HOSP-001')).toBeGreaterThan(300);
    expect(hospitalCounts.get('HOSP-HS')).toBeGreaterThan(250);
    expect(hospitalCounts.get('HOSP-SQ')).toBeGreaterThan(120);
  });

  it('bulk-seeds embedded PostgreSQL 17.5 (PGlite) idempotently with RLS isolation, encrypted PII & valid audit hash chain', async () => {
    const handle = await createPgliteClient();
    try {
      const report1 = await seedDemoCohortToPg(handle.db, {
        patientCount: 60,
        includeGolden: true,
        answerEventMode: 'all',
      });
      expect(report1.hospitalsSeeded).toBe(3);
      expect(report1.scalesSeeded).toBe(26);
      expect(report1.patientsInserted).toBe(63);
      expect(report1.cdrAmb01Inserted).toBeGreaterThanOrEqual(2);
      expect(report1.conflictsInserted).toBeGreaterThanOrEqual(2);

      // 二次执行幂等验证：绝不重复插患者
      const report2 = await seedDemoCohortToPg(handle.db, {
        patientCount: 60,
        includeGolden: true,
      });
      expect(report2.patientsInserted).toBe(0);

      // 查询 HOSP-001 院区，验证 RLS 隔离 + CDR AMB-01 + 并发冲突 + AES-256-GCM PII 可解 + 审计哈希链有效
      const hospRows = await withSystemBypassTx(handle.db, async (tx) =>
        tx.select().from(hospitals).where(eq(hospitals.code, 'HOSP-001')),
      );
      const hosp001Id = hospRows[0]?.id;
      expect(hosp001Id).toBeDefined();

      const hospSummary = await withHospitalTx(handle.db, hosp001Id!, async (tx) => {
        const pats = await tx.select().from(patients);
        const pii = await tx.select().from(patientPii).limit(1);
        const ambScores = await tx
          .select()
          .from(assessmentScores)
          .where(eq(assessmentScores.needsReview, true));
        const conflicts = await tx
          .select()
          .from(syncOutboxConflicts)
          .where(eq(syncOutboxConflicts.recordType, 'conflict'));
        const audits = await tx.select().from(auditLogs);
        return { pats, pii, ambScores, conflicts, audits };
      });

      expect(hospSummary.pats.length).toBeGreaterThan(0);
      expect(hospSummary.pats.every((p) => p.hospitalId === hosp001Id)).toBe(true);
      expect(hospSummary.ambScores.length).toBeGreaterThan(0);
      expect(hospSummary.conflicts.length).toBeGreaterThan(0);

      const firstPii = SyncMapper.patientPiiToDomain(
        hospSummary.pii[0] as unknown as Record<string, unknown>,
      );
      const decrypted = decryptPatientPii(firstPii, { 1: DEFAULT_DEV_PII_KEY });
      expect(decrypted.fullName.length).toBeGreaterThan(0);
      expect(decrypted.birthDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      const mappedAudits = hospSummary.audits.map((row) =>
        SyncMapper.auditLogToDomain(row as unknown as Record<string, unknown>),
      );
      const chainRes = verifyAuditChain(mappedAudits);
      expect(chainRes.valid).toBe(true);
    } finally {
      await handle.close();
    }
  });

  it('imports ADNI, NACC UDS (10-state missing codes) and OASIS-3 CSVs while blocking PII columns', () => {
    const adniCsv = [
      'RID,VISCODE,EXAMDATE,AGE,PTGENDER,PTEDUCAT,DX_BL,MMSE,MOCA,CDRSB,ADAS13,FAQ,姓名,phone',
      '1001,bl,2025-06-01,74.2,Female,12,LMCI,26,22,1.5,16.33,4,张三,13800138000',
    ].join('\n');
    const adniRes = parseAuthoritativeCohortCsv(adniCsv, 'adni');
    expect(adniRes.importedRows).toHaveLength(1);
    expect(adniRes.blockedPiiColumns).toEqual(['姓名', 'phone']);
    expect(
      adniRes.importedRows[0]?.scores.find((s) => s.scaleCode === 'mocab')?.harmonizationTag,
    ).toBe('MoCA-Original-NOT-MoCA-B');

    const naccCsv = [
      'NACCID,VISITNUM,VISITYR,VISITMO,VISITDAY,NACCAGE,SEX,EDUC,NACCMMSE,MOCATOTS,CDRSUM,GDS,FAQ',
      'NACC001,1,2025,5,12,78,2,12,24,95,2.5,98,88',
      'NACC002,2,2025,7,20,81,1,6,97,-4,4.0,5,96',
    ].join('\n');
    const naccRes = parseAuthoritativeCohortCsv(naccCsv, 'nacc');
    expect(naccRes.importedRows).toHaveLength(2);
    expect(naccRes.importedRows[0]?.scores.find((s) => s.scaleCode === 'mocab')?.answerStatus).toBe(
      'unable',
    );
    expect(naccRes.importedRows[0]?.scores.find((s) => s.scaleCode === 'gds15')?.answerStatus).toBe(
      'refused',
    );
    expect(naccRes.importedRows[0]?.scores.find((s) => s.scaleCode === 'faq')?.answerStatus).toBe(
      'skipped_by_rule',
    );
    expect(naccRes.importedRows[1]?.scores.find((s) => s.scaleCode === 'mmse')?.answerStatus).toBe(
      'interrupted',
    );
    expect(naccRes.importedRows[1]?.scores.find((s) => s.scaleCode === 'mocab')?.answerStatus).toBe(
      'not_asked',
    );

    const oasisCsv = [
      'OASISID,DAYS_TO_VISIT,AGEATENTRY,GENDER,EDUC,MMSE,SUMBOX,DX1',
      'OAS30001,365,72,F,16,28,0.5,AD Dementia',
    ].join('\n');
    const oasisRes = parseAuthoritativeCohortCsv(oasisCsv, 'oasis3');
    expect(oasisRes.importedRows).toHaveLength(1);
    expect(oasisRes.importedRows[0]?.visitCode).toBe('m12');
  });
});
