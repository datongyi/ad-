import * as React from 'react';
import { ArrowRight, CheckCircle2, PenTool, XCircle } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { cn } from '../ui/cn';

export interface MmseSerialSevenCardProps {
  /** 患者实际口答的 5 个连续减 7 数值，如 [93, 85, 78, 71, 64] */
  responses: readonly (number | null)[];
  onResponsesChange: (next: (number | null)[]) => void;
  /** 可选跳转或展开双五边形画板/纸笔拍照 */
  onOpenPentagonsCanvas?: () => void;
  pentagonsCompleted?: boolean;
  className?: string;
}

interface StepEvaluation {
  expectedFromPrev: number | null;
  correct: boolean | null;
}

function evaluateChain(responses: readonly (number | null)[]): {
  steps: StepEvaluation[];
  score: number;
} {
  const steps: StepEvaluation[] = [];
  let prev = 100;
  let score = 0;

  for (let i = 0; i < 5; i += 1) {
    const val = responses[i] ?? null;
    if (val === null || Number.isNaN(val)) {
      steps.push({ expectedFromPrev: prev - 7, correct: null });
      continue;
    }
    const expected = prev - 7;
    const isRight = val === expected;
    if (isRight) score += 1;
    steps.push({ expectedFromPrev: expected, correct: isRight });
    prev = val;
  }

  return { steps, score };
}

/**
 * MMSE 100 连续减 7 口算步进卡（链式独立判分 + 双五边形画板入口）
 */
export function MmseSerialSevenCard({
  responses,
  onResponsesChange,
  onOpenPentagonsCanvas,
  pentagonsCompleted = false,
  className,
}: MmseSerialSevenCardProps): React.JSX.Element {
  const normalized: (number | null)[] = [
    responses[0] ?? null,
    responses[1] ?? null,
    responses[2] ?? null,
    responses[3] ?? null,
    responses[4] ?? null,
  ];
  const { steps, score } = evaluateChain(normalized);

  const handleStepInput = (index: number, raw: string): void => {
    const next = [...normalized];
    if (raw.trim() === '') {
      next[index] = null;
    } else {
      const parsed = Number(raw);
      next[index] = Number.isFinite(parsed) ? parsed : null;
    }
    onResponsesChange(next);
  };

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-[#16191F]">100 连续减 7 计算</h3>
          <p className="text-[13px] text-[#4E5563]">
            直接输入老人实际口答数字，系统按「上一步答案减 7」链式自动判分（如错一次后续减对仍给分）
          </p>
        </div>
        <Badge tone="info" className="tabular-nums text-[13px] px-3 py-1">
          本题得分 {score} / 5 分
        </Badge>
      </div>

      {/* 5 步链式输入条 */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {normalized.map((val, idx) => {
          const stepEval = steps[idx];
          const isCorrect = stepEval?.correct === true;
          const isWrong = stepEval?.correct === false;

          return (
            <div
              key={idx}
              className={cn(
                'flex flex-col gap-1.5 rounded-[10px] border p-3 transition-colors',
                isCorrect
                  ? 'border-[#16793B]/25 bg-[#ECF8F0]/60'
                  : isWrong
                    ? 'border-[#9A4800]/25 bg-[#FFF5E6]/65'
                    : 'border-[rgba(15,23,42,0.08)] bg-[#F3F5F8]',
              )}
            >
              <div className="flex items-center justify-between text-[12px] text-[#4E5563]">
                <span>第 {idx + 1} 次</span>
                {isCorrect ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#16793B]" aria-hidden="true" />
                ) : isWrong ? (
                  <XCircle className="h-3.5 w-3.5 text-[#9A4800]" aria-hidden="true" />
                ) : null}
              </div>

              <Input
                type="number"
                aria-label={`第 ${idx + 1} 次减 7 回答`}
                placeholder={
                  stepEval?.expectedFromPrev !== null && stepEval?.expectedFromPrev !== undefined
                    ? `应为 ${stepEval.expectedFromPrev}`
                    : ''
                }
                value={val === null ? '' : String(val)}
                onChange={(e) => handleStepInput(idx, e.target.value)}
                className="h-10 text-center text-[16px] font-semibold tabular-nums"
              />

              <span className="text-center text-[12px] text-[#4E5563] tabular-nums">
                {isCorrect
                  ? '计 1 分'
                  : isWrong
                    ? `应为 ${stepEval?.expectedFromPrev} · 0 分`
                    : '待输入'}
              </span>
            </div>
          );
        })}
      </div>

      {/* 双五边形画板快捷入口 */}
      {onOpenPentagonsCanvas ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[rgba(15,23,42,0.08)] bg-[#F3F5F8] px-4 py-3">
          <div className="flex items-center gap-2 text-[13px] text-[#16191F]">
            <PenTool className="h-4 w-4 text-[#005EC4]" aria-hidden="true" />
            <span>交叉双五边形临摹（支持推送患者副屏画板或改纸笔拍照）</span>
            {pentagonsCompleted ? <Badge tone="success">已记录</Badge> : null}
          </div>
          <Button variant="subtle" size="xs" onClick={onOpenPentagonsCanvas}>
            <span>打开五边形画板</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
