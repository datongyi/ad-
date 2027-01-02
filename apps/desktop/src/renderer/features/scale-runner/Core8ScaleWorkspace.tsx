import * as React from 'react';
import { Clock, Info, Monitor, PenTool, QrCode, Sparkles, Users } from 'lucide-react';
import type {
  AnswerInput,
  AnswerStatus,
  ScaleDefinition,
  ScaleEvaluationResult,
  ScaleItemDefinition,
} from '@ad/shared-types';
import {
  ADAS_COG_CLINICAL_META,
  AVLT_CLINICAL_META,
  BASELINE_PROFILE_CLINICAL_META,
  BNT_CLINICAL_META,
  CDR_CLINICAL_META,
  MMSE_CLINICAL_META,
  MOCAB_CLINICAL_META,
  SCD_Q9_CLINICAL_META,
  evaluateMmseSerial7Chain,
  formatCdrConflictReadable,
  scoreAdasQ8FromReminders,
} from '@ad/scale-engine';
import {
  AdasRecognitionMatrix,
  Badge,
  BntStimulusStage,
  Button,
  CdrDualComparePanel,
  DrawingCanvasCard,
  MmseSerialSevenCard,
  StimulusSvg,
  WordTrialMatrix,
  cn,
  type AdasRecognitionWord,
  type BntCardMetadata,
  type BntCardResponse,
  type CdrCompareTopic,
  type CdrScoreValue,
  type DrawingSnapshot,
  type RecognitionChoice,
  type WordTrialColumn,
  type WordTrialItem,
} from '../../components';
import { getElectronClient } from '../../lib/electron-client';

export interface PatientLiveStrokeStatus {
  strokeCount: number;
  completed: boolean;
}

export interface Core8ScaleWorkspaceProps {
  scaleDef: ScaleDefinition;
  assessmentId: string;
  currentItem: ScaleItemDefinition;
  answers: Record<string, AnswerInput>;
  evaluation: ScaleEvaluationResult;
  dualScreenActive: boolean;
  informantSubmitted: boolean;
  informantRelation: string | null;
  informantAnswers: Record<string, Record<string, unknown>>;
  patientLiveStrokes: Record<string, PatientLiveStrokeStatus>;
  onUpdateAnswer: (itemCode: string, status: AnswerStatus, rawValue: unknown) => void;
  onUpdateAnswersBatch: (
    entries: Array<{ itemCode: string; status: AnswerStatus; rawValue: unknown }>,
  ) => void;
  onJumpToItemCode: (itemCode: string) => void;
  onPushStimulusToPatient: (payload: {
    itemCode: string;
    promptText: string;
    inputType: ScaleItemDefinition['inputType'];
    stimulusAssetId?: string;
    allowCanvasUndo?: boolean;
  }) => void;
  onOpenFamilyPairing: () => void;
  onTriggerAvltTimers: (demoFastMode?: boolean) => void;
}

export interface Core8RenderResult {
  node: React.JSX.Element | null;
  /** true 表示该专属互动台已完整替代通用单题输入控件；false 表示作为顶部卡片辅助展示，保留下方通用控件 */
  replaceDefaultInput: boolean;
}

const CDR_DOMAIN_KEY_TO_FIELD: Record<string, string> = {
  memory: 'memory_level',
  orientation: 'orientation_level',
  judgment: 'judgment_level',
  community: 'community_level',
  home_hobbies: 'home_level',
  personal_care: 'care_level',
};

const MMSE_SERIAL7_CODES = new Set(['score_14', 'score_15', 'score_16', 'score_17', 'score_18']);

const MOCAB_RECALL_CODES = new Set([
  'immediate[immediate_1].words',
  'immediate[immediate_2].words',
  'recall.free',
  'recall.category',
  'recall.multiple',
]);

const MOCAB_VISUAL_ITEMS = new Set([
  'visual_objects',
  'naming_correct',
  'attention_white_errors',
  'attention_black_errors',
]);

const AVLT_WORD_TRIAL_CODES = new Set([
  'learning[n1].hits',
  'learning[n2].hits',
  'learning[n3].hits',
  'delayed[n4].hits',
  'delayed[n5].hits',
]);

function readStringArrayAnswer(answers: Record<string, AnswerInput>, code: string): string[] {
  const entry = answers[code];
  if (!entry || entry.answerStatus !== 'answered' || !Array.isArray(entry.rawValue)) {
    return [];
  }
  return entry.rawValue.map((v) => String(v));
}

function readCdrScore(answers: Record<string, AnswerInput>, code: string): CdrScoreValue | null {
  const entry = answers[code];
  if (!entry || entry.answerStatus !== 'answered') return null;
  const num = Number(entry.rawValue);
  if (num === 0 || num === 0.5 || num === 1 || num === 2 || num === 3) {
    return num;
  }
  return null;
}

const INFORMANT_CHOICE_LABELS: Record<string, Record<string, string>> = {
  im_1: {
    '0': '记忆主诉：没有明显问题',
    '0.5': '记忆主诉：偶尔轻度遗忘',
    '1': '记忆主诉：经常忘记近期事情',
    '2': '记忆主诉：严重影响日常生活',
  },
  io_1: {
    '0': '时间/路线定向：完全清楚',
    '0.5': '时间/路线定向：偶有记错日期',
    '1': '时间/路线定向：常弄混时间或地点',
    '2': '时间/路线定向：容易迷路需人陪同',
  },
  ih_1a: {
    '0': '家务与爱好：与以往一样',
    '0.5': '家务与爱好：稍显吃力但能做',
    '1': '家务与爱好：复杂家务已放弃',
    '2': '家务与爱好：仅能做最简单家务',
  },
  ic_1: {
    '0': '社会与外出活动：完全独立正常',
    '0.5': '社会与外出活动：稍有困难需提醒',
    '1': '社会与外出活动：无法完全独立处理',
    '2': '社会与外出活动：外出必须有人照看',
  },
  care_dressing: {
    '0': '个人生活照料：完全自理',
    '1': '个人生活照料：偶需口头提醒',
    '2': '个人生活照料：穿衣洗漱需协助',
    '3': '个人生活照料：大部分需专人照料',
  },
};

function formatInformantFieldValue(val: unknown, fieldCode?: string): string | null {
  if (val === null || val === undefined) return null;
  const rawStr =
    typeof val === 'string'
      ? val.trim()
      : typeof val === 'number' || typeof val === 'boolean'
        ? String(val)
        : '';
  if (!rawStr) return null;
  if (fieldCode && INFORMANT_CHOICE_LABELS[fieldCode]?.[rawStr]) {
    return INFORMANT_CHOICE_LABELS[fieldCode][rawStr];
  }
  return rawStr;
}

