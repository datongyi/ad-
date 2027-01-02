import * as React from 'react';
import { Download, Printer, RotateCcw, Search } from 'lucide-react';
import type { AssessmentStatus } from '@ad/shared-types';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/Select';
import { cn } from '../ui/cn';

export interface ReportFilterValues {
  hospitalId: string;
  datePreset: 'all' | '7d' | '30d' | '90d' | '365d';
  scaleCode: string;
  status: 'all' | AssessmentStatus;
  minScore: string;
  maxScore: string;
  keyword: string;
}

export interface SelectOptionItem {
  value: string;
  label: string;
}

export interface FilterCapsuleBarProps {
  values: ReportFilterValues;
  onChange: (next: ReportFilterValues) => void;
  hospitals?: SelectOptionItem[];
  scales?: SelectOptionItem[];
  onReset?: () => void;
  onExport?: () => void;
  onPrint?: () => void;
  className?: string;
}

/**
 * 院内查询统计顶部 Apple 风格胶囊组合筛选栏
 */
export function FilterCapsuleBar({
  values,
  onChange,
  hospitals = [],
  scales = [],
  onReset,
  onExport,
  onPrint,
  className,
}: FilterCapsuleBarProps): React.JSX.Element {
  const update = <K extends keyof ReportFilterValues>(key: K, val: ReportFilterValues[K]): void => {
    onChange({ ...values, [key]: val });
  };

  return (
    <div
      className={cn(
        'no-print flex flex-wrap items-center justify-between gap-2.5 rounded-[14px] bg-white border border-black/[0.08] p-3 shadow-[0_1px_3px_rgba(0,0,0,0.04)]',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
        {/* 关键字 */}
        <div className="relative w-full sm:w-[200px]">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73]"
            aria-hidden="true"
          />
          <Input
            value={values.keyword}
            onChange={(e) => update('keyword', e.target.value)}
            placeholder="患者姓名 / 病案号"
            className="pl-8 h-8 text-[13px] rounded-full"
          />
        </div>

        {/* 院区 */}
        {hospitals.length > 0 ? (
          <Select value={values.hospitalId} onValueChange={(v) => update('hospitalId', v)}>
            <SelectTrigger className="h-8 w-[140px] rounded-full text-[13px]">
              <SelectValue placeholder="全部院区" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部院区</SelectItem>
              {hospitals.map((h) => (
                <SelectItem key={h.value} value={h.value}>
                  {h.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        {/* 日期范围 */}
        <Select
          value={values.datePreset}
          onValueChange={(v) => update('datePreset', v as ReportFilterValues['datePreset'])}
        >
          <SelectTrigger className="h-8 w-[120px] rounded-full text-[13px]">
            <SelectValue placeholder="日期范围" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部日期</SelectItem>
            <SelectItem value="7d">近 7 天</SelectItem>
            <SelectItem value="30d">近 30 天</SelectItem>
            <SelectItem value="90d">近 90 天</SelectItem>
            <SelectItem value="365d">近一年</SelectItem>
          </SelectContent>
        </Select>

        {/* 量表类型 */}
        {scales.length > 0 ? (
          <Select value={values.scaleCode} onValueChange={(v) => update('scaleCode', v)}>
            <SelectTrigger className="h-8 w-[140px] rounded-full text-[13px]">
              <SelectValue placeholder="全部量表" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部量表</SelectItem>
              {scales.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        {/* 分数区间 */}
        <div className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.12] bg-white px-3 h-8 text-[12px] text-[#6E6E73]">
          <span>分数</span>
          <input
            type="number"
            aria-label="最低分"
            placeholder="最低"
            value={values.minScore}
            onChange={(e) => update('minScore', e.target.value)}
            className="w-12 bg-transparent text-center tabular-nums text-[#1D1D1F] focus:outline-none"
          />
          <span className="text-[#AEAEB2]">–</span>
          <input
            type="number"
            aria-label="最高分"
            placeholder="最高"
            value={values.maxScore}
            onChange={(e) => update('maxScore', e.target.value)}
            className="w-12 bg-transparent text-center tabular-nums text-[#1D1D1F] focus:outline-none"
          />
        </div>

        {/* 评估状态 */}
        <Select
          value={values.status}
          onValueChange={(v) => update('status', v as ReportFilterValues['status'])}
        >
          <SelectTrigger className="h-8 w-[116px] rounded-full text-[13px]">
            <SelectValue placeholder="全部状态" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部状态</SelectItem>
            <SelectItem value="in_progress">进行中</SelectItem>
            <SelectItem value="submitted">待复核</SelectItem>
            <SelectItem value="signed">已复核</SelectItem>
            <SelectItem value="conflict">有冲突</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* 右侧导出与打印动作 */}
      <div className="flex items-center gap-1.5 shrink-0">
        {onReset ? (
          <Button variant="ghost" size="xs" onClick={onReset}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>重置</span>
          </Button>
        ) : null}
        {onExport ? (
          <Button variant="secondary" size="sm" onClick={onExport}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>导出汇总</span>
          </Button>
        ) : null}
        {onPrint ? (
          <Button variant="primary" size="sm" onClick={onPrint}>
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>打印评估单</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
