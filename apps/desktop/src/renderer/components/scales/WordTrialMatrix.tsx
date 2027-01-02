import * as React from 'react';
import { Check, Pause, Play, Volume2 } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';

export interface WordTrialItem {
  id: string;
  word: string;
  /** 可选分类标签（如 AVLT-H 的花类/职业/衣着） */
  category?: string;
}

export interface WordTrialColumn {
  trialId: string;
  label: string;
  subtitle?: string;
  /** 是否计分（如 MoCA-B 即刻回忆与提示回忆不计分） */
  scored?: boolean;
  /** 是否需要延时提醒标记 */
  isDelayed?: boolean;
}

export interface WordTrialMatrixProps {
  title: string;
  subtitle?: string;
  words: readonly WordTrialItem[];
  trials: readonly WordTrialColumn[];
  /** 每个 trialId 对应已点选记住的 wordId 列表 */
  selections: Record<string, readonly string[]>;
  onToggleWord: (trialId: string, wordId: string) => void;
  /** 可选当前激活的轮次（支持单轮聚焦或全轮同屏对照） */
  activeTrialId?: string;
  onActiveTrialChange?: (trialId: string) => void;
  /** 是否启用 1 词/秒 静音朗读视觉节拍器 */
  enableMetronome?: boolean;
  /** 可选按“漏词计错”展示（如 ADAS-Cog Q1 展示未回忆词数与精确分数） */
  countMissedAsError?: boolean;
  className?: string;
}

/**
 * 通用多轮词汇点选词阵组件：
 * - AVLT-H：12 词（3 类）× N1–N3 即刻 + N4(5分钟)/N5(20分钟)延迟回忆
 * - ADAS-Cog Q1：10 词 × 3 轮（自动统计每轮漏词与三轮平均分）
 * - MoCA-B：5 词 × 2 轮即刻（不计分）+ 延迟自由/分类提示/多选提示分列
 */
