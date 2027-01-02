import * as React from 'react';
import {
  Check,
  Download,
  Keyboard,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
} from 'lucide-react';
import type { IpcAsrResult, IpcAsrStatus } from '@ad/shared-types';
import { Badge, StatusPill } from '../ui/Badge';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';

export interface OfflineVoiceAssistPanelProps {
  asrStatus: IpcAsrStatus;
  isRecording: boolean;
  isTranscribing?: boolean;
  recordingSeconds?: number;
  draftResult?: IpcAsrResult | null;
  /** 支持按住说话或点击开关两种流畅手势 */
  onStartRecording: () => void;
  onStopRecording: () => void;
  onConfirmFillItem: (confirmedText: string) => void;
  onDiscardDraft: () => void;
  /** 尚未安装 160MB 模型时，支持使用本机离线示例音频跑通转写审核流程 */
  onRunOfflineSampleTest?: () => void;
  /** 回放本机加密录音 */
  canPlaybackAudio?: boolean;
  onPlaybackAudio?: () => void;
  /** 老人方言重或医护想直接手选时一键切回手动录入 */
  onFallbackManual?: () => void;
  className?: string;
}

/**
 * 本地离线中文语音辅助面板：
 * - 按住说话 / 点击录音 + 浅蓝可编辑转写草稿区
 * - 低置信词点选修改 + 「确认填入本题」人工审核闭环（绝不自动判分）
 * - 离线模型就绪状态、未下载时通俗引导 + 一键回退手动录入
 */
