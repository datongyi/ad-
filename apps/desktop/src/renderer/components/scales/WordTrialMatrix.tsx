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
  /** 可选当前激活的轮次 */
  activeTrialId?: string;
  onActiveTrialChange?: (trialId: string) => void;
  /** 是否启用 1 词/秒 静音朗读视觉节拍器 */
  enableMetronome?: boolean;
  /** 可选按“漏词计错”展示（如 ADAS-Cog Q1） */
  countMissedAsError?: boolean;
  className?: string;
}

/**
 * 通用多轮词汇点选词阵组件（满格矩形对称排布：5 轮单行、5/10 词 5 列、12 词 4 列）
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

  const trialGridCols =
    trials.length === 5
      ? 'grid-cols-2 sm:grid-cols-5'
      : trials.length === 3
        ? 'grid-cols-3'
        : trials.length === 2
          ? 'grid-cols-2'
          : 'grid-cols-2 sm:grid-cols-4';

  const wordGridCols =
    words.length === 5 || words.length === 10
      ? 'grid-cols-2 sm:grid-cols-5'
      : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4';

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {/* 头部标题 + 1 词/秒 静音朗读节拍器 */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-[#16191F]">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-[13px] text-[#4E5563]">{subtitle}</p> : null}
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

      {/* 动态等分单行轮次切换槽（消除 AVLT-H 4+1 残缺断行） */}
      <div
        role="group"
        aria-label="选择词汇回忆轮次"
        className={cn('grid gap-1.5 rounded-[10px] bg-[#F3F5F8] p-1.5', trialGridCols)}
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
                'flex flex-col items-start rounded-[8px] px-2.5 py-2 text-left transition-all cursor-pointer min-w-0',
                isCurrent
                  ? 'bg-white text-[#16191F] shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                  : 'text-[#4E5563] hover:text-[#16191F]',
              )}
            >
              <div className="flex w-full items-center justify-between gap-1">
                <span className="text-[13px] font-semibold truncate">{trial.label}</span>
                <span
                  className={cn(
                    'tabular-nums text-[12px] font-semibold shrink-0',
                    isCurrent ? 'text-[#005EC4]' : 'text-[#4E5563]',
                  )}
                >
                  {countMissedAsError ? `漏 ${missed}` : `${hits}/${words.length}`}
                </span>
              </div>
              {trial.subtitle ? (
                <span className="mt-0.5 text-[12px] text-[#646C79] truncate w-full">
                  {trial.subtitle}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* 满格矩形词阵点选区 */}
      {currentTrial ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#4E5563]">
            <span>
              当前轮次：<strong className="text-[#16191F]">{currentTrial.label}</strong>
              {currentTrial.scored === false
                ? '（本轮仅作记录，不计入总分）'
                : ' · 点击患者说出的词语即可打勾'}
            </span>
            <span className="tabular-nums">
              已说出 <strong className="text-[#005EC4]">{currentSelected.size}</strong> /{' '}
              {words.length} 词
            </span>
          </div>

          <div className={cn('grid gap-2', wordGridCols)}>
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
                    'relative flex items-center justify-between gap-2 rounded-[8px] border px-3 py-2.5 text-left transition-all duration-150 cursor-pointer select-none',
                    checked
                      ? 'border-[#0071E3] bg-[#EEF5FF] text-[#005EC4] font-semibold'
                      : 'border-[rgba(15,23,42,0.10)] bg-white text-[#16191F] hover:border-[rgba(15,23,42,0.20)]',
                    isMetronomeActive && 'ring-2 ring-[#9A4800] border-[#9A4800] bg-[#FFF5E6]',
                  )}
                >
                  <div className="flex flex-col min-w-0">
                    <span className="text-[14px] leading-snug truncate">{item.word}</span>
                    {item.category ? (
                      <span className="text-[12px] font-normal text-[#4E5563]">
                        {item.category}
                      </span>
                    ) : null}
                  </div>

                  <span
                    className={cn(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                      checked
                        ? 'border-[#0071E3] bg-[#0071E3] text-white'
                        : 'border-[rgba(15,23,42,0.18)] bg-white text-transparent',
                    )}
                    aria-hidden="true"
                  >
                    {isMetronomeActive ? (
                      <Volume2 className="h-3 w-3 text-[#9A4800]" />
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
