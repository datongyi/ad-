import * as React from 'react';
import { Monitor, QrCode, SkipForward, Users } from 'lucide-react';
import type {
  AnswerInput,
  AnswerStatus,
  Assessment,
  Patient,
  ScaleDefinition,
  ScaleItemDefinition,
  Visit,
  VisitContextSnapshot,
} from '@ad/shared-types';
import {
  DELAYED_RECALL_TIMERS,
  SCALE_DEFINITIONS,
  evaluateScale,
  evaluateSkipState,
  getScaleDefinition,
  isScaleCode,
} from '@ad/scale-engine';
import {
  AssessmentWorkspaceShell,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  FamilyPairingModal,
  Input,
  KeypadHintBar,
  MissingStatusBar,
  Textarea,
  cn,
  type ItemTimerDisplay,
  type ScaleNavItem,
} from '../../components';
import { getDesktopExt, getElectronClient } from '../../lib/electron-client';
import {
  buildMissingLabelToCodeMap,
  formatUserError,
  localizeEvaluationForDisplay,
} from '../../lib/clinical-labels';
import { attachKeypadScheduler } from '../../lib/hotkeys/keypad-scheduler';
import { useAppStore } from '../../lib/stores/useAppStore';
import { DrawingCanvas } from '../multimodal/DrawingCanvas';
import { OfflineVoiceFeature } from '../multimodal/OfflineVoiceFeature';
import { useCore8ScaleWorkspace, type PatientLiveStrokeStatus } from './Core8ScaleWorkspace';

export interface ScaleRunnerFeatureProps {
  patient: Patient;
  patientDisplayName: string;
  visit: Visit;
  visitAssessments: Assessment[];
  activeAssessmentId: string;
  onSelectAssessment: (
    assessmentId: string,
    scaleCode: string,
    lastItemCode?: string | null,
  ) => void;
  onBackToWorkbench: () => void;
  onAssessmentUpdated: () => void;
}

const DEFAULT_DEBOUNCE_MS = 300;
const INFORMANT_SCALES = new Set(['cdr', 'faq', 'ecog', 'npi', 'scd_q9', 'structured_interview']);

function resolveScaleDef(code: string): ScaleDefinition {
  if (isScaleCode(code)) {
    const found = getScaleDefinition(code);
    if (found) return found;
  }
  const fallback = SCALE_DEFINITIONS[0];
  if (!fallback) {
    throw new Error('共享量表引擎未加载任何量表定义');
  }
  return fallback;
}

