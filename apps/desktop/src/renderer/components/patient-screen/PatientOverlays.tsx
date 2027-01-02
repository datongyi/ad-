import * as React from 'react';
import { Coffee, Play } from 'lucide-react';
import { Button } from '../ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/Dialog';
import { PatientScreenShell, type PatientScreenShellProps } from './PatientScreenShell';
import { PatientQuestionCard, type PatientQuestionCardProps } from './PatientQuestionCard';
import { PatientStimulusFrame, type PatientStimulusFrameProps } from './PatientStimulusFrame';

export interface PatientRestScreenProps {
  calmMessage?: string;
  onResume?: () => void;
}

/**
 * 温和放松的休息屏（#FCFBF8 暖瓷白底 + #2A2E35 13.17:1 AAA 文字，零压迫感）
 */
export function PatientRestScreen({
  calmMessage = '请安心休息一会儿，喝口水不着急，准备好后再继续',
  onResume,
}: PatientRestScreenProps): React.JSX.Element {
  return (
    <div className="patient-screen-root flex min-h-screen w-full flex-col items-center justify-center gap-8 bg-[#FCFBF8] px-8 text-center">
      <div
        className="flex h-24 w-24 items-center justify-center rounded-full bg-[#FFF5E6] text-[#9A4800]"
        aria-hidden="true"
      >
        <Coffee className="h-12 w-12" />
      </div>

      <div className="flex max-w-[680px] flex-col gap-3">
        <h1 className="text-[32px] font-semibold text-[#111111]">休息一下</h1>
        <p className="text-[22px] leading-relaxed text-[#2A2E35]">{calmMessage}</p>
      </div>

      {onResume ? (
        <Button variant="primary" size="elderly" onClick={onResume} className="min-w-[260px]">
          <Play className="h-6 w-6 shrink-0" aria-hidden="true" />
          <span>我休息好了，继续</span>
        </Button>
      ) : null}
    </div>
  );
}

export interface PatientConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
}

/**
 * 适老大字柔和确认弹层（14px 端庄圆角，100% 替代浏览器原生 window.confirm）
 */
export function PatientConfirmDialog({
  open,
  onOpenChange,
  title = '确认提交这一页吗？',
  description = '选好了就点提交，不用紧张，随时可以慢慢来。',
  confirmLabel = '确认提交',
  cancelLabel = '再看看',
  onConfirm,
}: PatientConfirmDialogProps): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent hideCloseButton className="max-w-[540px] rounded-[14px] p-8">
        <DialogHeader className="pr-0 mb-6 text-center">
          <DialogTitle className="text-[26px] font-semibold text-[#111111]">{title}</DialogTitle>
          <DialogDescription className="mt-2 text-[20px] leading-relaxed text-[#4A505C]">
            {description}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            variant="elderly"
            size="elderly"
            className="flex-1"
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            variant="primary"
            size="elderly"
            className="flex-1"
            onClick={() => {
              onOpenChange(false);
              onConfirm();
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export interface PatientScreenViewProps {
  paused?: boolean;
  calmPauseMessage?: string;
  onResumeFromRest?: () => void;
  shellProps: Omit<PatientScreenShellProps, 'children'>;
  viewType: 'waiting' | 'question' | 'stimulus';
  questionProps?: PatientQuestionCardProps;
  stimulusProps?: PatientStimulusFrameProps;
  confirmDialogProps?: PatientConfirmDialogProps;
}

/**
 * 独立患者屏统一入口视图（可直接挂载在 #/patient 副屏路由）
 */
export function PatientScreenView({
  paused = false,
  calmPauseMessage,
  onResumeFromRest,
  shellProps,
  viewType,
  questionProps,
  stimulusProps,
  confirmDialogProps,
}: PatientScreenViewProps): React.JSX.Element {
  if (paused) {
    return <PatientRestScreen calmMessage={calmPauseMessage} onResume={onResumeFromRest} />;
  }

  return (
    <>
      <PatientScreenShell {...shellProps}>
        {viewType === 'question' && questionProps ? (
          <PatientQuestionCard {...questionProps} />
        ) : viewType === 'stimulus' && stimulusProps ? (
          <PatientStimulusFrame {...stimulusProps} />
        ) : (
          <div className="flex flex-col items-center gap-4 text-center">
            <h1 className="text-[30px] font-semibold text-[#111111]">您好，欢迎来到记忆健康交流</h1>
            <p className="text-[22px] text-[#4A505C] max-w-[600px] leading-relaxed">
              请放松坐好，稍后屏幕上会逐题显示清晰的大字问题或图片，我们慢慢来。
            </p>
          </div>
        )}
      </PatientScreenShell>

      {confirmDialogProps ? <PatientConfirmDialog {...confirmDialogProps} /> : null}
    </>
  );
}