export function WordTrialMatrix({
  title,
  subtitle,
  words,
  trials,
  selections,
  onToggleWord,
  activeTrialId,
  onActiveTrialChange,
  enableMetronome = true,
  countMissedAsError = false,
  className,
}: WordTrialMatrixProps): React.JSX.Element {
  const [internalTrialId, setInternalTrialId] = React.useState<string>(trials[0]?.trialId ?? '');
  const currentTrialId = activeTrialId ?? internalTrialId;

  const [metronomeRunning, setMetronomeRunning] = React.useState(false);
  const [highlightedIdx, setHighlightedIdx] = React.useState<number>(-1);

  React.useEffect(() => {
    if (!metronomeRunning) {
      setHighlightedIdx(-1);
      return;
    }

    setHighlightedIdx(0);
    const id = setInterval(() => {
      setHighlightedIdx((prev) => {
        if (prev + 1 >= words.length) {
          setMetronomeRunning(false);
          return -1;
        }
        return prev + 1;
      });
    }, 1000);

    return () => clearInterval(id);
  }, [metronomeRunning, words.length]);

  const setTrial = (trialId: string): void => {
    if (onActiveTrialChange) {
      onActiveTrialChange(trialId);
    } else {
      setInternalTrialId(trialId);
    }
  };

  const currentTrial = trials.find((t) => t.trialId === currentTrialId) ?? trials[0];
  const currentSelected = new Set(selections[currentTrial?.trialId ?? ''] ?? []);

  // 如按漏词计错（ADAS-Cog Q1），顺手算出累计三轮漏词与约分预览
  const totalMissedAcrossScored = React.useMemo(() => {
    if (!countMissedAsError) return null;
    const scoredTrials = trials.filter((t) => t.scored !== false);
    if (scoredTrials.length === 0) return null;
    let totalMissed = 0;
    for (const t of scoredTrials) {
      const hits = (selections[t.trialId] ?? []).length;
      totalMissed += Math.max(0, words.length - hits);
    }
    return {
      totalMissed,
      trialCount: scoredTrials.length,
      avgText: (totalMissed / scoredTrials.length).toFixed(2),
    };
  }, [countMissedAsError, trials, selections, words.length]);

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {/* 头部标题 + 1 词/秒 静音朗读节拍器 */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[16px] font-semibold text-[#1D1D1F]">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-[13px] text-[#6E6E73]">{subtitle}</p> : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {totalMissedAcrossScored ? (
            <Badge tone="info" className="tabular-nums">
              累计漏词 {totalMissedAcrossScored.totalMissed} / 均值{' '}
              {totalMissedAcrossScored.avgText}
            </Badge>
          ) : null}

          {enableMetronome ? (
            <Button
              variant={metronomeRunning ? 'primary' : 'secondary'}
              size="xs"
              onClick={() => setMetronomeRunning((prev) => !prev)}
            >
              {metronomeRunning ? (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>停止朗读节拍</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>1 词/秒 朗读提示</span>
                </>
              )}
            </Button>
          ) : null}
        </div>
      </div>

      {/* 轮次切换条（带每轮实时得分统计） */}
      <div
        role="group"
        aria-label="选择词汇回忆轮次"
        className="flex flex-wrap items-center gap-2 rounded-[12px] bg-[#F5F5F7] p-1.5"
      >
        {trials.map((trial) => {
          const isCurrent = trial.trialId === currentTrial?.trialId;
          const hits = (selections[trial.trialId] ?? []).length;
          const missed = Math.max(0, words.length - hits);
          return (
            <button
              key={trial.trialId}
              type="button"
              aria-pressed={isCurrent}
              onClick={() => setTrial(trial.trialId)}
              className={cn(
                'flex flex-1 min-w-[110px] flex-col items-start rounded-[9px] px-3 py-2 text-left transition-all cursor-pointer',
                isCurrent
                  ? 'bg-white text-[#1D1D1F] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]',
              )}
            >
              <div className="flex w-full items-center justify-between gap-1.5">
                <span className="text-[13px] font-semibold truncate">{trial.label}</span>
                <span
                  className={cn(
                    'tabular-nums text-[12px] font-semibold',
                    isCurrent ? 'text-[#0071E3]' : 'text-[#6E6E73]',
                  )}
                >
                  {countMissedAsError ? `漏 ${missed}` : `${hits}/${words.length}`}
                </span>
              </div>
              {trial.subtitle ? (
                <span className="mt-0.5 text-[11px] text-[#6E6E73] truncate w-full">
                  {trial.subtitle}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* 词阵大按钮点选区 */}
      {currentTrial ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6E6E73]">
            <span>
              当前轮次：<strong className="text-[#1D1D1F]">{currentTrial.label}</strong>
              {currentTrial.scored === false
                ? '（本轮仅作记录，不计入总分）'
                : ' · 点击患者说出的词语即可打勾'}
            </span>
            <span className="tabular-nums">
              已说出 <strong className="text-[#0071E3]">{currentSelected.size}</strong> /{' '}
              {words.length} 词
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
            {words.map((item, idx) => {
              const checked = currentSelected.has(item.id);
              const isMetronomeActive = idx === highlightedIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => onToggleWord(currentTrial.trialId, item.id)}
                  className={cn(
                    'relative flex items-center justify-between gap-2 rounded-[12px] border px-3.5 py-3 text-left transition-all duration-150 cursor-pointer select-none',
                    checked
                      ? 'border-[#0071E3] bg-[#0071E3]/[0.09] text-[#0071E3] font-semibold'
                      : 'border-black/[0.1] bg-white text-[#1D1D1F] hover:border-black/[0.2]',
                    isMetronomeActive && 'ring-2 ring-[#B25000] border-[#B25000] bg-[#FFF4E5]',
                  )}
                >
                  <div className="flex flex-col min-w-0">
                    <span className="text-[15px] leading-snug truncate">{item.word}</span>
                    {item.category ? (
                      <span className="text-[11px] font-normal text-[#6E6E73]">
                        {item.category}
                      </span>
                    ) : null}
                  </div>

                  <span
                    className={cn(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                      checked
                        ? 'border-[#0071E3] bg-[#0071E3] text-white'
                        : 'border-black/[0.18] bg-white text-transparent',
                    )}
                    aria-hidden="true"
                  >
                    {isMetronomeActive ? (
                      <Volume2 className="h-3 w-3 text-[#B25000]" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