function formatTimeHHMMSS(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

/**
 * 26 张临床量表统一动态表单引擎（前端渲染层）：
 * - 直接消费 @ad/scale-engine 版本化 JSON Schema（943 字段），零手写散落算分；
 * - 支持条件跳题（非破坏性 skipped_by_rule）、只读派生分、10 态缺失快捷条、
 *   AVLT 5/20min & 逻辑记忆 30min 全局延时提醒、疲劳暂停断点直达、300ms 防抖保存、
 *   键盘/USB 小键盘热键、Canvas 手写/拍照、离线语音核对与三档双屏推题。
 */
export function ScaleRunnerFeature({
  patient,
  patientDisplayName,
  visit,
  visitAssessments,
  activeAssessmentId,
  onSelectAssessment,
  onBackToWorkbench,
  onAssessmentUpdated,
}: ScaleRunnerFeatureProps): React.JSX.Element {
  const {
    saveState,
    lastSavedAt,
    isPaused,
    textInputFocused,
    dualScreenActive,
    dualScreenMode,
    lanPairInfo,
    delayedTimers,
    setSaveState,
    setPaused,
    setTextInputFocused,
    setDualScreenState,
    setCommandPaletteOpen,
    scheduleDelayedTimer,
    setActiveItemCode,
  } = useAppStore();

  const [assessment, setAssessment] = React.useState<Assessment | null>(null);
  const [answers, setAnswers] = React.useState<Record<string, AnswerInput>>({});
  const [currentItemIndex, setCurrentItemIndex] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [dualModalOpen, setDualModalOpen] = React.useState(false);

  // 家属独立填写配对弹窗 + 实时提交状态（零泄露至患者屏）
  const [familyModalOpen, setFamilyModalOpen] = React.useState(false);
  const [familyPairingInfo, setFamilyPairingInfo] = React.useState<{
    informantUrl: string;
    pairCode: string;
    qrDataUrl: string;
    channelMode: 'hospital_https' | 'local_lan';
  } | null>(null);
  const [familySubmitted, setFamilySubmitted] = React.useState(false);
  const [familySubmittedScales, setFamilySubmittedScales] = React.useState<string[]>([]);
  const [familySubmittedAtLabel, setFamilySubmittedAtLabel] = React.useState<string | null>(null);
  const [informantAnswers, setInformantAnswers] = React.useState<
    Record<string, Record<string, unknown>>
  >({});
  const [patientLiveStrokes, setPatientLiveStrokes] = React.useState<
    Record<string, PatientLiveStrokeStatus>
  >({});

  // 题级计时器（中途休息暂停时自动冻结，不计离席时间）
  const [itemTimerSeconds, setItemTimerSeconds] = React.useState(0);
  const [itemTimerRunning, setItemTimerRunning] = React.useState(false);

  const pendingPatchRef = React.useRef<Map<string, AnswerInput>>(new Map());
  const debounceTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const missingBarRef = React.useRef<HTMLDivElement | null>(null);

  // 加载当前评估与历史答卷，精准恢复上次中断断点 lastItemCode
  React.useEffect(() => {
    let mounted = true;
    setLoading(true);
    setErrorMsg(null);
    pendingPatchRef.current.clear();
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    void getElectronClient()
      .db.getAssessment(activeAssessmentId)
      .then((loaded) => {
        if (!mounted) return;
        setAssessment(loaded.assessment);
        const normalized: Record<string, AnswerInput> = {};
        for (const [k, v] of Object.entries(loaded.answers)) {
          if (v && typeof v === 'object' && 'answerStatus' in v) {
            normalized[k] = v as AnswerInput;
          }
        }
        setAnswers(normalized);

        // 精准恢复至上次中断题号 lastItemCode
        const def = resolveScaleDef(loaded.assessment.scaleCode);
        const editableItems = def.items.filter((i) => !i.isDerived);
        if (loaded.assessment.lastItemCode) {
          const idx = editableItems.findIndex((i) => i.code === loaded.assessment.lastItemCode);
          setCurrentItemIndex(idx >= 0 ? idx : 0);
        } else {
          setCurrentItemIndex(0);
        }
        setPaused(Boolean(loaded.assessment.pausedAt));
        setSaveState('saved', formatTimeHHMMSS(loaded.assessment.updatedAt));
      })
      .catch((err: unknown) => {
        if (mounted) {
          setErrorMsg(formatUserError(err, '加载评估数据失败'));
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [activeAssessmentId, setPaused, setSaveState]);

  const scaleDef: ScaleDefinition = React.useMemo(() => {
    const code = assessment?.scaleCode ?? visitAssessments[0]?.scaleCode ?? 'mmse';
    return resolveScaleDef(code);
  }, [assessment?.scaleCode, visitAssessments]);

  const visitContext: VisitContextSnapshot = React.useMemo(
    () => ({
      visitId: visit.id,
      visitDate: visit.visitDate,
      ageAtVisit: visit.ageAtVisit,
      gender: patient.gender,
      eduYears: patient.eduYears,
      eduLevel: patient.eduLevel,
      informantRelation: visit.informantRelation,
    }),
    [patient, visit],
  );

  // 非破坏性条件跳题计算
  const skipState = React.useMemo(() => evaluateSkipState(scaleDef, answers), [scaleDef, answers]);

  // 可录入题项列表（过滤只读派生项与规则跳过项）
  const editableItems = React.useMemo(
    () => scaleDef.items.filter((item) => !item.isDerived),
    [scaleDef],
  );

  const activeVisibleItems = React.useMemo(
    () => editableItems.filter((item) => !skipState.skippedByRule.has(item.code)),
    [editableItems, skipState.skippedByRule],
  );

  const safeIndex = Math.min(currentItemIndex, Math.max(0, activeVisibleItems.length - 1));
  const currentItem: ScaleItemDefinition | undefined = activeVisibleItems[safeIndex];

  React.useEffect(() => {
    setActiveItemCode(currentItem?.code ?? null);
    setItemTimerSeconds(0);
    setItemTimerRunning(false);
  }, [currentItem?.code, setActiveItemCode]);

  // 题级计时器（疲劳暂停时自动冻结，绝不计离席时间）
  React.useEffect(() => {
    if (!itemTimerRunning || isPaused) return;
    const t = setInterval(() => setItemTimerSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [itemTimerRunning, isPaused]);

  // 端侧共享引擎实时确定性计分（只读，杜绝手填派生分）
  const evaluation = React.useMemo(
    () => evaluateScale(scaleDef, answers, visitContext),
    [scaleDef, answers, visitContext],
  );

  const localizedEvaluation = React.useMemo(
    () => localizeEvaluationForDisplay(evaluation, scaleDef),
    [evaluation, scaleDef],
  );

  const missingLabelToCodeMap = React.useMemo(
    () => buildMissingLabelToCodeMap(scaleDef),
    [scaleDef],
  );

  const currentSectionTitle = React.useMemo(() => {
    if (!currentItem) return '';
    return (
      scaleDef.sections.find((s) => s.id === currentItem.sectionId)?.title ?? currentItem.sectionId
    );
  }, [currentItem, scaleDef.sections]);

  const formattedScaleTitle = React.useMemo(() => {
    if (
      scaleDef.scaleName.includes(scaleDef.shortName) ||
      scaleDef.scaleName.includes('（') ||
      scaleDef.scaleName.includes('(')
    ) {
      return scaleDef.scaleName;
    }
    return `${scaleDef.scaleName}（${scaleDef.shortName}）`;
  }, [scaleDef.scaleName, scaleDef.shortName]);

  // 300ms 防抖单事务自动保存至本地加密 SQLCipher + Outbox
  const flushAutoSave = React.useCallback(
    async (explicitItemCode?: string, explicitPausedAt?: string | null) => {
      if (!assessment) return;
      const batch = Array.from(pendingPatchRef.current.values());
      if (batch.length === 0 && explicitPausedAt === undefined) return;
      pendingPatchRef.current.clear();

      setSaveState('saving');
      try {
        const answersToPersist: AnswerInput[] =
          batch.length > 0
            ? batch
            : [
                answers[currentItem?.code ?? ''] ?? {
                  itemCode: currentItem?.code ?? scaleDef.items[0]?.code ?? 'meta',
                  answerStatus: 'not_asked',
                  rawValue: null,
                },
              ];

        const saved = await getElectronClient().db.saveAnswers({
          assessmentId: assessment.id,
          patch: {
            answers: answersToPersist,
            lastItemCode: explicitItemCode ?? currentItem?.code,
            pausedAt: explicitPausedAt,
          },
        });
        setSaveState('saved', formatTimeHHMMSS(saved.savedAt));
        onAssessmentUpdated();
      } catch (err) {
        setSaveState('unsaved');
        setErrorMsg(formatUserError(err, '自动保存失败，请检查本机磁盘空间'));
      }
    },
    [answers, assessment, currentItem?.code, onAssessmentUpdated, scaleDef.items, setSaveState],
  );

  // 加载当前访视已提交的家属独立填写记录 + 订阅实时提交通知
  const refreshInformantAnswers = React.useCallback(async () => {
    try {
      const res = await getDesktopExt().getVisitInformantAnswers(visit.id);
      setInformantAnswers(res.byScale);
      const scales = Object.keys(res.byScale).map((c) => c.toUpperCase());
      if (res.submittedAt || scales.length > 0) {
        setFamilySubmitted(true);
        setFamilySubmittedScales(scales);
        if (res.submittedAt) {
          setFamilySubmittedAtLabel(formatTimeHHMMSS(res.submittedAt));
        }
      }
    } catch {
      // 无历史家属记录时保持等待态
    }
  }, [visit.id]);

  React.useEffect(() => {
    setFamilySubmitted(false);
    setFamilySubmittedScales([]);
    setFamilySubmittedAtLabel(null);
    setInformantAnswers({});
    void refreshInformantAnswers();

    const unsub = getDesktopExt().onInformantSubmitted((evt) => {
      if (evt.visitId !== visit.id) return;
      setFamilySubmitted(true);
      setFamilySubmittedAtLabel(formatTimeHHMMSS(evt.submittedAt));
      setFamilySubmittedScales((prev) => {
        const label = evt.scaleCode.toUpperCase();
        return prev.includes(label) ? prev : [...prev, label];
      });
      void refreshInformantAnswers();
      onAssessmentUpdated();
    });
    return unsub;
  }, [onAssessmentUpdated, refreshInformantAnswers, visit.id]);

  const handleOpenFamilyPairing = React.useCallback(async () => {
    setFamilyModalOpen(true);
    try {
      const info = await getDesktopExt().startFamilyPairing(visit.id);
      setFamilyPairingInfo({
        informantUrl: info.informantUrl,
        pairCode: info.pairCode,
        qrDataUrl: info.qrDataUrl,
        channelMode: info.channel === 'server' ? 'hospital_https' : 'local_lan',
      });
    } catch (err) {
      setErrorMsg(formatUserError(err, '生成家属配对二维码失败'));
    }
  }, [visit.id]);

  const updateAnswer = React.useCallback(
    (itemCode: string, nextStatus: AnswerStatus, rawValue: unknown) => {
      const nextEntry: AnswerInput = {
        itemCode,
        answerStatus: nextStatus,
        rawValue: nextStatus === 'answered' ? rawValue : null,
        responseMs: itemTimerSeconds * 1000,
      };
      setAnswers((prev) => ({ ...prev, [itemCode]: nextEntry }));
      pendingPatchRef.current.set(itemCode, nextEntry);
      setSaveState('unsaved');

      // 检查是否触发跨表延时回忆全局倒计时（AVLT 5/20min、逻辑记忆 30min）
      if (nextStatus === 'answered') {
        for (const timerCfg of DELAYED_RECALL_TIMERS) {
          if (
            timerCfg.scaleCode === scaleDef.scaleCode &&
            timerCfg.triggerAfterItemCode === itemCode
          ) {
            scheduleDelayedTimer({
              timerId: timerCfg.timerId,
              scaleCode: timerCfg.scaleCode,
              targetItemCode: timerCfg.targetItemCode,
              label: timerCfg.label,
              delaySeconds: timerCfg.delaySeconds,
              advanceWarnSeconds: timerCfg.advanceWarnSeconds,
            });
          }
        }
      }

      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        void flushAutoSave(itemCode);
      }, DEFAULT_DEBOUNCE_MS);
    },
    [flushAutoSave, itemTimerSeconds, scaleDef.scaleCode, scheduleDelayedTimer, setSaveState],
  );

  const updateAnswersBatch = React.useCallback(
    (entries: Array<{ itemCode: string; status: AnswerStatus; rawValue: unknown }>) => {
      if (entries.length === 0) return;
      const updates: Record<string, AnswerInput> = {};
      let lastCode = currentItem?.code;
      for (const e of entries) {
        const nextEntry: AnswerInput = {
          itemCode: e.itemCode,
          answerStatus: e.status,
          rawValue: e.status === 'answered' ? e.rawValue : null,
          responseMs: itemTimerSeconds * 1000,
        };
        updates[e.itemCode] = nextEntry;
        pendingPatchRef.current.set(e.itemCode, nextEntry);
        lastCode = e.itemCode;
      }
      setAnswers((prev) => ({ ...prev, ...updates }));
      setSaveState('unsaved');
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        void flushAutoSave(lastCode);
      }, DEFAULT_DEBOUNCE_MS);
    },
    [currentItem?.code, flushAutoSave, itemTimerSeconds, setSaveState],
  );

  // 订阅外接副屏/平板回传的患者作答与笔迹事件
  React.useEffect(() => {
    const unsub = getElectronClient().dualScreen.onPatientEvent((evt) => {
      if (!assessment || evt.assessmentId !== assessment.id) return;
      if (evt.rawValue === '__drawing_stroke_live__' || evt.rawValue === '__drawing_completed__') {
        let strokeCount = 0;
        if (evt.strokeJson) {
          try {
            const parsed = JSON.parse(evt.strokeJson) as { strokes?: unknown[] };
            strokeCount = Array.isArray(parsed.strokes) ? parsed.strokes.length : 0;
          } catch {
            strokeCount = 0;
          }
        }
        setPatientLiveStrokes((prev) => ({
          ...prev,
          [evt.itemCode]: {
            strokeCount,
            completed: evt.rawValue === '__drawing_completed__',
          },
        }));
        return;
      }
      updateAnswer(evt.itemCode, 'answered', evt.rawValue);
    });
    return unsub;
  }, [assessment, updateAnswer]);

  // 推送自定义视觉刺激或手写画板至外接副屏 / 局域网平板（严格裁剪零分值）
  const pushCustomStimulusToPatient = React.useCallback(
    async (payload: {
      itemCode: string;
      promptText: string;
      inputType: ScaleItemDefinition['inputType'];
      stimulusAssetId?: string;
      allowCanvasUndo?: boolean;
    }) => {
      if (!assessment) return;
      if (!dualScreenActive) {
        try {
          await getElectronClient().dualScreen.openWiredPatientWindow();
          setDualScreenState({ active: true, mode: 'wired' });
        } catch {
          // 离线平板或无外接屏模式下继续推送到当前会话
        }
      }
      await getElectronClient().dualScreen.pushStep({
        assessmentId: assessment.id,
        scaleCode: scaleDef.scaleCode,
        itemCode: payload.itemCode,
        promptText: payload.promptText,
        inputType: payload.inputType,
        stimulusAssetId: payload.stimulusAssetId,
        allowCanvasUndo: payload.allowCanvasUndo ?? false,
        paused: isPaused,
      });
    },
    [assessment, dualScreenActive, isPaused, scaleDef.scaleCode, setDualScreenState],
  );

  // 推送当前患者可见题项至外接副屏 / 局域网平板（严格裁剪零分值）
  const pushCurrentItemToPatient = React.useCallback(async () => {
    if (!assessment || !currentItem) return;
    await getElectronClient().dualScreen.pushStep({
      assessmentId: assessment.id,
      scaleCode: scaleDef.scaleCode,
      itemCode: currentItem.code,
      promptText: currentItem.promptText ?? currentItem.label,
      inputType: currentItem.inputType,
      options: currentItem.options?.map((o) => ({ value: o.value, label: o.label })),
      stimulusAssetId: currentItem.stimulusAssetId,
      allowCanvasUndo: currentItem.allowCanvasUndo,
      paused: isPaused,
    });
  }, [assessment, currentItem, isPaused, scaleDef.scaleCode]);

  const handleTriggerAvltTimers = React.useCallback(
    (demoFastMode = false) => {
      const avltTimers = DELAYED_RECALL_TIMERS.filter((t) => t.scaleCode === 'avlt');
      for (const cfg of avltTimers) {
        const isShort = cfg.timerId === 'avlt_5min';
        scheduleDelayedTimer({
          timerId: cfg.timerId,
          scaleCode: cfg.scaleCode,
          targetItemCode: cfg.targetItemCode,
          label: demoFastMode && isShort ? `${cfg.label}（演示）` : cfg.label,
          delaySeconds: demoFastMode && isShort ? 10 : cfg.delaySeconds,
          advanceWarnSeconds: demoFastMode && isShort ? 5 : cfg.advanceWarnSeconds,
        });
      }
    },
    [scheduleDelayedTimer],
  );

  const jumpToItemCode = React.useCallback(
    (targetCode: string) => {
      const idx = activeVisibleItems.findIndex((i) => i.code === targetCode);
      if (idx >= 0) {
        setCurrentItemIndex(idx);
      }
    },
    [activeVisibleItems],
  );

  const core8Render = useCore8ScaleWorkspace({
    scaleDef,
    assessmentId: assessment?.id ?? activeAssessmentId,
    currentItem: currentItem ??
      scaleDef.items[0] ?? {
        code: 'placeholder',
        sectionId: 'default',
        label: '',
        inputType: 'text',
        required: false,
        patientVisible: false,
        informantOnly: false,
        isDerived: false,
        allowCanvasUndo: false,
      },
    answers,
    evaluation,
    dualScreenActive,
    informantSubmitted: familySubmitted,
    informantRelation: visit.informantRelation,
    informantAnswers,
    patientLiveStrokes,
    onUpdateAnswer: updateAnswer,
    onUpdateAnswersBatch: updateAnswersBatch,
    onJumpToItemCode: jumpToItemCode,
    onPushStimulusToPatient: (payload) => void pushCustomStimulusToPatient(payload),
    onOpenFamilyPairing: () => void handleOpenFamilyPairing(),
    onTriggerAvltTimers: handleTriggerAvltTimers,
  });

  // 中途疲劳暂停 / 恢复（冻结题级计时器 + 落盘精确断点 + 推送温和休息屏）
  const handleTogglePause = async (): Promise<void> => {
    if (!assessment) return;
    const nextPaused = !isPaused;
    setPaused(nextPaused);
    if (nextPaused) {
      setItemTimerRunning(false);
    }
    await getElectronClient().dualScreen.pauseAssessment(
      assessment.id,
      nextPaused,
      '请先安心休息一会儿，喝口水不着急，准备好了我们再继续',
    );
    await flushAutoSave(currentItem?.code, nextPaused ? new Date().toISOString() : null);
  };

  // 全 26 表统一键盘与 USB 小键盘热键调度
  React.useEffect(() => {
    const allowHalf = scaleDef.scaleCode === 'cdr' || scaleDef.scaleCode === 'scd_q9';
    return attachKeypadScheduler(window, {
      enabled: !loading && !dualModalOpen && Boolean(currentItem),
      allowHalfPoint: allowHalf,
      onAction: (action) => {
        if (action.type === 'open_command_palette') {
          setCommandPaletteOpen(true);
          return;
        }
        if (!currentItem) return;

        if (action.type === 'digit') {
          if (currentItem.options && currentItem.options.length > 0) {
            const matched =
              currentItem.options.find(
                (o) => o.hotkey === String(action.digit) || Number(o.value) === action.digit,
              ) ?? currentItem.options[action.digit];
            if (matched) {
              updateAnswer(currentItem.code, 'answered', matched.value);
            }
          } else if (currentItem.inputType === 'integer' || currentItem.inputType === 'number') {
            updateAnswer(currentItem.code, 'answered', action.digit);
          }
          return;
        }

        if (action.type === 'half_point') {
          updateAnswer(currentItem.code, 'answered', 0.5);
          return;
        }

        if (action.type === 'confirm_next') {
          setCurrentItemIndex((i) => Math.min(activeVisibleItems.length - 1, i + 1));
          return;
        }

        if (action.type === 'go_prev') {
          setCurrentItemIndex((i) => Math.max(0, i - 1));
          return;
        }

        if (action.type === 'toggle_missing_bar') {
          missingBarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          const firstMissingBtn = missingBarRef.current?.querySelector('button');
          if (firstMissingBtn instanceof HTMLButtonElement) {
            firstMissingBtn.focus();
          }
          return;
        }

        if (action.type === 'toggle_timer_or_push') {
          if (currentItem.timeLimitSeconds) {
            setItemTimerRunning((r) => !r);
          } else if (dualScreenActive) {
            void pushCurrentItemToPatient();
          }
        }
      },
    });
  }, [
    activeVisibleItems.length,
    currentItem,
    dualModalOpen,
    dualScreenActive,
    loading,
    pushCurrentItemToPatient,
    scaleDef.scaleCode,
    setCommandPaletteOpen,
    updateAnswer,
  ]);

  // 监测焦点进入/离开文本输入框，驱动 KeypadHintBar 状态提示
  React.useEffect(() => {
    const handleFocusIn = (e: FocusEvent): void => {
      const el = e.target;
      if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement
      ) {
        setTextInputFocused(true);
      }
    };
    const handleFocusOut = (): void => setTextInputFocused(false);
    window.addEventListener('focusin', handleFocusIn);
    window.addEventListener('focusout', handleFocusOut);
    return () => {
      window.removeEventListener('focusin', handleFocusIn);
      window.removeEventListener('focusout', handleFocusOut);
    };
  }, [setTextInputFocused]);

  const handleSubmitScale = async (): Promise<void> => {
    if (!assessment) return;
    await flushAutoSave(currentItem?.code);
    try {
      await getElectronClient().db.submitAssessment(assessment.id);
      onAssessmentUpdated();
      setSaveState('saved', formatTimeHHMMSS(new Date().toISOString()));
    } catch (err) {
      setErrorMsg(formatUserError(err, '提交复核失败'));
    }
  };

  // 构建左栏 7 大临床模块导航数据
  const scaleNavItems: ScaleNavItem[] = React.useMemo(
    () =>
      visitAssessments.map((a) => {
        const def = resolveScaleDef(a.scaleCode);
        const isCurrent = a.id === activeAssessmentId;
        const pct = isCurrent
          ? evaluation.completion.requiredCount > 0
            ? Math.round(
                ((evaluation.completion.requiredCount -
                  evaluation.completion.missingRequiredItems.length) /
                  evaluation.completion.requiredCount) *
                  100,
              )
            : 100
          : a.status === 'submitted' || a.status === 'signed'
            ? 100
            : a.status === 'in_progress'
              ? 40
              : 0;

        return {
          scaleCode: a.scaleCode,
          shortName: def.shortName,
          category: def.category,
          progressPercent: Math.min(100, pct),
          status:
            a.status === 'submitted' || a.status === 'signed'
              ? 'completed'
              : a.status === 'conflict'
                ? 'needs_review'
                : a.status === 'in_progress'
                  ? 'in_progress'
                  : 'not_started',
          scoreLabel: isCurrent && evaluation.totalScore ? `${evaluation.totalScore}分` : null,
        };
      }),
    [activeAssessmentId, evaluation, visitAssessments],
  );

  const currentAnswer: AnswerInput = currentItem
    ? (answers[currentItem.code] ?? {
        itemCode: currentItem.code,
        answerStatus: 'not_asked',
        rawValue: null,
      })
    : { itemCode: '', answerStatus: 'not_asked', rawValue: null };

  const isAnsweredOrEditable =
    currentAnswer.answerStatus === 'answered' || currentAnswer.answerStatus === 'not_asked';

  const itemTimerDisplay: ItemTimerDisplay | null = currentItem
    ? {
        label: currentItem.timeLimitSeconds ? '本题限时计时器' : '本题作答秒表',
        elapsedSeconds: itemTimerSeconds,
        limitSeconds: currentItem.timeLimitSeconds,
        running: itemTimerRunning && !isPaused,
        onToggle: () => setItemTimerRunning((r) => !r),
        onReset: () => {
          setItemTimerRunning(false);
          setItemTimerSeconds(0);
        },
      }
    : null;

  const progressPercent =
    activeVisibleItems.length > 0
      ? Math.round(((safeIndex + 1) / activeVisibleItems.length) * 100)
      : 100;

  return (
    <>
      <AssessmentWorkspaceShell
        patientContext={{
          displayName: patientDisplayName,
          localMrn: patient.localMrn,
          age: visit.ageAtVisit,
          eduLevel: patient.eduLevel,
          eduYears: patient.eduYears,
          informantRelation: visit.informantRelation,
        }}
        scaleNavItems={scaleNavItems}
        activeScaleCode={scaleDef.scaleCode}
        onSelectScale={(targetScaleCode) => {
          const found = visitAssessments.find((a) => a.scaleCode === targetScaleCode);
          if (found) {
            void flushAutoSave(currentItem?.code);
            onSelectAssessment(found.id, found.scaleCode, found.lastItemCode);
          }
        }}
        currentScaleTitle={formattedScaleTitle}
        currentStepLabel={
          currentItem
            ? `第 ${safeIndex + 1} / ${activeVisibleItems.length} 题 · ${currentSectionTitle}`
            : '已无待答题目'
        }
        progressPercent={progressPercent}
        saveState={saveState}
        lastSavedAt={lastSavedAt}
        delayedTimers={delayedTimers}
        onJumpToDelayedTimer={(timer) => {
          const targetAssessment = visitAssessments.find((a) => a.scaleCode === timer.scaleCode);
          if (targetAssessment) {
            onSelectAssessment(
              targetAssessment.id,
              targetAssessment.scaleCode,
              timer.targetItemCode,
            );
          }
        }}
        isPaused={isPaused}
        onTogglePause={() => void handleTogglePause()}
        dualScreenActive={dualScreenActive}
        dualScreenModeLabel={
          dualScreenMode === 'wired'
            ? '有线副屏'
            : dualScreenMode === 'lan'
              ? '断网平板'
              : undefined
        }
        onPushToPatientScreen={() => setDualModalOpen(true)}
        onBackToWorkbench={() => {
          void flushAutoSave(currentItem?.code);
          onBackToWorkbench();
        }}
        evaluation={localizedEvaluation}
        cutoffHint={
          scaleDef.scaleCode === 'mocab'
            ? '华山常模教育分层截断：小学及以下 19 / 中学 22 / 大学及以上 24（绝不加教育补分）'
            : scaleDef.scaleCode === 'cdr'
              ? 'CDR 记忆核验访谈栏按临床规程保持空白，不自动预填患者出生日期或学校信息'
              : null
        }
        sopGuideText={currentItem?.promptText ?? currentItem?.label ?? null}
        sourcePageRef={currentItem?.sourcePageRef ?? scaleDef.sourcePdfPages[0] ?? null}
        itemTimer={scaleDef.scaleCode === 'bnt' ? null : itemTimerDisplay}
        onJumpToMissingItem={(labelOrCode) => {
          const resolvedCode = missingLabelToCodeMap.get(labelOrCode) ?? labelOrCode;
          const idx = activeVisibleItems.findIndex((i) => i.code === resolvedCode);
          if (idx >= 0) setCurrentItemIndex(idx);
        }}
        onPrevStep={() => setCurrentItemIndex((i) => Math.max(0, i - 1))}
        onNextStep={() =>
          setCurrentItemIndex((i) => Math.min(activeVisibleItems.length - 1, i + 1))
        }
        canGoPrev={safeIndex > 0}
        canGoNext={safeIndex < activeVisibleItems.length - 1}
        onSubmitScale={() => void handleSubmitScale()}
        canSubmitScale={evaluation.completion.isComplete}
        footerHintSlot={
          !loading && currentItem ? (
            <KeypadHintBar
              enabled
              pausedForTextInput={textInputFocused}
              allowHalfPoint={scaleDef.scaleCode === 'cdr' || scaleDef.scaleCode === 'scd_q9'}
            />
          ) : null
        }
      >
        {loading ? (
          <p className="py-12 text-center text-[14px] text-[#4E5563]">
            正在加载量表与本地加密答卷...
          </p>
        ) : !currentItem ? (
          <p className="py-12 text-center text-[14px] text-[#4E5563]">
            本量表全部适用题项已展示完毕，可核对右侧计分后点击「提交本表复核」。
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {errorMsg ? (
              <div className="rounded-[8px] border border-[#C81020]/20 bg-[#FEECEE] px-4 py-2.5 text-[13px] text-[#C81020]">
                {errorMsg}
              </div>
            ) : null}

            {/* 题干头 + 条件跳题保留提示（专属互动台完全接管时隐藏冗余单题标题，仅保留轻提示） */}
            {!core8Render.replaceDefaultInput ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="info">{currentSectionTitle}</Badge>
                    {currentItem.patientVisible ? (
                      <Badge tone="success">可推送至患者屏</Badge>
                    ) : null}
                    {currentItem.informantOnly ? (
                      <Badge tone="warning">仅知情者/家属填写（患者屏隔离）</Badge>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {INFORMANT_SCALES.has(scaleDef.scaleCode) || currentItem.informantOnly ? (
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => void handleOpenFamilyPairing()}
                      >
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{familySubmitted ? '家属已提交' : '家属独立填写'}</span>
                      </Button>
                    ) : null}
                    {dualScreenActive && currentItem.patientVisible ? (
                      <Button
                        variant="subtle"
                        size="xs"
                        onClick={() => void pushCurrentItemToPatient()}
                      >
                        <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>推送本题至患者屏</span>
                      </Button>
                    ) : null}
                  </div>
                </div>

                <h2 className="text-[17px] font-semibold leading-[1.45] tracking-[-0.01em] text-[#16191F]">
                  {currentItem.label}
                </h2>
                {currentItem.promptText && currentItem.promptText !== currentItem.label ? (
                  <p className="text-[14px] leading-relaxed text-[#4E5563]">
                    {currentItem.promptText}
                  </p>
                ) : null}

                {skipState.preservedStaleItems.length > 0 ? (
                  <div className="inline-flex items-center gap-1.5 text-[12px] text-[#4E5563]">
                    <SkipForward className="h-3.5 w-3.5 text-[#005EC4]" aria-hidden="true" />
                    <span>
                      已自动隐藏 {skipState.skippedByRule.size} 道无需追问的题目（原记录已保留）
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* 8 张高频核心量表专属互动台（已对齐 @ad/scale-engine 元数据与 40 张原创离线 SVG 刺激图库） */}
            {core8Render.node}

            {/* 统一 Widget Registry 动态控件渲染（未由专属台完全接管时渲染） */}
            {!core8Render.replaceDefaultInput ? (
              <div className="flex flex-col gap-4">
                {currentItem.inputType === 'single_choice' ||
                currentItem.inputType === 'boolean' ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {(
                      currentItem.options ?? [
                        { value: '1', label: '是 / 正确', hotkey: '1' },
                        { value: '0', label: '否 / 错误', hotkey: '0' },
                      ]
                    ).map((opt) => {
                      const selected =
                        currentAnswer.answerStatus === 'answered' &&
                        String(currentAnswer.rawValue) === String(opt.value);
                      return (
                        <button
                          key={String(opt.value)}
                          type="button"
                          onClick={() => updateAnswer(currentItem.code, 'answered', opt.value)}
                          aria-pressed={selected}
                          className={cn(
                            'flex items-center justify-between gap-3 rounded-[8px] border px-4 py-3 text-left text-[14px] transition-all cursor-pointer',
                            selected
                              ? 'border-[#0071E3] bg-[#EEF5FF] text-[#005EC4] font-semibold shadow-[0_0_0_1px_#0071E3]'
                              : 'border-[rgba(15,23,42,0.12)] bg-white text-[#16191F] hover:border-[rgba(15,23,42,0.22)] hover:bg-[#F8FAFC]',
                          )}
                        >
                          <span>{opt.label}</span>
                          {opt.hotkey ? (
                            <kbd className="rounded-[4px] border border-[rgba(15,23,42,0.10)] bg-[#F5F6F8] px-1.5 py-0.5 text-[11px] font-mono text-[#4E5563]">
                              {opt.hotkey}
                            </kbd>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : currentItem.inputType === 'multi_choice' ? (
                  <div className="flex flex-wrap gap-2">
                    {(currentItem.options ?? []).map((opt) => {
                      const currentArr = Array.isArray(currentAnswer.rawValue)
                        ? (currentAnswer.rawValue as Array<string | number | boolean>)
                        : [];
                      const selected =
                        currentAnswer.answerStatus === 'answered' && currentArr.includes(opt.value);
                      return (
                        <button
                          key={String(opt.value)}
                          type="button"
                          onClick={() => {
                            const nextArr = selected
                              ? currentArr.filter((v) => v !== opt.value)
                              : [...currentArr, opt.value];
                            updateAnswer(currentItem.code, 'answered', nextArr);
                          }}
                          className={cn(
                            'rounded-[8px] border px-3.5 py-2 text-[14px] transition-colors cursor-pointer',
                            selected
                              ? 'border-[#0071E3] bg-[#EEF5FF] text-[#005EC4] font-semibold'
                              : 'border-[rgba(15,23,42,0.12)] bg-white text-[#16191F] hover:border-[rgba(15,23,42,0.22)]',
                          )}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                ) : currentItem.inputType === 'integer' || currentItem.inputType === 'number' ? (
                  <div className="flex items-center gap-3 max-w-[320px]">
                    <Input
                      type="number"
                      min={currentItem.min}
                      max={currentItem.max}
                      step={currentItem.step ?? (currentItem.inputType === 'integer' ? 1 : 0.5)}
                      value={
                        isAnsweredOrEditable &&
                        currentAnswer.rawValue !== null &&
                        currentAnswer.rawValue !== undefined
                          ? String(currentAnswer.rawValue)
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '') return;
                        const parsed = Number(val);
                        if (Number.isFinite(parsed)) {
                          updateAnswer(currentItem.code, 'answered', parsed);
                        }
                      }}
                      placeholder={
                        currentItem.min !== undefined && currentItem.max !== undefined
                          ? `范围 ${currentItem.min} – ${currentItem.max}`
                          : '请输入数值'
                      }
                      className="tabular-nums text-[16px]"
                    />
                    {currentItem.unit ? (
                      <span className="text-[14px] text-[#4E5563] shrink-0">
                        {currentItem.unit}
                      </span>
                    ) : null}
                  </div>
                ) : currentItem.inputType === 'drawing_canvas' && assessment ? (
                  <DrawingCanvas
                    assessmentId={assessment.id}
                    itemCode={currentItem.code}
                    allowUndo={currentItem.allowCanvasUndo}
                    onSavePayload={(payload) => {
                      updateAnswer(currentItem.code, 'answered', {
                        deliveryMode: payload.deliveryMode,
                        mediaFileId: payload.mediaFileId,
                        strokeCount: payload.strokes.length,
                      });
                    }}
                  />
                ) : currentItem.inputType === 'voice_recall' ||
                  currentItem.inputType === 'timed_list' ? (
                  <div className="flex flex-col gap-3">
                    {assessment ? (
                      <OfflineVoiceFeature
                        assessmentId={assessment.id}
                        itemCode={currentItem.code}
                        scaleCode={scaleDef.scaleCode}
                        onConfirmText={(confirmed) => {
                          const prevText =
                            typeof currentAnswer.rawValue === 'string'
                              ? currentAnswer.rawValue
                              : '';
                          const combined = prevText ? `${prevText}、${confirmed}` : confirmed;
                          updateAnswer(currentItem.code, 'answered', combined);
                        }}
                      />
                    ) : null}
                    <Textarea
                      value={
                        isAnsweredOrEditable && typeof currentAnswer.rawValue === 'string'
                          ? currentAnswer.rawValue
                          : ''
                      }
                      onChange={(e) => updateAnswer(currentItem.code, 'answered', e.target.value)}
                      placeholder="可直接键入或核对上方离线语音草稿后自动填入..."
                      rows={3}
                    />
                  </div>
                ) : (
                  <Textarea
                    value={
                      isAnsweredOrEditable && currentAnswer.rawValue !== null
                        ? String(currentAnswer.rawValue ?? '')
                        : ''
                    }
                    onChange={(e) => updateAnswer(currentItem.code, 'answered', e.target.value)}
                    placeholder="请输入记录（自动保存）"
                    rows={3}
                  />
                )}
              </div>
            ) : null}

            {/* 10 态标准作答/缺失快捷条（运行时开启 compact 折叠，减少垂直冗余） */}
            <div ref={missingBarRef}>
              <MissingStatusBar
                compact
                value={currentAnswer.answerStatus}
                onChange={(nextStatus) => {
                  updateAnswer(
                    currentItem.code,
                    nextStatus,
                    nextStatus === 'answered' ? (currentAnswer.rawValue ?? 0) : null,
                  );
                }}
              />
            </div>
          </div>
        )}
      </AssessmentWorkspaceShell>

      {/* 双屏三档接入控制弹窗 */}
      <Dialog open={dualModalOpen} onOpenChange={setDualModalOpen}>
        <DialogContent className="max-w-[520px]">
          <DialogHeader>
            <DialogTitle>连接患者屏与家属端</DialogTitle>
            <DialogDescription>患者屏只显示大字题目和图片，不显示分数和答案。</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[rgba(15,23,42,0.08)] p-4">
              <div>
                <p className="text-[14px] font-semibold text-[#16191F]">外接副屏（推荐）</p>
                <p className="text-[12px] text-[#4E5563]">
                  插线即可全屏打开患者画面，不受医院网络影响
                </p>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  void getElectronClient()
                    .dualScreen.openWiredPatientWindow()
                    .then(() => {
                      setDualScreenState({ active: true, mode: 'wired' });
                      void pushCurrentItemToPatient();
                    });
                }}
              >
                <Monitor className="h-4 w-4" aria-hidden="true" />
                <span>打开患者副屏</span>
              </Button>
            </div>

            <div className="flex flex-col gap-2 rounded-[10px] border border-[rgba(15,23,42,0.08)] p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[14px] font-semibold text-[#16191F]">
                    科室平板配对（断网可用）
                  </p>
                  <p className="text-[12px] text-[#4E5563]">
                    生成 6 位配对码，供诊室专用平板在无网环境下接入
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void getElectronClient()
                      .dualScreen.startLanFallback(visit.id)
                      .then((info) => {
                        setDualScreenState({
                          active: true,
                          mode: 'lan',
                          lanPairInfo: { ...info, visitId: visit.id },
                        });
                      });
                  }}
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  <span>生成配对码</span>
                </Button>
              </div>

              {lanPairInfo ? (
                <div className="mt-1 rounded-[8px] bg-[#EEF5FF] px-3.5 py-2.5 text-[13px] text-[#005EC4] tabular-nums">
                  内网地址：<strong>{lanPairInfo.url}</strong> · 6 位配对码：
                  <strong className="text-[16px] tracking-widest">{lanPairInfo.pairCode}</strong>
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[#16793B]/20 bg-[#ECF8F0]/65 p-4">
              <div>
                <p className="text-[14px] font-semibold text-[#16191F]">
                  家属独立填写问卷（手机/平板扫码）
                </p>
                <p className="text-[12px] text-[#4E5563]">
                  生成一次性二维码与 6 位数字码，家属填完直接发给医生，绝不显示在老人屏幕上
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setDualModalOpen(false);
                  void handleOpenFamilyPairing();
                }}
              >
                <Users className="h-4 w-4 text-[#16793B]" aria-hidden="true" />
                <span>打开家属二维码</span>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* 家属独立填写配对弹窗（支持院内加密通道 & 断网离线直连自动降级 + 实时提交绿标） */}
      <FamilyPairingModal
        open={familyModalOpen}
        onOpenChange={setFamilyModalOpen}
        patientName={patientDisplayName}
        shareUrl={familyPairingInfo?.informantUrl ?? ''}
        pairCode={familyPairingInfo?.pairCode ?? '------'}
        qrCodeDataUrl={familyPairingInfo?.qrDataUrl ?? null}
        channelMode={familyPairingInfo?.channelMode ?? 'local_lan'}
        submitted={familySubmitted}
        submittedScales={familySubmittedScales}
        submittedAtLabel={familySubmittedAtLabel}
        onRefreshSession={() => void handleOpenFamilyPairing()}
      />
    </>
  );
}
