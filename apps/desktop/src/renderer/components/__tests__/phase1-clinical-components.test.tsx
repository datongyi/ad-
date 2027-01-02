// @vitest-environment jsdom
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  AdasRecognitionMatrix,
  BNT_SVG_METAS,
  BntStimulusStage,
  CdrDualComparePanel,
  DrawingCanvasCard,
  FamilyPairingModal,
  MmseSerialSevenCard,
  OfflineVoiceAssistPanel,
  PatientStimulusFrame,
  STIMULUS_ASSET_IDS,
  StimulusSvg,
  WordTrialMatrix,
  normalizeStimulusId,
} from '../index';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Phase 1 Clinical Components & 38+ Offline SVG Stimuli', () => {
  it('StimulusSvgLibrary renders all 40 canonical offline SVGs matching scale-engine without exposing answer labels on patient view', () => {
    expect(BNT_SVG_METAS).toHaveLength(30);
    expect(STIMULUS_ASSET_IDS).toHaveLength(40);
    expect(normalizeStimulusId('mocab_visual_overlap')).toBe('mocab-vis');
    expect(normalizeStimulusId('mocab_att_white')).toBe('mocab-att-white');
    expect(normalizeStimulusId('mocab_att_black')).toBe('mocab-att-black');
    expect(normalizeStimulusId('bnt_7')).toBe('bnt-07');

    for (const assetId of STIMULUS_ASSET_IDS) {
      const { container, unmount } = render(
        <StimulusSvg assetId={assetId} showClinicianCaption={false} />,
      );
      expect(container.querySelector('svg')).not.toBeNull();
      expect(container.querySelector('figcaption')).toBeNull();
      unmount();
    }

    // 患者独立刺激框支持直接传入 stimulusAssetId 且绝不泄露目标物答案文字
    const { container } = render(<PatientStimulusFrame mode="official" stimulusAssetId="bnt-07" />);
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container.textContent).not.toContain('冬菇');
  });

  it('WordTrialMatrix supports multi-trial word toggling and live hit/error counting', () => {
    const onToggle = vi.fn();
    render(
      <WordTrialMatrix
        title="AVLT-H 听觉词汇学习"
        words={[
          { id: 'w1', word: '士兵', category: '职业' },
          { id: 'w2', word: '百合', category: '花类' },
          { id: 'w3', word: '大衣', category: '衣着' },
        ]}
        trials={[
          { trialId: 'n1', label: '第 1 轮 (N1)' },
          { trialId: 'n4', label: '5 分钟延迟 (N4)', isDelayed: true },
        ]}
        selections={{ n1: ['w1'], n4: [] }}
        onToggleWord={onToggle}
      />,
    );

    expect(screen.getByText('1/3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /百合/ }));
    expect(onToggle).toHaveBeenCalledWith('n1', 'w2');
  });

  it('BntStimulusStage pushes card, runs silent 20s window, and expands semantic -> phonemic -> 3-choice ladder', () => {
    vi.useFakeTimers();
    const onPush = vi.fn();
    const onResponseChange = vi.fn();

    const card = {
      itemId: 'item_07',
      index: 7,
      sourceNo: 14,
      assetId: 'bnt-07',
      targetName: '冬菇',
      semanticCue: '一种可以吃的菌类植物',
      phonemicCue: '第一个字读 dōng',
      recognitionChoices: [
        { code: '1', label: '冬菇', isCorrect: true },
        { code: '2', label: '雨伞' },
        { code: '3', label: '灯笼' },
      ],
    };

    const { rerender } = render(
      <BntStimulusStage
        cards={[card]}
        currentIndex={0}
        onIndexChange={() => undefined}
        response={{
          spontaneousReply: '',
          spontaneousCorrect: null,
          semanticReply: '',
          semanticCorrect: null,
          phonemicUsed: false,
          phonemicCorrect: null,
          recognitionCode: null,
        }}
        onResponseChange={onResponseChange}
        onPushCardToPatientScreen={onPush}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /推图并开始 20 秒/ }));
    expect(onPush).toHaveBeenCalledWith(card);

    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    expect(screen.getByText(/可给语义提示/)).toBeTruthy();
    expect(screen.getByText(/一种可以吃的菌类植物/)).toBeTruthy();

    rerender(
      <BntStimulusStage
        cards={[card]}
        currentIndex={0}
        onIndexChange={() => undefined}
        response={{
          spontaneousReply: '',
          spontaneousCorrect: false,
          semanticReply: '',
          semanticCorrect: false,
          phonemicUsed: true,
          phonemicCorrect: false,
          recognitionCode: null,
        }}
        onResponseChange={onResponseChange}
        onPushCardToPatientScreen={onPush}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /1\. 冬菇/ }));
    expect(onResponseChange).toHaveBeenCalledWith(
      expect.objectContaining({ recognitionCode: '1' }),
    );
  });

  it('DrawingCanvasCard hides undo/clear in official mode and offers paper-photo fallback', () => {
    const onFallback = vi.fn();
    const { rerender } = render(
      <DrawingCanvasCard
        title="MMSE 双五边形"
        mode="practice"
        referenceAssetId="mmse-pentagons"
        onSwitchToPaperPhoto={onFallback}
      />,
    );
    expect(screen.getByRole('button', { name: '擦除重试' })).toBeTruthy();

    rerender(
      <DrawingCanvasCard
        title="MMSE 双五边形"
        mode="official"
        referenceAssetId="mmse-pentagons"
        onSwitchToPaperPhoto={onFallback}
      />,
    );
    expect(screen.queryByRole('button', { name: '擦除重试' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /老人手抖 · 改纸笔拍照/ }));
    expect(onFallback).toHaveBeenCalledTimes(1);
  });

  it('CdrDualComparePanel renders informant left column, blank patient right column, and AMB-01 candidate confirmation', () => {
    const onSelectCand = vi.fn();
    render(
      <CdrDualComparePanel
        informantSubmitted
        informantRelation="配偶"
        compareTopics={[
          {
            topicId: 'recent_event',
            label: '近期家庭事件',
            informantNote: '上周日全家去公园散步并在家里包饺子',
            patientAnswer: '',
          },
        ]}
        onPatientAnswerChange={() => undefined}
        domainScores={{
          memory: 0,
          orientation: 0,
          judgment: 0,
          community: 1,
          home_hobbies: 1,
          personal_care: 0,
        }}
        onDomainScoreChange={() => undefined}
        needsReview
        ambiguityCandidates={[
          {
            ruleId: 'CDR-3.1',
            label: '条款 3.1',
            candidateScore: '0',
            explanation: '记忆为 0 且三个以上辅助域为 0',
          },
          {
            ruleId: 'CDR-4.3',
            label: '条款 4.3',
            candidateScore: '0.5',
            explanation: '记忆为 0 但有两个辅助域达到 1 分',
          },
        ]}
        onSelectAmbiguityCandidate={onSelectCand}
      />,
    );

    expect(screen.getByText(/上周日全家去公园散步/)).toBeTruthy();
    expect(screen.getByText(/不会显示在老人屏幕上/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /候选 CDR 0\.5/ }));
    expect(onSelectCand).toHaveBeenCalledWith('0.5');
  });

  it('AdasRecognitionMatrix counts target misses separately from distractor false alarms and links Q8 reminders', () => {
    const onReminderChange = vi.fn();
    const onAnswer = vi.fn();

    render(
      <AdasRecognitionMatrix
        trials={[
          {
            trialNo: 1,
            label: '第 1 轮',
            words: [
              { wordId: 't1', word: '书信', isTarget: true },
              { wordId: 'd1', word: '窗帘', isTarget: false },
            ],
          },
        ]}
        answers={{ 1: { t1: 'no', d1: 'yes' } }}
        onAnswerChange={onAnswer}
        reminderCount={2}
        onReminderCountChange={onReminderChange}
      />,
    );

    expect(screen.getByText('目标漏认：1')).toBeTruthy();
    expect(screen.getByText('干扰误报：1')).toBeTruthy();
    expect(screen.getByText(/2 分/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /\+1 提醒指令/ }));
    expect(onReminderChange).toHaveBeenCalledWith(3);
  });

  it('MmseSerialSevenCard scores continuous chain subtractions accurately', () => {
    const onChange = vi.fn();
    render(<MmseSerialSevenCard responses={[93, 85, 78, 71, 64]} onResponsesChange={onChange} />);
    // 93(对) -> 85(错，应86) -> 78(85-7对) -> 71(对) -> 64(对) => 4/5 分
    expect(screen.getByText('本题得分 4 / 5 分')).toBeTruthy();
  });

  it('FamilyPairingModal displays 6-digit code, isolation notice, and switches to green submitted badge', () => {
    const { rerender } = render(
      <FamilyPairingModal
        open
        onOpenChange={() => undefined}
        patientName="张建国"
        shareUrl="https://clinic.local/informant?code=482916"
        pairCode="482916"
        channelMode="hospital_https"
        submitted={false}
      />,
    );

    expect(screen.getByTestId('family-pair-code').textContent).toBe('482 916');
    expect(screen.getByText(/绝不会出现在老人的屏幕上/)).toBeTruthy();

    rerender(
      <FamilyPairingModal
        open
        onOpenChange={() => undefined}
        patientName="张建国"
        shareUrl="https://clinic.local/informant?code=482916"
        pairCode="482916"
        channelMode="hospital_https"
        submitted
        submittedScales={['FAQ', 'CDR 知情者']}
      />,
    );
    expect(screen.getByText('家属已提交')).toBeTruthy();
  });

  it('OfflineVoiceAssistPanel allows low-confidence token editing and requires manual clinician confirm', () => {
    const onConfirm = vi.fn();
    render(
      <OfflineVoiceAssistPanel
        asrStatus={{
          available: true,
          running: false,
          modelName: 'SenseVoice-Small',
          fallbackMessage: null,
        }}
        isRecording={false}
        draftResult={{
          text: '老猫 老虎 狮子',
          lowConfidenceTokens: ['老猫'],
          durationMs: 3200,
          requiresClinicianConfirm: true,
        }}
        onStartRecording={() => undefined}
        onStopRecording={() => undefined}
        onConfirmFillItem={onConfirm}
        onDiscardDraft={() => undefined}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '老猫' }));
    fireEvent.change(screen.getByLabelText('修改识别词句'), { target: { value: '熊猫' } });
    fireEvent.click(screen.getByRole('button', { name: '替换' }));
    fireEvent.click(screen.getByRole('button', { name: /确认填入本题/ }));

    expect(onConfirm).toHaveBeenCalledWith('熊猫 老虎 狮子');
  });
});
