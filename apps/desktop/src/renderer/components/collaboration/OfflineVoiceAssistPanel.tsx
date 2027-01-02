import * as React from 'react';
import { Check, Keyboard, Mic, Play, RotateCcw, ShieldCheck, Sparkles, Square } from 'lucide-react';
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
  onStartRecording: () => void;
  onStopRecording: () => void;
  onConfirmFillItem: (confirmedText: string) => void;
  onDiscardDraft: () => void;
  /** 尚未安装 160MB 模型时，支持使用本机离线示例音频体验转写审核流程 */
  onRunOfflineSampleTest?: () => void;
  /** 回放本机加密录音 */
  canPlaybackAudio?: boolean;
  onPlaybackAudio?: () => void;
  /** 老人方言重或医护想直接手选时一键切回手动录入 */
  onFallbackManual?: () => void;
  className?: string;
}

/**
 * 扁平 2 层结构本地离线中文语音辅助条：
 * - 单行紧凑控台（去 5 层套盒，移除工程师 CLI 路径）
 * - 有转写草稿时再展开纯白审校抽屉，保留低置信词点击快改与人工确认闭环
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
        'flex flex-col gap-3 rounded-[10px] border border-[rgba(15,23,42,0.07)] bg-[#F3F5F8] p-3.5',
        className,
      )}
    >
      {/* 紧凑单行控台栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {isRecording ? (
            <Button variant="destructive" size="xs" onClick={onStopRecording}>
              <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>停止录音并转文字</span>
            </Button>
          ) : (
            <Button
              variant={asrStatus.available ? 'primary' : 'secondary'}
              size="xs"
              loading={isTranscribing}
              disabled={!asrStatus.available && !onRunOfflineSampleTest}
              onClick={onStartRecording}
            >
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{draftResult ? '重新录音' : '点击开始说话'}</span>
            </Button>
          )}

          {isRecording ? (
            <span className="tabular-nums text-[12px] font-semibold text-[#C81020]">
              录音中 {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:
              {String(recordingSeconds % 60).padStart(2, '0')}
            </span>
          ) : null}

          {asrStatus.available ? (
            <StatusPill
              status="completed"
              label={asrStatus.modelName ? `离线就绪 · ${asrStatus.modelName}` : '离线就绪'}
            />
          ) : (
            <>
              <StatusPill status="warning" label="未装语音包 · 可直接键入" />
              {onRunOfflineSampleTest ? (
                <Button variant="subtle" size="xs" onClick={onRunOfflineSampleTest}>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>用本机示例音频体验转写审核</span>
                </Button>
              ) : null}
            </>
          )}

          {canPlaybackAudio && onPlaybackAudio && !isRecording ? (
            <Button variant="secondary" size="xs" onClick={onPlaybackAudio}>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>回放原声</span>
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="info">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            离线仅作草稿 · 核对后填入
          </Badge>

          {onFallbackManual ? (
            <Button variant="ghost" size="xs" onClick={onFallbackManual}>
              <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
              <span>方言重 · 改手动点选</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* 有转写草稿时展开唯一纯白审校抽屉 */}
      {draftResult ? (
        <div className="flex flex-col gap-2.5 rounded-[8px] border border-[#0071E3]/25 bg-white p-3">
          {draftResult.lowConfidenceTokens.length > 0 ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-[#9A4800]">
                <span>以下词句把握较低，点击可快速改词：</span>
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
                          : 'border-[#9A4800]/25 bg-[#FFF5E6] text-[#9A4800] hover:bg-[#FFEBD0]',
                      )}
                    >
                      {token}
                    </button>
                  );
                })}
              </div>

              {activeToken ? (
                <div className="flex flex-wrap items-center gap-2 rounded-[8px] bg-[#F3F5F8] p-2">
                  <span className="text-[12px] text-[#4E5563]">将「{activeToken}」改为：</span>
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
                    className="h-7 w-36 rounded-[6px] border border-[rgba(15,23,42,0.14)] bg-white px-2 text-[13px] text-[#16191F] focus:border-[#0071E3] focus:outline-none"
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
            className="w-full rounded-[8px] border border-[rgba(15,23,42,0.12)] bg-[#F5F6F8]/60 px-3 py-2 text-[14px] text-[#16191F] focus:border-[#0071E3] focus:bg-white focus:outline-none"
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
