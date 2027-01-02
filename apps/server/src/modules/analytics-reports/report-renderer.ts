import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { existsSync } from 'node:fs';
import {
  CLINICAL_BUNDLE_LABELS,
  type Assessment,
  type AssessmentScore,
  type EmrSummaryResponse,
  type Patient,
  type Visit,
} from '@ad/shared-types';

export interface VisitReportInput {
  hospitalName: string;
  patient: Pick<
    Patient,
    'id' | 'localMrn' | 'researchCode' | 'gender' | 'birthYear' | 'eduYears' | 'eduLevel'
  >;
  patientDisplayName?: string;
  visit: Visit;
  assessments: Array<{
    assessment: Assessment;
    scaleName: string;
    score: AssessmentScore | null;
    raterName?: string;
    reviewerName?: string;
  }>;
}

export interface DatasetExportRow {
  hospitalCode: string;
  researchCode: string;
  localMrn?: string;
  gender: string;
  birthYear: number;
  eduYears: number;
  eduLevel: string;
  visitCode: string;
  visitDate: string;
  ageAtVisit: number;
  scaleCode: string;
  status: string;
  totalScore: string | null;
  exactFraction: string | null;
  cutoffFlag: string | null;
  needsReview: boolean;
  signedAt: string | null;
}

const EDU_LEVEL_LABELS: Record<string, string> = {
  illiterate_or_primary: '小学及以下（≤6年）',
  middle_or_high: '中学（7–12年）',
  college_plus: '大学及以上（>12年）',
};

const GENDER_LABELS: Record<string, string> = {
  male: '男',
  female: '女',
  unknown: '不详',
};

const STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  in_progress: '进行中',
  submitted: '待复核',
  signed: '已签核',
  returned: '已退回',
  conflict: '存在冲突',
};

const CUTOFF_FLAG_LABELS: Record<string, string> = {
  normal: '参考范围内',
  impaired: '低于参考界值',
  borderline: '临界关注',
  scd_positive: '提示主观认知下降',
  dementia_risk: '提示显著认知受损风险',
  needs_review_amb01: '存在规则冲突，需医师确认',
  needs_review_amb04: '存在边界歧义，需医师确认',
  insufficient_items: '有效题项不足',
  symptoms_present: '存在相关症状',
  no_symptoms: '未见明显症状',
  none: '未见异常',
  possible: '可疑异常',
  definite: '明确异常',
  obvious: '明显异常',
  questionable: '可疑异常',
  mild: '轻度',
  moderate: '中度',
  severe: '重度',
  normal_0: 'CDR 0（无损伤）',
  'questionable_0.5': 'CDR 0.5（可疑）',
  mild_1: 'CDR 1（轻度）',
  moderate_2: 'CDR 2（中度）',
  severe_3: 'CDR 3（重度）',
  cdr_0: 'CDR 0（无损伤）',
  'cdr_0.5': 'CDR 0.5（可疑）',
  cdr_1: 'CDR 1（轻度）',
  cdr_2: 'CDR 2（中度）',
  cdr_3: 'CDR 3（重度）',
  mci_reference: '提示轻度认知障碍关注',
  mci_ad_reference: '提示认知明显下降关注',
  ad_reference: '提示显著日常认知下降',
  very_good: '睡眠质量很好',
  fairly_good: '睡眠质量较好',
  fairly_bad: '睡眠质量较差',
  very_bad: '睡眠质量很差',
  poor_sleep: '睡眠质量欠佳',
  rbd_positive: '提示快动眼睡眠行为关注',
  rbd_positive_general: '提示快动眼睡眠行为关注',
  rbd_positive_pd: '提示合并帕金森相关睡眠关注',
  mild_sleepiness: '轻度日间嗜睡',
  moderate_sleepiness: '中度日间嗜睡',
  severe_sleepiness: '重度日间嗜睡',
  excessive_sleepiness: '日间嗜睡关注',
  mild_depression: '轻度抑郁倾向',
  moderate_depression: '中度抑郁倾向',
  severe_depression: '重度抑郁倾向',
  possible_depression: '提示抑郁关注',
  left_handed: '左利手',
  right_handed: '右利手',
  ambidextrous: '双利手',
  mixed_handed: '混合利手',
};

export function formatCutoffFlagLabel(flag: string | null | undefined): string | null {
  if (!flag) return null;
  if (CUTOFF_FLAG_LABELS[flag]) return CUTOFF_FLAG_LABELS[flag];
  if (flag.startsWith('below_cutoff_')) {
    const numStr = flag.slice('below_cutoff_'.length);
    if (numStr.length > 0 && Number.isFinite(Number(numStr))) {
      return `低于参考界值（${numStr}分）`;
    }
  }
  return flag;
}

