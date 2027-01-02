import {
  deriveEduLevel,
  type AnswerStatus,
  type EduLevelCode,
  type GenderCode,
} from '@ad/shared-types';

export type SupportedCohortFormat = 'adni' | 'nacc' | 'oasis3';

export interface ImportedCohortRow {
  sourceCohort: SupportedCohortFormat;
  sourceSubjectId: string;
  visitCode: string;
  visitDate: string | null;
  age: number | null;
  gender: GenderCode;
  eduYears: number | null;
  eduLevel: EduLevelCode | null;
  diagnosisLabel: string | null;
  scores: Array<{
    scaleCode: string;
    harmonizationTag: string;
    answerStatus: AnswerStatus;
    totalScore: number | null;
  }>;
}

export interface CohortImportReport {
  sourceCohort: SupportedCohortFormat;
  importedRows: ImportedCohortRow[];
  skippedRowCount: number;
  blockedPiiColumns: string[];
  warnings: string[];
}

/**
 * 防泄密敏感列黑名单：检测到直接身份字段立即剥离并告警，严禁真实 PII 混入科研导入表
 */
const FORBIDDEN_PII_COLUMN_PATTERNS: readonly RegExp[] = [
  /^(full_?name|patient_?name|name|姓名)$/i,
  /^(id_?card|ssn|national_?id|身份证号?)$/i,
  /^(phone|mobile|tel|telephone|手机号?|联系电话)$/i,
  /^(address|home_?address|住址|家庭住址)$/i,
  /^(wechat|微信|email|邮箱)$/i,
  /^(birth_?date|dob|出生日期)$/i,
];

/**
 * NACC UDS v3/v4 特殊缺失码无损映射至本系统唯一 10 态 AnswerStatus
 */
export function mapNaccMissingCode(raw: string | undefined): {
  answerStatus: AnswerStatus;
  numericValue: number | null;
} {
  if (raw === undefined) {
    return { answerStatus: 'not_asked', numericValue: null };
  }
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed.toUpperCase() === 'NA' || trimmed.toUpperCase() === 'NULL') {
    return { answerStatus: 'not_asked', numericValue: null };
  }
  const num = Number(trimmed);
  if (Number.isNaN(num)) {
    return { answerStatus: 'unknown', numericValue: null };
  }
  if (num === -4) return { answerStatus: 'not_asked', numericValue: null };
  if (num === 88 || num === 888) return { answerStatus: 'skipped_by_rule', numericValue: null };
  if (num === 95 || num === 96 || num === 995 || num === 996) {
    return { answerStatus: 'unable', numericValue: null };
  }
  if (num === 97 || num === 997) return { answerStatus: 'interrupted', numericValue: null };
  if (num === 98 || num === 998) return { answerStatus: 'refused', numericValue: null };
  if (num === 99 || num === 999 || num === -1) {
    return { answerStatus: 'unknown', numericValue: null };
  }
  return { answerStatus: 'answered', numericValue: num };
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function parseGender(raw: string | undefined): GenderCode {
  if (!raw) return 'unknown';
  const v = raw.trim().toLowerCase();
  if (v === 'male' || v === 'm' || v === '1' || v === '男') return 'male';
  if (v === 'female' || v === 'f' || v === '2' || v === '女') return 'female';
  return 'unknown';
}

