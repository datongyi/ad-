// @vitest-environment jsdom
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  AssessmentWorkspaceShell,
  BundleSelectorModal,
  ClinicalReportCard,
  DashboardView,
  DelayedRecallBanner,
  FamilyCareMemoCard,
  MissingStatusBar,
  PatientConfirmDialog,
  PatientQuestionCard,
  PatientScreenShell,
  PatientStimulusFrame,
  StatusPill,
} from '../index';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Apple-Style Windows 11 UI Components', () => {
  it('StatusPill enforces color + icon + Chinese text three-way redundancy', () => {
    const { container } = render(<StatusPill status="offline" label="离线暂存" count={4} />);
    const badge = screen.getByRole('status');
    expect(badge.textContent).toContain('离线暂存');
    expect(badge.textContent).toContain('(4)');
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('PatientQuestionCard blocks trembling double-taps within 400ms and commits cleanly once', () => {
    vi.useFakeTimers();
    const onSelect = vi.fn();

    const { rerender } = render(
      <PatientQuestionCard
        questionId="scd_q1"
        prompt="最近一年，您是否觉得自己比同龄人更容易忘事？"
        options={[
          { value: 'yes', label: '是' },
          { value: 'no', label: '否' },
        ]}
        antiTremorLockMs={400}
        onSelect={onSelect}
      />,
    );

    const yesBtn = screen.getByRole('radio', { name: '是' });
    const noBtn = screen.getByRole('radio', { name: '否' });

    // 首次点击「是」，立即高亮选中并进入 400ms 防手抖锁
    fireEvent.click(yesBtn);
    expect(yesBtn.getAttribute('aria-checked')).toBe('true');

    // 150ms 内手抖误触「否」，必须被拦截忽略
    act(() => {
      vi.advanceTimersByTime(150);
    });
    fireEvent.click(noBtn);
    expect(onSelect).not.toHaveBeenCalled();

    // 满 400ms 后提交一次「是」
    act(() => {
      vi.advanceTimersByTime(260);
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('yes');

    // 切入新题后，前 400ms 内的残余连点同样被防误触锁拦下
    rerender(
      <PatientQuestionCard
        questionId="scd_q2"
        prompt="您是否常忘记刚放下的钥匙或老花镜？"
        options={[
          { value: 'yes', label: '是' },
          { value: 'no', label: '否' },
        ]}
        antiTremorLockMs={400}
        onSelect={onSelect}
      />,
    );
    fireEvent.click(screen.getByRole('radio', { name: '否' }));
    act(() => {
      vi.advanceTimersByTime(450);
    });
    expect(onSelect).toHaveBeenCalledTimes(1);

    // 保护期过后正常作答新题
    fireEvent.click(screen.getByRole('radio', { name: '否' }));
    act(() => {
      vi.advanceTimersByTime(410);
    });
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(onSelect).toHaveBeenLastCalledWith('no');
  });

  it('PatientStimulusFrame allows reset in practice mode and hides undo/reset in official mode', () => {
    const onReset = vi.fn();

    const { rerender } = render(
      <PatientStimulusFrame mode="practice" title="连线练习" onResetPracticeCanvas={onReset} />,
    );
    const resetBtn = screen.getByRole('button', { name: '擦除重试' });
    fireEvent.click(resetBtn);
    expect(onReset).toHaveBeenCalledTimes(1);

    rerender(
      <PatientStimulusFrame mode="official" title="正式画图测验" onResetPracticeCanvas={onReset} />,
    );
    expect(screen.queryByRole('button', { name: '擦除重试' })).toBeNull();
  });

  it('PatientScreenShell & PatientConfirmDialog present calm elderly copy without stigmatizing wording', () => {
    const onConfirm = vi.fn();
    const onRest = vi.fn();

    const { rerender } = render(
      <>
        <PatientScreenShell
          currentIndex={3}
          totalCount={9}
          onRequestRest={onRest}
          onReadAloud={() => undefined}
        >
          <div>测试题目内容</div>
        </PatientScreenShell>
        <PatientConfirmDialog open={false} onOpenChange={() => undefined} onConfirm={onConfirm} />
      </>,
    );

    expect(document.body.textContent).not.toContain('痴呆');
    expect(document.body.textContent).not.toContain('考试');
    expect(screen.getByText('第 3 题 / 共 9 题')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '休息一下' }));
    expect(onRest).toHaveBeenCalledTimes(1);

    // 打开自定义大字温柔确认弹窗（替代浏览器原生 window.confirm）
    rerender(
      <>
        <PatientScreenShell
          currentIndex={3}
          totalCount={9}
          onRequestRest={onRest}
          onReadAloud={() => undefined}
        >
          <div>测试题目内容</div>
        </PatientScreenShell>
        <PatientConfirmDialog open onOpenChange={() => undefined} onConfirm={onConfirm} />
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: '确认提交' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('MissingStatusBar displays answered (0分) plus all 9 standardized missing statuses', () => {
    const onChange = vi.fn();
    render(<MissingStatusBar value="answered" onChange={onChange} />);

    expect(screen.getByText(/已作答（含 0 分）/)).toBeTruthy();
    const informantRefusedBtn = screen.getByRole('button', { name: '知情者拒答' });
    fireEvent.click(informantRefusedBtn);
    expect(onChange).toHaveBeenCalledWith('informant_refused');
    expect(screen.getByRole('button', { name: '无知情者' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '患者拒答' })).toBeTruthy();
  });

  it('DelayedRecallBanner highlights advance warning and due timers and triggers jump', () => {
    const onJump = vi.fn();
    render(
      <DelayedRecallBanner
        timers={[
          {
            timerId: 'avlt_5m',
            scaleCode: 'avlt',
            targetItemCode: 'avlt_n4',
            label: 'AVLT 5分钟短延迟',
            remainingSeconds: 45,
            advanceWarnSeconds: 60,
          },
          {
            timerId: 'lm_30m',
            scaleCode: 'logical_memory',
            targetItemCode: 'lm_delayed',
            label: '逻辑记忆 30分钟延迟',
            remainingSeconds: 0,
          },
        ]}
        onJumpToTimer={onJump}
      />,
    );

    const warnBtn = screen.getByRole('button', { name: /AVLT 5分钟短延迟/ });
    const dueBtn = screen.getByRole('button', { name: /逻辑记忆 30分钟延迟/ });
    expect(warnBtn.getAttribute('data-timer-state')).toBe('warning');
    expect(dueBtn.getAttribute('data-timer-state')).toBe('due');

    fireEvent.click(dueBtn);
    expect(onJump).toHaveBeenCalledWith(expect.objectContaining({ timerId: 'lm_30m' }));
  });

  it('ClinicalReportCard copies structured HIS/EMR summary and shows review indicator', async () => {
    const onCopy = vi.fn();
    const emrText = 'MoCA-B 21/30（中学界值22）、MMSE 26/30、CDR 0.5(SB 2.5)';

    render(
      <ClinicalReportCard
        hospitalName="第一附属医院"
        visitDate="2026-04-18"
        visitCode="V-20260418-01"
        patientName="张建国"
        localMrn="A-20260418"
        gender="male"
        age={72}
        eduLevel="middle_or_high"
        eduYears={9}
        informantRelation="配偶"
        emrPlainSummary={emrText}
        scaleRows={[
          {
            scaleCode: 'mocab',
            scaleName: 'MoCA-B 蒙特利尔基础版',
            totalScore: 21,
            maxScore: 30,
            cutoffLabel: '中学界值 22',
            tone: 'attention',
          },
          {
            scaleCode: 'cdr',
            scaleName: 'CDR 临床痴呆评定量表',
            totalScore: '0.5',
            needsReview: true,
            note: 'CDR-SB 2.5',
          },
        ]}
        onCopyEmrSummary={onCopy}
      />,
    );

    expect(screen.getByText('待医师裁决')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /一键复制进病历/ }));
    });
    expect(onCopy).toHaveBeenCalledWith(emrText);
    expect(screen.getByText('已复制病历摘要')).toBeTruthy();
  });

  it('BundleSelectorModal presents all 3 preset clinical bundles and confirms selected scales', () => {
    const onConfirm = vi.fn();
    render(
      <BundleSelectorModal
        open
        onOpenChange={() => undefined}
        patientLabel="张建国 · 72岁"
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByText('门诊初筛包')).toBeTruthy();
    expect(screen.getByText('记忆门诊标准包')).toBeTruthy();
    expect(screen.getByText('科研基线全套')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /记忆门诊标准包/ }));
    fireEvent.click(screen.getByRole('button', { name: /确认并开始评估（12 张表）/ }));

    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        bundleCode: 'memory_clinic_std',
        scaleCodes: expect.arrayContaining(['mocab', 'avlt', 'bnt', 'cdr']),
      }),
    );
  });

  it('AssessmentWorkspaceShell renders 3-column layout, autosave status, pause banner, and collapsible scoring inspector', () => {
    const onSelectScale = vi.fn();
    const onTogglePause = vi.fn();

    render(
      <AssessmentWorkspaceShell
        patientContext={{
          displayName: '张建国',
          localMrn: 'A-20260418',
          age: 72,
          eduLevel: 'middle_or_high',
          eduYears: 9,
          informantRelation: '配偶',
        }}
        scaleNavItems={[
          {
            scaleCode: 'mmse',
            shortName: 'MMSE',
            category: 'core_cognition',
            progressPercent: 100,
            status: 'completed',
            scoreLabel: '27/30',
          },
          {
            scaleCode: 'mocab',
            shortName: 'MoCA-B',
            category: 'core_cognition',
            progressPercent: 66,
            status: 'in_progress',
          },
        ]}
        activeScaleCode="mocab"
        onSelectScale={onSelectScale}
        currentScaleTitle="MoCA-B 蒙特利尔认知评估基础版"
        currentStepLabel="第 6 / 9 步"
        progressPercent={66}
        saveState="saved"
        lastSavedAt="14:22:08"
        isPaused
        onTogglePause={onTogglePause}
        onBackToWorkbench={() => undefined}
        evaluation={{
          scaleCode: 'cdr',
          scaleVersion: '1.0.0',
          engineVersion: '2.0.0',
          totalScore: '0.5',
          exactFraction: null,
          subscores: { total: '0.5', memory: '0.5', orientation: '0.5' },
          itemScores: {},
          cutoffFlag: 'scd_positive',
          needsReview: true,
          ambiguityCandidates: [
            {
              ruleId: 'AMB-01',
              label: '规则 3.1 vs 4.3',
              candidateScore: '0.5 / 1.0',
              explanation: '辅助域分界处存在双规则候选，需复核医师人工裁决',
            },
          ],
          completion: {
            isComplete: false,
            answeredCount: 5,
            missingCount: 0,
            skippedCount: 0,
            requiredCount: 6,
            missingRequiredItems: ['q2'],
            skippedItems: [],
          },
          warnings: [],
        }}
      >
        <div>当前聚焦答题内容</div>
      </AssessmentWorkspaceShell>,
    );

    expect(screen.getByText('已自动保存 14:22:08')).toBeTruthy();
    expect(screen.getByText(/已暂停评估，计时器已停表/)).toBeTruthy();
    expect(screen.getByText(/请复核医师人工确认/)).toBeTruthy();
    expect(screen.getByText('合计总分')).toBeTruthy();
    expect(screen.getByText('提示主观认知下降')).toBeTruthy();
    expect(screen.getByRole('button', { name: '第 2 题' })).toBeTruthy();

    // 收起右侧计分参考栏
    fireEvent.click(screen.getByRole('button', { name: '收起右侧计分与指导语栏' }));
    expect(screen.queryByText(/请复核医师人工确认/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /MMSE/ }));
    expect(onSelectScale).toHaveBeenCalledWith('mmse');
  });

  it('DashboardView & FamilyCareMemoCard display breakpoint resume and diagnosis-free care memo', () => {
    const onResume = vi.fn();

    render(
      <>
        <DashboardView
          stats={{
            todayQueueCount: 12,
            inProgressCount: 3,
            pendingReviewCount: 5,
            pendingSyncCount: 0,
          }}
          queueItems={[
            {
              visitId: 'v-1',
              patientId: 'p-1',
              displayName: '张建国',
              localMrn: 'A-20260418',
              age: 72,
              gender: 'male',
              eduLevel: 'middle_or_high',
              bundleCode: 'screening_basic',
              completedScaleCount: 2,
              totalScaleCount: 6,
              informantRelation: '配偶',
              queueStatus: 'in_progress',
              resumeBreakpointLabel: 'MoCA-B · 延迟回忆第 6 题',
              isPaused: true,
            },
          ]}
          activeQueueTab="all"
          onQueueTabChange={() => undefined}
          onResumeOrStart={onResume}
        />
        <FamilyCareMemoCard
          hospitalName="第一附属医院"
          patientName="张建国"
          visitDate="2026-04-18"
          completedItems={['日常记忆交流', '生活功能评估']}
          nextFollowUpDate="2026-10-18"
          careReminders={['保持规律作息与每日适度散步', '按时复诊并携带近期用药清单']}
        />
      </>,
    );

    expect(screen.getByText(/MoCA-B · 延迟回忆第 6 题/)).toBeTruthy();
    const filterGroup = screen.getByRole('group', { name: '队列状态筛选' });
    expect(filterGroup.querySelector('[aria-controls]')).toBeNull();
    expect(screen.getByRole('button', { name: '全部' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /继续评估/ }));
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/不作为医学诊断结论/)).toBeTruthy();
  });
});