/**
 * 8 张高频核心临床量表专属互动渲染钩子：
 * 1) 基线档案 (baseline_profile)
 * 2) 主观认知下降 (scd_q9)
 * 3) MMSE（100 连续减 7 链式卡 + 交叉双五边形画板/纸笔拍照）
 * 4) MoCA-B（5 词多轮矩阵 + 执行连线画板 + 4 套视觉刺激推屏 + 华山教育截断提醒）
 * 5) BNT-30（30 张原创线条图推屏 + 20s 静默计时 + 自发→语义→音位→三选一）
 * 6) AVLT-H（12 词三类 × N1–N3 + N4/N5 词阵 + 5/20 分钟跨表提醒联动）
 * 7) CDR（左栏家属只读隔离 + 右栏患者空白核对 + 六域锚点 + AMB-01 冲突确认）
 * 8) ADAS-Cog（Q1 3×10 词阵精确分数 + Q4 四幅几何画板 + Q7 3×24 再认矩阵联动 Q8）
 */
export function useCore8ScaleWorkspace(props: Core8ScaleWorkspaceProps): Core8RenderResult {
  const {
    scaleDef,
    assessmentId,
    currentItem,
    answers,
    evaluation,
    dualScreenActive,
    informantSubmitted,
    informantRelation,
    informantAnswers,
    patientLiveStrokes,
    onUpdateAnswer,
    onUpdateAnswersBatch,
    onJumpToItemCode,
    onPushStimulusToPatient,
    onOpenFamilyPairing,
    onTriggerAvltTimers,
  } = props;

  // 本地辅助交互态（随 assessmentId 自动重置）
  const [serial7Inputs, setSerial7Inputs] = React.useState<(number | null)[]>([
    null,
    null,
    null,
    null,
    null,
  ]);
  const [bntFlags, setBntFlags] = React.useState<
    Record<
      string,
      {
        spontaneousCorrect: boolean | null;
        semanticCorrect: boolean | null;
        phonemicUsed: boolean;
        phonemicCorrect: boolean | null;
      }
    >
  >({});
  const [cdrRawMode, setCdrRawMode] = React.useState(false);
  const [selectedCdrCandidate, setSelectedCdrCandidate] = React.useState<string | null>(null);
  const [adasQ4Index, setAdasQ4Index] = React.useState(0);
  const [adasQ7Reminders, setAdasQ7Reminders] = React.useState(0);
  const [paperPhotos, setPaperPhotos] = React.useState<Record<string, string>>({});
  const [drawingNotice, setDrawingNotice] = React.useState<string | null>(null);

  const photoInputRef = React.useRef<HTMLInputElement | null>(null);
  const pendingPhotoItemRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    setSerial7Inputs([null, null, null, null, null]);
    setBntFlags({});
    setCdrRawMode(false);
    setSelectedCdrCandidate(null);
    setAdasQ4Index(0);
    setAdasQ7Reminders(0);
    setPaperPhotos({});
    setDrawingNotice(null);
  }, [assessmentId]);

  const triggerPaperPhotoUpload = React.useCallback((targetItemCode: string) => {
    pendingPhotoItemRef.current = targetItemCode;
    photoInputRef.current?.click();
  }, []);

  const handlePaperPhotoSelected = React.useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      const targetCode = pendingPhotoItemRef.current;
      event.target.value = '';
      if (!file || !targetCode) return;

      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.readAsDataURL(file);
      });
      if (!dataUrl) return;

      setPaperPhotos((prev) => ({ ...prev, [targetCode]: dataUrl }));
      const base64 = dataUrl.includes(',') ? (dataUrl.split(',')[1] ?? '') : dataUrl;
      try {
        await getElectronClient().media.saveEncryptedMedia({
          assessmentId,
          itemCode: targetCode,
          mediaType: 'paper_photo',
          base64Content: base64,
        });
        setDrawingNotice('纸笔作答照片已加密保存至本机评估档案，请直接点选下方评分。');
      } catch {
        setDrawingNotice('照片已加载预览，请在下方确认评分。');
      }
    },
    [assessmentId],
  );

  const handleSaveDrawingSnapshot = React.useCallback(
    async (targetCode: string, snapshot: DrawingSnapshot) => {
      if (snapshot.strokes.length === 0) return;
      try {
        const jsonBase64 = btoa(unescape(encodeURIComponent(JSON.stringify(snapshot))));
        await getElectronClient().media.saveEncryptedMedia({
          assessmentId,
          itemCode: targetCode,
          mediaType: 'stroke_json',
          base64Content: jsonBase64,
        });
      } catch {
        // 笔迹加密留档失败不阻塞临床评定
      }
    },
    [assessmentId],
  );

  const hiddenPhotoInput = (
    <input
      ref={photoInputRef}
      type="file"
      accept="image/*"
      capture="environment"
      aria-label="上传纸笔作答照片"
      className="hidden"
      onChange={(e) => void handlePaperPhotoSelected(e)}
    />
  );

  // =========================================================================
  // 1. baseline_profile：建档复用提示 + 条件展开引导
  // =========================================================================
  if (scaleDef.scaleCode === 'baseline_profile') {
    return {
      replaceDefaultInput: false,
      node: (
        <div className="flex items-start gap-2.5 rounded-[10px] border border-[#0071E3]/15 bg-[#EEF5FF] px-4 py-3 text-[13px] text-[#16191F]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#005EC4]" aria-hidden="true" />
          <p className="leading-relaxed">{BASELINE_PROFILE_CLINICAL_META.reuseSummary}</p>
        </div>
      ),
    };
  }

  // =========================================================================
  // 2. scd_q9：患者自评大字推屏提示
  // =========================================================================
  if (scaleDef.scaleCode === 'scd_q9') {
    return {
      replaceDefaultInput: false,
      node: (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#0071E3]/15 bg-[#EEF5FF] px-4 py-3 text-[13px] text-[#16191F]">
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#005EC4]" aria-hidden="true" />
            <p className="leading-relaxed">{SCD_Q9_CLINICAL_META.patientPrompt}</p>
          </div>
          <Button variant="subtle" size="xs" onClick={onOpenFamilyPairing}>
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            <span>家属也可扫码补充</span>
          </Button>
        </div>
      ),
    };
  }

  // =========================================================================
  // 3. MMSE：100 连续减 7 链式卡 + 交叉双五边形画板/纸笔拍照
  // =========================================================================
  if (scaleDef.scaleCode === 'mmse') {
    if (MMSE_SERIAL7_CODES.has(currentItem.code)) {
      return {
        replaceDefaultInput: true,
        node: (
          <div className="flex flex-col gap-3">
            <MmseSerialSevenCard
              responses={serial7Inputs}
              onResponsesChange={(next) => {
                setSerial7Inputs(next);
                const evaluated = evaluateMmseSerial7Chain(next);
                const batch: Array<{
                  itemCode: string;
                  status: AnswerStatus;
                  rawValue: unknown;
                }> = [];
                MMSE_CLINICAL_META.serial7.steps.forEach((stepMeta, idx) => {
                  const val = next[idx];
                  const stepResult = evaluated.steps[idx];
                  if (
                    val !== null &&
                    val !== undefined &&
                    stepResult &&
                    stepResult.score !== null
                  ) {
                    batch.push({
                      itemCode: stepMeta.itemCode,
                      status: 'answered',
                      rawValue: stepResult.score,
                    });
                  }
                });
                if (batch.length > 0) {
                  onUpdateAnswersBatch(batch);
                }
              }}
              onOpenPentagonsCanvas={() => onJumpToItemCode('score_30')}
              pentagonsCompleted={answers['score_30']?.answerStatus === 'answered'}
            />
            <p className="text-[12px] text-[#4E5563]">
              {MMSE_CLINICAL_META.serial7.chainRulePlainText}
            </p>
          </div>
        ),
      };
    }

    if (currentItem.code === 'score_30') {
      const liveStroke = patientLiveStrokes['score_30'];
      const selectedScore =
        answers['score_30']?.answerStatus === 'answered'
          ? Number(answers['score_30'].rawValue)
          : null;
      return {
        replaceDefaultInput: true,
        node: (
          <div className="flex flex-col gap-4">
            {hiddenPhotoInput}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="info">交叉双五边形临摹</Badge>
                {liveStroke ? (
                  <Badge tone={liveStroke.completed ? 'success' : 'info'}>
                    患者副屏已画 {liveStroke.strokeCount} 笔
                    {liveStroke.completed ? ' · 已点完成' : ''}
                  </Badge>
                ) : null}
              </div>
              <Button
                variant="primary"
                size="xs"
                onClick={() =>
                  onPushStimulusToPatient({
                    itemCode: 'score_30',
                    promptText: '请照着左侧图样画出两个交叉的五边形',
                    inputType: 'drawing_canvas',
                    stimulusAssetId: 'mmse-pentagons',
                    allowCanvasUndo: false,
                  })
                }
              >
                <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{dualScreenActive ? '推双五边形到患者画板' : '推送至患者屏'}</span>
              </Button>
            </div>

            <DrawingCanvasCard
              title="MMSE 交叉双五边形临摹"
              instruction={MMSE_CLINICAL_META.pentagonDrawing.instruction}
              mode="official"
              referenceAssetId="mmse-pentagons"
              layout="side_by_side"
              paperPhotoPreviewUrl={paperPhotos['score_30'] ?? null}
              onSwitchToPaperPhoto={() => triggerPaperPhotoUpload('score_30')}
              onStrokeChange={(snap) => void handleSaveDrawingSnapshot('score_30', snap)}
            />

            {drawingNotice ? <p className="text-[12px] text-[#16793B]">{drawingNotice}</p> : null}

            <div className="flex flex-col gap-2 rounded-[10px] bg-[#F3F5F8] p-4">
              <p className="text-[12px] text-[#4E5563]">
                判分标准：{MMSE_CLINICAL_META.pentagonDrawing.scoringCriteria}
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { val: 1, label: '1 分 · 正确（闭合双五边形且交叉为四边形）' },
                  { val: 0, label: '0 分 · 未满足标准' },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    aria-pressed={selectedScore === opt.val}
                    onClick={() => onUpdateAnswer('score_30', 'answered', opt.val)}
                    className={cn(
                      'rounded-[8px] border px-4 py-2.5 text-left text-[13px] font-medium transition-colors cursor-pointer',
                      selectedScore === opt.val
                        ? 'border-[#0071E3] bg-[#EEF5FF] text-[#005EC4] font-semibold shadow-[0_0_0_1px_#0071E3]'
                        : 'border-[rgba(15,23,42,0.12)] bg-white text-[#16191F] hover:border-[rgba(15,23,42,0.22)]',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ),
      };
    }
  }

  // =========================================================================
  // 4. MoCA-B：连线画板 + 5 词多轮矩阵 + 4 套视觉刺激推屏 + 华山教育截断提醒
  // =========================================================================
  if (scaleDef.scaleCode === 'mocab') {
    const cutoffPill = (
      <div className="flex flex-wrap items-center gap-2 rounded-[8px] bg-[#F3F5F8] px-3.5 py-2 text-[12px] text-[#4E5563]">
        <Info className="h-3.5 w-3.5 shrink-0 text-[#005EC4]" aria-hidden="true" />
        <span>{MOCAB_CLINICAL_META.educationBonusNote}</span>
      </div>
    );

    if (currentItem.code === 'executive_score') {
      const selectedExec =
        answers['executive_score']?.answerStatus === 'answered'
          ? Number(answers['executive_score'].rawValue)
          : null;
      return {
        replaceDefaultInput: true,
        node: (
          <div className="flex flex-col gap-4">
            {hiddenPhotoInput}
            {cutoffPill}
            <div className="flex items-center justify-between gap-2">
              <Badge tone="info">MoCA-B 执行功能交替连线</Badge>
              <Button
                variant="primary"
                size="xs"
                onClick={() =>
                  onPushStimulusToPatient({
                    itemCode: 'executive_score',
                    promptText: '请按顺序把圆形数字和方形数字交替连起来',
                    inputType: 'drawing_canvas',
                    stimulusAssetId: 'mocab-trail',
                    allowCanvasUndo: false,
                  })
                }
              >
                <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                <span>推连线图到患者画板</span>
              </Button>
            </div>

            <DrawingCanvasCard
              title="MoCA-B 执行功能交替连线（1→1方→2→2方…6→6方）"
              instruction={MOCAB_CLINICAL_META.stimuli.trail.instruction}
              mode="official"
              referenceAssetId="mocab-trail"
              layout="overlay"
              paperPhotoPreviewUrl={paperPhotos['executive_score'] ?? null}
              onSwitchToPaperPhoto={() => triggerPaperPhotoUpload('executive_score')}
              onStrokeChange={(snap) => void handleSaveDrawingSnapshot('executive_score', snap)}
            />

            <div className="grid grid-cols-2 gap-2.5">
              {[
                { val: 1, label: '1 分 · 完全按序无错' },
                { val: 0, label: '0 分 · 出现顺序错误或漏连' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  aria-pressed={selectedExec === opt.val}
                  onClick={() => onUpdateAnswer('executive_score', 'answered', opt.val)}
                  className={cn(
                    'rounded-[8px] border px-4 py-2.5 text-left text-[13px] font-medium transition-colors cursor-pointer',
                    selectedExec === opt.val
                      ? 'border-[#0071E3] bg-[#EEF5FF] text-[#005EC4] font-semibold shadow-[0_0_0_1px_#0071E3]'
                      : 'border-[rgba(15,23,42,0.12)] bg-white text-[#16191F] hover:border-[rgba(15,23,42,0.22)]',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        ),
      };
    }

    if (MOCAB_RECALL_CODES.has(currentItem.code)) {
      const words: WordTrialItem[] = MOCAB_CLINICAL_META.recallWords.map((w) => ({
        id: w.code,
        word: w.word,
        category: w.categoryCue,
      }));
      const trials: WordTrialColumn[] = [
        {
          trialId: 'immediate[immediate_1].words',
          label: '第 1 遍即刻',
          subtitle: '不计分',
          scored: false,
        },
        {
          trialId: 'immediate[immediate_2].words',
          label: '第 2 遍即刻',
          subtitle: '不计分',
          scored: false,
        },
        {
          trialId: 'recall.free',
          label: '延迟自由回忆',
          subtitle: '每词 1 分',
          scored: true,
          isDelayed: true,
        },
        {
          trialId: 'recall.category',
          label: '分类提示回忆',
          subtitle: '仅作记录',
          scored: false,
        },
        {
          trialId: 'recall.multiple',
          label: '多选提示回忆',
          subtitle: '仅作记录',
          scored: false,
        },
      ];
      const selections: Record<string, readonly string[]> = {};
      for (const t of trials) {
        selections[t.trialId] = readStringArrayAnswer(answers, t.trialId);
      }

      return {
        replaceDefaultInput: true,
        node: (
          <div className="flex flex-col gap-4">
            {cutoffPill}
            <WordTrialMatrix
              title="MoCA-B 五词记忆与延迟回忆"
              subtitle="以每秒 1 词朗读 5 个词语两遍，延迟后依次记录自由回忆、分类提示与多选提示"
              words={words}
              trials={trials}
              selections={selections}
              activeTrialId={currentItem.code}
              onActiveTrialChange={(trialId) => onJumpToItemCode(trialId)}
              onToggleWord={(trialId, wordId) => {
                const current = new Set(selections[trialId] ?? []);
                if (current.has(wordId)) {
                  current.delete(wordId);
                } else {
                  current.add(wordId);
                }
                onUpdateAnswer(trialId, 'answered', Array.from(current));
              }}
            />
          </div>
        ),
      };
    }

    if (MOCAB_VISUAL_ITEMS.has(currentItem.code)) {
      const stimulusInfo =
        currentItem.code === 'visual_objects'
          ? {
              assetId: 'mocab-vis',
              title: MOCAB_CLINICAL_META.stimuli.visual.label,
              instruction: MOCAB_CLINICAL_META.stimuli.visual.instruction,
              patientPrompt: '请说出图中您看到的物品名称（不需要转动图片）',
              clinicianKey: null,
            }
          : currentItem.code === 'naming_correct'
            ? {
                assetId: 'mocab-animals',
                title: MOCAB_CLINICAL_META.stimuli.animals.label,
                instruction: MOCAB_CLINICAL_META.stimuli.animals.instruction,
                patientPrompt: '请依次说出这四种动物的名称',
                clinicianKey: MOCAB_CLINICAL_META.stimuli.animals.animals
                  .map((a) => `${a.label}（${a.rejectNote}）`)
                  .join('；'),
              }
            : currentItem.code === 'attention_white_errors'
              ? {
                  assetId: 'mocab-att-white',
                  title: MOCAB_CLINICAL_META.stimuli.attentionWhite.label,
                  instruction: MOCAB_CLINICAL_META.stimuli.attentionWhite.instruction,
                  patientPrompt: '请按行只读出圆形里的数字',
                  clinicianKey: `医护核对标准序列：${MOCAB_CLINICAL_META.stimuli.attentionWhite.clinicianAnswerKey}（患者屏绝不显示答案）`,
                }
              : {
                  assetId: 'mocab-att-black',
                  title: MOCAB_CLINICAL_META.stimuli.attentionBlack.label,
                  instruction: MOCAB_CLINICAL_META.stimuli.attentionBlack.instruction,
                  patientPrompt: '请按行读出圆形和方形里的数字，跳过三角形',
                  clinicianKey: `医护核对标准序列：${MOCAB_CLINICAL_META.stimuli.attentionBlack.clinicianAnswerKey}（患者屏绝不显示答案）`,
                };

      return {
        replaceDefaultInput: false,
        node: (
          <div className="flex flex-col gap-3 rounded-[10px] bg-[#F3F5F8] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[14px] font-semibold text-[#16191F]">{stimulusInfo.title}</span>
              <Button
                variant="primary"
                size="xs"
                onClick={() =>
                  onPushStimulusToPatient({
                    itemCode: currentItem.code,
                    promptText: stimulusInfo.patientPrompt,
                    inputType: 'text',
                    stimulusAssetId: stimulusInfo.assetId,
                  })
                }
              >
                <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                <span>推送此图至患者屏</span>
              </Button>
            </div>

            <div className="flex flex-col items-center gap-3 md:flex-row md:items-start">
              <div className="w-full max-w-[260px] shrink-0 rounded-[12px] border border-black/[0.08] bg-white p-3">
                <StimulusSvg assetId={stimulusInfo.assetId} showClinicianCaption={false} />
              </div>
              <div className="flex flex-col gap-2 text-[13px] text-[#6E6E73]">
                <p className="leading-relaxed text-[#1D1D1F]">{stimulusInfo.instruction}</p>
                {stimulusInfo.clinicianKey ? (
                  <div className="rounded-[10px] border border-[#0071E3]/20 bg-[#EEF6FF] px-3 py-2 text-[12px] font-medium text-[#0071E3]">
                    {stimulusInfo.clinicianKey}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        ),
      };
    }

    return { replaceDefaultInput: false, node: cutoffPill };
  }

  // =========================================================================
  // 5. BNT-30：30 张原创线条图逐张推送 + 20s 静默计时 + 4 阶提示链
  // =========================================================================
  if (scaleDef.scaleCode === 'bnt') {
    const cards: BntCardMetadata[] = BNT_CLINICAL_META.cards.map((c) => ({
      itemId: c.itemId,
      index: c.index,
      sourceNo: c.sourceNo,
      assetId: c.stimulusAssetId,
      targetName: c.name,
      semanticCue: c.semanticCue,
      phonemicCue: c.phonemicCue,
      recognitionChoices: c.recognitionOptions.map((o) => ({
        code: o.code,
        label: o.label,
        isCorrect: o.isCorrect,
      })),
    }));

    const matchedIdx = BNT_CLINICAL_META.cards.findIndex(
      (c) =>
        currentItem.code === c.fieldCodes.spontaneous ||
        currentItem.code === c.fieldCodes.semanticReply ||
        currentItem.code === c.fieldCodes.recognition,
    );
    const activeIdx = matchedIdx >= 0 ? matchedIdx : 0;
    const activeMeta = BNT_CLINICAL_META.cards[activeIdx] ?? BNT_CLINICAL_META.cards[0];

    if (activeMeta) {
      const spontRaw = answers[activeMeta.fieldCodes.spontaneous];
      const semRaw = answers[activeMeta.fieldCodes.semanticReply];
      const recRaw = answers[activeMeta.fieldCodes.recognition];
      const spontStr =
        spontRaw?.answerStatus === 'answered' && typeof spontRaw.rawValue === 'string'
          ? spontRaw.rawValue
          : '';
      const semStr =
        semRaw?.answerStatus === 'answered' && typeof semRaw.rawValue === 'string'
          ? semRaw.rawValue
          : '';
      const recStr =
        recRaw?.answerStatus === 'answered' && recRaw.rawValue !== null
          ? String(recRaw.rawValue)
          : null;

      const flags = bntFlags[activeMeta.itemId] ?? {
        spontaneousCorrect:
          spontStr.length > 0 ? activeMeta.acceptedNames.some((n) => spontStr.includes(n)) : null,
        semanticCorrect:
          semStr.length > 0 ? activeMeta.acceptedNames.some((n) => semStr.includes(n)) : null,
        phonemicUsed: false,
        phonemicCorrect: null,
      };

      const bntResponse: BntCardResponse = {
        spontaneousReply: spontStr,
        spontaneousCorrect: flags.spontaneousCorrect,
        semanticReply: semStr,
        semanticCorrect: flags.semanticCorrect,
        phonemicUsed: flags.phonemicUsed,
        phonemicCorrect: flags.phonemicCorrect,
        recognitionCode: recStr,
      };

      return {
        replaceDefaultInput: true,
        node: (
          <div className="flex flex-col gap-4">
            <BntStimulusStage
              cards={cards}
              currentIndex={activeIdx}
              onIndexChange={(nextIdx) => {
                const target = BNT_CLINICAL_META.cards[nextIdx];
                if (target) {
                  onJumpToItemCode(target.fieldCodes.spontaneous);
                }
              }}
              response={bntResponse}
              onResponseChange={(next) => {
                setBntFlags((prev) => ({
                  ...prev,
                  [activeMeta.itemId]: {
                    spontaneousCorrect: next.spontaneousCorrect,
                    semanticCorrect: next.semanticCorrect,
                    phonemicUsed: next.phonemicUsed,
                    phonemicCorrect: next.phonemicCorrect,
                  },
                }));
                const batch: Array<{
                  itemCode: string;
                  status: AnswerStatus;
                  rawValue: unknown;
                }> = [];

                if (next.spontaneousCorrect === true) {
                  batch.push({
                    itemCode: activeMeta.fieldCodes.spontaneous,
                    status: 'answered',
                    rawValue: next.spontaneousReply || activeMeta.name,
                  });
                } else if (next.spontaneousCorrect === false || next.spontaneousReply.length > 0) {
                  batch.push({
                    itemCode: activeMeta.fieldCodes.spontaneous,
                    status: 'answered',
                    rawValue: next.spontaneousReply || '未答出',
                  });
                }

                if (next.semanticCorrect === true) {
                  batch.push({
                    itemCode: activeMeta.fieldCodes.semanticReply,
                    status: 'answered',
                    rawValue: next.semanticReply || activeMeta.name,
                  });
                } else if (next.semanticCorrect === false) {
                  batch.push({
                    itemCode: activeMeta.fieldCodes.semanticReply,
                    status: 'answered',
                    rawValue: next.semanticReply || '语义提示未答出',
                  });
                }

                if (next.recognitionCode) {
                  batch.push({
                    itemCode: activeMeta.fieldCodes.recognition,
                    status: 'answered',
                    rawValue: next.recognitionCode,
                  });
                }

                if (batch.length > 0) {
                  onUpdateAnswersBatch(batch);
                }
              }}
              patientScreenConnected={dualScreenActive}
              onPushCardToPatientScreen={(card) => {
                onPushStimulusToPatient({
                  itemCode: activeMeta.fieldCodes.spontaneous,
                  promptText: '请看下方图片，说出它的名称',
                  inputType: 'text',
                  stimulusAssetId: card.assetId,
                });
              }}
            />

            {/* 30 张图卡精确 2 × 15 快速定位矩阵（去灰套盒，细线分隔） */}
            <div className="border-t border-[rgba(15,23,42,0.06)] pt-3">
              <div className="grid grid-cols-10 gap-1 sm:grid-cols-[repeat(15,minmax(0,1fr))]">
                {BNT_CLINICAL_META.cards.map((c, idx) => {
                  const answered = answers[c.fieldCodes.spontaneous]?.answerStatus === 'answered';
                  const active = idx === activeIdx;
                  return (
                    <button
                      key={c.itemId}
                      type="button"
                      onClick={() => onJumpToItemCode(c.fieldCodes.spontaneous)}
                      className={cn(
                        'h-7 rounded-[6px] text-[12px] font-medium tabular-nums transition-colors cursor-pointer',
                        active
                          ? 'bg-[#0071E3] text-white font-semibold'
                          : answered
                            ? 'bg-[#ECF8F0] text-[#16793B] border border-[#16793B]/20'
                            : 'bg-[#F5F6F8] text-[#4E5563] border border-[rgba(15,23,42,0.08)] hover:border-[rgba(15,23,42,0.2)] hover:bg-white',
                      )}
                      title={`第 ${c.index} 张 · 原卷 #${c.sourceNo} ${c.name}`}
                    >
                      {c.index}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ),
      };
    }
  }

  // =========================================================================
  // 6. AVLT-H：12 词三类 × N1–N3 + N4(5min) / N5(20min) 词阵与延时提醒联动
  // =========================================================================
  if (scaleDef.scaleCode === 'avlt' && AVLT_WORD_TRIAL_CODES.has(currentItem.code)) {
    const words: WordTrialItem[] = AVLT_CLINICAL_META.words.map((w) => ({
      id: w.code,
      word: w.word,
      category: w.categoryLabel,
    }));
    const trials: WordTrialColumn[] = [
      ...AVLT_CLINICAL_META.immediateTrials.map((t) => ({
        trialId: t.fieldCode,
        label: `N${t.trial} 即刻回忆`,
        subtitle: t.trial === 3 ? '完成后启动 5/20 分提醒' : '自由回忆',
        scored: true,
      })),
      ...AVLT_CLINICAL_META.delayedTrials.map((t) => ({
        trialId: t.fieldCode,
        label: t.trial === 'n4' ? 'N4 短延迟' : 'N5 长延迟',
        subtitle: t.trial === 'n4' ? '5 分钟后' : '20 分钟后',
        scored: true,
        isDelayed: true,
      })),
    ];
    const selections: Record<string, readonly string[]> = {};
    for (const t of trials) {
      selections[t.trialId] = readStringArrayAnswer(answers, t.trialId);
    }

    return {
      replaceDefaultInput: true,
      node: (
        <div className="flex flex-col gap-4">
          <WordTrialMatrix
            title="听觉词汇学习测验（AVLT-H · 12 词）"
            subtitle="按 1 词/秒清晰朗读全部 12 个词语，点击老人回忆出的词语即可打勾计分"
            words={words}
            trials={trials}
            selections={selections}
            activeTrialId={currentItem.code}
            onActiveTrialChange={(trialId) => onJumpToItemCode(trialId)}
            enableMetronome
            onToggleWord={(trialId, wordId) => {
              const current = new Set(selections[trialId] ?? []);
              if (current.has(wordId)) {
                current.delete(wordId);
              } else {
                current.add(wordId);
              }
              onUpdateAnswer(trialId, 'answered', Array.from(current));
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-[#F3F5F8] px-3.5 py-2.5 text-[12px] text-[#4E5563]">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[#005EC4]" aria-hidden="true" />
              记录 N3 后系统将自动启动真实临床 5 分钟（300 秒）与 20 分钟（1200 秒）跨表延时提醒
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="xs" onClick={() => onTriggerAvltTimers(false)}>
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>启动 5 / 20 分钟提醒</span>
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => onTriggerAvltTimers(true)}
                title="仅用于诊前演示或培训：10 秒后温和弹出延时提醒条，默认临床倒计时严格为 300/1200 秒"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#005EC4]" aria-hidden="true" />
                <span>演示 10 秒提醒</span>
              </Button>
            </div>
          </div>
        </div>
      ),
    };
  }

  // =========================================================================
  // 7. CDR：家属左栏只读对照 + 患者右栏空白核对 + 六域锚点 + AMB-01 确认
  // =========================================================================
  if (scaleDef.scaleCode === 'cdr') {
    const cdrRemoteAnswers = informantAnswers['cdr'] ?? {};
    const faqRemoteAnswers = informantAnswers['faq'] ?? {};
    const hasInformantSubmitted = informantSubmitted || Object.keys(cdrRemoteAnswers).length > 0;

    // 4 合 1 控台顶栏：Apple 分段切换 + 单一统一的家属提交状态/扫码入口（消灭多处重复绿标）
    const cdrHeaderBar = (
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        <div
          role="group"
          aria-label="CDR 视图切换"
          className="inline-flex items-center rounded-[8px] bg-[#EEF0F4] p-[3px]"
        >
          <button
            type="button"
            aria-pressed={!cdrRawMode}
            onClick={() => setCdrRawMode(false)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1 text-[12px] font-medium transition-all cursor-pointer',
              !cdrRawMode
                ? 'bg-white text-[#16191F] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                : 'text-[#4E5563] hover:text-[#16191F]',
            )}
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span>双路对照与六域评定</span>
          </button>
          <button
            type="button"
            aria-pressed={cdrRawMode}
            onClick={() => setCdrRawMode(true)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1 text-[12px] font-medium transition-all cursor-pointer',
              cdrRawMode
                ? 'bg-white text-[#16191F] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                : 'text-[#4E5563] hover:text-[#16191F]',
            )}
          >
            <span>逐题原始明细</span>
          </button>
        </div>

        <Button
          variant={hasInformantSubmitted ? 'secondary' : 'subtle'}
          size="xs"
          onClick={onOpenFamilyPairing}
        >
          {hasInformantSubmitted ? (
            <span className="h-2 w-2 rounded-full bg-[#16793B] shrink-0" aria-hidden="true" />
          ) : (
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>
            {hasInformantSubmitted
              ? `家属（${informantRelation ?? '知情者'}）已提交 · 查看二维码`
              : '邀请家属独立填写'}
          </span>
        </Button>
      </div>
    );

    if (cdrRawMode) {
      return { replaceDefaultInput: false, node: cdrHeaderBar };
    }

    const compareTopics: CdrCompareTopic[] = CDR_CLINICAL_META.dualComparePairs
      .filter((pair) => pair.pairId !== 'name_address_learning')
      .map((pair) => {
        const informantPieces: string[] = [];
        for (const fCode of pair.informantFieldCodes) {
          const remoteVal = formatInformantFieldValue(cdrRemoteAnswers[fCode], fCode);
          const localEntry = answers[fCode];
          const localVal =
            localEntry?.answerStatus === 'answered'
              ? formatInformantFieldValue(localEntry.rawValue, fCode)
              : null;
          const text = remoteVal ?? localVal;
          if (text) {
            informantPieces.push(text);
          }
        }
        // 若家属提交了 FAQ 日常功能补充，也在第 1 主题给出温和提示
        if (pair.pairId === 'memory_complaint' && Object.keys(faqRemoteAnswers).length > 0) {
          informantPieces.push(
            `（家属已同步完成日常功能 FAQ ${Object.keys(faqRemoteAnswers).length} 项记录）`,
          );
        }

        const primaryPatientCode = pair.patientFieldCodes[0] ?? `patient_note_${pair.pairId}`;
        const patientEntry = answers[primaryPatientCode];
        const patientAnswer =
          patientEntry?.answerStatus === 'answered' && typeof patientEntry.rawValue === 'string'
            ? patientEntry.rawValue
            : '';

        return {
          topicId: primaryPatientCode,
          label: pair.title,
          informantNote: informantPieces.length > 0 ? informantPieces.join('\n') : null,
          patientAnswer,
        };
      });

    const domainScores: Record<string, CdrScoreValue | null> = {
      memory: readCdrScore(answers, 'memory_level'),
      orientation: readCdrScore(answers, 'orientation_level'),
      judgment: readCdrScore(answers, 'judgment_level'),
      community: readCdrScore(answers, 'community_level'),
      home_hobbies: readCdrScore(answers, 'home_level'),
      personal_care: readCdrScore(answers, 'care_level'),
    };

    const conflictSummary = formatCdrConflictReadable(evaluation);

    return {
      replaceDefaultInput: true,
      node: (
        <div className="flex flex-col gap-4">
          {cdrHeaderBar}

          <CdrDualComparePanel
            hideDuplicateStatusBadge
            informantSubmitted={informantSubmitted || Object.keys(cdrRemoteAnswers).length > 0}
            informantRelation={informantRelation}
            compareTopics={compareTopics}
            onPatientAnswerChange={(topicId, val) => {
              onUpdateAnswer(topicId, 'answered', val);
            }}
            domainScores={domainScores}
            onDomainScoreChange={(domainKey, score) => {
              const fieldCode = CDR_DOMAIN_KEY_TO_FIELD[domainKey];
              if (fieldCode) {
                onUpdateAnswer(fieldCode, 'answered', score);
              }
            }}
            needsReview={evaluation.needsReview}
            ambiguityCandidates={evaluation.ambiguityCandidates}
            selectedCandidateScore={selectedCdrCandidate}
            onSelectAmbiguityCandidate={(candScore) => setSelectedCdrCandidate(candScore)}
          />

          {conflictSummary.hasConflict ? (
            <div className="rounded-[10px] border border-[#9A4800]/25 bg-[#FFF5E6] px-4 py-3 text-[12px] text-[#9A4800] leading-relaxed">
              <p className="font-semibold">{conflictSummary.headline}</p>
              <p className="mt-1">{conflictSummary.detail}</p>
              {conflictSummary.reviewerPrompt ? (
                <p className="mt-1 font-medium text-[#16191F]">{conflictSummary.reviewerPrompt}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ),
    };
  }

  // =========================================================================
  // 8. ADAS-Cog：Q1 3×10 词阵（精确分数）+ Q4 四幅几何画板 + Q7 3×24 再认联动 Q8
  // =========================================================================
  if (scaleDef.scaleCode === 'adas_cog') {
    // Q1 单词回忆（3 轮 × 10 词，漏词计错 + 精确分数如 5/3）
    if (currentItem.code.startsWith('q1_r')) {
      const baseWords = ADAS_COG_CLINICAL_META.q1WordRecall.trials[0]?.words ?? [];
      const words: WordTrialItem[] = baseWords.map((w) => ({
        id: w.word,
        word: w.word,
      }));
      const trials: WordTrialColumn[] = ADAS_COG_CLINICAL_META.q1WordRecall.trials.map((t) => ({
        trialId: `q1_r${t.trialNumber}`,
        label: t.label,
        subtitle: '点选患者回忆出的词语',
        scored: true,
      }));
      const selections: Record<string, readonly string[]> = {};
      for (const trialMeta of ADAS_COG_CLINICAL_META.q1WordRecall.trials) {
        const recalledWords: string[] = [];
        for (const wMeta of trialMeta.words) {
          const entry = answers[wMeta.fieldCode];
          if (entry?.answerStatus === 'answered' && String(entry.rawValue) === '1') {
            recalledWords.push(wMeta.word);
          }
        }
        selections[`q1_r${trialMeta.trialNumber}`] = recalledWords;
      }

      const activeTrialKey = currentItem.code.startsWith('q1_r3')
        ? 'q1_r3'
        : currentItem.code.startsWith('q1_r2')
          ? 'q1_r2'
          : 'q1_r1';

      return {
        replaceDefaultInput: true,
        node: (
          <div className="flex flex-col gap-3">
            <WordTrialMatrix
              title="ADAS-Cog Q1 · 单词回忆（3 轮 × 10 词）"
              subtitle={ADAS_COG_CLINICAL_META.q1WordRecall.instruction}
              words={words}
              trials={trials}
              selections={selections}
              activeTrialId={activeTrialKey}
              onActiveTrialChange={(trialId) => {
                const targetTrial = ADAS_COG_CLINICAL_META.q1WordRecall.trials.find(
                  (t) => `q1_r${t.trialNumber}` === trialId,
                );
                const firstCode = targetTrial?.words[0]?.fieldCode;
                if (firstCode) onJumpToItemCode(firstCode);
              }}
              enableMetronome
              countMissedAsError
              onToggleWord={(trialId, wordText) => {
                const targetTrial = ADAS_COG_CLINICAL_META.q1WordRecall.trials.find(
                  (t) => `q1_r${t.trialNumber}` === trialId,
                );
                if (!targetTrial) return;
                const batch: Array<{
                  itemCode: string;
                  status: AnswerStatus;
                  rawValue: unknown;
                }> = [];
                for (const wMeta of targetTrial.words) {
                  const prevEntry = answers[wMeta.fieldCode];
                  const wasRecalled =
                    prevEntry?.answerStatus === 'answered' && String(prevEntry.rawValue) === '1';
                  if (wMeta.word === wordText) {
                    batch.push({
                      itemCode: wMeta.fieldCode,
                      status: 'answered',
                      rawValue: wasRecalled ? '0' : '1',
                    });
                  } else if (!prevEntry || prevEntry.answerStatus !== 'answered') {
                    // 未点击的词自动初始化为 '0'（漏词），保证三轮均值精确分数实时算出
                    batch.push({
                      itemCode: wMeta.fieldCode,
                      status: 'answered',
                      rawValue: '0',
                    });
                  }
                }
                onUpdateAnswersBatch(batch);
              }}
            />
            <p className="text-[12px] text-[#4E5563]">
              Q1 按三轮未回忆词数之和除以 3 计分（0–10 分，分越高提示损害越重）；遇非整除（如 1+2+2
              = 5/3）时系统按精确分数保留，不中途四舍五入。
            </p>
          </div>
        ),
      };
    }

    // Q4 意念性/结构性操作四幅几何临摹画板
    if (currentItem.code === 'q4_score') {
      const figures = ADAS_COG_CLINICAL_META.q4Constructional.figures;
      const activeFig = figures[adasQ4Index] ?? figures[0];
      const selectedQ4 =
        answers['q4_score']?.answerStatus === 'answered'
          ? Number(answers['q4_score'].rawValue)
          : null;

      return {
        replaceDefaultInput: true,
        node: (
          <div className="flex flex-col gap-4">
            {hiddenPhotoInput}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {figures.map((fig, idx) => (
                  <button
                    key={fig.stimulusAssetId}
                    type="button"
                    aria-pressed={idx === adasQ4Index}
                    onClick={() => setAdasQ4Index(idx)}
                    className={cn(
                      'rounded-[8px] border px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer',
                      idx === adasQ4Index
                        ? 'border-[#0071E3] bg-[#EEF5FF] text-[#005EC4] font-semibold'
                        : 'border-[rgba(15,23,42,0.12)] bg-[#F5F6F8] text-[#16191F] hover:border-[rgba(15,23,42,0.22)]',
                    )}
                  >
                    {fig.label}
                  </button>
                ))}
              </div>

              {activeFig ? (
                <Button
                  variant="primary"
                  size="xs"
                  onClick={() =>
                    onPushStimulusToPatient({
                      itemCode: 'q4_score',
                      promptText: `请照着图样画出：${activeFig.label.replace(/^图\s*\d+\s*·\s*/, '')}`,
                      inputType: 'drawing_canvas',
                      stimulusAssetId: activeFig.stimulusAssetId,
                      allowCanvasUndo: false,
                    })
                  }
                >
                  <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>推此图到患者画板</span>
                </Button>
              ) : null}
            </div>

            {activeFig ? (
              <DrawingCanvasCard
                key={activeFig.stimulusAssetId}
                title={`ADAS-Cog Q4 · ${activeFig.label}`}
                instruction={activeFig.criteria}
                mode="official"
                referenceAssetId={activeFig.stimulusAssetId}
                layout="side_by_side"
                paperPhotoPreviewUrl={paperPhotos[`q4_${activeFig.stimulusAssetId}`] ?? null}
                onSwitchToPaperPhoto={() =>
                  triggerPaperPhotoUpload(`q4_${activeFig.stimulusAssetId}`)
                }
                onStrokeChange={(snap) =>
                  void handleSaveDrawingSnapshot(`q4_${activeFig.stimulusAssetId}`, snap)
                }
              />
            ) : null}

            <div className="flex flex-col gap-2 rounded-[10px] bg-[#F3F5F8] p-4">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#16191F]">
                <PenTool className="h-3.5 w-3.5 text-[#005EC4]" aria-hidden="true" />
                Q4 综合评分（0–5 分，错得越多分越高）
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ADAS_COG_CLINICAL_META.q4Constructional.scoreAnchors.map((anchor) => (
                  <button
                    key={anchor.score}
                    type="button"
                    aria-pressed={selectedQ4 === anchor.score}
                    onClick={() => onUpdateAnswer('q4_score', 'answered', anchor.score)}
                    className={cn(
                      'rounded-[8px] border px-3.5 py-2.5 text-left text-[13px] font-medium transition-colors cursor-pointer',
                      selectedQ4 === anchor.score
                        ? 'border-[#0071E3] bg-[#EEF5FF] text-[#005EC4] font-semibold shadow-[0_0_0_1px_#0071E3]'
                        : 'border-[rgba(15,23,42,0.12)] bg-white text-[#16191F] hover:border-[rgba(15,23,42,0.22)]',
                    )}
                  >
                    {anchor.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ),
      };
    }

    // Q7 三轮 24 词再认矩阵 + 「+1 提醒指令」直连 Q8
    if (currentItem.code.startsWith('q7_r') || currentItem.code === 'q8_score') {
      const trials = ADAS_COG_CLINICAL_META.q7WordRecognition.trials.map((t) => ({
        trialNo: t.trialNumber,
        label: `第 ${t.trialNumber} 试（24 词）`,
        words: t.words.map((w): AdasRecognitionWord => ({
          wordId: w.fieldCode,
          word: w.word,
          isTarget: w.isTarget,
        })),
      }));

      const matrixAnswers: Record<number, Record<string, RecognitionChoice>> = {
        1: {},
        2: {},
        3: {},
      };
      for (const trialMeta of ADAS_COG_CLINICAL_META.q7WordRecognition.trials) {
        const trialMap: Record<string, RecognitionChoice> = {};
        for (const w of trialMeta.words) {
          const entry = answers[w.fieldCode];
          if (entry?.answerStatus === 'answered') {
            trialMap[w.fieldCode] =
              String(entry.rawValue) === '1' ? 'yes' : String(entry.rawValue) === '0' ? 'no' : null;
          } else {
            trialMap[w.fieldCode] = null;
          }
        }
        matrixAnswers[trialMeta.trialNumber] = trialMap;
      }

      return {
        replaceDefaultInput: true,
        node: (
          <div className="flex flex-col gap-3">
            <AdasRecognitionMatrix
              trials={trials}
              answers={matrixAnswers}
              onAnswerChange={(_trialNo, fieldCode, choice) => {
                if (choice === null) return;
                onUpdateAnswer(fieldCode, 'answered', choice === 'yes' ? '1' : '0');
              }}
              reminderCount={adasQ7Reminders}
              onReminderCountChange={(nextCount) => {
                setAdasQ7Reminders(nextCount);
                const q8Score = scoreAdasQ8FromReminders(nextCount);
                onUpdateAnswer('q8_score', 'answered', q8Score);
              }}
            />
            <p className="text-[12px] text-[#6E6E73]">
              {ADAS_COG_CLINICAL_META.q7WordRecognition.scoringNote}
            </p>
          </div>
        ),
      };
    }
  }

  return { replaceDefaultInput: false, node: null };
}
