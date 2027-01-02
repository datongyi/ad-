/**
 * @vitest-environment jsdom
 */
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { AnswerInput, DualScreenStepPayload } from '@ad/shared-types';
import { evaluateScale, getScaleDefinition } from '@ad/scale-engine';
import { v7 as uuidv7 } from 'uuid';
import { DrawingCanvas } from '../features/multimodal/DrawingCanvas';
import { PatientScreenFeature } from '../features/dual-screen/PatientScreenFeature';
import {
  useCore8ScaleWorkspace,
  type Core8ScaleWorkspaceProps,
} from '../features/scale-runner/Core8ScaleWorkspace';
import { attachKeypadScheduler } from '../lib/hotkeys/keypad-scheduler';
import { formatStructuredEmrSummary } from '../lib/emr-formatter';
import {
  formatCutoffLabel,
  formatLocalHHMM,
  formatUserError,
  localizeEvaluationForDisplay,
} from '../lib/clinical-labels';
import { useAppStore } from '../lib/stores/useAppStore';

afterEach(() => {
  cleanup();
});

describe('多模态手写画板、键盘/USB小键盘调度、延时提醒与 HIS 病历摘要', () => {
  it('DrawingCanvas 在正式测验模式禁用撤销/清空，支持一键切纸笔拍照，练习模式允许清空', () => {
    const assessmentId = uuidv7();
    const { rerender } = render(
      <DrawingCanvas assessmentId={assessmentId} itemCode="trail" allowUndo={false} />,
    );

    expect(screen.getByText(/正式测验 · 已禁用撤销\/清空/)).toBeTruthy();
    expect(screen.queryByText('清空练习画板')).toBeNull();

    // 一键切纸笔拍照模式
    fireEvent.click(screen.getByText('一键切纸笔拍照'));
    expect(screen.getByText('导入纸笔照片文件')).toBeTruthy();

    // 切回练习模式时允许清空
    rerender(<DrawingCanvas assessmentId={assessmentId} itemCode="trail" allowUndo={true} />);
    fireEvent.click(screen.getByText('触控/手写画板'));
    expect(screen.getByText('清空练习画板')).toBeTruthy();
  });

  it('USB 数字小键盘与标准键盘调度支持 0–5/Enter/Tab/Ctrl+K，且在文本输入框内自动暂停防误触', () => {
    const actions: string[] = [];
    const detach = attachKeypadScheduler(window, {
      enabled: true,
      allowHalfPoint: true,
      onAction: (a) => actions.push(a.type === 'digit' ? `digit:${a.digit}` : a.type),
    });

    try {
      // 普通焦点触发数字打分与 0.5 分
      fireEvent.keyDown(window, { key: '2', code: 'Numpad2' });
      fireEvent.keyDown(window, { key: '.', code: 'NumpadDecimal' });
      fireEvent.keyDown(window, { key: 'Enter', code: 'NumpadEnter' });
      expect(actions).toEqual(['digit:2', 'half_point', 'confirm_next']);

      // 焦点进入 input 文本框后，数字打分自动挂起不误触
      const input = document.createElement('input');
      document.body.appendChild(input);
      input.focus();
      fireEvent.keyDown(input, { key: '3', code: 'Digit3' });
      expect(actions).toEqual(['digit:2', 'half_point', 'confirm_next']);
      document.body.removeChild(input);
    } finally {
      detach();
    }
  });

  it('Zustand 全局延时回忆提醒条支持 AVLT 5/20min 调度与倒计时推演', () => {
    const store = useAppStore.getState();
    store.scheduleDelayedTimer({
      timerId: 'avlt_5min',
      scaleCode: 'avlt',
      targetItemCode: 'delayed[n4].hits',
      label: 'AVLT 5 分钟延迟回忆',
      delaySeconds: 300,
      advanceWarnSeconds: 60,
    });

    const afterSchedule = useAppStore.getState().delayedTimers;
    expect(afterSchedule).toHaveLength(1);
    expect(afterSchedule[0]?.remainingSeconds).toBe(300);

    const targetDue = afterSchedule[0]!.dueAtMs;
    useAppStore.getState().tickDelayedTimers(targetDue - 45_000);
    expect(useAppStore.getState().delayedTimers[0]?.remainingSeconds).toBe(45);

    useAppStore.getState().dismissDelayedTimer('avlt_5min');
    expect(useAppStore.getState().delayedTimers).toHaveLength(0);
  });

  it('formatStructuredEmrSummary 生成规范纯文本供医生一键粘贴入 HIS/EMR', () => {
    const text = formatStructuredEmrSummary({
      patientName: '张建国',
      localMrn: 'A-20260418',
      gender: 'male',
      age: 72,
      eduLevel: 'middle_or_high',
      eduYears: 9,
      visitDate: '2026-04-18',
      informantRelation: '配偶',
      scaleRows: [
        {
          scaleCode: 'mocab',
          scaleName: 'MoCA-B',
          totalScore: 21,
          maxScore: 30,
          cutoffLabel: '中学界值22',
        },
        { scaleCode: 'cdr', scaleName: 'CDR', totalScore: 0.5, needsReview: true },
      ],
    });
    expect(text).toContain('张建国');
    expect(text).toContain('MoCA-B 21/30（中学界值22）');
    expect(text).toContain('CDR 0.5（待复核裁决）');
  });

  it('PatientScreenFeature 隔离呈现温和欢迎界面，绝不泄露分值或刺激词', () => {
    const onStepMock = vi.fn(() => () => {});
    const onPauseMock = vi.fn(() => () => {});
    window.patientBridge = {
      onStepUpdate: onStepMock,
      onPauseUpdate: onPauseMock,
      submitPatientEvent: vi.fn(),
    };

    render(<PatientScreenFeature />);
    expect(screen.getByText(/欢迎来到记忆健康交流/)).toBeTruthy();
    expect(document.body.textContent).not.toContain('痴呆');
    expect(document.body.textContent).not.toContain('总分');
    delete window.patientBridge;
  });

  it('clinical-labels 剥离 Electron IPC 英文报错前缀、映射中文维度名并输出本机时间', () => {
    const clean = formatUserError(
      new Error(
        "Error invoking remote method 'auth:login': Error: 首次离线使用请设置至少 10 位密码",
      ),
      '登录失败',
    );
    expect(clean).toBe('首次离线使用请设置至少 10 位密码');

    expect(formatCutoffLabel('cutoff_22')).toBe('中学界值 22 分');
    expect(formatCutoffLabel('scd_positive')).toBe('提示主观认知下降');
    expect(formatCutoffLabel('impaired')).toBe('低于参考界值');
    expect(formatCutoffLabel('needs_review_amb01')).toBe('存在规则冲突 · 需医师确认');
    expect(formatLocalHHMM('2026-04-18T13:10:00.000Z')).toMatch(/^\d{2}:\d{2}$/);

    const localized = localizeEvaluationForDisplay({
      scaleCode: 'scd_q9',
      scaleVersion: '2.0.0',
      engineVersion: '2.0.0',
      totalScore: '9',
      exactFraction: null,
      subscores: { total: 9 },
      itemScores: {},
      cutoffFlag: 'scd_positive',
      needsReview: false,
      ambiguityCandidates: [],
      completion: {
        isComplete: true,
        answeredCount: 9,
        missingCount: 0,
        skippedCount: 0,
        requiredCount: 9,
        missingRequiredItems: [],
        skippedItems: [],
      },
      warnings: [],
    });
    expect(localized.subscores['合计总分']).toBe(9);
    expect(localized.subscores['total']).toBeUndefined();
    expect(localized.cutoffFlag).toBe('提示主观认知下降');
  });

  it('PatientScreenFeature 渲染 BNT 原创 SVG 刺激图零答案泄露，并展示正式禁撤销五边形画板', () => {
    let stepListener: ((payload: DualScreenStepPayload) => void) | null = null;
    window.patientBridge = {
      onStepUpdate: (cb) => {
        stepListener = cb;
        return () => {
          stepListener = null;
        };
      },
      onPauseUpdate: () => () => {},
      submitPatientEvent: vi.fn(),
    };

    const { container } = render(<PatientScreenFeature />);
    act(() => {
      stepListener?.({
        assessmentId: uuidv7(),
        scaleCode: 'bnt',
        itemCode: 'cards[item_01].spontaneous',
        promptText: '请看下方图片，说出它的名称',
        inputType: 'text',
        stimulusAssetId: 'bnt-01',
        allowCanvasUndo: false,
        paused: false,
      });
    });

    expect(container.querySelector('[data-stimulus-asset="bnt-01"]')).toBeTruthy();
    expect(document.body.textContent).not.toContain('树');
    expect(document.body.textContent).not.toContain('总分');

    // 推送 MMSE 双五边形正式画布：必须隐藏擦除/撤销按钮
    act(() => {
      stepListener?.({
        assessmentId: uuidv7(),
        scaleCode: 'mmse',
        itemCode: 'score_30',
        promptText: '请照着左侧图样画出两个交叉的五边形',
        inputType: 'drawing_canvas',
        stimulusAssetId: 'mmse-pentagons',
        allowCanvasUndo: false,
        paused: false,
      });
    });
    expect(container.querySelector('[data-canvas-mode="official"]')).toBeTruthy();
    expect(screen.queryByText('擦除重试')).toBeNull();
    delete window.patientBridge;
  });

  it('Core8ScaleWorkspace 完整驱动 MMSE 链式减 7、BNT-30 推屏、CDR 双路对照 AMB-01 与 ADAS Q7→Q8 联动', () => {
    function Harness(props: {
      scaleCode: 'mmse' | 'bnt' | 'cdr' | 'adas_cog';
      itemCode: string;
      initialAnswers?: Record<string, AnswerInput>;
      informantAnswers?: Record<string, Record<string, unknown>>;
      onPush?: Core8ScaleWorkspaceProps['onPushStimulusToPatient'];
    }): React.JSX.Element {
      const def = getScaleDefinition(props.scaleCode)!;
      const [assessmentId] = React.useState(() => uuidv7());
      const [answers, setAnswers] = React.useState<Record<string, AnswerInput>>(
        props.initialAnswers ?? {},
      );
      const item = def.items.find((i) => i.code === props.itemCode) ?? def.items[0]!;
      const evaluation = evaluateScale(def, answers, {
        visitDate: '2026-04-18',
        ageAtVisit: 72,
        gender: 'male',
        eduYears: 9,
        eduLevel: 'middle_or_high',
      });
      const res = useCore8ScaleWorkspace({
        scaleDef: def,
        assessmentId,
        currentItem: item,
        answers,
        evaluation,
        dualScreenActive: true,
        informantSubmitted: Boolean(props.informantAnswers),
        informantRelation: '配偶',
        informantAnswers: props.informantAnswers ?? {},
        patientLiveStrokes: {},
        onUpdateAnswer: (code, status, rawValue) =>
          setAnswers((prev) => ({
            ...prev,
            [code]: { itemCode: code, answerStatus: status, rawValue },
          })),
        onUpdateAnswersBatch: (entries) =>
          setAnswers((prev) => {
            const next = { ...prev };
            for (const e of entries) {
              next[e.itemCode] = {
                itemCode: e.itemCode,
                answerStatus: e.status,
                rawValue: e.rawValue,
              };
            }
            return next;
          }),
        onJumpToItemCode: () => {},
        onPushStimulusToPatient: props.onPush ?? (() => {}),
        onOpenFamilyPairing: () => {},
        onTriggerAvltTimers: () => {},
      });
      return (
        <div>
          <div data-testid="eval-score">{evaluation.totalScore ?? 'null'}</div>
          <div data-testid="eval-review">{String(evaluation.needsReview)}</div>
          <div data-testid="q8-val">{String(answers['q8_score']?.rawValue ?? '')}</div>
          {res.node}
        </div>
      );
    }

    // 1. MMSE 100 连续减 7：93 -> 85(错) -> 78(对) -> 71(对) -> 64(对) = 4/5 分
    const { unmount: unmountMmse } = render(<Harness scaleCode="mmse" itemCode="score_14" />);
    const inputs = [
      screen.getByLabelText('第 1 次减 7 回答'),
      screen.getByLabelText('第 2 次减 7 回答'),
      screen.getByLabelText('第 3 次减 7 回答'),
      screen.getByLabelText('第 4 次减 7 回答'),
      screen.getByLabelText('第 5 次减 7 回答'),
    ];
    [93, 85, 78, 71, 64].forEach((val, idx) => {
      fireEvent.change(inputs[idx]!, { target: { value: String(val) } });
    });
    expect(screen.getByText(/本题得分 4 \/ 5 分/)).toBeTruthy();
    unmountMmse();

    // 2. BNT-30 推送第 1 张图到患者屏（无答案文字泄露）
    const pushed: Array<{ stimulusAssetId?: string; promptText: string }> = [];
    const { unmount: unmountBnt } = render(
      <Harness
        scaleCode="bnt"
        itemCode="cards[item_01].spontaneous"
        onPush={(p) =>
          pushed.push({ stimulusAssetId: p.stimulusAssetId, promptText: p.promptText })
        }
      />,
    );
    expect(screen.getByText(/第 1 \/ 30 张/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /推本图到患者屏/ }));
    expect(pushed[0]?.stimulusAssetId).toBe('bnt-01');
    expect(pushed[0]?.promptText).not.toContain('树');
    unmountBnt();

    // 3. CDR 左栏回显家属提交 + 触发 AMB-01 规则冲突 [0, 0.5]
    const { unmount: unmountCdr } = render(
      <Harness
        scaleCode="cdr"
        itemCode="memory_level"
        informantAnswers={{ cdr: { im_9_week: '上周日和老伴去菜市场买菜忘带钥匙' } }}
        initialAnswers={{
          memory_level: { itemCode: 'memory_level', answerStatus: 'answered', rawValue: 0 },
          orientation_level: {
            itemCode: 'orientation_level',
            answerStatus: 'answered',
            rawValue: 0,
          },
          judgment_level: { itemCode: 'judgment_level', answerStatus: 'answered', rawValue: 0 },
          community_level: { itemCode: 'community_level', answerStatus: 'answered', rawValue: 0 },
          home_level: { itemCode: 'home_level', answerStatus: 'answered', rawValue: 1 },
          care_level: { itemCode: 'care_level', answerStatus: 'answered', rawValue: 1 },
        }}
      />,
    );
    expect(screen.getByText('上周日和老伴去菜市场买菜忘带钥匙')).toBeTruthy();
    expect(screen.getByTestId('eval-review').textContent).toBe('true');
    expect(screen.getAllByText(/AMB-01/).length).toBeGreaterThanOrEqual(1);
    unmountCdr();

    // 4. ADAS-Cog Q7 「+1 提醒指令」直连更新 Q8 得分（点 3 次 -> Q8=3）
    render(<Harness scaleCode="adas_cog" itemCode="q7_r1[w01].seen" />);
    const remindBtn = screen.getByRole('button', { name: /\+1 提醒指令/ });
    fireEvent.click(remindBtn);
    fireEvent.click(remindBtn);
    fireEvent.click(remindBtn);
    expect(screen.getByTestId('q8-val').textContent).toBe('3');
  });
});
