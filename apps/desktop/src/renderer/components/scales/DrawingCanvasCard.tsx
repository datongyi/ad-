import * as React from 'react';
import { getStroke } from 'perfect-freehand';
import { Camera, Check, Eraser, PenTool } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { StimulusSvg } from '../stimuli/StimulusSvgLibrary';

export interface DrawingStrokePoint {
  x: number;
  y: number;
  pressure: number;
  tMs: number;
}

export interface DrawingStrokeRecord {
  pointerType: string;
  points: DrawingStrokePoint[];
}

export interface DrawingSnapshot {
  strokes: DrawingStrokeRecord[];
  elapsedMs: number;
  canvasWidth: number;
  canvasHeight: number;
  imageDataUrl?: string;
}

export interface DrawingCanvasCardProps {
  title: string;
  instruction?: string;
  /** practice 练习模式可擦除重试；official 正式测验绝不展示撤销/清空按钮 */
  mode: 'practice' | 'official';
  /** 可选参考图 ID（如 mmse-pentagons、adas-cube、mocab-trail） */
  referenceAssetId?: string | null;
  /** side_by_side：左示范右空白临摹；overlay：直接在底图上连线（如 MoCA-B 连线） */
  layout?: 'side_by_side' | 'overlay';
  initialStrokes?: DrawingStrokeRecord[];
  onStrokeChange?: (snapshot: DrawingSnapshot) => void;
  /** 老人不习惯电子屏/手抖时一键切换为纸笔作答 + 拍照留档 */
  onSwitchToPaperPhoto?: () => void;
  paperPhotoPreviewUrl?: string | null;
  className?: string;
}

