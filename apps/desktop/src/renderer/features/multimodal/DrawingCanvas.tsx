import * as React from 'react';
import { getStroke } from 'perfect-freehand';
import { Camera, Check, Eraser, PenTool, Upload } from 'lucide-react';
import { Badge, Button, cn } from '../../components';
import { getElectronClient } from '../../lib/electron-client';

export interface StrokePoint {
  x: number;
  y: number;
  t: number;
  pressure: number;
}

export interface RecordedStroke {
  strokeId: string;
  points: StrokePoint[];
}

export interface RecordedDrawingPayload {
  deliveryMode: 'digital_canvas' | 'paper_photo';
  viewport: { width: number; height: number };
  strokes: RecordedStroke[];
  mediaFileId?: string;
  capturedAt: string;
}

export interface DrawingCanvasProps {
  assessmentId: string;
  itemCode: string;
  /** formal=false(allowUndo=false) 时严格禁止撤销/清空以保护临床测验效度 */
  allowUndo?: boolean;
  width?: number;
  height?: number;
  initialStrokes?: RecordedStroke[];
  onSavePayload?: (payload: RecordedDrawingPayload) => void;
  className?: string;
}

function getSvgPathFromStroke(stroke: number[][]): string {
  if (stroke.length === 0) return '';
  const first = stroke[0];
  if (!first) return '';
  const parts: string[] = [`M ${first[0]?.toFixed(2) ?? 0} ${first[1]?.toFixed(2) ?? 0}`];
  for (let i = 1; i < stroke.length; i += 1) {
    const prev = stroke[i - 1];
    const curr = stroke[i];
    if (!prev || !curr) continue;
    const mx = ((prev[0] ?? 0) + (curr[0] ?? 0)) / 2;
    const my = ((prev[1] ?? 0) + (curr[1] ?? 0)) / 2;
    parts.push(
      `Q ${prev[0]?.toFixed(2) ?? 0} ${prev[1]?.toFixed(2) ?? 0} ${mx.toFixed(2)} ${my.toFixed(2)}`,
    );
  }
  parts.push('Z');
  return parts.join(' ');
}

/**
 * Windows 11 多模态手写轨迹画板（HTML5 Pointer Events + perfect-freehand）与纸笔拍照双轨组件：
 * - 采集坐标、时间戳与压感（{x, y, t, pressure}）并加密落盘；
 * - 正式测验模式（allowUndo=false）严禁撤销/清空，保护临床画钟/临摹/连线效度；
 * - 支持高龄老人一键切“纸笔作答 + 拍照留档”（摄像头/高拍仪或本地图片导入）。
 */
