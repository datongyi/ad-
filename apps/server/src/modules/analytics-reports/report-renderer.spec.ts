import { describe, expect, it } from 'vitest';
import { v7 as uuidv7 } from 'uuid';
import {
  formatCutoffFlagLabel,
  formatEmrSummary,
  renderDatasetExport,
  renderReportPdf,
  type VisitReportInput,
} from './report-renderer.js';

function createSampleReportInput(): VisitReportInput {
  const hospitalId = uuidv7();
  const patientId = uuidv7();
  const visitId = uuidv7();
  const assessmentId = uuidv7();
  const now = new Date().toISOString();

  return {
    hospitalName: '知衡示范神经内科医院',
    patient: {
      id: patientId,
      localMrn: 'MRN-2026-0001',
      researchCode: 'a'.repeat(64),
      gender: 'female',
      birthYear: 1954,
      eduYears: 9,
      eduLevel: 'middle_or_high',
    },
    visit: {
      id: visitId,
      hospitalId,
      patientId,
      visitNo: 1,
      visitCode: 'V-BL-001',
      visitDate: '2026-04-18',
      ageAtVisit: 72,
      bundleCode: 'screening_basic',
      informantRelation: '配偶',
      status: 'completed',
      version: 1,
      createdAt: now,
      updatedAt: now,
    },
    assessments: [
      {
        scaleName: '蒙特利尔认知评估基础版（MoCA-B）',
        assessment: {
          id: assessmentId,
          hospitalId,
          visitId,
          patientId,
          scaleVersionId: uuidv7(),
          scaleCode: 'mocab',
          raterId: uuidv7(),
          secondRaterId: null,
          reviewerId: uuidv7(),
          deliveryMode: 'dual_wired',
          status: 'signed',
          lastItemCode: null,
          pausedAt: null,
          elapsedMs: 620000,
          signedHash: 'b'.repeat(64),
          signedSignature: 'sig',
          signedAt: now,
          version: 2,
          createdAt: now,
          updatedAt: now,
        },
        score: {
          id: uuidv7(),
          hospitalId,
          assessmentId,
          scaleCode: 'mocab',
          totalScore: '21',
          exactFraction: null,
          subscoresJson: { memory: 3 },
          cutoffFlag: 'below_cutoff_22',
          needsReview: false,
          engineVersion: '2.0.0',
          computedAt: now,
        },
      },
    ],
  };
}

describe('report-renderer', () => {
  it('formats HIS/EMR summary text with natural Chinese cutoff labels and warm family care memo', () => {
    const summary = formatEmrSummary(createSampleReportInput());
    expect(summary.plainText).toContain('MRN-2026-0001');
    expect(summary.plainText).toContain('MoCA-B');
    expect(summary.plainText).toContain('21');
    expect(summary.plainText).toContain('低于参考界值（22分）');
    expect(summary.plainText).not.toContain('below_cutoff_22');
    expect(summary.familyMemoText).toContain('复诊与居家照护备忘卡');
    expect(summary.familyMemoText).not.toContain('痴呆');

    expect(formatCutoffFlagLabel('scd_positive')).toBe('提示主观认知下降');
    expect(formatCutoffFlagLabel('impaired')).toBe('低于参考界值');
    expect(formatCutoffFlagLabel('normal')).toBe('参考范围内');
    expect(formatCutoffFlagLabel('needs_review_amb01')).toBe('存在规则冲突，需医师确认');
    expect(formatCutoffFlagLabel('insufficient_items')).toBe('有效题项不足');
  });

  it('renders valid A4 clinical and family memo PDFs', async () => {
    const input = createSampleReportInput();
    const clinicalPdf = await renderReportPdf(input, 'clinical');
    const familyPdf = await renderReportPdf(input, 'family_memo');
    expect(clinicalPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(familyPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(clinicalPdf.length).toBeGreaterThan(500);
    expect(familyPdf.length).toBeGreaterThan(500);
  });

  it('exports deidentified CSV, SPSS CSV (0/1 booleans), and XLSX buffers', async () => {
    const rows = [
      {
        hospitalCode: 'HOSP-001',
        researchCode: 'a'.repeat(64),
        localMrn: 'MRN-2026-0001',
        gender: 'female',
        birthYear: 1954,
        eduYears: 9,
        eduLevel: 'middle_or_high',
        visitCode: 'V-BL-001',
        visitDate: '2026-04-18',
        ageAtVisit: 72,
        scaleCode: 'adas_cog',
        status: 'signed',
        totalScore: '12.67',
        exactFraction: '5/3',
        cutoffFlag: null,
        needsReview: true,
        signedAt: '2026-04-18T10:00:00.000Z',
      },
    ];

    const deidCsv = await renderDatasetExport(rows, 'csv', true);
    const csvStr = deidCsv.buffer.toString('utf8');
    expect(csvStr).not.toContain('local_mrn');
    expect(csvStr).toContain('5/3');

    const spssCsv = await renderDatasetExport(rows, 'spss_csv', false);
    const spssStr = spssCsv.buffer.toString('utf8');
    expect(spssStr).toContain('local_mrn');
    expect(spssStr).toContain(',1,2026-04-18T10:00:00.000Z');

    const xlsx = await renderDatasetExport(rows, 'xlsx', true);
    // XLSX is a ZIP archive starting with PK\x03\x04
    expect(xlsx.buffer.subarray(0, 2).toString('ascii')).toBe('PK');
  });
});
