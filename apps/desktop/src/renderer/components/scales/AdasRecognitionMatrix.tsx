import * as React from 'react';
import { BellPlus, Minus } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';

export interface AdasRecognitionWord {
  wordId: string;
  word: string;
  /** true = 12 个底纹目标词（答“否”计为漏认错误）；false = 12 个干扰词（答“是”单列误报，不混入 Q7 错误分） */
  isTarget: boolean;
}

export type RecognitionChoice = 'yes' | 'no' | null;

export interface AdasRecognitionMatrixProps {
  /** 3 轮的 24 词词表（每轮 12 目标词 + 12 干扰词） */
  trials: readonly {
    trialNo: 1 | 2 | 3;
    label: string;
    words: readonly AdasRecognitionWord[];
  }[];
  /** answers[trialNo][wordId] = 'yes' | 'no' | null */
  answers: Record<number, Record<string, RecognitionChoice>>;
  onAnswerChange: (trialNo: 1 | 2 | 3, wordId: string, value: RecognitionChoice) => void;
  /** Q7 期间累计提醒患者测验指令的次数（直接联动计算 Q8 得分） */
  reminderCount: number;
  onReminderCountChange: (nextCount: number) => void;
  className?: string;
}

function mapRemindersToQ8Score(reminders: number): number {
  if (reminders <= 0) return 0;
  if (reminders === 1) return 1;
  if (reminders === 2) return 2;
  if (reminders <= 4) return 3;
  if (reminders <= 6) return 4;
  return 5;
}

/**
 * ADAS-Cog Q7 三轮 24 词再认矩阵 + 顶部「+1 提醒指令」直连 Q8
 */
export function AdasRecognitionMatrix({
  trials,
  answers,
  onAnswerChange,
  reminderCount,
  onReminderCountChange,
  className,
}: AdasRecognitionMatrixProps): React.JSX.Element {
  const [activeTrialNo, setActiveTrialNo] = React.useState<1 | 2 | 3>(trials[0]?.trialNo ?? 1);
  const currentTrial = trials.find((t) => t.trialNo === activeTrialNo) ?? trials[0];
  const trialAnswers = answers[currentTrial?.trialNo ?? 1] ?? {};

  const stats = React.useMemo(() => {
    if (!currentTrial) return { targetMissed: 0, distractorFalseAlarm: 0, answeredCount: 0 };
    let targetMissed = 0;
    let distractorFalseAlarm = 0;
    let answeredCount = 0;
    for (const w of currentTrial.words) {
      const choice = trialAnswers[w.wordId] ?? null;
      if (choice !== null) answeredCount += 1;
      if (w.isTarget && choice === 'no') targetMissed += 1;
      if (!w.isTarget && choice === 'yes') distractorFalseAlarm += 1;
    }
    return { targetMissed, distractorFalseAlarm, answeredCount };
  }, [currentTrial, trialAnswers]);

  const suggestedQ8 = mapRemindersToQ8Score(reminderCount);

  return (
    <div className={cn('flex flex-col gap-3.5', className)}>
      {/* 顶部轮次切换 + 联动 Q8 提醒计数条 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] bg-[#F3F5F8] p-2.5">
        <div
          role="group"
          aria-label="Q7 辨认轮次"
          className="inline-flex items-center gap-1 rounded-[8px] bg-[#EEF0F4] p-[3px]"
        >
          {trials.map((trial) => {
            const active = trial.trialNo === currentTrial?.trialNo;
            return (
              <button
                key={trial.trialNo}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveTrialNo(trial.trialNo)}
                className={cn(
                  'rounded-[6px] px-3 py-1 text-[13px] font-medium transition-colors cursor-pointer',
                  active
                    ? 'bg-white text-[#16191F] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-[#4E5563] hover:text-[#16191F]',
                )}
              >
                {trial.label}
              </button>
            );
          })}
        </div>

        {/* 提醒指令计数器直连 Q8 */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] text-[#4E5563] tabular-nums">
            已提醒 <strong className="text-[#16191F]">{reminderCount}</strong> 次 → 联动 Q8 建议{' '}
            <strong className="text-[#005EC4]">{suggestedQ8} 分</strong>
          </span>
          <Button
            variant="ghost"
            size="iconSm"
            disabled={reminderCount <= 0}
            onClick={() => onReminderCountChange(Math.max(0, reminderCount - 1))}
            aria-label="减少 1 次提醒计数"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            variant="primary"
            size="xs"
            onClick={() => onReminderCountChange(reminderCount + 1)}
          >
            <BellPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>+1 提醒指令</span>
          </Button>
        </div>
      </div>

      {/* 本轮统计摘要（严格分列目标词漏认与干扰词误报） */}
      {currentTrial ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#4E5563]">
            <span>带浅蓝底纹为原卡片目标词（答“否”计为漏认错分）；干扰词误报单独记录不混分。</span>
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <Badge tone="danger">目标漏认：{stats.targetMissed}</Badge>
              <Badge tone="warning">干扰误报：{stats.distractorFalseAlarm}</Badge>
              <Badge tone="neutral">
                已录 {stats.answeredCount}/{currentTrial.words.length}
              </Badge>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {currentTrial.words.map((item, idx) => {
              const choice = trialAnswers[item.wordId] ?? null;
              return (
                <div
                  key={item.wordId}
                  data-target-word={item.isTarget ? 'true' : 'false'}
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-[8px] border px-3 py-2',
                    item.isTarget
                      ? 'border-[#0071E3]/22 bg-[#EEF5FF]/65'
                      : 'border-[rgba(15,23,42,0.08)] bg-white',
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="tabular-nums text-[12px] text-[#646C79] w-5">{idx + 1}.</span>
                    <span className="text-[14px] font-medium text-[#16191F] truncate">
                      {item.word}
                    </span>
                    {item.isTarget ? (
                      <span className="rounded-[6px] bg-[#EEF5FF] ring-1 ring-inset ring-[#0071E3]/15 px-1.5 py-0.5 text-[12px] font-medium text-[#005EC4]">
                        目标词
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-pressed={choice === 'yes'}
                      onClick={() => onAnswerChange(currentTrial.trialNo, item.wordId, 'yes')}
                      className={cn(
                        'rounded-[6px] px-2.5 py-1 text-[12px] font-medium border transition-colors cursor-pointer',
                        choice === 'yes'
                          ? item.isTarget
                            ? 'border-[#16793B] bg-[#16793B] text-white'
                            : 'border-[#9A4800] bg-[#9A4800] text-white'
                          : 'border-[rgba(15,23,42,0.12)] bg-white text-[#16191F] hover:border-[rgba(15,23,42,0.22)]',
                      )}
                    >
                      是
                    </button>
                    <button
                      type="button"
                      aria-pressed={choice === 'no'}
                      onClick={() => onAnswerChange(currentTrial.trialNo, item.wordId, 'no')}
                      className={cn(
                        'rounded-[6px] px-2.5 py-1 text-[12px] font-medium border transition-colors cursor-pointer',
                        choice === 'no'
                          ? item.isTarget
                            ? 'border-[#C81020] bg-[#C81020] text-white'
                            : 'border-[#16793B] bg-[#16793B] text-white'
                          : 'border-[rgba(15,23,42,0.12)] bg-white text-[#16191F] hover:border-[rgba(15,23,42,0.22)]',
                      )}
                    >
                      否
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );
}
