import * as React from 'react';
import { ArrowLeft, ArrowRight, Check, Clock, Lightbulb, Monitor, RotateCcw } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { cn } from '../ui/cn';
import { StimulusSvg } from '../stimuli/StimulusSvgLibrary';

export interface BntCardMetadata {
  itemId: string;
  index: number;
  sourceNo: number;
  assetId: string;
  targetName: string;
  semanticCue: string;
  phonemicCue: string;
  recognitionChoices: readonly { code: string; label: string; isCorrect?: boolean }[];
}

export interface BntCardResponse {
  spontaneousReply: string;
  spontaneousCorrect: boolean | null;
  semanticReply: string;
  semanticCorrect: boolean | null;
  phonemicUsed: boolean;
  phonemicCorrect: boolean | null;
  recognitionCode: string | null;
}

export interface BntStimulusStageProps {
  cards: readonly BntCardMetadata[];
  currentIndex: number;
  onIndexChange: (nextIndex: number) => void;
  response: BntCardResponse;
  onResponseChange: (next: BntCardResponse) => void;
  onPushCardToPatientScreen?: (card: BntCardMetadata) => void;
  patientScreenConnected?: boolean;
  /** 单卡自发命名静默限时（默认 20 秒） */
  windowSeconds?: number;
  className?: string;
}

/**
 * BNT-30 波士顿命名测试专属互动台：
 * 30 张原创线条图逐张推送至患者副屏 + 20 秒温和静默计时 + 自发→语义→音位→三选一分级展开
 */
