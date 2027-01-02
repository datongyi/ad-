import { describe, expect, it } from 'vitest';
import type { AnswerInput } from '@ad/shared-types';
import {
  AVLT_DEFINITION,
  AVLT_RECOGNITION_TARGET_KEYS,
  BASELINE_PROFILE_DEFINITION,
  BNT_CARD_KEYS,
  BNT_DEFINITION,
  ECOG_DEFINITION,
  ESS_DEFINITION,
  EXAM_DIAGNOSIS_DEFINITION,
  FAQ_DEFINITION,
  GDS15_DEFINITION,
  HAMA14_DEFINITION,
  HAMD17_DEFINITION,
  HANDEDNESS_DEFINITION,
  LOGICAL_MEMORY_DEFINITION,
  MES_DEFINITION,
  NPI_DEFINITION,
  PRESENT_ILLNESS_DEFINITION,
  PSQI_DEFINITION,
  RBDSQ_DEFINITION,
  SCD_Q9_DEFINITION,
  SCENARIO_DEFINITION,
  STRUCTURED_INTERVIEW_DEFINITION,
  STT_DEFINITION,
  VFT_DEFINITION,
  evaluateScale,
} from '../index.js';

const ans = (itemCode: string, rawValue: unknown): AnswerInput => ({
  itemCode,
  answerStatus: 'answered',
  rawValue,
});

const missing = (itemCode: string, answerStatus: AnswerInput['answerStatus']): AnswerInput => ({
  itemCode,
  answerStatus,
  rawValue: null,
});

