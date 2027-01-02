import * as React from 'react';
import { Check, Clock, Layers } from 'lucide-react';
import type { ClinicalBundleCode } from '@ad/shared-types';
import { Button } from '../ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/Dialog';
import { cn } from '../ui/cn';

export interface BundleOptionItem {
  bundleCode: ClinicalBundleCode;
  name: string;
  description: string;
  estimatedMinutesRange: string;
  scaleCodes: string[];
}

export interface ScaleChipItem {
  scaleCode: string;
  shortName: string;
}

export const DEFAULT_CLINICAL_BUNDLES: BundleOptionItem[] = [
  {
    bundleCode: 'screening_basic',
    name: '门诊初筛包',
    description: '适合初诊快速筛查与常规复诊，含基线、SCD-Q9、MMSE、MoCA-B、GDS-15 与 FAQ',
    estimatedMinutesRange: '15–20 分钟',
    scaleCodes: ['baseline_profile', 'scd_q9', 'mmse', 'mocab', 'gds15', 'faq'],
  },
  {
    bundleCode: 'memory_clinic_std',
    name: '记忆门诊标准包',
    description: '初筛包 + AVLT-H 听觉词汇、BNT-30 命名、VFT、STT 连线、CDR 分期与 NPI',
    estimatedMinutesRange: '40–50 分钟',
    scaleCodes: [
      'baseline_profile',
      'scd_q9',
      'mmse',
      'mocab',
      'gds15',
      'faq',
      'avlt',
      'bnt',
      'vft',
      'stt',
      'cdr',
      'npi',
    ],
  },
  {
    bundleCode: 'research_full_26',
    name: '科研基线全套',
    description: '完整覆盖 26 张结构化临床表（943 字段），适合专病队列基线入组',
    estimatedMinutesRange: '75–90 分钟',
    scaleCodes: [
      'baseline_profile',
      'present_illness',
      'exam_diagnosis',
      'scd_q9',
      'structured_interview',
      'mmse',
      'mocab',
      'cdr',
      'adas_cog',
      'avlt',
      'bnt',
      'vft',
      'stt',
      'logical_memory',
      'mes',
      'hamd17',
      'hama14',
      'gds15',
      'npi',
      'faq',
      'ecog',
      'psqi',
      'rbdsq',
      'ess',
      'handedness',
      'scenario',
    ],
  },
];

export interface BundleSelectorModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientLabel?: string;
  bundles?: BundleOptionItem[];
  availableScales?: ScaleChipItem[];
  initialBundleCode?: ClinicalBundleCode;
  onConfirm: (selection: { bundleCode: ClinicalBundleCode; scaleCodes: string[] }) => void;
}

/**
 * 临床量表组合套餐选择弹窗（3 套院区预设套餐 + 支持单表自由增减）
 */
export function BundleSelectorModal({
  open,
  onOpenChange,
  patientLabel,
  bundles = DEFAULT_CLINICAL_BUNDLES,
  availableScales,
  initialBundleCode = 'screening_basic',
  onConfirm,
}: BundleSelectorModalProps): React.JSX.Element {
  const [selectedBundle, setSelectedBundle] = React.useState<ClinicalBundleCode>(initialBundleCode);
  const [customScaleCodes, setCustomScaleCodes] = React.useState<string[]>(() => {
    const found = bundles.find((b) => b.bundleCode === initialBundleCode);
    return found ? [...found.scaleCodes] : [];
  });

  React.useEffect(() => {
    if (open) {
      setSelectedBundle(initialBundleCode);
      const found = bundles.find((b) => b.bundleCode === initialBundleCode);
      if (found) {
        setCustomScaleCodes([...found.scaleCodes]);
      }
    }
  }, [open, initialBundleCode, bundles]);

  const handleSelectBundle = (bundle: BundleOptionItem): void => {
    setSelectedBundle(bundle.bundleCode);
    setCustomScaleCodes([...bundle.scaleCodes]);
  };

  const toggleScale = (scaleCode: string): void => {
    setCustomScaleCodes((prev) =>
      prev.includes(scaleCode) ? prev.filter((c) => c !== scaleCode) : [...prev, scaleCode],
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[600px]">
        <DialogHeader>
          <DialogTitle>选择本次访视量表套餐</DialogTitle>
          <DialogDescription>
            {patientLabel
              ? `受试者：${patientLabel} · 选定套餐后施测过程中仍可随时增减单表`
              : '按门诊节奏一键选定预设组合，施测中可随时灵活增减单表'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2.5">
          {bundles.map((bundle) => {
            const isSelected = selectedBundle === bundle.bundleCode;
            return (
              <button
                key={bundle.bundleCode}
                type="button"
                onClick={() => handleSelectBundle(bundle)}
                aria-pressed={isSelected}
                className={cn(
                  'flex w-full items-start justify-between gap-4 rounded-[10px] border p-4 text-left transition-all duration-150 cursor-pointer',
                  isSelected
                    ? 'border-[#0071E3] bg-[#EEF5FF]/65 shadow-[0_0_0_1px_#0071E3]'
                    : 'border-[rgba(15,23,42,0.10)] bg-white hover:border-[rgba(15,23,42,0.18)]',
                )}
              >
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-semibold text-[#16191F]">{bundle.name}</span>
                    <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#EEF0F4] px-2 py-0.5 text-[12px] font-medium text-[#4E5563] tabular-nums">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {bundle.estimatedMinutesRange}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#EEF0F4] px-2 py-0.5 text-[12px] font-medium text-[#4E5563] tabular-nums">
                      <Layers className="h-3 w-3" aria-hidden="true" />
                      {bundle.scaleCodes.length} 张表
                    </span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#4E5563]">{bundle.description}</p>
                </div>

                <span
                  className={cn(
                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                    isSelected
                      ? 'border-[#0071E3] bg-[#0071E3] text-white'
                      : 'border-[rgba(15,23,42,0.22)] bg-white',
                  )}
                  aria-hidden="true"
                >
                  {isSelected ? <Check className="h-3.5 w-3.5" /> : null}
                </span>
              </button>
            );
          })}
        </div>

        {/* 可选单表微调区 */}
        {availableScales && availableScales.length > 0 ? (
          <div className="mt-4 rounded-[10px] bg-[#F3F5F8] p-3.5">
            <div className="mb-2 flex items-center justify-between text-[12px] text-[#4E5563]">
              <span className="font-medium text-[#16191F]">本次包含量表微调</span>
              <span className="tabular-nums">已选 {customScaleCodes.length} 张</span>
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-[120px] overflow-y-auto">
              {availableScales.map((scale) => {
                const checked = customScaleCodes.includes(scale.scaleCode);
                return (
                  <button
                    key={scale.scaleCode}
                    type="button"
                    onClick={() => toggleScale(scale.scaleCode)}
                    className={cn(
                      'rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer border',
                      checked
                        ? 'border-[#0071E3]/30 bg-[#EEF5FF] text-[#005EC4]'
                        : 'border-[rgba(15,23,42,0.09)] bg-white text-[#4E5563] hover:text-[#16191F]',
                    )}
                  >
                    {scale.shortName}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            variant="primary"
            disabled={customScaleCodes.length === 0}
            onClick={() => {
              onConfirm({ bundleCode: selectedBundle, scaleCodes: customScaleCodes });
              onOpenChange(false);
            }}
          >
            确认并开始评估（{customScaleCodes.length} 张表）
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