export function BntStimulusStage({
  cards,
  currentIndex,
  onIndexChange,
  response,
  onResponseChange,
  onPushCardToPatientScreen,
  patientScreenConnected = false,
  windowSeconds = 20,
  className,
}: BntStimulusStageProps): React.JSX.Element {
  const card = cards[currentIndex] ?? cards[0];
  const [elapsedSec, setElapsedSec] = React.useState(0);
  const [timerRunning, setTimerRunning] = React.useState(false);

  React.useEffect(() => {
    setElapsedSec(0);
    setTimerRunning(false);
  }, [currentIndex]);

  React.useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  if (!card) {
    return (
      <div className="rounded-[12px] bg-[#F5F5F7] p-6 text-center text-sm text-[#6E6E73]">
        暂无 BNT 图卡配置
      </div>
    );
  }

  const timeWindowReached = elapsedSec >= windowSeconds;
  const showSemanticStage = response.spontaneousCorrect === false || timeWindowReached;
  const showPhonemicStage = showSemanticStage && response.semanticCorrect === false;
  const showRecognitionStage =
    showPhonemicStage && (response.phonemicCorrect === false || response.phonemicUsed);

  const handlePush = (): void => {
    setElapsedSec(0);
    setTimerRunning(true);
    onPushCardToPatientScreen?.(card);
  };

  return (
    <div className={cn('flex flex-col gap-5', className)}>
      {/* 顶部图卡序号、静默 20 秒计时与推送按钮 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="info" className="tabular-nums">
            第 {card.index} / {cards.length} 张
          </Badge>
          <Badge tone="neutral" className="tabular-nums">
            原卷图号 #{card.sourceNo}
          </Badge>
          <span className="text-[14px] font-semibold text-[#1D1D1F]">
            参考名称：{card.targetName}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 仅医护可见的温和 20 秒静默计时 */}
          <span
            data-bnt-timer-state={timeWindowReached ? 'reached' : timerRunning ? 'running' : 'idle'}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium tabular-nums border',
              timeWindowReached
                ? 'bg-[#FFF4E5] text-[#B25000] border-[#B25000]/25'
                : 'bg-[#F5F5F7] text-[#1D1D1F] border-black/[0.08]',
            )}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {elapsedSec}s / {windowSeconds}s{timeWindowReached ? ' · 可给语义提示' : ''}
            </span>
          </span>

          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => {
              setElapsedSec(0);
              setTimerRunning(false);
            }}
            aria-label="重置 20 秒计时"
            title="重置 20 秒计时"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#6E6E73]" aria-hidden="true" />
          </Button>

          <Button variant="primary" size="sm" onClick={handlePush}>
            <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{patientScreenConnected ? '推本图到患者屏' : '推图并开始 20 秒'}</span>
          </Button>
        </div>
      </div>

      {/* 主体两栏：左侧医护缩略图预览 + 右侧分级提示作答链 */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[220px_1fr]">
        <div className="flex flex-col items-center justify-center rounded-[14px] border border-black/[0.08] bg-white p-4">
          <StimulusSvg assetId={card.assetId} showClinicianCaption={false} className="w-[180px]" />
          <span className="mt-2 text-[11px] text-[#6E6E73]">患者屏仅展示纯净线条图</span>
        </div>

        <div className="flex flex-col gap-3.5">
          {/* 第 1 阶：自发命名 */}
          <div className="rounded-[12px] border border-black/[0.08] bg-[#F5F5F7]/70 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#1D1D1F]">
                1. 自发命名（20 秒内）
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant={response.spontaneousCorrect === true ? 'primary' : 'secondary'}
                  size="xs"
                  onClick={() => {
                    setTimerRunning(false);
                    onResponseChange({
                      ...response,
                      spontaneousCorrect: true,
                      spontaneousReply: response.spontaneousReply || card.targetName,
                    });
                  }}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>自发答对</span>
                </Button>
                <Button
                  variant={response.spontaneousCorrect === false ? 'destructiveSoft' : 'secondary'}
                  size="xs"
                  onClick={() => {
                    setTimerRunning(false);
                    onResponseChange({ ...response, spontaneousCorrect: false });
                  }}
                >
                  <span>未答出 / 错答</span>
                </Button>
              </div>
            </div>

            <Input
              aria-label="记录患者原话"
              placeholder="可选：记录患者原话（例如说成相似物品）"
              value={response.spontaneousReply}
              onChange={(e) => onResponseChange({ ...response, spontaneousReply: e.target.value })}
            />
          </div>

          {/* 第 2 阶：语义提示 */}
          {showSemanticStage ? (
            <div className="rounded-[12px] border border-[#0071E3]/20 bg-[#EEF6FF]/60 p-4 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0071E3]">
                  <Lightbulb className="h-4 w-4" aria-hidden="true" />
                  2. 语义提示：「{card.semanticCue}」
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant={response.semanticCorrect === true ? 'primary' : 'secondary'}
                    size="xs"
                    onClick={() =>
                      onResponseChange({
                        ...response,
                        semanticCorrect: true,
                        semanticReply: response.semanticReply || card.targetName,
                      })
                    }
                  >
                    提示后答对
                  </Button>
                  <Button
                    variant={response.semanticCorrect === false ? 'destructiveSoft' : 'secondary'}
                    size="xs"
                    onClick={() => onResponseChange({ ...response, semanticCorrect: false })}
                  >
                    仍未答出
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {/* 第 3 阶：音位提示 */}
          {showPhonemicStage ? (
            <div className="rounded-[12px] border border-[#B25000]/20 bg-[#FFF4E5]/70 p-4 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#B25000]">
                3. 音位提示：「{card.phonemicCue}」
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant={response.phonemicCorrect === true ? 'primary' : 'secondary'}
                  size="xs"
                  onClick={() =>
                    onResponseChange({ ...response, phonemicUsed: true, phonemicCorrect: true })
                  }
                >
                  音位提示答对
                </Button>
                <Button
                  variant={response.phonemicCorrect === false ? 'destructiveSoft' : 'secondary'}
                  size="xs"
                  onClick={() =>
                    onResponseChange({ ...response, phonemicUsed: true, phonemicCorrect: false })
                  }
                >
                  进入三选一
                </Button>
              </div>
            </div>
          ) : null}

          {/* 第 4 阶：三选一辨认 */}
          {showRecognitionStage ? (
            <div className="rounded-[12px] border border-black/[0.08] bg-white p-4 flex flex-col gap-2.5">
              <span className="text-[13px] font-semibold text-[#1D1D1F]">
                4. 三选一辨认（请朗读以下三个选项供患者选择）
              </span>
              <div className="grid grid-cols-3 gap-2">
                {card.recognitionChoices.map((choice) => {
                  const selected = response.recognitionCode === choice.code;
                  return (
                    <button
                      key={choice.code}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        onResponseChange({ ...response, recognitionCode: choice.code })
                      }
                      className={cn(
                        'flex items-center justify-center gap-1.5 rounded-[10px] border px-3 py-2.5 text-[14px] font-medium transition-colors cursor-pointer',
                        selected
                          ? 'border-[#0071E3] bg-[#0071E3] text-white'
                          : 'border-black/[0.1] bg-[#F5F5F7] text-[#1D1D1F] hover:border-black/[0.2]',
                      )}
                    >
                      <span>
                        {choice.code}. {choice.label}
                      </span>
                      {choice.isCorrect && !selected ? (
                        <span className="text-[10px] text-[#248A3D] font-semibold">标准</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* 底部 30 图快速切换 */}
      <div className="flex items-center justify-between gap-3 border-t border-black/[0.06] pt-3">
        <Button
          variant="secondary"
          size="sm"
          disabled={currentIndex <= 0}
          onClick={() => onIndexChange(currentIndex - 1)}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>上一张图</span>
        </Button>

        <span className="text-[12px] text-[#6E6E73] tabular-nums">
          图卡进度 {currentIndex + 1} / {cards.length}
        </span>

        <Button
          variant="primary"
          size="sm"
          disabled={currentIndex >= cards.length - 1}
          onClick={() => onIndexChange(currentIndex + 1)}
        >
          <span>下一张图</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