function parseOptionalNumber(raw: string | undefined): number | null {
  if (!raw || raw.trim() === '' || raw.trim().toUpperCase() === 'NA') return null;
  const n = Number(raw.trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * 标准本地离线权威队列 CSV 导入器（支持 ADNI ADNIMERGE、NACC UDS v3/v4、OASIS-3）：
 * - 100% 本地解析，绝不上传公网
 * - 自动拦截直接 PII 列
 * - 严格标注跨版本量纲（如 MoCA-Original vs MoCA-B、ADAS-13 vs ADAS-Cog12），严防统计混算
 */
export function parseAuthoritativeCohortCsv(
  csvText: string,
  format: SupportedCohortFormat,
): CohortImportReport {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const lines = cleanText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    return {
      sourceCohort: format,
      importedRows: [],
      skippedRowCount: 0,
      blockedPiiColumns: [],
      warnings: ['CSV 文件为空或仅含表头'],
    };
  }

  const rawHeaders = parseCsvLine(lines[0] ?? '');
  const blockedPiiColumns: string[] = [];
  const safeColumnIndexes: Array<{ header: string; index: number }> = [];

  rawHeaders.forEach((header, index) => {
    if (FORBIDDEN_PII_COLUMN_PATTERNS.some((pattern) => pattern.test(header))) {
      blockedPiiColumns.push(header);
    } else {
      safeColumnIndexes.push({ header, index });
    }
  });

  const warnings: string[] = [];
  if (blockedPiiColumns.length > 0) {
    warnings.push(
      `检测到直接身份隐私列 [${blockedPiiColumns.join(', ')}]，已自动物理剥离，严禁导入科研库`,
    );
  }

  const importedRows: ImportedCohortRow[] = [];
  let skippedRowCount = 0;

  for (let rowIdx = 1; rowIdx < lines.length; rowIdx += 1) {
    const rawValues = parseCsvLine(lines[rowIdx] ?? '');
    const record: Record<string, string> = {};
    for (const col of safeColumnIndexes) {
      record[col.header.toUpperCase()] = rawValues[col.index] ?? '';
    }

    if (format === 'adni') {
      const rid = record['RID'];
      if (!rid) {
        skippedRowCount += 1;
        continue;
      }
      const eduYears = parseOptionalNumber(record['PTEDUCAT']);
      const scores: ImportedCohortRow['scores'] = [];
      const pushAdniScore = (colName: string, scaleCode: string, tag: string, max: number) => {
        const val = parseOptionalNumber(record[colName]);
        if (val !== null && val >= 0 && val <= max) {
          scores.push({
            scaleCode,
            harmonizationTag: tag,
            answerStatus: 'answered',
            totalScore: val,
          });
        }
      };
      pushAdniScore('MMSE', 'mmse', 'MMSE-ADNI', 30);
      pushAdniScore('MOCA', 'mocab', 'MoCA-Original-NOT-MoCA-B', 30);
      pushAdniScore('CDRSB', 'cdr', 'CDR-SB-ADNI', 18);
      pushAdniScore('ADAS13', 'adas_cog', 'ADAS-13-0to85', 85);
      pushAdniScore('FAQ', 'faq', 'FAQ-ADNI', 30);

      importedRows.push({
        sourceCohort: 'adni',
        sourceSubjectId: `ADNI-${rid}`,
        visitCode: record['VISCODE'] || 'bl',
        visitDate: record['EXAMDATE'] ? record['EXAMDATE'].slice(0, 10) : null,
        age: parseOptionalNumber(record['AGE']),
        gender: parseGender(record['PTGENDER']),
        eduYears,
        eduLevel: eduYears !== null ? deriveEduLevel(eduYears) : null,
        diagnosisLabel: record['DX_BL'] || record['DX'] || null,
        scores,
      });
    } else if (format === 'nacc') {
      const naccId = record['NACCID'];
      if (!naccId) {
        skippedRowCount += 1;
        continue;
      }
      const eduMapped = mapNaccMissingCode(record['EDUC']);
      const eduYears = eduMapped.answerStatus === 'answered' ? eduMapped.numericValue : null;
      const scores: ImportedCohortRow['scores'] = [];

      const mapNaccField = (colName: string, scaleCode: string, tag: string, max: number) => {
        if (!(colName in record)) return;
        const mapped = mapNaccMissingCode(record[colName]);
        if (
          mapped.answerStatus === 'answered' &&
          mapped.numericValue !== null &&
          (mapped.numericValue < 0 || mapped.numericValue > max)
        ) {
          warnings.push(
            `NACC ${naccId} ${colName}=${mapped.numericValue} 超出合法区间 [0, ${max}]，标为 unknown`,
          );
          scores.push({
            scaleCode,
            harmonizationTag: tag,
            answerStatus: 'unknown',
            totalScore: null,
          });
          return;
        }
        scores.push({
          scaleCode,
          harmonizationTag: tag,
          answerStatus: mapped.answerStatus,
          totalScore: mapped.numericValue,
        });
      };

      mapNaccField('NACCMMSE', 'mmse', 'MMSE-NACC-UDS', 30);
      mapNaccField('MOCATOTS', 'mocab', 'MoCA-UDS-NOT-MoCA-B', 30);
      mapNaccField('CDRSUM', 'cdr', 'CDR-SB-NACC', 18);
      mapNaccField('GDS', 'gds15', 'GDS15-NACC', 15);
      mapNaccField('FAQ', 'faq', 'FAQ-NACC', 30);

      const yr = record['VISITYR'];
      const mo = record['VISITMO']?.padStart(2, '0');
      const dy = record['VISITDAY']?.padStart(2, '0');
      const visitDate = yr && mo && dy ? `${yr}-${mo}-${dy}` : null;

      importedRows.push({
        sourceCohort: 'nacc',
        sourceSubjectId: naccId,
        visitCode: record['VISITNUM'] ? `v${record['VISITNUM']}` : 'v1',
        visitDate,
        age: parseOptionalNumber(record['NACCAGE']),
        gender: parseGender(record['SEX']),
        eduYears,
        eduLevel: eduYears !== null ? deriveEduLevel(eduYears) : null,
        diagnosisLabel: record['NACCUDSD'] || null,
        scores,
      });
    } else {
      const oasisId = record['OASISID'];
      if (!oasisId) {
        skippedRowCount += 1;
        continue;
      }
      const scores: ImportedCohortRow['scores'] = [];
      const mmse = parseOptionalNumber(record['MMSE']);
      if (mmse !== null && mmse >= 0 && mmse <= 30) {
        scores.push({
          scaleCode: 'mmse',
          harmonizationTag: 'MMSE-OASIS3',
          answerStatus: 'answered',
          totalScore: mmse,
        });
      }
      const cdrSum = parseOptionalNumber(record['SUMBOX'] ?? record['CDRTOT']);
      if (cdrSum !== null && cdrSum >= 0 && cdrSum <= 18) {
        scores.push({
          scaleCode: 'cdr',
          harmonizationTag: 'CDR-WUSTL-OASIS3',
          answerStatus: 'answered',
          totalScore: cdrSum,
        });
      }

      const days = parseOptionalNumber(record['DAYS_TO_VISIT']);
      const months = days !== null ? Math.round(days / 30.44) : 0;

      importedRows.push({
        sourceCohort: 'oasis3',
        sourceSubjectId: oasisId,
        visitCode: months === 0 ? 'bl' : `m${String(months).padStart(2, '0')}`,
        visitDate: null,
        age: parseOptionalNumber(record['AGEATENTRY'] ?? record['AGE']),
        gender: parseGender(record['GENDER'] ?? record['M/F']),
        eduYears: parseOptionalNumber(record['EDUC']),
        eduLevel: (() => {
          const e = parseOptionalNumber(record['EDUC']);
          return e !== null ? deriveEduLevel(e) : null;
        })(),
        diagnosisLabel: record['DX1'] || null,
        scores,
      });
    }
  }

  return {
    sourceCohort: format,
    importedRows,
    skippedRowCount,
    blockedPiiColumns,
    warnings,
  };
}
