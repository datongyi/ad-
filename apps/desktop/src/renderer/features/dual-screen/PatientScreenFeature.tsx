import * as React from 'react';
import type { DualScreenStepPayload } from '@ad/shared-types';
import { DrawingCanvasCard, PatientScreenView, type DrawingSnapshot } from '../../components';

/**
 * 外接副屏患者独立路由视图（#/patient）：
 * - 物理隔离医护导航、分值、标准答案与家属叙述（preload 仅暴露 window.patientBridge）；
 * - 支持 40 张原创离线 SVG 刺激图高清展示（BNT-30、MMSE 五边形、MoCA-B、ADAS Q4），绝不显示标准答案文字；
 * - 正式画布严格禁止撤销/清空，完整记录坐标/时间戳/笔压并回传医护端；
 * - 内置 Windows 本地离线慢速语音朗读题目（零公网云依赖）。
 */
export function PatientScreenFeature(): React.JSX.Element {
  const [step, setStep] = React.useState<DualScreenStepPayload | null>(null);
  const [paused, setPaused] = React.useState(false);
  const [calmPauseMessage, setCalmPauseMessage] =
    React.useState('请安心休息一会儿，喝口水不着急，准备好后再继续');
  const [isReadingAloud, setIsReadingAloud] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [pendingDrawingJson, setPendingDrawingJson] = React.useState<string | null>(null);
  const stepShownAtRef = React.useRef<number>(Date.now());

  React.useEffect(() => {
    const bridge = window.patientBridge;
    if (!bridge) return;
    const unsubStep = bridge.onStepUpdate((payload) => {
      setStep(payload);
      setPaused(payload.paused);
      setPendingDrawingJson(null);
      setConfirmOpen(false);
      stepShownAtRef.current = Date.now();
    });
    const unsubPause = bridge.onPauseUpdate((payload) => {
      setPaused(payload.paused);
      if (payload.calmMessage) {
        setCalmPauseMessage(payload.calmMessage);
      }
    });
    return () => {
      unsubStep();
      unsubPause();
    };
  }, []);

  const handleToggleReadAloud = (): void => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !step) return;
    if (isReadingAloud) {
      window.speechSynthesis.cancel();
      setIsReadingAloud(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(step.promptText);
    utterance.lang = 'zh-CN';
    utterance.rate = 0.82;
    utterance.onend = () => setIsReadingAloud(false);
    utterance.onerror = () => setIsReadingAloud(false);
    setIsReadingAloud(true);
    window.speechSynthesis.speak(utterance);
  };

  const submitAnswerToMain = (rawValue: unknown, strokeJson?: string): void => {
    if (!step) return;
    const responseMs = Math.max(0, Date.now() - stepShownAtRef.current);
    window.patientBridge?.submitPatientEvent({
      assessmentId: step.assessmentId,
      itemCode: step.itemCode,
      rawValue,
      responseMs,
      strokeJson,
    });
  };

  const handleStrokeChange = (snapshot: DrawingSnapshot): void => {
    const serialized = JSON.stringify(snapshot);
    setPendingDrawingJson(serialized);
    // 实时同步手写轨迹快照给医护端（仅携带轨迹，不自动判分）
    if (step) {
      window.patientBridge?.submitPatientEvent({
        assessmentId: step.assessmentId,
        itemCode: step.itemCode,
        rawValue: '__drawing_stroke_live__',
        responseMs: Math.max(0, Date.now() - stepShownAtRef.current),
        strokeJson: serialized,
      });
    }
  };

  const isDrawingStep = step !== null && step.inputType === 'drawing_canvas';
  const isStimulusOrCanvas = step !== null && (isDrawingStep || Boolean(step.stimulusAssetId));
  const canvasLayout = step?.stimulusAssetId === 'mocab-trail' ? 'overlay' : 'side_by_side';

  return (
    <PatientScreenView
      paused={paused}
      calmPauseMessage={calmPauseMessage}
      onResumeFromRest={() => setPaused(false)}
      shellProps={{
        stepLabel: step ? '请按您的真实感受慢慢作答' : '日常记忆健康交流',
        isReadingAloud,
        onReadAloud: step ? handleToggleReadAloud : undefined,
        onRequestRest: () => setPaused(true),
      }}
      viewType={!step ? 'waiting' : isStimulusOrCanvas ? 'stimulus' : 'question'}
      questionProps={
        step && !isStimulusOrCanvas
          ? {
              questionId: `${step.assessmentId}:${step.itemCode}`,
              prompt: step.promptText,
              options:
                step.options && step.options.length > 0
                  ? step.options
                  : [
                      { value: 'yes', label: '是' },
                      { value: 'no', label: '否' },
                    ],
              antiTremorLockMs: 400,
              onSelect: (val) => submitAnswerToMain(val),
            }
          : undefined
      }
      stimulusProps={
        step && isStimulusOrCanvas
          ? {
              title: step.promptText,
              instruction: isDrawingStep
                ? '请在白色画板上按图示作画，完成后点击下方“我完成了”'
                : '请仔细看清下方图示，直接口头告诉医生即可',
              mode: step.allowCanvasUndo ? 'practice' : 'official',
              stimulusAssetId: step.stimulusAssetId ?? null,
              canvasSlot: isDrawingStep ? (
                <DrawingCanvasCard
                  key={`${step.assessmentId}:${step.itemCode}:${step.stimulusAssetId ?? 'blank'}`}
                  title={step.promptText}
                  mode={step.allowCanvasUndo ? 'practice' : 'official'}
                  referenceAssetId={step.stimulusAssetId ?? null}
                  layout={canvasLayout}
                  onStrokeChange={handleStrokeChange}
                  className="w-full border-0 p-0 shadow-none"
                />
              ) : undefined,
              onFinishDrawing: isDrawingStep ? () => setConfirmOpen(true) : undefined,
            }
          : undefined
      }
      confirmDialogProps={{
        open: confirmOpen,
        onOpenChange: setConfirmOpen,
        onConfirm: () => {
          submitAnswerToMain('__drawing_completed__', pendingDrawingJson ?? undefined);
        },
      }}
    />
  );
}