function getSvgPathFromStroke(stroke: number[][]): string {
  if (stroke.length === 0) return '';
  const first = stroke[0];
  if (!first) return '';
  const d: Array<string | number> = ['M', first[0] ?? 0, first[1] ?? 0, 'Q'];
  for (let i = 0; i < stroke.length; i += 1) {
    const p0 = stroke[i];
    const p1 = stroke[(i + 1) % stroke.length];
    if (!p0 || !p1) continue;
    const x0 = p0[0] ?? 0;
    const y0 = p0[1] ?? 0;
    const x1 = p1[0] ?? 0;
    const y1 = p1[1] ?? 0;
    d.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  d.push('Z');
  return d.join(' ');
}

/**
 * 基于 perfect-freehand 的临床手写画板卡片：
 * - 适配 MMSE 双五边形、MoCA-B 连线、ADAS Q4 四幅几何临摹
 * - official 正式模式严格禁止撤销/清空，完整保留停顿与涂改轨迹
 * - 一键切换「老人手抖 · 改纸笔拍照」兜底
 */
export function DrawingCanvasCard({
  title,
  instruction,
  mode,
  referenceAssetId,
  layout = 'side_by_side',
  initialStrokes = [],
  onStrokeChange,
  onSwitchToPaperPhoto,
  paperPhotoPreviewUrl,
  className,
}: DrawingCanvasCardProps): React.JSX.Element {
  const [strokes, setStrokes] = React.useState<DrawingStrokeRecord[]>(initialStrokes);
  const [activeStroke, setActiveStroke] = React.useState<DrawingStrokeRecord | null>(null);
  const startedAtRef = React.useRef<number | null>(null);
  const svgRef = React.useRef<SVGSVGElement | null>(null);

  const CANVAS_W = 480;
  const CANVAS_H = 300;

  const toCanvasPoint = (event: React.PointerEvent<SVGSVGElement>): DrawingStrokePoint => {
    const rect = event.currentTarget.getBoundingClientRect();
    const scaleX = rect.width > 0 ? CANVAS_W / rect.width : 1;
    const scaleY = rect.height > 0 ? CANVAS_H / rect.height : 1;
    const now = Date.now();
    if (startedAtRef.current === null) {
      startedAtRef.current = now;
    }
    return {
      x: Math.round((event.clientX - rect.left) * scaleX * 10) / 10,
      y: Math.round((event.clientY - rect.top) * scaleY * 10) / 10,
      pressure: event.pressure > 0 ? event.pressure : 0.5,
      tMs: now - startedAtRef.current,
    };
  };

  const emitSnapshot = (nextStrokes: DrawingStrokeRecord[]): void => {
    const elapsedMs = startedAtRef.current ? Date.now() - startedAtRef.current : 0;
    onStrokeChange?.({
      strokes: nextStrokes,
      elapsedMs,
      canvasWidth: CANVAS_W,
      canvasHeight: CANVAS_H,
    });
  };

  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>): void => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const point = toCanvasPoint(event);
    setActiveStroke({ pointerType: event.pointerType || 'mouse', points: [point] });
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>): void => {
    if (!activeStroke) return;
    const point = toCanvasPoint(event);
    setActiveStroke((prev) => (prev ? { ...prev, points: [...prev.points, point] } : null));
  };

  const finishStroke = (): void => {
    if (!activeStroke) return;
    const nextStrokes = [...strokes, activeStroke];
    setStrokes(nextStrokes);
    setActiveStroke(null);
    emitSnapshot(nextStrokes);
  };

  const handlePracticeClear = (): void => {
    if (mode !== 'practice') return;
    setStrokes([]);
    setActiveStroke(null);
    startedAtRef.current = null;
    emitSnapshot([]);
  };

  const allStrokes = activeStroke ? [...strokes, activeStroke] : strokes;

  return (
    <div
      data-canvas-mode={mode}
      className={cn(
        'flex flex-col gap-4 rounded-[14px] border border-black/[0.08] bg-white p-5',
        className,
      )}
    >
      {/* 头部标题与模式说明 */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-[16px] font-semibold text-[#1D1D1F]">{title}</h3>
            {mode === 'practice' ? (
              <Badge tone="info">练习画板（可擦除）</Badge>
            ) : (
              <Badge tone="neutral">正式测验 · 真实保留全部笔迹</Badge>
            )}
          </div>
          {instruction ? <p className="mt-0.5 text-[13px] text-[#6E6E73]">{instruction}</p> : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 仅练习模式允许擦除；正式测验绝不渲染任何撤销/清空按钮 */}
          {mode === 'practice' ? (
            <Button variant="secondary" size="xs" onClick={handlePracticeClear}>
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>擦除重试</span>
            </Button>
          ) : null}

          {onSwitchToPaperPhoto ? (
            <Button variant="subtle" size="xs" onClick={onSwitchToPaperPhoto}>
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>老人手抖 · 改纸笔拍照</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* 如已切换纸笔拍照并有照片预览 */}
      {paperPhotoPreviewUrl ? (
        <div className="flex flex-col items-center gap-2 rounded-[12px] border border-[#248A3D]/25 bg-[#EAF7EE]/40 p-4">
          <img
            src={paperPhotoPreviewUrl}
            alt="纸笔作答拍照留档"
            className="max-h-[260px] rounded-[10px] object-contain"
          />
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#248A3D]">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            已保存纸笔拍照留档（施测方式已标记为纸笔拍照）
          </span>
        </div>
      ) : (
        <div
          className={cn(
            'grid gap-4',
            referenceAssetId && layout === 'side_by_side'
              ? 'grid-cols-1 md:grid-cols-[240px_1fr]'
              : 'grid-cols-1',
          )}
        >
          {referenceAssetId && layout === 'side_by_side' ? (
            <div className="flex flex-col items-center justify-center rounded-[12px] border border-black/[0.08] bg-[#F5F5F7]/70 p-4">
              <span className="mb-2 text-[12px] font-medium text-[#6E6E73]">示范图形</span>
              <StimulusSvg assetId={referenceAssetId} className="w-[190px]" />
            </div>
          ) : null}

          {/* 手写采集区 */}
          <div className="relative overflow-hidden rounded-[12px] border-2 border-black/[0.12] bg-white">
            {referenceAssetId && layout === 'overlay' ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-90 p-3">
                <StimulusSvg assetId={referenceAssetId} className="w-full max-h-full" />
              </div>
            ) : null}

            <svg
              ref={svgRef}
              viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
              role="application"
              aria-label={`${title}手写画板`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
              className="relative z-10 block h-[280px] w-full touch-none cursor-crosshair select-none"
            >
              {allStrokes.map((stroke, idx) => {
                const outline = getStroke(
                  stroke.points.map((p) => [p.x, p.y, p.pressure]),
                  {
                    size: 5,
                    thinning: 0.45,
                    smoothing: 0.55,
                    streamline: 0.5,
                  },
                );
                const pathData = getSvgPathFromStroke(outline);
                return <path key={idx} d={pathData} fill="#111111" />;
              })}
            </svg>

            <div className="pointer-events-none absolute bottom-2 right-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] text-[#6E6E73] border border-black/[0.06] tabular-nums">
              <PenTool className="h-3 w-3" aria-hidden="true" />
              <span>已记录 {strokes.length} 笔</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
