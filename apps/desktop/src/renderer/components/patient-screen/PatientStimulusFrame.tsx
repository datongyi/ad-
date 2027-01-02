import * as React from 'react';
import { Check, Eraser } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { cn } from '../ui/cn';
import { StimulusSvg, hasStimulusAsset } from '../stimuli/StimulusSvgLibrary';

export interface PatientStimulusFrameProps {
  title?: string;
  instruction?: string;
  /** practice 练习模式允许擦除重试；official 正式测验严禁暴露撤销或清空按钮，保护临床效度 */
  mode: 'practice' | 'official';
  /** 内置原创离线 SVG 刺激图 ID（如 bnt-01..bnt-30、mmse-pentagons、mocab-animals、adas-cube） */
  stimulusAssetId?: string | null;
  imageSrc?: string | null;
  imageAlt?: string;
  /** 外部注入的 HTML5 Canvas / perfect-freehand 画布节点 */
  canvasSlot?: React.ReactNode;
  onResetPracticeCanvas?: () => void;
  onFinishDrawing?: () => void;
  className?: string;
}

/**
 * 患者屏高清视觉刺激与画布承载框（纯图 660px 画廊比例 / 画布 840px 全宽，正式测验严格禁撤销）
 */
export function PatientStimulusFrame({
  title,
  instruction,
  mode,
  stimulusAssetId,
  imageSrc,
  imageAlt = '视觉参考图形',
  canvasSlot,
  onResetPracticeCanvas,
  onFinishDrawing,
  className,
}: PatientStimulusFrameProps): React.JSX.Element {
  const isCanvasMode = Boolean(canvasSlot);

  return (
    <div
      data-stimulus-mode={mode}
      className={cn('flex w-full flex-col items-center gap-6', className)}
    >
      {title || instruction || mode === 'practice' ? (
        <div className="flex flex-col items-center gap-2 text-center">
          {mode === 'practice' ? (
            <Badge tone="info" className="px-3 py-1 text-[14px]">
              练习示范（可反复尝试）
            </Badge>
          ) : null}
          {title ? (
            <h1 className="text-[28px] sm:text-[32px] font-semibold text-[#111111] leading-snug">
              {title}
            </h1>
          ) : null}
          {instruction ? (
            <p className="text-[20px] text-[#4A505C] leading-relaxed max-w-[700px]">
              {instruction}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* 纯白高对比图形/画布主舞台（纯图 660px 3:2 画廊画卡；画布 840px 宽舒作画） */}
      <div
        className={cn(
          'flex w-full items-center justify-center rounded-[14px] border-[1.5px] border-[rgba(15,23,42,0.15)] bg-white',
          isCanvasMode
            ? 'max-w-[840px] min-h-[360px] p-4'
            : 'max-w-[660px] min-h-[360px] max-h-[450px] p-8',
        )}
      >
        {canvasSlot ? (
          canvasSlot
        ) : stimulusAssetId && hasStimulusAsset(stimulusAssetId) ? (
          <StimulusSvg
            assetId={stimulusAssetId}
            showClinicianCaption={false}
            className="w-full max-w-[380px]"
          />
        ) : imageSrc ? (
          <img
            src={imageSrc}
            alt={imageAlt}
            className="max-h-[390px] max-w-full object-contain select-none"
            draggable={false}
          />
        ) : (
          <span className="text-[20px] text-[#4A505C]">请稍候，马上为您显示下一张图片</span>
        )}
      </div>

      {/* 底部动作栏：仅练习模式展示擦除按钮；正式测验严格隐藏撤销/清空 */}
      <div className="flex flex-wrap items-center justify-center gap-4">
        {mode === 'practice' && onResetPracticeCanvas ? (
          <Button
            variant="secondary"
            size="elderly"
            onClick={onResetPracticeCanvas}
            className="border-[1.5px] border-[rgba(15,23,42,0.20)]"
          >
            <Eraser className="h-6 w-6 shrink-0" aria-hidden="true" />
            <span>擦除重试</span>
          </Button>
        ) : null}

        {onFinishDrawing ? (
          <Button variant="primary" size="elderly" onClick={onFinishDrawing}>
            <Check className="h-6 w-6 shrink-0" aria-hidden="true" />
            <span>我完成了</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
