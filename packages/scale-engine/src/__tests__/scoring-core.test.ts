import { describe, expect, it } from 'vitest';
import type { AnswerInput, VisitContextSnapshot } from '@ad/shared-types';
import {
  ADAS_COG_DEFINITION,
  CDR_DEFINITION,
  MMSE_DEFINITION,
  MOCAB_DEFINITION,
  evaluateCdrGlobalDecision,
  evaluateMmseSerial7Chain,
  evaluateScale,
  scoreAdasQ8FromReminders,
} from '../index.js';

const ans = (itemCode: string, rawValue: unknown): AnswerInput => ({
  itemCode,
  answerStatus: 'answered',
  rawValue,
});

function buildPerfectMocabAnswers(): AnswerInput[] {
  return [
    ans('executive_score', 1),
    ans('immediate[immediate_1].words', ['1', '2', '3', '4', '5']),
    ans('immediate[immediate_2].words', ['1', '2', '3', '4', '5']),
    ans('fruit_count', 15),
    ans('orientation_correct', ['time', 'weekday', 'month', 'year', 'place', 'city']),
    ans('payment_correct', ['1', '2', '3']),
    ans('abstraction_correct', ['transport', 'instruments', 'direction']),
    ans('recall.free', ['1', '2', '3', '4', '5']),
    ans('visual_objects', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']),
    ans('naming_correct', ['zebra', 'peacock', 'tiger', 'butterfly']),
    ans('attention_white_errors', 0),
    ans('attention_black_errors', 0),
  ];
}

function buildBaseAdasAnswers(): Record<string, AnswerInput> {
  const map: Record<string, AnswerInput> = {};
  for (let r = 1; r <= 3; r++) {
    for (let w = 1; w <= 10; w++) {
      const code = `q1_r${r}[w${String(w).padStart(2, '0')}].recalled`;
      map[code] = ans(code, '1');
    }
  }
  for (let n = 1; n <= 17; n++) {
    const code = `q2_objects[n${String(n).padStart(2, '0')}].judgment`;
    map[code] = ans(code, '1');
  }
  for (let s = 1; s <= 5; s++) {
    map[`q3_step${s}`] = ans(`q3_step${s}`, '1');
    map[`q5_step${s}`] = ans(`q5_step${s}`, '1');
  }
  for (let p = 1; p <= 8; p++) {
    map[`q6_part${p}`] = ans(`q6_part${p}`, '1');
  }
  const itemLookup = new Map(ADAS_COG_DEFINITION.items.map((it) => [it.code, it]));
  for (let r = 1; r <= 3; r++) {
    for (let w = 1; w <= 24; w++) {
      const code = `q7_r${r}[w${String(w).padStart(2, '0')}].seen`;
      const isTarget = itemLookup.get(code)?.options?.[0]?.value === '1';
      // 目标词选 '1' 正确，干扰词选 '0' 正确
      map[code] = ans(code, isTarget ? '1' : '0');
    }
  }
  map['q4_score'] = ans('q4_score', 0);
  map['q8_score'] = ans('q8_score', 0);
  map['q9_score'] = ans('q9_score', 0);
  map['q10_score'] = ans('q10_score', 0);
  map['q11_score'] = ans('q11_score', 0);
  map['q12_score'] = ans('q12_score', 0);
  return map;
}

describe('核心认知量表黄金与边界测试（MMSE / MoCA-B / CDR / ADAS-Cog）', () => {
  describe('MMSE 连续减 7 链式判分与教育截断', () => {
    it('连续减 7 链式判分：[93, 85, 78, 71, 64] 仅扣第 2 步，后续相对前答减 7 均得分（4/5）', () => {
      const chain = evaluateMmseSerial7Chain([93, 85, 78, 71, 64]);
      expect(chain.complete).toBe(true);
      expect(chain.totalScore).toBe(4);
      expect(chain.steps.map((s) => s.score)).toEqual([1, 0, 1, 1, 1]);
    });

    it('连续减 7 首位出错但后续均减 7：[92, 85, 78, 71, 64] 得 4/5', () => {
      const chain = evaluateMmseSerial7Chain([92, 85, 78, 71, 64]);
      expect(chain.totalScore).toBe(4);
      expect(chain.steps.map((s) => s.score)).toEqual([0, 1, 1, 1, 1]);
    });

    it('MMSE 集成链式减 7 与三档教育截断（文盲<=17 / 1-6年<=20 / >6年<=24）', () => {
      const baseAnswers: AnswerInput[] = [];
      for (let i = 1; i <= 30; i++) {
        if (i >= 14 && i <= 18) continue; // 由 mmseSerial7Responses 链式判定
        baseAnswers.push(ans(`score_${String(i).padStart(2, '0')}`, i <= 20 ? 1 : 0));
      }
      // 非减7部分：1..13(13分) + 19..20(2分) = 15 分；减7链式 [93, 85, 78, 71, 64] 得 4 分 -> 总分 19
      const ctxPrimary: Partial<VisitContextSnapshot> = {
        eduYears: 5,
        eduLevel: 'illiterate_or_primary',
      };
      const resPrimary = evaluateScale(MMSE_DEFINITION, baseAnswers, ctxPrimary, {
        mmseSerial7Responses: [93, 85, 78, 71, 64],
      });
      expect(resPrimary.completion.isComplete).toBe(true);
      expect(resPrimary.totalScore).toBe('19');
      expect(resPrimary.subscores['attention_calculation']).toBe(4);
      expect(resPrimary.cutoffFlag).toBe('impaired'); // 19 <= 20

      const resIlliterate = evaluateScale(
        MMSE_DEFINITION,
        baseAnswers,
        { eduYears: 0, eduLevel: 'illiterate_or_primary' },
        { mmseSerial7Responses: [93, 85, 78, 71, 64] },
      );
      expect(resIlliterate.cutoffFlag).toBe('normal'); // 19 > 17
    });
  });

  describe('MoCA-B 华山医院教育截断（<=6:19 / 7-12:22 / >12:24，不加教育补分）', () => {
    it('满分 30 且不加教育补分；提示找回（分类/多选）只留痕不加分（G07）', () => {
      const answers = buildPerfectMocabAnswers();
      const perfect = evaluateScale(MOCAB_DEFINITION, answers, {
        eduYears: 3,
        eduLevel: 'illiterate_or_primary',
      });
      expect(perfect.completion.isComplete).toBe(true);
      expect(perfect.totalScore).toBe('30'); // 绝不加 1 变成 31
      expect(perfect.subscores['education_bonus']).toBe(0);
      expect(perfect.cutoffFlag).toBe('normal');

      // G07：仅自由找回 1 词，分类提示找回 2 词，多选提示找回 2 词 -> 延迟回忆仅得 1 分（总分 26）
      const cued = answers.filter((a) => a.itemCode !== 'recall.free');
      cued.push(
        ans('recall.free', ['2']),
        ans('recall.category', ['1', '3']),
        ans('recall.multiple', ['4', '5']),
      );
      const cuedRes = evaluateScale(MOCAB_DEFINITION, cued, {
        eduYears: 16,
        eduLevel: 'college_plus',
      });
      expect(cuedRes.subscores['delayed_score']).toBe(1);
      expect(cuedRes.subscores['delayed_category_cued_count']).toBe(2);
      expect(cuedRes.subscores['delayed_multiple_cued_count']).toBe(2);
      expect(cuedRes.totalScore).toBe('26');
      expect(cuedRes.cutoffFlag).toBe('normal'); // 26 > 24
    });

    it('精确校验华山三档截断边界（<=6年:19，7-12年:22，>12年:24）与 G06 低学历不加分', () => {
      // 构造恰好 19 / 22 / 24 分的病例
      const makeScore = (
        targetDelay: number,
        targetOri: number,
        targetName: number,
      ): AnswerInput[] => [
        ans('executive_score', 1), // 1
        ans('immediate[immediate_1].words', ['1', '2', '3']),
        ans('immediate[immediate_2].words', ['1', '2', '3', '4']),
        ans('fruit_count', 13), // 2
        ans(
          'orientation_correct',
          ['time', 'weekday', 'month', 'year', 'place', 'city'].slice(0, targetOri),
        ),
        ans('payment_correct', ['1', '2', '3']), // 3
        ans('abstraction_correct', ['transport', 'instruments', 'direction']), // 3
        ans('recall.free', ['1', '2', '3', '4', '5'].slice(0, targetDelay)),
        ans('visual_objects', ['1', '2', '3', '4', '5', '6', '7', '8', '9']), // 3
        ans('naming_correct', ['zebra', 'peacock', 'tiger', 'butterfly'].slice(0, targetName)),
        ans('attention_white_errors', 1), // 1
        ans('attention_black_errors', 2), // 2
      ];
      // 基础分 1+2+3+3+3+1+2 = 15

      // 19 分（<=6年截断 19 → impaired；20 分 → normal）
      expect(evaluateScale(MOCAB_DEFINITION, makeScore(0, 4, 0), { eduYears: 6 }).totalScore).toBe(
        '19',
      );
      expect(evaluateScale(MOCAB_DEFINITION, makeScore(0, 4, 0), { eduYears: 6 }).cutoffFlag).toBe(
        'impaired',
      );
      expect(evaluateScale(MOCAB_DEFINITION, makeScore(1, 4, 0), { eduYears: 6 }).cutoffFlag).toBe(
        'normal',
      );

      // 22 分（7-12年截断 22 → impaired；23 分 → normal）
      expect(evaluateScale(MOCAB_DEFINITION, makeScore(2, 4, 1), { eduYears: 9 }).totalScore).toBe(
        '22',
      );
      expect(evaluateScale(MOCAB_DEFINITION, makeScore(2, 4, 1), { eduYears: 9 }).cutoffFlag).toBe(
        'impaired',
      );
      expect(evaluateScale(MOCAB_DEFINITION, makeScore(3, 4, 1), { eduYears: 12 }).cutoffFlag).toBe(
        'normal',
      );

      // 24 分（>12年截断 24 → impaired；25 分 → normal）
      expect(evaluateScale(MOCAB_DEFINITION, makeScore(3, 5, 1), { eduYears: 16 }).totalScore).toBe(
        '24',
      );
      expect(evaluateScale(MOCAB_DEFINITION, makeScore(3, 5, 1), { eduYears: 16 }).cutoffFlag).toBe(
        'impaired',
      );
      expect(evaluateScale(MOCAB_DEFINITION, makeScore(4, 5, 1), { eduYears: 16 }).cutoffFlag).toBe(
        'normal',
      );

      // 无教育上下文时仍输出原始分 24，cutoffFlag 为 null
      const noCtx = evaluateScale(MOCAB_DEFINITION, makeScore(3, 5, 1));
      expect(noCtx.totalScore).toBe('24');
      expect(noCtx.cutoffFlag).toBeNull();
    });

    it('MoCA-B 即刻回忆缺第 2 试时严禁出总分且判未完卷', () => {
      const missingImm2 = buildPerfectMocabAnswers().filter(
        (a) => a.itemCode !== 'immediate[immediate_2].words',
      );
      const res = evaluateScale(MOCAB_DEFINITION, missingImm2, { eduYears: 12 });
      expect(res.completion.isComplete).toBe(false);
      expect(res.completion.missingRequiredItems).toContain('immediate[immediate_2].words');
      expect(res.totalScore).toBeNull();
    });

    it('MoCA-B 流畅性/视知觉/注意/计算各阈值精确分段（计算 4 选封顶 3 分）', () => {
      const base = new Map(buildPerfectMocabAnswers().map((a) => [a.itemCode, a]));
      base.set('payment_correct', ans('payment_correct', ['1', '2', '3', '4'])); // 4 种方式仍封顶 3 分
      base.set('fruit_count', ans('fruit_count', 8)); // 1 分
      base.set('visual_objects', ans('visual_objects', ['1', '2', '3', '4'])); // 1 分
      base.set('attention_white_errors', ans('attention_white_errors', 2)); // 0 分
      base.set('attention_black_errors', ans('attention_black_errors', 3)); // 1 分

      const res = evaluateScale(MOCAB_DEFINITION, [...base.values()]);
      expect(res.subscores['calculation_score']).toBe(3);
      expect(res.subscores['fluency_score']).toBe(1);
      expect(res.subscores['visual_score']).toBe(1);
      expect(res.subscores['attention_white_score']).toBe(0);
      expect(res.subscores['attention_black_score']).toBe(1);
      expect(res.totalScore).toBe('25');
    });
  });

  describe('CDR 六域 CDR-SB 与 Global 决策表（含 AMB-01 冲突检测及黄金用例 G04 / G08）', () => {
    const cdrFromDomains = (vals: [number, number, number, number, number, number]) =>
      evaluateScale(CDR_DEFINITION, [
        ans('memory_level', vals[0]),
        ans('orientation_level', vals[1]),
        ans('judgment_level', vals[2]),
        ans('community_level', vals[3]),
        ans('home_level', vals[4]),
        ans('care_level', vals[5]),
      ]);

    it('AMB-01 经典冲突 M=0, [0,0,0,1,1]：同时命中条款 3.1(0) 与 4.3(0.5)，保留 SB=2 并置 needsReview=true', () => {
      const res = cdrFromDomains([0, 0, 0, 0, 1, 1]);
      expect(res.completion.isComplete).toBe(true);
      expect(res.totalScore).toBe('2');
      expect(res.subscores['cdr_sb']).toBe('2');
      expect(res.subscores['global_cdr']).toBeNull();
      expect(res.needsReview).toBe(true);
      expect(res.cutoffFlag).toBe('needs_review_amb01');
      expect(res.ambiguityCandidates.map((c) => [c.ruleId, c.candidateScore])).toEqual([
        ['CDR-3.1', '0'],
        ['CDR-4.3', '0.5'],
      ]);
    });

    it('黄金 G08：M=1, [0,0,0,1,2] 同时命中 4.1(0) 与 4.4(0.5)，保留 SB=4 并挂起 Global', () => {
      const res = cdrFromDomains([1, 0, 0, 0, 1, 2]);
      expect(res.totalScore).toBe('4');
      expect(res.subscores['global_cdr']).toBeNull();
      expect(res.needsReview).toBe(true);
      expect(res.ambiguityCandidates.map((c) => [c.ruleId, c.candidateScore])).toEqual([
        ['CDR-4.1', '0'],
        ['CDR-4.4', '0.5'],
      ]);
    });

    it('黄金 G04：M=1, [0.5,0.5,0.5,1,0] 命中唯一条款 4.1 → Global=0.5，SB=3.5', () => {
      const res = cdrFromDomains([1, 0.5, 0.5, 0.5, 1, 0]);
      expect(res.totalScore).toBe('3.5');
      expect(res.subscores['global_cdr']).toBe('0.5');
      expect(res.needsReview).toBe(false);
    });

    it('覆盖无冲突条款 3.1 / 3.2 / 3.5 / 4.1+4.2 / 4.1+4.3 及 3.3 vs 4.1 冲突', () => {
      expect(cdrFromDomains([1, 1, 1, 1, 0.5, 2]).subscores['global_cdr']).toBe('1'); // 3.1
      expect(cdrFromDomains([1, 1, 0.5, 0.5, 2, 2]).subscores['global_cdr']).toBe('1'); // 3.2
      expect(cdrFromDomains([0, 0, 0, 0, 0, 0.5]).subscores['global_cdr']).toBe('0'); // 3.1 + 3.5 同指 0
      expect(cdrFromDomains([0.5, 1, 1, 1, 1, 0.5]).subscores['global_cdr']).toBe('1'); // 4.1 + 4.2 同指 1
      expect(cdrFromDomains([0, 0, 0, 0.5, 0.5, 0.5]).subscores['global_cdr']).toBe('0.5'); // 4.1 + 4.3 同指 0.5
      expect(cdrFromDomains([1, 2, 2, 2, 2, 0.5]).subscores['global_cdr']).toBe('2'); // 4.1 唯一多数

      // 3.3(1) vs 4.1(0.5) 冲突
      const conflict33 = evaluateCdrGlobalDecision({
        memory: 1,
        orientation: 0.5,
        judgment: 0.5,
        community: 0.5,
        home: 2,
        care: 2,
      });
      expect(conflict33.needsReview).toBe(true);
      expect(conflict33.globalCdr).toBeNull();
    });
  });

  describe('ADAS-Cog 精确分数（5/3 via Decimal + exactFraction）、Q7 仅计目标词、Q8 提醒阶梯', () => {
    it('Q1 漏答 1/2/2 词精确保留 5/3；Q7 仅计目标词漏认、干扰词误报单列不入分', () => {
      const answers = buildBaseAdasAnswers();
      // Q1 漏答：r1=1, r2=2, r3=2 -> 总计 5/3
      answers['q1_r1[w01].recalled'] = ans('q1_r1[w01].recalled', '0');
      answers['q1_r2[w01].recalled'] = ans('q1_r2[w01].recalled', '0');
      answers['q1_r2[w02].recalled'] = ans('q1_r2[w02].recalled', '0');
      answers['q1_r3[w01].recalled'] = ans('q1_r3[w01].recalled', '0');
      answers['q1_r3[w02].recalled'] = ans('q1_r3[w02].recalled', '0');

      // Q7 第 1 试：w01 寂静（目标词）错答 '0'，w02 肘（干扰词）误报 '1'
      answers['q7_r1[w01].seen'] = ans('q7_r1[w01].seen', '0'); // 目标错误 -> +1/3
      answers['q7_r1[w02].seen'] = ans('q7_r1[w02].seen', '1'); // 干扰误报 -> 不入 Q7 分

      // Q2 错 4 项 -> 1 分；Q3 错 1 步 -> 1 分；Q8 删除改由 reminders=4 自动换算为 3 分
      answers['q2_objects[n01].judgment'] = ans('q2_objects[n01].judgment', '0');
      answers['q2_objects[n02].judgment'] = ans('q2_objects[n02].judgment', '0');
      answers['q2_objects[n03].judgment'] = ans('q2_objects[n03].judgment', '0');
      answers['q2_objects[n04].judgment'] = ans('q2_objects[n04].judgment', '0');
      answers['q3_step1'] = ans('q3_step1', '0');
      delete answers['q8_score'];

      // 合并测试：Q1(5/3) + Q7(1/3) + Q2(1) + Q3(1) + Q8(3) = 6/3 + 5 = 7（精确整数，零浮点舍入丢分！）
      const resMerged = evaluateScale(ADAS_COG_DEFINITION, answers, undefined, {
        adasQ7Reminders: 4,
      });
      expect(resMerged.completion.isComplete).toBe(true);
      expect(resMerged.subscores['q1_exact_fraction']).toBe('5/3');
      expect(resMerged.subscores['q7_exact_fraction']).toBe('1/3');
      expect(resMerged.subscores['q7_distractor_errors']).toBe(1);
      expect(resMerged.subscores['q2_score']).toBe(1);
      expect(resMerged.subscores['q8_score']).toBe(3);
      expect(resMerged.totalScore).toBe('7');
      expect(resMerged.exactFraction).toBeNull();

      // 仅保留 Q1 = 5/3（还原 Q7 w01 正确，其余全 0）-> 总分精确为 5/3 与 1.6667
      const pure5Thirds = buildBaseAdasAnswers();
      pure5Thirds['q1_r1[w01].recalled'] = ans('q1_r1[w01].recalled', '0');
      pure5Thirds['q1_r2[w01].recalled'] = ans('q1_r2[w01].recalled', '0');
      pure5Thirds['q1_r2[w02].recalled'] = ans('q1_r2[w02].recalled', '0');
      pure5Thirds['q1_r3[w01].recalled'] = ans('q1_r3[w01].recalled', '0');
      pure5Thirds['q1_r3[w02].recalled'] = ans('q1_r3[w02].recalled', '0');

      const resFrac = evaluateScale(ADAS_COG_DEFINITION, pure5Thirds);
      expect(resFrac.exactFraction).toBe('5/3');
      expect(resFrac.totalScore).toBe('1.6667');
      expect(resFrac.subscores['q1_exact_fraction']).toBe('5/3');
    });

    it('Q8 提醒阶梯精确对应 0–5 分', () => {
      const table: [number, number][] = [
        [0, 0],
        [1, 1],
        [2, 2],
        [3, 3],
        [4, 3],
        [5, 4],
        [6, 4],
        [7, 5],
        [12, 5],
      ];
      for (const [reminders, expected] of table) {
        expect(scoreAdasQ8FromReminders(reminders)).toBe(expected);
      }
    });
  });
});
