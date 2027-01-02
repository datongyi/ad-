import * as React from 'react';
import type { IpcAsrResult, IpcAsrStatus } from '@ad/shared-types';
import { OfflineVoiceAssistPanel } from '../../components';
import { getDesktopExt, getElectronClient } from '../../lib/electron-client';

export interface OfflineVoiceFeatureProps {
  assessmentId: string;
  itemCode: string;
  scaleCode?: string;
  onConfirmText: (confirmedText: string) => void;
  onSwitchToManual?: () => void;
  className?: string;
}

/**
 * 将 Float32 单声道采样降采样至 16kHz 16-bit PCM WAV 并编码为 Base64
 */
function encodeMonoWavBase64(
  chunks: Float32Array[],
  inputSampleRate: number,
): {
  base64: string;
  blob: Blob;
} {
  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  const targetRate = 16000;
  const ratio = inputSampleRate > 0 ? inputSampleRate / targetRate : 1;
  const outLength = Math.max(1, Math.floor(merged.length / ratio));
  const buffer = new ArrayBuffer(44 + outLength * 2);
  const view = new DataView(buffer);

  const writeStr = (pos: number, text: string): void => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(pos + i, text.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + outLength * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, outLength * 2, true);

  let writeOffset = 44;
  for (let i = 0; i < outLength; i += 1) {
    const srcIdx = Math.min(merged.length - 1, Math.floor(i * ratio));
    const sample = Math.max(-1, Math.min(1, merged[srcIdx] ?? 0));
    view.setInt16(writeOffset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    writeOffset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x4000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x4000));
  }
  return {
    base64: btoa(binary),
    blob: new Blob([buffer], { type: 'audio/wav' }),
  };
}

/**
 * 本地离线语音 Sidecar 交互容器：
 * - 支持真实浏览器麦克风采集 16kHz WAV，加密留档至本地 media_files 并提供原声回放；
 * - 检测到本地 sherpa-onnx 模型时直连离线 CLI 转写，未安装时展示通俗中文安装引导并支持离线样例验真；
 * - 所有转写草稿必须由医护点击「确认填入本题」后才写入表单，绝不自动判分。
 */
