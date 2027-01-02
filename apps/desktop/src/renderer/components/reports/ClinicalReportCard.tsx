import * as React from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardCopy,
  FileHeart,
  Printer,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { EduLevelCode, GenderCode } from '@ad/shared-types';
import { Badge, StatusPill } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Progress } from '../ui/Progress';
import { cn } from '../ui/cn';
import { formatCutoffFlagLabel } from '../assessment/clinical-labels';

export interface ClinicalReportScaleRow {
  scaleCode: string;
  scaleName: string;
  totalScore: number | string | null;
  maxScore?: number | null;
  exactFraction?: string | null;
  cutoffLabel?: string | null;
  /** 'normal' | 'attention' | 'review' */
  tone?: 'normal' | 'attention' | 'review';
  previousScoreLabel?: string | null;
  deltaDirection?: 'up' | 'down' | 'flat';
  needsReview?: boolean;
  note?: string | null;
}

export interface ClinicalReportCardProps {
  hospitalName: string;
  visitDate: string;
  visitCode: string;
  patientName: string;
  localMrn: string;
  gender: GenderCode;
  age: number;
  eduLevel: EduLevelCode;
  eduYears?: number;
  informantRelation?: string | null;
  scaleRows: ClinicalReportScaleRow[];
  /** 生成好的结构化纯文本病历摘要（贴入医院 HIS / EMR） */
  emrPlainSummary: string;
  raterName?: string | null;
  reviewerName?: string | null;
  signedAt?: string | null;
  onCopyEmrSummary?: (plainText: string) => Promise<void> | void;
  onPrintClinicalReport?: () => void;
  onPrintFamilyMemo?: () => void;
  className?: string;
}

const GENDER_TEXT: Record<GenderCode, string> = {
  male: '男',
  female: '女',
  unknown: '未注明',
};

const EDU_TEXT: Record<EduLevelCode, string> = {
  illiterate_or_primary: '小学及以下',
  middle_or_high: '中学',
  college_plus: '大学及以上',
};

/**
 * Apple Health 风格 A4 临床评估摘要单卡片（含一键复制进病历、分模块得分条与参考界值）
 */
