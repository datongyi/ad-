import { describe, expect, it } from 'vitest';
import {
  ADAS_COG_CLINICAL_META,
  ADAS_COG_DEFINITION,
  AVLT_CLINICAL_META,
  AVLT_DEFINITION,
  BNT_CLINICAL_META,
  BNT_DEFINITION,
  CDR_CLINICAL_META,
  CDR_DEFINITION,
  CORE_8_SCALE_CODES,
  MMSE_CLINICAL_META,
  MMSE_DEFINITION,
  MOCAB_CLINICAL_META,
  MOCAB_DEFINITION,
  STIMULUS_ASSET_CATALOG,
  evaluateScale,
  formatCdrConflictReadable,
  getCoreScaleMeta,
  getStimulusAssetMeta,
} from '../index.js';

describe('Phase 1 核心 8 表结构化临床元数据完整性与引用闭合校验', () => {
  it('CORE_8_SCALE_CODES 与 getCoreScaleMeta 完整覆盖 8 张高频核心表', () => {
    expect(CORE_8_SCALE_CODES).toHaveLength(8);
    for (const code of CORE_8_SCALE_CODES) {
      const meta = getCoreScaleMeta(code);
      expect(meta).toBeDefined();
      expect(meta?.scaleCode).toBe(code);
    }
    expect(getCoreScaleMeta('non_existent')).toBeUndefined();
  });

  it('BNT-30 元数据：完整 30 张图卡（bnt-01..bnt-30）、语义/音位提示、三选一且与 BNT_DEFINITION 字段 100% 对齐', () => {
    const bntItemCodes = new Set(BNT_DEFINITION.items.map((i) => i.code));
    expect(BNT_CLINICAL_META.cards).toHaveLength(30);
    expect(BNT_CLINICAL_META.perCardTimeLimitSeconds).toBe(20);

    BNT_CLINICAL_META.cards.forEach((card, idx) => {
      const expectedStimId = `bnt-${String(idx + 1).padStart(2, '0')}`;
      expect(card.index).toBe(idx + 1);
      expect(card.stimulusAssetId).toBe(expectedStimId);
      expect(card.name.length).toBeGreaterThan(0);
      expect(card.semanticCue.length).toBeGreaterThan(0);
      expect(card.phonemicCue.length).toBeGreaterThan(0);
      expect(card.recognitionOptions).toHaveLength(3);
      expect(card.recognitionOptions.filter((o) => o.isCorrect)).toHaveLength(1);
      expect(bntItemCodes.has(card.fieldCodes.spontaneous)).toBe(true);
      expect(bntItemCodes.has(card.fieldCodes.semanticReply)).toBe(true);
      expect(bntItemCodes.has(card.fieldCodes.recognition)).toBe(true);

      const defItem = BNT_DEFINITION.items.find((i) => i.code === card.fieldCodes.spontaneous);
      expect(defItem?.stimulusAssetId).toBe(expectedStimId);
      expect(getStimulusAssetMeta(expectedStimId)).toBeDefined();
    });
  });

  it('MoCA-B 元数据：5 个回忆词含分类与三选一提示、刺激图 ID（mocab-trail/mocab-vis/mocab-animals）与华山截断', () => {
    const mocabItemCodes = new Set(MOCAB_DEFINITION.items.map((i) => i.code));
    expect(MOCAB_CLINICAL_META.recallWords.map((w) => w.word)).toEqual([
      '桃花',
      '萝卜',
      '沙发',
      '蓝色',
      '筷子',
    ]);
    for (const w of MOCAB_CLINICAL_META.recallWords) {
      expect(w.categoryCue.length).toBeGreaterThan(0);
      expect(w.multipleChoiceCue).toHaveLength(3);
      expect(w.multipleChoiceCue).toContain(w.word);
    }

    expect(MOCAB_CLINICAL_META.stimuli.trail.stimulusAssetId).toBe('mocab-trail');
    expect(MOCAB_CLINICAL_META.stimuli.visual.stimulusAssetId).toBe('mocab-vis');
    expect(MOCAB_CLINICAL_META.stimuli.animals.stimulusAssetId).toBe('mocab-animals');
    expect(MOCAB_CLINICAL_META.stimuli.visual.objects).toHaveLength(10);
    expect(MOCAB_CLINICAL_META.stimuli.animals.animals).toHaveLength(4);
    expect(MOCAB_CLINICAL_META.educationBonusPolicy).toBe('NO_EDUCATION_BONUS');
    expect(MOCAB_CLINICAL_META.educationCutoffs.map((c) => c.cutoffMaxInclusive)).toEqual([
      19, 22, 24,
    ]);

    for (const code of [
      ...MOCAB_CLINICAL_META.immediateTrialFieldCodes,
      MOCAB_CLINICAL_META.delayedFieldCodes.free,
      MOCAB_CLINICAL_META.delayedFieldCodes.category,
      MOCAB_CLINICAL_META.delayedFieldCodes.multiple,
    ]) {
      expect(mocabItemCodes.has(code)).toBe(true);
    }
    expect(MOCAB_DEFINITION.items.find((i) => i.code === 'executive_score')?.stimulusAssetId).toBe(
      'mocab-trail',
    );
    expect(MOCAB_DEFINITION.items.find((i) => i.code === 'visual_objects')?.stimulusAssetId).toBe(
      'mocab-vis',
    );
    expect(MOCAB_DEFINITION.items.find((i) => i.code === 'naming_correct')?.stimulusAssetId).toBe(
      'mocab-animals',
    );
  });

  it('MMSE 元数据：连续减 7 五步链式步骤与交叉五边形刺激图 ID（mmse-pentagons）', () => {
    const mmseCodes = new Set(MMSE_DEFINITION.items.map((i) => i.code));
    expect(MMSE_CLINICAL_META.serial7.startValue).toBe(100);
    expect(MMSE_CLINICAL_META.serial7.stepDelta).toBe(7);
    expect(MMSE_CLINICAL_META.serial7.steps).toHaveLength(5);
    expect(MMSE_CLINICAL_META.serial7.steps.map((s) => s.idealExpected)).toEqual([
      93, 86, 79, 72, 65,
    ]);
    for (const step of MMSE_CLINICAL_META.serial7.steps) {
      expect(mmseCodes.has(step.itemCode)).toBe(true);
    }
    expect(MMSE_CLINICAL_META.pentagonDrawing.stimulusAssetId).toBe('mmse-pentagons');
    expect(MMSE_CLINICAL_META.pentagonDrawing.allowCanvasUndo).toBe(false);
    expect(MMSE_DEFINITION.items.find((i) => i.code === 'score_30')?.stimulusAssetId).toBe(
      'mmse-pentagons',
    );
  });

  it('AVLT-H 元数据：12 词分 3 类（各 4 词）、N1–N3 即刻词阵、N4 5min / N5 20min 与 24 词再认对齐', () => {
    const avltCodes = new Set(AVLT_DEFINITION.items.map((i) => i.code));
    expect(AVLT_CLINICAL_META.words).toHaveLength(12);
    expect(AVLT_CLINICAL_META.categories).toHaveLength(3);
    const catWordSet = new Set(AVLT_CLINICAL_META.categories.flatMap((c) => c.wordCodes));
    expect(catWordSet.size).toBe(12);
    for (const cat of AVLT_CLINICAL_META.categories) {
      expect(cat.wordCodes).toHaveLength(4);
      expect(avltCodes.has(cat.cueFieldCode)).toBe(true);
    }
    expect(AVLT_CLINICAL_META.delayedTrials.map((d) => [d.timerId, d.delaySeconds])).toEqual([
      ['avlt_5min', 300],
      ['avlt_20min', 1200],
    ]);
    expect(AVLT_CLINICAL_META.recognitionWords).toHaveLength(24);
    expect(AVLT_CLINICAL_META.recognitionWords.filter((w) => w.isTarget)).toHaveLength(12);
    for (const rw of AVLT_CLINICAL_META.recognitionWords) {
      expect(avltCodes.has(rw.fieldCode)).toBe(true);
    }
  });

  it('CDR 元数据：双路对照项（患者侧空白起步）、六域 5 档通俗锚点与 AMB-01 冲突可读解释', () => {
    const cdrCodes = new Set(CDR_DEFINITION.items.map((i) => i.code));
    expect(CDR_CLINICAL_META.dualComparePairs.length).toBeGreaterThanOrEqual(6);
    for (const pair of CDR_CLINICAL_META.dualComparePairs) {
      expect(pair.patientFieldStartsBlank).toBe(true);
      for (const c of [...pair.informantFieldCodes, ...pair.patientFieldCodes]) {
        expect(cdrCodes.has(c)).toBe(true);
      }
    }

    expect(CDR_CLINICAL_META.domains).toHaveLength(6);
    for (const domain of CDR_CLINICAL_META.domains) {
      expect(cdrCodes.has(domain.fieldCode)).toBe(true);
      expect(domain.anchors.map((a) => a.level)).toEqual([0, 0.5, 1, 2, 3]);
      for (const anchor of domain.anchors) {
        expect(anchor.plainAnchor.length).toBeGreaterThan(0);
      }
    }

    const conflictEval = evaluateScale(CDR_DEFINITION, [
      { itemCode: 'memory_level', answerStatus: 'answered', rawValue: 0 },
      { itemCode: 'orientation_level', answerStatus: 'answered', rawValue: 0 },
      { itemCode: 'judgment_level', answerStatus: 'answered', rawValue: 0 },
      { itemCode: 'community_level', answerStatus: 'answered', rawValue: 0 },
      { itemCode: 'home_level', answerStatus: 'answered', rawValue: 1 },
      { itemCode: 'care_level', answerStatus: 'answered', rawValue: 1 },
    ]);
    const readable = formatCdrConflictReadable(conflictEval);
    expect(readable.hasConflict).toBe(true);
    expect(readable.cdrSb).toBe('2');
    expect(readable.candidateScores).toEqual(['0', '0.5']);
    expect(readable.detail).toContain('CDR-SB = 2');
    expect(readable.reviewerPrompt).toContain('0 / 0.5');
  });

  it('ADAS-Cog 元数据：Q1 三轮×10 词、Q4 四图 ID、Q7 三轮×24 词（12 目标+12 干扰）与 Q8 联动', () => {
    const adasCodes = new Set(ADAS_COG_DEFINITION.items.map((i) => i.code));

    // Q1: 3 trials × 10 words
    expect(ADAS_COG_CLINICAL_META.q1WordRecall.trials).toHaveLength(3);
    for (const trial of ADAS_COG_CLINICAL_META.q1WordRecall.trials) {
      expect(trial.words).toHaveLength(10);
      expect(adasCodes.has(trial.derivedMissedCode)).toBe(true);
      for (const w of trial.words) {
        expect(adasCodes.has(w.fieldCode)).toBe(true);
      }
    }

    // Q4: 4 geometric figures with exact Phase 1 stimulus IDs
    expect(ADAS_COG_CLINICAL_META.q4Constructional.figures.map((f) => f.stimulusAssetId)).toEqual([
      'adas-circle',
      'adas-rectangles',
      'adas-diamond',
      'adas-cube',
    ]);
    for (const fig of ADAS_COG_CLINICAL_META.q4Constructional.figures) {
      expect(fig.allowCanvasUndo).toBe(false);
      expect(getStimulusAssetMeta(fig.stimulusAssetId)).toBeDefined();
    }

    // Q7: 12 pre-learning targets + 3 trials × 24 words (12 shaded targets + 12 distractors)
    expect(ADAS_COG_CLINICAL_META.q7WordRecognition.preLearningTargetWords).toHaveLength(12);
    expect(ADAS_COG_CLINICAL_META.q7WordRecognition.trials).toHaveLength(3);
    for (const trial of ADAS_COG_CLINICAL_META.q7WordRecognition.trials) {
      expect(trial.words).toHaveLength(24);
      expect(trial.words.filter((w) => w.isTarget)).toHaveLength(12);
      expect(trial.words.filter((w) => w.visualStyle === 'shaded_target')).toHaveLength(12);
      expect(trial.words.filter((w) => !w.isTarget)).toHaveLength(12);
      expect(adasCodes.has(trial.derivedTargetErrorsCode)).toBe(true);
      for (const w of trial.words) {
        expect(adasCodes.has(w.fieldCode)).toBe(true);
      }
    }

    // Q8: 6 score bands (0..5)
    expect(ADAS_COG_CLINICAL_META.q8ReminderLinkage.bands).toHaveLength(6);
    expect(ADAS_COG_CLINICAL_META.q8ReminderLinkage.bands.map((b) => b.score)).toEqual([
      0, 1, 2, 3, 4, 5,
    ]);
  });

  it('STIMULUS_ASSET_CATALOG 资产总表完整（40 项，ID 唯一，全部 patientVisible=true）', () => {
    expect(STIMULUS_ASSET_CATALOG).toHaveLength(40);
    const ids = new Set(STIMULUS_ASSET_CATALOG.map((a) => a.stimulusAssetId));
    expect(ids.size).toBe(40);
    for (const asset of STIMULUS_ASSET_CATALOG) {
      expect(asset.patientVisible).toBe(true);
      expect(getStimulusAssetMeta(asset.stimulusAssetId)).toEqual(asset);
    }
  });
});
