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
 * 患者屏高清视觉刺激与画布承载框（严格区分练习模式与正式测验模式，正式测验隐藏撤销/清空）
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
            <h1 className="text-[26px] sm:text-[30px] font-semibold text-[#111111] leading-snug">
              {title}
            </h1>
          ) : null}
          {instruction ? (
            <p className="text-[20px] text-[#6E6E73] leading-relaxed max-w-[700px]">
              {instruction}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* 纯白高对比图形/画布主舞台 */}
      <div className="flex w-full min-h-[340px] items-center justify-center rounded-[18px] border-2 border-black/[0.12] bg-white p-4">
        {canvasSlot ? (
          canvasSlot
        ) : stimulusAssetId && hasStimulusAsset(stimulusAssetId) ? (
          <StimulusSvg
            assetId={stimulusAssetId}
            showClinicianCaption={false}
            className="w-full max-w-[460px]"
          />
        ) : imageSrc ? (
          <img
            src={imageSrc}
            alt={imageAlt}
            className="max-h-[460px] max-w-full object-contain select-none"
            draggable={false}
          />
        ) : (
          <span className="text-[20px] text-[#6E6E73]">请稍候，马上为您显示下一张图片</span>
        )}
      </div>

      {/* 底部动作栏：仅练习模式展示擦除按钮；正式测验严格隐藏撤销/清空 */}
      <div className="flex flex-wrap items-center justify-center gap-4">
        {mode === 'practice' && onResetPracticeCanvas ? (
          <Button
            variant="secondary"
            size="elderly"
            onClick={onResetPracticeCanvas}
            className="border-2 border-black/[0.2]"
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
