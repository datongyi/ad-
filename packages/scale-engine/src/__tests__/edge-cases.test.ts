import { describe, expect, it } from 'vitest';
import { ANSWER_STATUSES, type AnswerInput } from '@ad/shared-types';
import {
  CDR_DEFINITION,
  GDS15_DEFINITION,
  MMSE_DEFINITION,
  NPI_DEFINITION,
  SCALE_DEFINITIONS,
  STRUCTURED_INTERVIEW_DEFINITION,
  evaluateScale,
  evaluateScaleByCode,
} from '../index.js';

describe('严格完卷门禁、非破坏性跳题、10 态全覆盖与纯函数确定性', () => {
  it('彻底杜绝旧仓库 coreRecorded > 0 缺陷：任意 26 张表只填 1 题绝不可判完卷', () => {
    for (const def of SCALE_DEFINITIONS) {
      const firstReq = def.items.find((it) => !it.isDerived && it.required);
      expect(firstReq).toBeDefined();

      let sampleValue: unknown = '1';
      if (firstReq!.inputType === 'single_choice' || firstReq!.inputType === 'drawing_canvas') {
        sampleValue = firstReq!.options?.[0]?.value ?? '1';
      } else if (firstReq!.inputType === 'multi_choice') {
        sampleValue = [];
      } else if (firstReq!.inputType === 'timed_list') {
        sampleValue = ['示例'];
      } else if (firstReq!.inputType === 'integer' || firstReq!.inputType === 'number') {
        sampleValue = firstReq!.min ?? 1;
      } else if (firstReq!.inputType === 'time') {
        sampleValue = '22:00:00';
      } else if (firstReq!.inputType === 'date') {
        sampleValue = '2026-01-01';
      } else {
        sampleValue = '示例作答';
      }

      const res = evaluateScale(def, [
        { itemCode: firstReq!.code, answerStatus: 'answered', rawValue: sampleValue },
      ]);
      // 全部 26 表至少含 2 个及以上必答题，填 1 题绝不完卷
      expect(res.completion.isComplete).toBe(false);
      expect(res.completion.missingRequiredItems.length).toBeGreaterThan(0);
    }
  });

  it('非破坏性条件跳题：上游改答后保留原数组历史作答不被修改，仅将失效子项移出计分', () => {
    const originalAnswers: AnswerInput[] = Object.freeze([
      Object.freeze({
        itemCode: 'patient_memory.decline',
        answerStatus: 'answered',
        rawValue: '0',
      }),
      Object.freeze({ itemCode: 'patient_memory.worry', answerStatus: 'answered', rawValue: '1' }),
      Object.freeze({
        itemCode: 'patient_memory.consulted',
        answerStatus: 'answered',
        rawValue: '1',
      }),
      Object.freeze({ itemCode: 'patient_memory.months', answerStatus: 'answered', rawValue: 6 }),
    ]) as AnswerInput[];

    const res = evaluateScale(STRUCTURED_INTERVIEW_DEFINITION, originalAnswers);
    // 原答案完全保留未被删除或篡改
    expect(originalAnswers).toHaveLength(4);
    expect(originalAnswers[1]!.rawValue).toBe('1');
    expect(originalAnswers[3]!.rawValue).toBe(6);

    // 失效子项被标记为 skipped 并产生非破坏性提示
    expect(res.completion.skippedItems).toContain('patient_memory.worry');
    expect(res.completion.skippedItems).toContain('patient_memory.months');
    expect(res.warnings.some((w) => w.includes('非破坏性跳题'))).toBe(true);
  });

  it('NPI 非破坏性跳题：曾记录频率/严重度后改“无症状”不删原答且不计入总分', () => {
    const answers: AnswerInput[] = [
      { itemCode: 'symptoms[q1].present', answerStatus: 'answered', rawValue: '0' },
      { itemCode: 'symptoms[q1].frequency', answerStatus: 'answered', rawValue: 4 },
      { itemCode: 'symptoms[q1].severity', answerStatus: 'answered', rawValue: 3 },
      { itemCode: 'symptoms[q1].distress', answerStatus: 'answered', rawValue: 5 },
      ...Array.from({ length: 11 }, (_, i) => ({
        itemCode: `symptoms[q${i + 2}].present`,
        answerStatus: 'answered' as const,
        rawValue: '0',
      })),
    ];
    const res = evaluateScale(NPI_DEFINITION, answers);
    expect(res.totalScore).toBe('0');
    expect(res.subscores['distress_total']).toBe(0);
    expect(answers[1]!.rawValue).toBe(4); // 原记录完整留存
  });

  it('CDR 姓名地址学习提前达标跳题：第 1 遍 4 项全对自动跳过第 2、3 遍', () => {
    const res = evaluateScale(CDR_DEFINITION, [
      { itemCode: 'pm_learning1[name].correct', answerStatus: 'answered', rawValue: '1' },
      { itemCode: 'pm_learning1[city].correct', answerStatus: 'answered', rawValue: '1' },
      { itemCode: 'pm_learning1[street].correct', answerStatus: 'answered', rawValue: '1' },
      { itemCode: 'pm_learning1[house].correct', answerStatus: 'answered', rawValue: '1' },
    ]);
    expect(res.completion.skippedItems).toContain('pm_learning2[name].correct');
    expect(res.completion.skippedItems).toContain('pm_learning3[house].correct');
  });

  it('全部 10 态 AnswerStatus 在标准量表中均被安全处理且绝不将缺失态折算为 0 分', () => {
    expect(ANSWER_STATUSES).toHaveLength(10);
    const nonAnswered = ANSWER_STATUSES.filter((s) => s !== 'answered');

    for (const status of nonAnswered) {
      const answers: AnswerInput[] = Array.from({ length: 15 }, (_, i) =>
        i === 0
          ? { itemCode: 'q1', answerStatus: status, rawValue: null }
          : { itemCode: `q${i + 1}`, answerStatus: 'answered', rawValue: '0' },
      );
      const res = evaluateScale(GDS15_DEFINITION, answers);
      // 缺 q1 时不可把 q1 折算成 0 分算出总分
      expect(res.totalScore).toBeNull();
      expect(res.itemScores['q1']).toBeNull();
      if (status !== 'skipped_by_rule') {
        expect(res.completion.isComplete).toBe(false);
      }
    }
  });

  it('非法值域校验拦截超范围分数，纯函数多次调用结果 100% 确定性一致', () => {
    const badMmse = Array.from({ length: 30 }, (_, i) => ({
      itemCode: `score_${String(i + 1).padStart(2, '0')}`,
      answerStatus: 'answered' as const,
      rawValue: i === 0 ? 5 : 1, // score_01 只能 0 或 1，5 必须拒收！
    }));

    const r1 = evaluateScale(MMSE_DEFINITION, badMmse);
    const r2 = evaluateScaleByCode('mmse', badMmse);
    expect(r1).toEqual(r2);
    expect(r1.totalScore).toBeNull();
    expect(r1.completion.isComplete).toBe(false);
    expect(r1.warnings.length).toBeGreaterThan(0);

    expect(() => evaluateScaleByCode('unknown_scale_xyz', [])).toThrow();
  });
});