export function ClinicalReportCard({
  hospitalName,
  visitDate,
  visitCode,
  patientName,
  localMrn,
  gender,
  age,
  eduLevel,
  eduYears,
  informantRelation,
  scaleRows,
  emrPlainSummary,
  raterName,
  reviewerName,
  signedAt,
  onCopyEmrSummary,
  onPrintClinicalReport,
  onPrintFamilyMemo,
  className,
}: ClinicalReportCardProps): React.JSX.Element {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async (): Promise<void> => {
    if (onCopyEmrSummary) {
      await onCopyEmrSummary(emrPlainSummary);
    } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(emrPlainSummary);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Card className={cn('print-sheet flex flex-col gap-5 p-6', className)}>
      {/* 头部标题与操作按钮 */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/[0.08] pb-4">
        <div>
          <p className="text-[12px] font-medium text-[#6E6E73]">{hospitalName}</p>
          <h2 className="mt-0.5 text-[20px] font-semibold tracking-[-0.015em] text-[#1D1D1F]">
            神经内科认知评估临床摘要单
          </h2>
          <p className="mt-1 text-[12px] text-[#6E6E73] tabular-nums">
            访视日期：{visitDate} · 访视编号：{visitCode}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <Button
            variant={copied ? 'subtle' : 'primary'}
            size="sm"
            onClick={() => void handleCopy()}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>已复制病历摘要</span>
              </>
            ) : (
              <>
                <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>一键复制进病历</span>
              </>
            )}
          </Button>

          {onPrintClinicalReport ? (
            <Button variant="secondary" size="sm" onClick={onPrintClinicalReport}>
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>打印 A4 评估单</span>
            </Button>
          ) : null}

          {onPrintFamilyMemo ? (
            <Button variant="ghost" size="sm" onClick={onPrintFamilyMemo}>
              <FileHeart className="h-3.5 w-3.5" aria-hidden="true" />
              <span>家属照护卡</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* 患者信息摘要条 */}
      <div className="grid grid-cols-2 gap-3 rounded-[12px] bg-[#F5F5F7] p-4 text-[13px] sm:grid-cols-4">
        <div>
          <span className="text-[11px] text-[#6E6E73]">受试者</span>
          <p className="font-semibold text-[#1D1D1F]">{patientName}</p>
        </div>
        <div>
          <span className="text-[11px] text-[#6E6E73]">病案号</span>
          <p className="font-medium tabular-nums text-[#1D1D1F]">{localMrn}</p>
        </div>
        <div>
          <span className="text-[11px] text-[#6E6E73]">性别 / 年龄 / 教育</span>
          <p className="font-medium text-[#1D1D1F] tabular-nums">
            {GENDER_TEXT[gender]} · {age}岁 · {EDU_TEXT[eduLevel]}
            {typeof eduYears === 'number' ? `(${eduYears}年)` : ''}
          </p>
        </div>
        <div>
          <span className="text-[11px] text-[#6E6E73]">知情者来源</span>
          <p className="font-medium text-[#1D1D1F]">{informantRelation ?? '无知情者'}</p>
        </div>
      </div>

      {/* Apple Health 风格量表分项得分卡 */}
      <div className="flex flex-col gap-3">
        <h3 className="text-[13px] font-semibold text-[#6E6E73]">本次量表评估结果</h3>

        <div className="flex flex-col gap-2.5">
          {scaleRows.map((row) => {
            const numericScore =
              typeof row.totalScore === 'number'
                ? row.totalScore
                : typeof row.totalScore === 'string' && !Number.isNaN(Number(row.totalScore))
                  ? Number(row.totalScore)
                  : null;
            const ratio =
              numericScore !== null && row.maxScore && row.maxScore > 0
                ? Math.round((numericScore / row.maxScore) * 100)
                : null;

            return (
              <div
                key={row.scaleCode}
                className="print-avoid-break flex flex-col gap-2 rounded-[12px] border border-black/[0.08] bg-white px-4 py-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-semibold text-[#1D1D1F]">
                      {row.scaleName}
                    </span>
                    {row.cutoffLabel ? (
                      <Badge tone="neutral">{formatCutoffFlagLabel(row.cutoffLabel)}</Badge>
                    ) : null}
                    {row.needsReview ? <StatusPill status="warning" label="待医师裁决" /> : null}
                  </div>

                  <div className="flex items-baseline gap-2">
                    <span className="tabular-nums text-[20px] font-semibold text-[#1D1D1F] leading-none">
                      {row.totalScore ?? '—'}
                    </span>
                    {row.maxScore ? (
                      <span className="tabular-nums text-[12px] text-[#6E6E73]">
                        / {row.maxScore}
                      </span>
                    ) : null}
                    {row.exactFraction ? (
                      <span className="tabular-nums text-[12px] text-[#6E6E73]">
                        ({row.exactFraction})
                      </span>
                    ) : null}
                  </div>
                </div>

                {ratio !== null ? (
                  <Progress
                    value={ratio}
                    tone={
                      row.tone === 'attention'
                        ? 'warning'
                        : row.tone === 'review'
                          ? 'danger'
                          : 'brand'
                    }
                    className="h-2"
                  />
                ) : null}

                {row.previousScoreLabel || row.note ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6E6E73]">
                    {row.previousScoreLabel ? (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        {row.deltaDirection === 'up' ? (
                          <TrendingUp className="h-3.5 w-3.5 text-[#248A3D]" aria-hidden="true" />
                        ) : row.deltaDirection === 'down' ? (
                          <TrendingDown className="h-3.5 w-3.5 text-[#B25000]" aria-hidden="true" />
                        ) : null}
                        上次随访：{row.previousScoreLabel}
                      </span>
                    ) : (
                      <span />
                    )}
                    {row.note ? <span>{row.note}</span> : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* 可直接贴入医院 HIS / EMR 的结构化文本预览 */}
      <div className="no-print rounded-[12px] bg-[#F5F5F7] p-3.5">
        <div className="mb-1 text-[11px] font-semibold text-[#6E6E73]">
          HIS / 电子病历一键粘贴文本预览
        </div>
        <p className="font-mono text-[12px] leading-relaxed text-[#1D1D1F] select-all">
          {emrPlainSummary}
        </p>
      </div>

      {/* 复核签名与合规注脚 */}
      <div className="print-avoid-break flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.08] pt-4 text-[12px] text-[#6E6E73]">
        <div className="flex flex-wrap items-center gap-4">
          <span>施测评估员：{raterName ?? '—'}</span>
          <span>复核医师：{reviewerName ?? '待签核'}</span>
          {signedAt ? <span className="tabular-nums">签核时间：{signedAt}</span> : null}
        </div>

        <span className="inline-flex items-center gap-1 text-[11px]">
          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
          本摘要仅供临床医师综合判读，不替代正式医学诊断
        </span>
      </div>
    </Card>
  );
}

/** 别名导出，对齐 frontend-lead 命名习惯 */
export const ClinicalSummaryCard = ClinicalReportCard;