export function OfflineVoiceFeature({
  assessmentId,
  itemCode,
  scaleCode = 'avlt',
  onConfirmText,
  onSwitchToManual,
  className,
}: OfflineVoiceFeatureProps): React.JSX.Element {
  const [asrStatus, setAsrStatus] = React.useState<IpcAsrStatus>({
    available: false,
    running: false,
    modelName: null,
    fallbackMessage: '正在检查本机离线中文语音包状态...',
  });
  const [isRecording, setIsRecording] = React.useState(false);
  const [isTranscribing, setIsTranscribing] = React.useState(false);
  const [seconds, setSeconds] = React.useState(0);
  const [draft, setDraft] = React.useState<IpcAsrResult | null>(null);
  const [playbackUrl, setPlaybackUrl] = React.useState<string | null>(null);
  const [micHint, setMicHint] = React.useState<string | null>(null);

  const streamRef = React.useRef<MediaStream | null>(null);
  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const processorRef = React.useRef<ScriptProcessorNode | null>(null);
  const chunksRef = React.useRef<Float32Array[]>([]);
  const sampleRateRef = React.useRef<number>(16000);
  const audioElRef = React.useRef<HTMLAudioElement | null>(null);

  React.useEffect(() => {
    let mounted = true;
    void getElectronClient()
      .asr.getStatus()
      .then((status) => {
        if (mounted) setAsrStatus(status);
      })
      .catch(() => {
        if (mounted) {
          setAsrStatus({
            available: false,
            running: false,
            modelName: null,
            fallbackMessage:
              '本机暂未安装离线中文语音包，不影响正常评估；可随时用鼠标/小键盘录入，或运行 scripts/download-asr-model.ps1 安装本地语音模型。',
          });
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  React.useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  React.useEffect(() => {
    return () => {
      if (playbackUrl) {
        URL.revokeObjectURL(playbackUrl);
      }
      processorRef.current?.disconnect();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      void audioCtxRef.current?.close();
    };
  }, [playbackUrl]);

  const stopHardwareCapture = async (): Promise<void> => {
    processorRef.current?.disconnect();
    processorRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current) {
      await audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  };

  const handleStart = async (): Promise<void> => {
    setDraft(null);
    setMicHint(null);
    setSeconds(0);
    chunksRef.current = [];

    // 优先尝试真实麦克风采样；若无麦克风设备则平滑回退至 Sidecar 会话
    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function' &&
      typeof AudioContext !== 'undefined'
    ) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const ctx = new AudioContext();
        const source = ctx.createMediaStreamSource(stream);
        const processor = ctx.createScriptProcessor(4096, 1, 1);
        sampleRateRef.current = ctx.sampleRate;
        processor.onaudioprocess = (event: AudioProcessingEvent): void => {
          const channel = event.inputBuffer.getChannelData(0);
          chunksRef.current.push(new Float32Array(channel));
        };
        source.connect(processor);
        processor.connect(ctx.destination);
        streamRef.current = stream;
        audioCtxRef.current = ctx;
        processorRef.current = processor;
        await getElectronClient()
          .asr.startRecording(assessmentId, itemCode)
          .catch(() => undefined);
        setIsRecording(true);
        return;
      } catch {
        setMicHint('未检测到可用麦克风或权限未开启，已切换为本机离线语音审核模式。');
      }
    }

    const res = await getElectronClient().asr.startRecording(assessmentId, itemCode);
    setIsRecording(res.started);
  };

  const handleStop = async (): Promise<void> => {
    setIsRecording(false);
    setIsTranscribing(true);
    try {
      const capturedChunks = chunksRef.current;
      await stopHardwareCapture();

      if (capturedChunks.length > 0) {
        const { base64, blob } = encodeMonoWavBase64(capturedChunks, sampleRateRef.current);
        if (playbackUrl) URL.revokeObjectURL(playbackUrl);
        const nextUrl = URL.createObjectURL(blob);
        setPlaybackUrl(nextUrl);

        const ext = getDesktopExt();
        const { result } = await ext.transcribeWavAudio({
          assessmentId,
          itemCode,
          wavBase64: base64,
          durationMs: Math.max(500, seconds * 1000),
        });
        setDraft(result);
        return;
      }

      const fallbackResult = await getElectronClient().asr.stopAndTranscribe();
      setDraft(fallbackResult);
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleRunOfflineSample = async (): Promise<void> => {
    setIsTranscribing(true);
    setMicHint(null);
    try {
      const sampleResult = await getDesktopExt().runOfflineAsrSample(scaleCode);
      setDraft(sampleResult);
    } finally {
      setIsTranscribing(false);
    }
  };

  const handlePlayback = (): void => {
    if (!playbackUrl) return;
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    const audio = new Audio(playbackUrl);
    audioElRef.current = audio;
    void audio.play().catch(() => {
      setMicHint('当前设备暂不支持直接播放录音，音频文件已加密保存在本机评估记录中。');
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <OfflineVoiceAssistPanel
        asrStatus={asrStatus}
        isRecording={isRecording}
        isTranscribing={isTranscribing}
        recordingSeconds={seconds}
        draftResult={draft}
        onStartRecording={() => void handleStart()}
        onStopRecording={() => void handleStop()}
        onConfirmFillItem={(text) => {
          onConfirmText(text);
          setDraft(null);
        }}
        onDiscardDraft={() => setDraft(null)}
        onRunOfflineSampleTest={() => void handleRunOfflineSample()}
        canPlaybackAudio={Boolean(playbackUrl)}
        onPlaybackAudio={handlePlayback}
        onFallbackManual={onSwitchToManual}
        className={className}
      />
      {micHint ? <p className="text-[12px] text-[#6E6E73] px-1">{micHint}</p> : null}
    </div>
  );
}