export function OfflineVoiceAssistPanel({
  asrStatus,
  isRecording,
  isTranscribing = false,
  recordingSeconds = 0,
  draftResult,
  onStartRecording,
  onStopRecording,
  onConfirmFillItem,
  onDiscardDraft,
  onRunOfflineSampleTest,
  canPlaybackAudio = false,
  onPlaybackAudio,
  onFallbackManual,
  className,
}: OfflineVoiceAssistPanelProps): React.JSX.Element {
  const [draftText, setDraftText] = React.useState(draftResult?.text ?? '');
  const [activeToken, setActiveToken] = React.useState<string | null>(null);
  const [replacementInput, setReplacementInput] = React.useState('');
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  React.useEffect(() => {
    setDraftText(draftResult?.text ?? '');
    setActiveToken(null);
    setReplacementInput('');
  }, [draftResult]);

  const handleReplaceToken = (): void => {
    if (!activeToken || replacementInput.trim().length === 0) return;
    setDraftText((prev) => prev.split(activeToken).join(replacementInput.trim()));
    setActiveToken(null);
    setReplacementInput('');
    textareaRef.current?.focus();
  };

  return (
    <div
      className={cn(
        'flex flex-col gap-3.5 rounded-[14px] border border-[#0071E3]/20 bg-[#EEF6FF]/65 p-4',
        className,
      )}
    >
      {/* 顶部标题 + 离线就绪状态 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-semibold text-[#1D1D1F]">本机离线语音辅助</span>
          <Badge tone="info">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            断网可用 · 音频不出院
          </Badge>
          {asrStatus.available ? (
            <StatusPill
              status="completed"
              label={asrStatus.modelName ? `离线模型就绪 · ${asrStatus.modelName}` : '离线模型就绪'}
            />
          ) : (
            <StatusPill status="warning" label="尚未下载离线语音包" />
          )}
        </div>

        {onFallbackManual ? (
          <Button variant="ghost" size="xs" onClick={onFallbackManual}>
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            <span>方言重 · 改手动点选</span>
          </Button>
        ) : null}
      </div>

      {/* 情况 A：本机尚未安装离线模型时的通俗友好提示 + 示例验真 */}
      {!asrStatus.available ? (
        <div className="flex flex-col gap-2.5 rounded-[12px] border border-[#B25000]/20 bg-[#FFF4E5] p-3.5 text-[13px] text-[#B25000]">
          <div className="flex items-start gap-2">
            <MicOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="leading-relaxed">
              {asrStatus.fallbackMessage ??
                '本机暂未安装离线中文语音包（约 160MB），不影响正常评估，您可以随时用鼠标或小键盘录入。如需开启离线语音，请运行配套下载脚本安装到本地。'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onRunOfflineSampleTest ? (
              <Button variant="secondary" size="xs" onClick={onRunOfflineSampleTest}>
                <Sparkles className="h-3.5 w-3.5 text-[#0071E3]" aria-hidden="true" />
                <span>用本机示例音频体验转写审核</span>
              </Button>
            ) : null}
            <span className="inline-flex items-center gap-1 text-[12px] text-[#6E6E73]">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              安装命令：scripts/download-asr-model.ps1
            </span>
          </div>
        </div>
      ) : null}

      {/* 录音主控栏（支持点击切换或按住说话） */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {isRecording ? (
            <Button variant="destructive" size="sm" onClick={onStopRecording}>
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>停止录音并转文字</span>
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              loading={isTranscribing}
              disabled={!asrStatus.available && !onRunOfflineSampleTest}
              onClick={onStartRecording}
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              <span>{draftResult ? '重新录音' : '点击开始说话'}</span>
            </Button>
          )}

          {isRecording ? (
            <span className="tabular-nums text-[13px] font-semibold text-[#D70015]">
              录音中 {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:
              {String(recordingSeconds % 60).padStart(2, '0')}
            </span>
          ) : null}

          {canPlaybackAudio && onPlaybackAudio && !isRecording ? (
            <Button variant="secondary" size="xs" onClick={onPlaybackAudio}>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>回放原声</span>
            </Button>
          ) : null}
        </div>

        <span className="text-[12px] text-[#6E6E73]">转写结果仅作草稿，必须由医护核对后再填入</span>
      </div>

      {/* 浅蓝可编辑草稿区 + 低置信词点选修改 */}
      {draftResult ? (
        <div className="flex flex-col gap-2.5 rounded-[12px] border border-[#0071E3]/25 bg-white p-3.5">
          {draftResult.lowConfidenceTokens.length > 0 ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-[#B25000]">
                <span>以下词句识别把握较低，点击可快速改词：</span>
                {draftResult.lowConfidenceTokens.map((token, idx) => {
                  const selected = activeToken === token;
                  return (
                    <button
                      key={`${token}-${idx}`}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setActiveToken(token);
                        setReplacementInput(token);
                      }}
                      className={cn(
                        'rounded-[6px] border px-2 py-0.5 text-[12px] font-medium transition-colors cursor-pointer',
                        selected
                          ? 'border-[#0071E3] bg-[#0071E3] text-white'
                          : 'border-[#B25000]/30 bg-[#FFF4E5] text-[#B25000] hover:bg-[#FFE9CC]',
                      )}
                    >
                      {token}
                    </button>
                  );
                })}
              </div>

              {activeToken ? (
                <div className="flex flex-wrap items-center gap-2 rounded-[8px] bg-[#F5F5F7] p-2">
                  <span className="text-[12px] text-[#6E6E73]">将「{activeToken}」改为：</span>
                  <input
                    type="text"
                    aria-label="修改识别词句"
                    value={replacementInput}
                    onChange={(e) => setReplacementInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleReplaceToken();
                      }
                    }}
                    className="h-7 w-36 rounded-[7px] border border-black/[0.15] bg-white px-2 text-[13px] text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none"
                  />
                  <Button variant="primary" size="xs" onClick={handleReplaceToken}>
                    替换
                  </Button>
                  <Button variant="ghost" size="xs" onClick={() => setActiveToken(null)}>
                    取消
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          <textarea
            ref={textareaRef}
            aria-label="语音转文字草稿编辑框"
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            rows={2}
            className="w-full rounded-[10px] border border-black/[0.1] bg-[#EEF6FF]/40 px-3 py-2 text-[14px] text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="secondary" size="xs" onClick={onDiscardDraft}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>丢弃草稿</span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={draftText.trim().length === 0}
              onClick={() => onConfirmFillItem(draftText.trim())}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>确认填入本题</span>
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