function findSystemChineseFont(): string | null {
  const candidates = [
    'C:\\Windows\\Fonts\\msyh.ttc',
    'C:\\Windows\\Fonts\\simhei.ttf',
    'C:\\Windows\\Fonts\\simsun.ttc',
    '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
    '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc',
    '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',
  ];
  for (const fontPath of candidates) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- 固定系统字体白名单列表
    if (existsSync(fontPath)) {
      return fontPath;
    }
  }
  return null;
}

export function formatEmrSummary(input: VisitReportInput): EmrSummaryResponse {
  const now = new Date().toISOString();
  const genderLabel = GENDER_LABELS[input.patient.gender] ?? input.patient.gender;
  const eduLabel = EDU_LEVEL_LABELS[input.patient.eduLevel] ?? input.patient.eduLevel;
  const bundleLabel = input.visit.bundleCode
    ? CLINICAL_BUNDLE_LABELS[input.visit.bundleCode]
    : '自定义评估组合';

  const scoreLines = input.assessments.map((entry) => {
    const scoreText =
      entry.score?.totalScore !== null && entry.score?.totalScore !== undefined
        ? `${entry.score.totalScore}${entry.score.exactFraction ? `（精确分数 ${entry.score.exactFraction}）` : ''}`
        : '暂未得出总分';
    const flags: string[] = [];
    const cutoffLabel = formatCutoffFlagLabel(entry.score?.cutoffFlag);
    if (cutoffLabel) flags.push(cutoffLabel);
    if (entry.score?.needsReview && !cutoffLabel?.includes('需医师确认')) {
      flags.push('需临床复核确认');
    }
    flags.push(STATUS_LABELS[entry.assessment.status] ?? entry.assessment.status);
    return `- ${entry.scaleName}：${scoreText}（${flags.join('，')}）`;
  });

  const plainText = [
    `【${input.hospitalName} · 认知评估摘要】`,
    `病案号：${input.patient.localMrn} | 性别：${genderLabel} | 访视年龄：${input.visit.ageAtVisit}岁 | 受教育：${input.patient.eduYears}年（${eduLabel}）`,
    `访视编号：${input.visit.visitCode} | 访视日期：${input.visit.visitDate} | 评估套餐：${bundleLabel} | 知情者：${input.visit.informantRelation ?? '无/未记录'}`,
    '量表结果：',
    ...(scoreLines.length > 0 ? scoreLines : ['- 本次访视暂无已记录量表']),
    '注：本摘要仅用于门诊记录与临床参考，具体临床诊断由接诊医师综合判断。',
  ].join('\n');

  const familyMemoText = [
    `【${input.hospitalName} · 复诊与居家照护备忘卡】`,
    `就诊日期：${input.visit.visitDate} | 访视编号：${input.visit.visitCode}`,
    `本次已完成 ${input.assessments.length} 项记忆与日常生活评估。`,
    '居家照护与复诊提示：',
    '1. 请保持规律作息、均衡饮食与适度散步，鼓励老人参与力所能及的日常沟通。',
    '2. 重要服药、复诊时间与日常日程可使用大字备忘本或药盒协助提醒，避免催促指责。',
    '3. 若近期出现走失风险、夜间明显躁动或情绪低落，请及时携本卡至记忆门诊复诊。',
    '4. 建议按医生嘱托于 6 个月后复查认知随访，复诊时请由熟悉日常情况的家属陪同。',
  ].join('\n');

  return {
    visitId: input.visit.id,
    generatedAt: now,
    plainText,
    familyMemoText,
  };
}

