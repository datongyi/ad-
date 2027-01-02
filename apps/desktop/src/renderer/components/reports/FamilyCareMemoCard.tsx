import * as React from 'react';
import { Calendar, CheckCircle2, HeartHandshake, Printer } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { cn } from '../ui/cn';

export interface FamilyCareMemoCardProps {
  hospitalName: string;
  departmentName?: string;
  patientName: string;
  visitDate: string;
  completedItems: string[];
  nextFollowUpDate?: string | null;
  careReminders: string[];
  clinicianName?: string | null;
  clinicPhone?: string | null;
  onPrint?: () => void;
  className?: string;
}

/**
 * 面向患者家属的通俗《复诊与居家照护备忘卡》（不下医学诊断，清晰易读可打印带回家）
 */
export function FamilyCareMemoCard({
  hospitalName,
  departmentName = '神经内科记忆门诊',
  patientName,
  visitDate,
  completedItems,
  nextFollowUpDate,
  careReminders,
  clinicianName,
  clinicPhone,
  onPrint,
  className,
}: FamilyCareMemoCardProps): React.JSX.Element {
  return (
    <Card className={cn('print-sheet flex flex-col gap-5 p-6', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.08] pb-4">
        <div className="flex items-start gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#EAF7EE] text-[#248A3D]"
            aria-hidden="true"
          >
            <HeartHandshake className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[12px] text-[#6E6E73]">
              {hospitalName} · {departmentName}
            </p>
            <h2 className="text-[20px] font-semibold text-[#1D1D1F]">复诊与居家照护备忘卡</h2>
          </div>
        </div>

        {onPrint ? (
          <Button variant="primary" size="sm" onClick={onPrint} className="no-print">
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>打印备忘卡</span>
          </Button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-[#F5F5F7] px-4 py-3 text-[14px]">
        <span>
          就诊人：<strong className="text-[#1D1D1F]">{patientName}</strong>
        </span>
        <span className="tabular-nums text-[#6E6E73]">本次就诊日期：{visitDate}</span>
      </div>

      {/* 本次完成项目 */}
      <div className="flex flex-col gap-2">
        <h3 className="text-[14px] font-semibold text-[#1D1D1F]">本次已完成交流与评估项目</h3>
        <div className="flex flex-wrap gap-2">
          {completedItems.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF7EE] px-3 py-1 text-[13px] font-medium text-[#248A3D]"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {item}
            </span>
          ))}
        </div>
      </div>

      {/* 下次复诊提醒 */}
      {nextFollowUpDate ? (
        <div className="flex items-center gap-3 rounded-[12px] border border-[#0071E3]/20 bg-[#EEF6FF] px-4 py-3 text-[14px] text-[#0071E3]">
          <Calendar className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>
            建议下次复诊日期：<strong className="tabular-nums">{nextFollowUpDate}</strong>
            （请携带本次备忘卡及近期用药清单）
          </span>
        </div>
      ) : null}

      {/* 医生叮嘱与居家照护要点 */}
      <div className="flex flex-col gap-2">
        <h3 className="text-[14px] font-semibold text-[#1D1D1F]">医师叮嘱与日常照护参考</h3>
        <ul className="flex flex-col gap-2 rounded-[12px] border border-black/[0.08] bg-white p-4 text-[14px] leading-relaxed text-[#1D1D1F] list-disc pl-8">
          {careReminders.map((tip, idx) => (
            <li key={idx}>{tip}</li>
          ))}
        </ul>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.08] pt-3 text-[12px] text-[#6E6E73]">
        <span>
          接诊医师：{clinicianName ?? '门诊值班医师'}
          {clinicPhone ? ` · 门诊咨询：${clinicPhone}` : ''}
        </span>
        <span>本备忘卡仅供复诊与日常照护参考，不作为医学诊断结论，具体诊疗请以医师面诊为准。</span>
      </footer>
    </Card>
  );
}
