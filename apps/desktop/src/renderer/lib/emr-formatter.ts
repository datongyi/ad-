import type { EduLevelCode, GenderCode } from '@ad/shared-types';
import type { ClinicalReportScaleRow } from '../components';

const GENDER_CN: Record<GenderCode, string> = {
  male: '男',
  female: '女',
  unknown: '未注明',
};

const EDU_CN: Record<EduLevelCode, string> = {
  illiterate_or_primary: '小学及以下',
  middle_or_high: '中学',
  college_plus: '大学及以上',
};

export interface EmrSummaryFormatInput {
  patientName: string;
  localMrn: string;
  gender: GenderCode;
  age: number;
  eduLevel: EduLevelCode;
  eduYears: number;
  visitDate: string;
  informantRelation?: string | null;
  scaleRows: ClinicalReportScaleRow[];
}

/**
 * 本地离线确定性生成可直接 Ctrl+V 粘贴进医院 HIS / 电子病历的纯文本摘要
 */
export function formatStructuredEmrSummary(input: EmrSummaryFormatInput): string {
  const header = `【神经内科认知评估摘要】${input.patientName}（${GENDER_CN[input.gender]}，${input.age}岁，教育${input.eduYears}年/${EDU_CN[input.eduLevel]}，病案号 ${input.localMrn}，访视日期 ${input.visitDate}，知情者：${input.informantRelation ?? '无'}）`;
  const parts = input.scaleRows.map((row) => {
    const scoreStr =
      row.totalScore !== null && row.totalScore !== undefined
        ? row.maxScore
          ? `${row.totalScore}/${row.maxScore}`
          : `${row.totalScore}`
        : '未完成';
    const extra: string[] = [];
    if (row.exactFraction) extra.push(`精确${row.exactFraction}`);
    if (row.cutoffLabel) extra.push(row.cutoffLabel);
    if (row.needsReview) extra.push('待复核裁决');
    return extra.length > 0
      ? `${row.scaleName} ${scoreStr}（${extra.join('，')}）`
      : `${row.scaleName} ${scoreStr}`;
  });
  return `${header}：${parts.join('；')}。`;
}