describe('全量 22 张其余临床量表计分、边界与歧义验证', () => {
  it('GDS-15：反向题（Q1/5/7/11/13 答否计 1 分）与正向题严格翻转', () => {
    // 全部选“是('1')”：10 道正向题得 10 分，5 道反向题得 0 分 -> 总分 10（中度）
    const allYes = Array.from({ length: 15 }, (_, i) => ans(`q${i + 1}`, '1'));
    const resYes = evaluateScale(GDS15_DEFINITION, allYes);
    expect(resYes.completion.isComplete).toBe(true);
    expect(resYes.totalScore).toBe('10');
    expect(resYes.cutoffFlag).toBe('moderate');
    expect(resYes.itemScores['q1']).toBe('0');
    expect(resYes.itemScores['q5']).toBe('0');
    expect(resYes.itemScores['q7']).toBe('0');
    expect(resYes.itemScores['q11']).toBe('0');
    expect(resYes.itemScores['q13']).toBe('0');
    expect(resYes.itemScores['q2']).toBe('1');

    // 全部选“否('0')”：仅 5 道反向题得 5 分 -> 总分 5（轻度）
    const allNo = Array.from({ length: 15 }, (_, i) => ans(`q${i + 1}`, '0'));
    const resNo = evaluateScale(GDS15_DEFINITION, allNo);
    expect(resNo.totalScore).toBe('5');
    expect(resNo.cutoffFlag).toBe('mild');

    // 健康满分 0：反向题选 '1'，正向题选 '0'
    const reverseSet = new Set([1, 5, 7, 11, 13]);
    const zeroDep = Array.from({ length: 15 }, (_, i) =>
      ans(`q${i + 1}`, reverseSet.has(i + 1) ? '1' : '0'),
    );
    expect(evaluateScale(GDS15_DEFINITION, zeroDep).totalScore).toBe('0');
    expect(evaluateScale(GDS15_DEFINITION, zeroDep).cutoffFlag).toBe('normal');

    // 最高 15 分：反向题选 '0'，正向题选 '1'
    const maxDep = Array.from({ length: 15 }, (_, i) =>
      ans(`q${i + 1}`, reverseSet.has(i + 1) ? '0' : '1'),
    );
    expect(evaluateScale(GDS15_DEFINITION, maxDep).totalScore).toBe('15');
    expect(evaluateScale(GDS15_DEFINITION, maxDep).cutoffFlag).toBe('severe');
  });

  it('ECog-12：10 态缺失剔除、零分母防除零、低于阈值返回 insufficient_items 及精确分数均值', () => {
    // 场景 1：全部 12 题为多种非 answered 缺失态（零有效项）-> 严禁除零，输出 null + insufficient_items
    const allMissing: AnswerInput[] = [
      missing('q1', 'not_applicable'),
      missing('q2', 'not_applicable'),
      missing('q3', 'refused'),
      missing('q4', 'unable'),
      missing('q5', 'interrupted'),
      missing('q6', 'no_informant'),
      missing('q7', 'informant_refused'),
      missing('q8', 'unknown'),
      missing('q9', 'not_asked'),
      missing('q10', 'skipped_by_rule'),
      missing('q11', 'not_applicable'),
      missing('q12', 'not_applicable'),
    ];
    const zeroRes = evaluateScale(ECOG_DEFINITION, allMissing);
    expect(zeroRes.totalScore).toBeNull();
    expect(zeroRes.exactFraction).toBeNull();
    expect(zeroRes.cutoffFlag).toBe('insufficient_items');
    expect(zeroRes.completion.isComplete).toBe(false);
    expect(zeroRes.subscores['valid_count']).toBe(0);
    expect(zeroRes.subscores['excluded_count']).toBe(12);

    // 场景 2：仅 4 项有效作答（低于默认阈值 6），其余 8 项 NA -> insufficient_items
    const belowMin: AnswerInput[] = [
      ans('q1', '2'),
      ans('q2', '3'),
      ans('q3', '2'),
      ans('q4', '3'),
      ...Array.from({ length: 8 }, (_, i) => missing(`q${i + 5}`, 'not_applicable')),
    ];
    const belowRes = evaluateScale(ECOG_DEFINITION, belowMin);
    expect(belowRes.totalScore).toBeNull();
    expect(belowRes.cutoffFlag).toBe('insufficient_items');
    expect(belowRes.completion.isComplete).toBe(false);

    // 场景 3：6 项有效作答和为 17（其余 6 项 NA）-> 精确分数 17/6 = 2.8333，绝不把 NA 当 0 算成 17/12！
    const validSix: AnswerInput[] = [
      ans('q1', '3'),
      ans('q2', '3'),
      ans('q3', '3'),
      ans('q4', '3'),
      ans('q5', '3'),
      ans('q6', '2'),
      ...Array.from({ length: 6 }, (_, i) => missing(`q${i + 7}`, 'not_applicable')),
    ];
    const validRes = evaluateScale(ECOG_DEFINITION, validSix);
    expect(validRes.completion.isComplete).toBe(true);
    expect(validRes.exactFraction).toBe('17/6');
    expect(validRes.totalScore).toBe('2.8333');
    expect(validRes.cutoffFlag).toBe('ad_reference');
    expect(validRes.subscores['valid_count']).toBe(6);
  });

  it('SCD-Q9：支持 0.5 步长精确小数与“从未”=0（附 B05 提示）', () => {
    const halfAnswers = [
      ans('q1', '2'),
      ans('q2', '2'),
      ans('q3', '2'),
      ans('q4', '2'), // 0.5
      ans('q5', '2'), // 0.5
      ans('q6', '2'),
      ans('q7', '2'), // 0.5
      ans('q8', '2'),
      ans('q9', '2'),
    ];
    expect(evaluateScale(SCD_Q9_DEFINITION, halfAnswers).totalScore).toBe('1.5');

    const withNever = halfAnswers.map((a) => (a.itemCode === 'q5' ? ans('q5', '3') : a));
    const neverRes = evaluateScale(SCD_Q9_DEFINITION, withNever);
    expect(neverRes.totalScore).toBe('1');
    expect(neverRes.warnings.some((w) => w.includes('B05'))).toBe(true);
  });

  it('AVLT-H：N1–N6 计数与 24 词再认（12 目标 + 12 干扰精确判分）及年龄截断', () => {
    const answers: AnswerInput[] = [
      ans('learning[n1].hits', ['01', '02', '03', '04', '05']), // 5
      ans('learning[n2].hits', ['01', '02', '03', '04', '05', '06', '07']), // 7
      ans('learning[n3].hits', ['01', '02', '03', '04', '05', '06', '07', '08', '09']), // 9 -> learning=21
      ans('delayed[n4].hits', ['01', '02', '03', '04', '05', '06']), // 6
      ans('delayed[n5].hits', ['01', '02', '03', '04', '05']), // 5
      ans('cues[n6_flowers].hits', ['08', '03']),
      ans('cues[n6_occupations].hits', ['11', '02', '09']),
      ans('cues[n6_clothes].hits', ['05', '12']), // n6=7
    ];
    for (let i = 1; i <= 12; i++) {
      const l = `recognition[l${String(i).padStart(2, '0')}].answer`;
      const r = `recognition[r${String(i).padStart(2, '0')}].answer`;
      answers.push(ans(l, AVLT_RECOGNITION_TARGET_KEYS.has(l) ? '1' : '0'));
      answers.push(ans(r, AVLT_RECOGNITION_TARGET_KEYS.has(r) ? '1' : '0'));
    }
    const res = evaluateScale(AVLT_DEFINITION, answers, { ageAtVisit: 65 });
    expect(res.completion.isComplete).toBe(true);
    expect(res.totalScore).toBe('21');
    expect(res.subscores['n6_correct']).toBe(7);
    expect(res.subscores['n7_left']).toBe(12);
    expect(res.subscores['n7_right']).toBe(12);
    expect(res.subscores['n7_total']).toBe(24);
    expect(res.cutoffFlag).toBe('normal'); // 65岁: N5=5>4, N7=24>19
  });

  it('BNT-30：30 张图卡分别统计自发正确、语义提示正确（AMB-06）与三选一辨认', () => {
    const answers: AnswerInput[] = [];
    BNT_CARD_KEYS.forEach((card, idx) => {
      if (idx < 25) {
        answers.push(ans(`cards[${card.itemId}].spontaneous`, card.acceptedNames[0]));
      } else if (idx < 27) {
        answers.push(ans(`cards[${card.itemId}].spontaneous`, '不知道'));
        answers.push(ans(`cards[${card.itemId}].semantic_reply`, card.acceptedNames[0]));
      } else {
        answers.push(ans(`cards[${card.itemId}].spontaneous`, '不认识'));
        answers.push(ans(`cards[${card.itemId}].recognition`, card.recognitionCorrectCode));
      }
    });
    const res = evaluateScale(BNT_DEFINITION, answers, { eduYears: 16 });
    expect(res.completion.isComplete).toBe(true);
    expect(res.subscores['spontaneous_correct']).toBe(25);
    expect(res.subscores['semantic_correct']).toBe(2);
    expect(res.subscores['recognition_correct']).toBe(3);
    expect(res.totalScore).toBe('27'); // 辨认不计入命名总分
    expect(res.cutoffFlag).toBe('normal');
    expect(res.warnings.some((w) => w.includes('AMB-06'))).toBe(true);
  });

  it('VFT / STT / 逻辑记忆 / MES 全部精确算分与截断', () => {
    // VFT
    const vftRes = evaluateScale(
      VFT_DEFINITION,
      [
        ans('animals[seconds_01_15].words', ['猫', '狗', '猪', '牛', '羊']),
        ans('animals[seconds_16_30].words', ['老虎', '狮子', '大象', '猴子']),
        ans('animals[seconds_31_45].words', ['熊猫', '长颈鹿', '斑马']),
        ans('animals[seconds_46_60].words', ['兔子', '松鼠', '猫']),
        ans('correct_count', 14),
      ],
      { eduYears: 12 },
    );
    expect(vftRes.totalScore).toBe('14');
    expect(vftRes.subscores['raw_word_count']).toBe(15);
    expect(vftRes.subscores['unique_word_count']).toBe(14);
    expect(vftRes.cutoffFlag).toBe('normal'); // 高中截断 13, 14>13

    // STT（练习不计分，仅正式耗时计分与判定）
    const sttRes = evaluateScale(
      STT_DEFINITION,
      [ans('a_test_elapsed', 65), ans('b_test_elapsed', 195)],
      { ageAtVisit: 62, eduYears: 12 },
    );
    expect(sttRes.completion.isComplete).toBe(true);
    expect(sttRes.totalScore).toBe('195');
    expect(sttRes.subscores['stt_b_minus_a']).toBe(130);
    expect(sttRes.subscores['stt_b_div_a']).toBe('3');
    expect(sttRes.cutoffFlag).toBe('normal'); // 60-69岁 A<80, B<200

    // 逻辑记忆（故事与主题单元绝不混加，AMB-07 tv_end 提醒）
    const lmRes = evaluateScale(
      LOGICAL_MEMORY_DEFINITION,
      [
        ans('immediate_story', ['six', 'monday', 'evening', 'wang', 'jianguo', 'tv_end']),
        ans('immediate_theme', ['man', 'forecast', 'tv_end']),
        ans('delayed_story', ['six', 'monday', 'wang', 'jianguo', 'shenzhen']),
        ans('delayed_theme', ['man', 'forecast']),
      ],
      { eduYears: 12 },
    );
    expect(lmRes.totalScore).toBe('5'); // 仅延迟故事单元数，不混入主题 2
    expect(lmRes.subscores['delayed_theme_score']).toBe(2);
    expect(lmRes.cutoffFlag).toBe('normal'); // 8-15年截断 4, 5>4
    expect(lmRes.warnings.some((w) => w.includes('AMB-07'))).toBe(true);

    // MES（满分 100 = 记忆 50 + 执行 50）
    const pts8 = ['1', '2', '3', '4', '5', '6', '7', '8'];
    const mesRes = evaluateScale(MES_DEFINITION, [
      ans('learning[n1].points', pts8), // 8
      ans('learning[n2].points', pts8), // 8
      ans('learning[n3].points', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']), // 10
      ans('kitchen_score', 9), // 9
      ans('conflict_errors', ['03', '09']), // 10-2=8
      ans('short_points', pts8), // 8
      ans('touch_right_score', 2),
      ans('touch_left_score', 2),
      ans('scissors_right_score', 2),
      ans('scissors_left_score', 2),
      ans('tube_right_score', 2),
      ans('tube_left_score', 1),
      ans('cross_right_score', 2),
      ans('cross_left_score', 2),
      ans('fist_right_score', 2),
      ans('fist_left_score', 1), // gestures = 18
      ans('stop_errors', ['05']), // 10-1=9
      ans('long_points', pts8), // 8
    ]);
    expect(mesRes.completion.isComplete).toBe(true);
    expect(mesRes.subscores['mes_memory']).toBe(42);
    expect(mesRes.subscores['mes_executive']).toBe(44);
    expect(mesRes.totalScore).toBe('86');
    expect(mesRes.cutoffFlag).toBe('normal');
  });

  it('HAMD-17（双盲标记）/ HAMA-14（AMB-08 恰 7 分冲突）/ NPI（条件跳题）/ FAQ（AMB-09）', () => {
    expect(HAMD17_DEFINITION.supportsDualBlind).toBe(true);
    const hamdAns = Array.from({ length: 17 }, (_, i) =>
      ans(`score_${String(i + 1).padStart(2, '0')}`, 1),
    );
    const hamdRes = evaluateScale(HAMD17_DEFINITION, hamdAns);
    expect(hamdRes.totalScore).toBe('17');
    expect(hamdRes.cutoffFlag).toBe('mild');

    // HAMA-14 恰 7 分触发 AMB-08
    const hamaAns = Array.from({ length: 14 }, (_, i) =>
      ans(`score_${String(i + 1).padStart(2, '0')}`, i < 7 ? 1 : 0),
    );
    const hamaRes = evaluateScale(HAMA14_DEFINITION, hamaAns);
    expect(hamaRes.totalScore).toBe('7');
    expect(hamaRes.needsReview).toBe(true);
    expect(hamaRes.ambiguityCandidates).toHaveLength(2);

    // NPI：仅 q1 有症状（freq=3 * sev=2 = 6, distress=4），其余 11 项无症状自动跳过子项
    const npiAns: AnswerInput[] = [
      ans('symptoms[q1].present', '1'),
      ans('symptoms[q1].frequency', 3),
      ans('symptoms[q1].severity', 2),
      ans('symptoms[q1].distress', 4),
      ...Array.from({ length: 11 }, (_, i) => ans(`symptoms[q${i + 2}].present`, '0')),
    ];
    const npiRes = evaluateScale(NPI_DEFINITION, npiAns);
    expect(npiRes.completion.isComplete).toBe(true);
    expect(npiRes.totalScore).toBe('6');
    expect(npiRes.subscores['distress_total']).toBe(4);
    expect(npiRes.completion.skippedCount).toBe(34); // 11*3 + informant_relation_other

    // FAQ：8 项有效 + 2 项 NA -> 总分与 AMB-09 提示；全 NA -> insufficient_items
    const faqAns = [
      ...Array.from({ length: 8 }, (_, i) => ans(`q${i + 1}`, '1')),
      missing('q9', 'not_applicable'),
      missing('q10', 'not_applicable'),
    ];
    const faqRes = evaluateScale(FAQ_DEFINITION, faqAns);
    expect(faqRes.completion.isComplete).toBe(true);
    expect(faqRes.totalScore).toBe('8');
    expect(faqRes.cutoffFlag).toBe('borderline');
    expect(faqRes.warnings.some((w) => w.includes('AMB-09'))).toBe(true);

    const faqAllNa = Array.from({ length: 10 }, (_, i) => missing(`q${i + 1}`, 'not_applicable'));
    expect(evaluateScale(FAQ_DEFINITION, faqAllNa).cutoffFlag).toBe('insufficient_items');
  });

  it('PSQI 七成分精确算分与 AMB-04 边界阻断（60 分钟、6 小时、85% 效率、零卧床防除零）', () => {
    const basePsqi = (): Record<string, AnswerInput> => ({
      q1: ans('q1', '22:30:00'),
      q2: ans('q2', 20), // band 1
      q3: ans('q3', '06:30:00'), // 8h = 28800s in bed
      q4: ans('q4', 25200), // 7h (>6 && <=7 -> C=1; eff=87.5% > 85 -> D=0)
      q5a: ans('q5a', '2'), // 1 -> B: 1+1=2 -> 1
      q5b: ans('q5b', '2'), // 1
      q5c: ans('q5c', '2'), // 1
      q5d: ans('q5d', '1'),
      q5e: ans('q5e', '1'),
      q5f: ans('q5f', '1'),
      q5g: ans('q5g', '1'),
      q5h: ans('q5h', '1'),
      q5i: ans('q5i', '1'),
      q5j: ans('q5j', '1'), // E sum=2 -> 1
      q6: ans('q6', '2'), // A=1
      q7: ans('q7', '1'), // F=0
      q8: ans('q8', '2'), // 1
      q9: ans('q9', '2'), // 1 -> G: 2 -> 1
      q10: ans('q10', '1'), // 无同伴 -> partner_a..e 自动跳过
    });

    const normalRes = evaluateScale(PSQI_DEFINITION, basePsqi());
    expect(normalRes.completion.isComplete).toBe(true);
    expect(normalRes.needsReview).toBe(false);
    expect(normalRes.totalScore).toBe('5'); // A1+B1+C1+D0+E1+F0+G1 = 5
    expect(normalRes.cutoffFlag).toBe('very_good');

    // AMB-04：入睡恰 60 分钟阻断成分 B 与总分
    const q2At60 = basePsqi();
    q2At60['q2'] = ans('q2', 60);
    const r60 = evaluateScale(PSQI_DEFINITION, q2At60);
    expect(r60.needsReview).toBe(true);
    expect(r60.totalScore).toBeNull();
    expect(r60.subscores['sleep_latency_score']).toBeNull();

    // AMB-04：实睡恰 6 小时（21600 秒）阻断成分 C 与总分
    const q4At6h = basePsqi();
    q4At6h['q4'] = ans('q4', 21600);
    const r6h = evaluateScale(PSQI_DEFINITION, q4At6h);
    expect(r6h.needsReview).toBe(true);
    expect(r6h.totalScore).toBeNull();

    // AMB-04：效率恰 85%（卧床 10h=36000s, 实睡 8.5h=30600s）阻断成分 D
    const eff85 = basePsqi();
    eff85['q1'] = ans('q1', '21:00:00');
    eff85['q3'] = ans('q3', '07:00:00');
    eff85['q4'] = ans('q4', 30600);
    const r85 = evaluateScale(PSQI_DEFINITION, eff85);
    expect(r85.needsReview).toBe(true);
    expect(r85.totalScore).toBeNull();
    expect(r85.subscores['sleep_efficiency_pct']).toBe('85');
  });

  it('RBDSQ（q6 门控与 AMB-10）/ ESS / 爱丁堡利手 / 建档病史 / 现病史 / 检查诊断 / 情景选择 / 结构访谈', () => {
    // RBDSQ：q6='0' 时跳过 6.1-6.4
    const rbdsqNo6: AnswerInput[] = [
      ans('q1', '1'),
      ans('q2', '1'),
      ans('q3', '1'),
      ans('q4', '1'),
      ans('q5', '1'),
      ans('q6', '0'),
      ans('q7', '0'),
      ans('q8', '0'),
      ans('q9', '0'),
      ans('q10', '0'),
    ];
    const rbdRes = evaluateScale(RBDSQ_DEFINITION, rbdsqNo6);
    expect(rbdRes.completion.isComplete).toBe(true);
    expect(rbdRes.totalScore).toBe('5');
    expect(rbdRes.cutoffFlag).toBe('rbd_positive_general');
    expect(rbdRes.completion.skippedItems).toEqual(['q6_1', 'q6_2', 'q6_3', 'q6_4']);

    // RBDSQ AMB-10：q6='1' 但 6.1-6.4 全 '0'
    const rbdsqConflict = [
      ...rbdsqNo6.filter((x) => x.itemCode !== 'q6'),
      ans('q6', '1'),
      ans('q6_1', '0'),
      ans('q6_2', '0'),
      ans('q6_3', '0'),
      ans('q6_4', '0'),
    ];
    expect(evaluateScale(RBDSQ_DEFINITION, rbdsqConflict).needsReview).toBe(true);

    // ESS：8 项各 2 分 -> 16（严格 >11 为 moderate，17 才为 severe）
    const ess16 = Array.from({ length: 8 }, (_, i) => ans(`situations[q${i + 1}].response`, '2'));
    expect(evaluateScale(ESS_DEFINITION, ess16).totalScore).toBe('16');
    expect(evaluateScale(ESS_DEFINITION, ess16).cutoffFlag).toBe('moderate_sleepiness');

    // 爱丁堡利手：10 项全右手 -> +100 right_handed；缺 1 项不外推
    const handMoves = [
      'write',
      'draw',
      'throw',
      'scissors',
      'brush',
      'knife',
      'spoon',
      'comb',
      'match',
      'lid',
    ];
    const allRight = handMoves.map((m) => ans(`movements[${m}].hand`, '0/2'));
    const handRes = evaluateScale(HANDEDNESS_DEFINITION, allRight);
    expect(handRes.totalScore).toBe('100');
    expect(handRes.cutoffFlag).toBe('right_handed');
    expect(evaluateScale(HANDEDNESS_DEFINITION, allRight.slice(0, 9)).totalScore).toBeNull();

    // 现病史
    const piRes = evaluateScale(PRESENT_ILLNESS_DEFINITION, [
      ans('chief_complaint', '近一年记性下降'),
      ans('cognitive_manifestations', '忘记刚放好的钥匙'),
      ans('bpsd', '无明显幻觉妄想'),
    ]);
    expect(piRes.completion.isComplete).toBe(true);
    expect(piRes.totalScore).toBeNull();

    // 情景选择（保留缺号 2，AMB-11）
    const scenRes = evaluateScale(SCENARIO_DEFINITION, [
      ans('cognitive_1.severity', '1'),
      ans('cognitive_3.severity', '3'),
      ans('cognitive_4.severity', '5'),
      ans('emotional_1.severity', '2'),
      ans('emotional_2.severity', '4'),
      ans('emotional_3.severity', '3'),
    ]);
    expect(scenRes.completion.isComplete).toBe(true);
    expect(scenRes.totalScore).toBeNull();
    expect(scenRes.subscores['cognitive_mean']).toBe('3');

    // 检查诊断（G1-G6 未查允许完卷，I1=2 跳过 MRI 子项）
    const examRes = evaluateScale(EXAM_DIAGNOSIS_DEFINITION, [
      missing('g1', 'not_asked'),
      ans('g2', '2'),
      ans('g3', '2'),
      ans('g4', '2'),
      ans('g5', '2'),
      ans('g6', '2'),
      ans('i1', '2'),
      ans('i2', '2'),
      ans('i3', '2'),
      ans('i4', '2'),
      ans('i5', '2'),
      ans('i6', '2'),
      ans('plasma', '2'),
      ans('j', '1'),
    ]);
    expect(examRes.completion.isComplete).toBe(true);
    expect(examRes.subscores['diagnosis_code']).toBe('1');
    expect(examRes.completion.skippedItems).toContain('i1_1');

    // 基线资料（B1-B11=2, B12=1(无), C1/C2=2, C3_2..5=2 -> 自动跳过全部病史/烟酒子项并算 BMI）
    const baseProfAns: AnswerInput[] = [
      ans('a1', '1'),
      ans('a2', 70),
      ans('a4', 170),
      ans('a5', 68),
      ans('a6', 12),
      ans('a7', '1'),
      ans('a7_1', '1'),
      ans('a8', '1'),
      ans('a9_1', '1'), // 独居 -> 跳过 a9_2
      ans('a9_3', '2'),
      ans('a9_4', '3'),
      ans('a9_5', '3'),
      ans('a10', '2'),
      ...Array.from({ length: 11 }, (_, i) => ans(`b${i + 1}`, '2')),
      ans('b12', '1'), // 1=无 -> 跳过 b12_details
      ans('c1', '2'),
      ans('c2', '2'),
      ans('c3_1', '3'),
      ans('c3_2', '2'),
      ans('c3_3', '2'),
      ans('c3_4', '2'),
      ans('c3_5', '2'),
    ];
    const bpRes = evaluateScale(BASELINE_PROFILE_DEFINITION, baseProfAns);
    expect(bpRes.completion.isComplete).toBe(true);
    expect(bpRes.subscores['bmi']).toBe('23.53');

    // SCD 结构性访谈（无知情者时跳过全部知情者问题）
    const siAns: AnswerInput[] = [
      ans('initial_memory', '1'),
      ans('initial_language', '0'),
      ans('initial_planning', '0'),
      ans('initial_attention', '0'),
      ans('initial_other', '0'),
      ans('patient_memory.decline', '0'),
      ans('patient_language.decline', '0'),
      ans('patient_planning.decline', '0'),
      ans('patient_attention.decline', '0'),
      ans('patient_other.decline', '0'),
      ans('informant_status', 'no_informant'),
      ans('additional_cause', '0'),
      ans('additional_fluctuation', '0'),
      ans('additional_onset', 'chronic'),
      ans('additional_progress', 'slow'),
    ];
    const siRes = evaluateScale(STRUCTURED_INTERVIEW_DEFINITION, siAns);
    expect(siRes.completion.isComplete).toBe(true);
    expect(siRes.subscores['informant_status']).toBe('no_informant');
    expect(siRes.completion.skippedItems).toContain('informant_memory.decline');
  });
});
