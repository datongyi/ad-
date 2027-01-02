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
 * 院内查询统计顶部精密组合筛选栏（全系 8px 同心圆角，彻底告别泡泡胶囊）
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
        'no-print flex flex-wrap items-center justify-between gap-2.5 rounded-[12px] bg-white border border-[rgba(15,23,42,0.07)] px-3 py-2.5 shadow-[var(--shadow-apple-card)]',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
        {/* 关键字 */}
        <div className="relative w-full sm:w-[200px]">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#4E5563]"
            aria-hidden="true"
          />
          <Input
            aria-label="按患者姓名或病案号筛选"
            value={values.keyword}
            onChange={(e) => update('keyword', e.target.value)}
            placeholder="患者姓名 / 病案号"
            className="pl-8 h-8 text-[13px] rounded-[8px]"
          />
        </div>

        {/* 院区 */}
        {hospitals.length > 0 ? (
          <Select value={values.hospitalId} onValueChange={(v) => update('hospitalId', v)}>
            <SelectTrigger
              aria-label="筛选院区"
              className="h-8 w-[140px] rounded-[8px] text-[13px]"
            >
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
          <SelectTrigger
            aria-label="筛选时间范围"
            className="h-8 w-[120px] rounded-[8px] text-[13px]"
          >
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
            <SelectTrigger
              aria-label="筛选量表"
              className="h-8 w-[140px] rounded-[8px] text-[13px]"
            >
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
        <div className="inline-flex items-center gap-1.5 rounded-[8px] border border-[rgba(15,23,42,0.12)] bg-white px-2.5 h-8 text-[12px] text-[#4E5563]">
          <span>分数</span>
          <input
            type="number"
            aria-label="最低分"
            placeholder="最低"
            value={values.minScore}
            onChange={(e) => update('minScore', e.target.value)}
            className="w-12 bg-transparent text-center tabular-nums text-[13px] text-[#16191F] placeholder:text-[#646C79] focus:outline-none"
          />
          <span className="text-[#646C79]">–</span>
          <input
            type="number"
            aria-label="最高分"
            placeholder="最高"
            value={values.maxScore}
            onChange={(e) => update('maxScore', e.target.value)}
            className="w-12 bg-transparent text-center tabular-nums text-[13px] text-[#16191F] placeholder:text-[#646C79] focus:outline-none"
          />
        </div>

        {/* 评估状态 */}
        <Select
          value={values.status}
          onValueChange={(v) => update('status', v as ReportFilterValues['status'])}
        >
          <SelectTrigger aria-label="筛选状态" className="h-8 w-[116px] rounded-[8px] text-[13px]">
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