export async function renderReportPdf(
  input: VisitReportInput,
  reportType: 'clinical' | 'family_memo',
): Promise<Buffer> {
  const summary = formatEmrSummary(input);

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      info: {
        Title:
          reportType === 'clinical'
            ? `${input.hospitalName} 临床认知评估摘要单`
            : `${input.hospitalName} 复诊与居家照护备忘卡`,
        Author: input.hospitalName,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const fontPath = findSystemChineseFont();
    let useChineseFont = false;
    if (fontPath) {
      try {
        doc.registerFont('CJK', fontPath);
        doc.font('CJK');
        useChineseFont = true;
      } catch {
        // 个别 .ttc 字体在无字族名时回退默认字体，保证离线环境稳定输出合法 PDF
        doc.font('Helvetica');
      }
    }

    const safeText = (cn: string, asciiFallback: string): string =>
      useChineseFont ? cn : asciiFallback;

    doc
      .fontSize(16)
      .fillColor('#1D1D1F')
      .text(
        reportType === 'clinical'
          ? safeText(
              `${input.hospitalName} · 临床认知评估摘要单`,
              'Clinical Cognitive Assessment Summary',
            )
          : safeText(`${input.hospitalName} · 复诊与居家照护备忘卡`, 'Follow-up & Home Care Memo'),
      );
    doc.moveDown(0.5);
    doc
      .fontSize(10)
      .fillColor('#6E6E73')
      .text(
        `Visit: ${input.visit.visitCode} | Date: ${input.visit.visitDate} | MRN: ${input.patient.localMrn} | Age: ${input.visit.ageAtVisit}`,
      );
    doc.moveDown(1);

    doc.fontSize(11).fillColor('#1D1D1F');
    if (reportType === 'clinical') {
      if (useChineseFont) {
        doc.text(summary.plainText, { lineGap: 4 });
      } else {
        for (const item of input.assessments) {
          doc.text(
            `- ${item.assessment.scaleCode}: score=${item.score?.totalScore ?? 'N/A'} (status=${item.assessment.status}, needsReview=${String(item.score?.needsReview ?? false)})`,
          );
        }
      }
      doc.moveDown(1.5);
      doc
        .fontSize(10)
        .fillColor('#6E6E73')
        .text(
          safeText(
            '复核医师签名：____________________    日期：____________________',
            'Reviewer Signature: ____________________    Date: ____________________',
          ),
        );
    } else if (useChineseFont) {
      doc.text(summary.familyMemoText, { lineGap: 5 });
    } else {
      doc.text(
        `Completed ${input.assessments.length} assessments on ${input.visit.visitDate}. Follow up in 6 months with primary caregiver.`,
      );
    }

    doc.end();
  });
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function renderDatasetExport(
  rows: readonly DatasetExportRow[],
  format: 'csv' | 'xlsx' | 'spss_csv',
  deidentified: boolean,
): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
  const columns: Array<{ header: string; key: keyof DatasetExportRow }> = [
    { header: 'hospital_code', key: 'hospitalCode' },
    { header: 'research_code', key: 'researchCode' },
    ...(!deidentified ? [{ header: 'local_mrn', key: 'localMrn' as const }] : []),
    { header: 'gender', key: 'gender' },
    { header: 'birth_year', key: 'birthYear' },
    { header: 'edu_years', key: 'eduYears' },
    { header: 'edu_level', key: 'eduLevel' },
    { header: 'visit_code', key: 'visitCode' },
    { header: 'visit_date', key: 'visitDate' },
    { header: 'age_at_visit', key: 'ageAtVisit' },
    { header: 'scale_code', key: 'scaleCode' },
    { header: 'status', key: 'status' },
    { header: 'total_score', key: 'totalScore' },
    { header: 'exact_fraction', key: 'exactFraction' },
    { header: 'cutoff_flag', key: 'cutoffFlag' },
    { header: 'needs_review', key: 'needsReview' },
    { header: 'signed_at', key: 'signedAt' },
  ];

  const stamp = new Date().toISOString().slice(0, 10);

  if (format === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('assessments');
    sheet.columns = columns.map((c) => ({ header: c.header, key: c.key, width: 18 }));
    for (const row of rows) {
      sheet.addRow(row);
    }
    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `ad-dataset-${stamp}.xlsx`,
    };
  }

  const headerLine = columns.map((c) => c.header).join(',');
  const dataLines = rows.map((row) =>
    columns
      .map((c) => {
        const raw = row[c.key];
        // SPSS 友好格式：布尔值转 0/1
        if (format === 'spss_csv' && typeof raw === 'boolean') {
          return raw ? '1' : '0';
        }
        return escapeCsvCell(raw);
      })
      .join(','),
  );
  // UTF-8 BOM 确保 Windows Excel 与 SPSS 打开中文无乱码
  const csvText = `\uFEFF${[headerLine, ...dataLines].join('\r\n')}\r\n`;

  return {
    buffer: Buffer.from(csvText, 'utf8'),
    contentType: 'text/csv; charset=utf-8',
    filename: format === 'spss_csv' ? `ad-dataset-spss-${stamp}.csv` : `ad-dataset-${stamp}.csv`,
  };
}