export function DrawingCanvas({
  assessmentId,
  itemCode,
  allowUndo = false,
  width = 680,
  height = 360,
  initialStrokes = [],
  onSavePayload,
  className,
}: DrawingCanvasProps): React.JSX.Element {
  const [mode, setMode] = React.useState<'digital_canvas' | 'paper_photo'>('digital_canvas');
  const [strokes, setStrokes] = React.useState<RecordedStroke[]>(initialStrokes);
  const [activeStroke, setActiveStroke] = React.useState<RecordedStroke | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [savedNotice, setSavedNotice] = React.useState<string | null>(null);

  // 纸笔拍照状态
  const [cameraActive, setCameraActive] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = React.useState<string | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const svgRef = React.useRef<SVGSVGElement | null>(null);

  React.useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }
    };
  }, []);

  const stopCamera = (): void => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async (): Promise<void> => {
    setCameraError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('当前设备未检测到可用摄像头，请使用下方「导入高拍仪/纸笔照片」按钮。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError('未能开启摄像头权限，可直接通过「导入纸笔照片」留档。');
    }
  };

  const persistBase64Media = async (
    base64Content: string,
    mediaType: 'stroke_json' | 'paper_photo',
    nextStrokes: RecordedStroke[],
  ): Promise<void> => {
    setSaving(true);
    try {
      const client = getElectronClient();
      const record = await client.media.saveEncryptedMedia({
        assessmentId,
        itemCode,
        mediaType,
        base64Content,
      });
      const payload: RecordedDrawingPayload = {
        deliveryMode: mediaType === 'paper_photo' ? 'paper_photo' : 'digital_canvas',
        viewport: { width, height },
        strokes: nextStrokes,
        mediaFileId: record.id,
        capturedAt: new Date().toISOString(),
      };
      onSavePayload?.(payload);
      setSavedNotice(
        mediaType === 'paper_photo'
          ? '纸笔照片已加密归档'
          : `已加密记录 ${nextStrokes.length} 笔轨迹`,
      );
    } finally {
      setSaving(false);
    }
  };

  const captureFromVideo = async (): Promise<void> => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 960;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    setPhotoPreviewUrl(dataUrl);
    stopCamera();
    const base64 = dataUrl.split(',')[1] ?? '';
    if (base64) {
      await persistBase64Media(base64, 'paper_photo', []);
    }
  };

  const handlePhotoFileChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;
      setPhotoPreviewUrl(result);
      const base64 = result.split(',')[1] ?? '';
      if (base64) {
        void persistBase64Media(base64, 'paper_photo', []);
      }
    };
    reader.readAsDataURL(file);
  };

  const toRelativePoint = (event: React.PointerEvent<SVGSVGElement>): StrokePoint => {
    const rect = svgRef.current?.getBoundingClientRect();
    const x = rect ? ((event.clientX - rect.left) / rect.width) * width : event.clientX;
    const y = rect ? ((event.clientY - rect.top) / rect.height) * height : event.clientY;
    return {
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      t: Date.now(),
      pressure: event.pressure > 0 ? Math.round(event.pressure * 1000) / 1000 : 0.5,
    };
  };

  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = toRelativePoint(event);
    setActiveStroke({
      strokeId: `s-${Date.now()}-${strokes.length + 1}`,
      points: [point],
    });
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>): void => {
    if (!activeStroke) return;
    const point = toRelativePoint(event);
    setActiveStroke((prev) => (prev ? { ...prev, points: [...prev.points, point] } : null));
  };

  const handlePointerUp = (): void => {
    if (!activeStroke) return;
    const nextStrokes = [...strokes, activeStroke];
    setStrokes(nextStrokes);
    setActiveStroke(null);
    const jsonStr = JSON.stringify({
      viewport: { width, height },
      strokes: nextStrokes,
    });
    const base64 = btoa(unescape(encodeURIComponent(jsonStr)));
    void persistBase64Media(base64, 'stroke_json', nextStrokes);
  };

  const allStrokes = activeStroke ? [...strokes, activeStroke] : strokes;

  return (
    <div
      data-canvas-allow-undo={allowUndo ? 'true' : 'false'}
      className={cn('flex flex-col gap-3', className)}
    >
      {/* 顶部双轨切换：电子画板 <-> 一键切纸笔拍照 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button
            variant={mode === 'digital_canvas' ? 'primary' : 'secondary'}
            size="xs"
            onClick={() => {
              stopCamera();
              setMode('digital_canvas');
            }}
          >
            <PenTool className="h-3.5 w-3.5" aria-hidden="true" />
            <span>触控/手写画板</span>
          </Button>
          <Button
            variant={mode === 'paper_photo' ? 'primary' : 'secondary'}
            size="xs"
            onClick={() => setMode('paper_photo')}
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            <span>一键切纸笔拍照</span>
          </Button>
          {!allowUndo ? (
            <Badge tone="warning">正式测验 · 已禁用撤销/清空</Badge>
          ) : (
            <Badge tone="info">练习模式 · 允许擦除重试</Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1 text-[12px] text-[#248A3D]">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {savedNotice}
            </span>
          ) : null}

          {mode === 'digital_canvas' && allowUndo ? (
            <Button
              variant="secondary"
              size="xs"
              disabled={strokes.length === 0 || saving}
              onClick={() => {
                setStrokes([]);
                setSavedNotice(null);
              }}
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>清空练习画板</span>
            </Button>
          ) : null}
        </div>
      </div>

      {mode === 'digital_canvas' ? (
        <div className="overflow-hidden rounded-[14px] border border-black/[0.12] bg-white">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="block w-full h-[320px] touch-none select-none cursor-crosshair bg-white"
            aria-label="认知评估手写绘图画板"
          >
            {allStrokes.map((stroke) => {
              const outline = getStroke(
                stroke.points.map((p) => [p.x, p.y, p.pressure]),
                {
                  size: 4.5,
                  thinning: 0.45,
                  smoothing: 0.55,
                  streamline: 0.5,
                },
              );
              const d = getSvgPathFromStroke(outline);
              return <path key={stroke.strokeId} d={d} fill="#111111" />;
            })}
          </svg>
          <div className="flex items-center justify-between border-t border-black/[0.06] bg-[#F5F5F7] px-3.5 py-2 text-[12px] text-[#6E6E73] tabular-nums">
            <span>已记录 {strokes.length} 笔</span>
            <span>老人不习惯电子笔时，可随时点击上方「一键切纸笔拍照」</span>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-[14px] border border-black/[0.1] bg-[#F5F5F7] p-4">
          <div className="flex flex-wrap items-center gap-2">
            {!cameraActive ? (
              <Button variant="primary" size="sm" onClick={() => void startCamera()}>
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>打开摄像头 / 高拍仪拍照</span>
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={() => void captureFromVideo()}>
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>拍摄并加密归档</span>
              </Button>
            )}

            <label className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-black/[0.12] bg-white px-3 text-[13px] font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] cursor-pointer">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>导入纸笔照片文件</span>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoFileChange}
                className="sr-only"
              />
            </label>
          </div>

          {cameraError ? <p className="text-[12px] text-[#B25000]">{cameraError}</p> : null}

          {cameraActive ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="max-h-[280px] w-full rounded-[10px] bg-black object-contain"
            />
          ) : null}

          {photoPreviewUrl ? (
            <img
              src={photoPreviewUrl}
              alt="已拍摄的纸笔作答留档"
              className="max-h-[280px] w-full rounded-[10px] border border-black/[0.08] bg-white object-contain"
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
