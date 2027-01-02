import * as React from 'react';
import { Check, Keyboard, Mic, MicOff, RotateCcw, ShieldCheck } from 'lucide-react';
import type { IpcAsrResult } from '@ad/shared-types';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';

export interface VoiceDraftCardProps {
  isRecording: boolean;
  recordingSeconds?: number;
  draftResult?: IpcAsrResult | null;
  unavailableReason?: string | null;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onConfirmDraft: (confirmedText: string) => void;
  onDiscardDraft: () => void;
  onSwitchToManual?: () => void;
  className?: string;
}

/**
 * 本地离线中文语音辅助转写草稿卡（人工核对闭环，方言或异常时无感切回手动录入）
 */
export function VoiceDraftCard({
  isRecording,
  recordingSeconds = 0,
  draftResult,
  unavailableReason,
  onStartRecording,
  onStopRecording,
  onConfirmDraft,
  onDiscardDraft,
  onSwitchToManual,
  className,
}: VoiceDraftCardProps): React.JSX.Element {
  const [editableText, setEditableText] = React.useState(draftResult?.text ?? '');

  React.useEffect(() => {
    setEditableText(draftResult?.text ?? '');
  }, [draftResult]);

  if (unavailableReason) {
    return (
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-[#FFF4E5] border border-[#B25000]/20 px-4 py-3 text-[13px] text-[#B25000]',
          className,
        )}
      >
        <span className="inline-flex items-center gap-2">
          <MicOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>当前无法语音转文字（{unavailableReason}），可直接点选或用小键盘录入</span>
        </span>
        {onSwitchToManual ? (
          <Button variant="secondary" size="xs" onClick={onSwitchToManual}>
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            <span>继续手动录入</span>
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-[12px] bg-[#EEF6FF]/75 border border-[#0071E3]/20 p-4',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'flex h-7 w-7 items-center justify-center rounded-full',
              isRecording ? 'bg-[#D70015] text-white' : 'bg-[#0071E3] text-white',
            )}
            aria-hidden="true"
          >
            <Mic className="h-3.5 w-3.5" />
          </span>
          <span className="text-[13px] font-semibold text-[#1D1D1F]">
            {isRecording ? '正在本地录音转写...' : '本地离线语音辅助'}
          </span>
          <Badge tone="info">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            本机离线 · 音频不出院
          </Badge>
          {isRecording ? (
            <span className="tabular-nums text-[12px] font-semibold text-[#D70015]">
              {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:
              {String(recordingSeconds % 60).padStart(2, '0')}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {isRecording ? (
            <Button variant="destructive" size="xs" onClick={onStopRecording}>
              停止并生成草稿
            </Button>
          ) : (
            <Button variant="primary" size="xs" onClick={onStartRecording}>
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{draftResult ? '重新录音' : '开始听写'}</span>
            </Button>
          )}
          {onSwitchToManual ? (
            <Button variant="ghost" size="xs" onClick={onSwitchToManual}>
              方言/手动录入
            </Button>
          ) : null}
        </div>
      </div>

      {draftResult ? (
        <div className="flex flex-col gap-2.5">
          {draftResult.lowConfidenceTokens.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-[#B25000]">
              <span>请重点核对以下词句：</span>
              {draftResult.lowConfidenceTokens.map((token, idx) => (
                <span
                  key={`${token}-${idx}`}
                  className="rounded-[5px] bg-[#FFF4E5] border border-[#B25000]/25 px-1.5 py-0.5 font-medium"
                >
                  {token}
                </span>
              ))}
            </div>
          ) : null}

          <textarea
            aria-label="离线语音转写草稿（医护核对修改后确认）"
            value={editableText}
            onChange={(event) => setEditableText(event.target.value)}
            rows={2}
            className="w-full rounded-[10px] border border-[#0071E3]/25 bg-white px-3 py-2 text-[14px] text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none focus:ring-2 focus:ring-[#0071E3]/20"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] text-[#6E6E73]">语音转文字仅作草稿，请核对后再填入</span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="xs" onClick={onDiscardDraft}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>丢弃草稿</span>
              </Button>
              <Button
                variant="primary"
                size="xs"
                disabled={editableText.trim().length === 0}
                onClick={() => onConfirmDraft(editableText.trim())}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>核对无误 · 确认填入</span>
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-[12px] text-[#6E6E73]">
          适用于动物流畅性、词汇回忆与访谈记录；老人方言较重时随时可用鼠标或小键盘直接勾选。
        </p>
      )}
    </div>
  );
}
