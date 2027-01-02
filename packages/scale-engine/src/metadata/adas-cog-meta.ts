import { ADAS_COG_DEFINITION } from '../definitions/adas_cog.js';
import type {
  AdasCogClinicalMeta,
  AdasRecognitionTrialMeta,
  AdasRecognitionWordMeta,
  AdasWordRecallTrialMeta,
} from './types.js';

const Q1_WORD_ORDERS: readonly (readonly string[])[] = [
  ['家庭', '硬币', '铁路', '儿童', '军队', '旗子', '皮肤', '图书馆', '麦子', '海洋'],
  ['皮肤', '儿童', '家庭', '军队', '硬币', '铁路', '麦子', '旗子', '图书馆', '海洋'],
  ['铁路', '儿童', '硬币', '旗子', '皮肤', '图书馆', '海洋', '麦子', '家庭', '军队'],
];

const Q1_TRIALS: readonly AdasWordRecallTrialMeta[] = Q1_WORD_ORDERS.map((words, idx) => {
  const trialNumber = (idx + 1) as 1 | 2 | 3;
  return {
    trialNumber,
    label: `第 ${trialNumber} 试（10 词）`,
    derivedMissedCode: `q1_r${trialNumber}_missed`,
    words: words.map((word, wIdx) => ({
      index: wIdx + 1,
      word,
      fieldCode: `q1_r${trialNumber}[w${String(wIdx + 1).padStart(2, '0')}].recalled`,
    })),
  };
});

const Q7_PRE_LEARNING_TARGETS: readonly string[] = [
  '寂静',
  '女儿',
  '前额',
  '老虎',
  '黎明',
  '乞丐',
  '回声',
  '村庄',
  '角落',
  '勇气',
  '容器',
  '物体',
];

const Q7_TARGET_SET = new Set<string>(Q7_PRE_LEARNING_TARGETS);

const Q7_WORD_ORDERS: readonly (readonly string[])[] = [
  [
    '寂静',
    '肘',
    '女儿',
    '粉末',
    '运河',
    '前额',
    '老虎',
    '黎明',
    '龙',
    '卧室',
    '姐姐',
    '乞丐',
    '回声',
    '侄子',
    '义务',
    '村庄',
    '角落',
    '橄榄树',
    '音乐',
    '勇气',
    '容器',
    '丝带',
    '物体',
    '项链',
  ],
  [
    '气泡',
    '角落',
    '珠宝',
    '淋浴器',
    '村庄',
    '前额',
    '寂静',
    '老虎',
    '会议',
    '容器',
    '汽车',
    '洋葱',
    '乞丐',
    '警报',
    '回声',
    '勇气',
    '女儿',
    '物体',
    '器官',
    '饮料',
    '水盆',
    '夹克',
    '黎明',
    '市长',
  ],
  [
    '猴子',
    '寂静',
    '岛屿',
    '季节',
    '黎明',
    '针',
    '回声',
    '牛',
    '角落',
    '王国',
    '老虎',
    '物体',
    '乞丐',
    '喷泉',
    '村庄',
    '人民',
    '猎人',
    '前额',
    '投手',
    '容器',
    '女儿',
    '勇气',
    '贝壳',
    '百合',
  ],
];

const adasItemLookup = new Map(ADAS_COG_DEFINITION.items.map((it) => [it.code, it]));

const Q7_TRIALS: readonly AdasRecognitionTrialMeta[] = Q7_WORD_ORDERS.map((words, idx) => {
  const trialNumber = (idx + 1) as 1 | 2 | 3;
  const wordMetas: readonly AdasRecognitionWordMeta[] = words.map((word, wIdx) => {
    const fieldCode = `q7_r${trialNumber}[w${String(wIdx + 1).padStart(2, '0')}].seen`;
    const defItem = adasItemLookup.get(fieldCode);
    const isTarget = Q7_TARGET_SET.has(word);
    const correctOptionCode = (defItem?.options?.[0]?.value === '1' ? '1' : '0') as '1' | '0';
    const errorOptionCode = (correctOptionCode === '1' ? '0' : '1') as '1' | '0';
    return {
      index: wIdx + 1,
      word,
      fieldCode,
      isTarget,
      visualStyle: isTarget ? 'shaded_target' : 'plain_distractor',
      correctOptionCode,
      errorOptionCode,
    };
  });
  return {
    trialNumber,
    label: `第 ${trialNumber} 试（12 底纹目标词 + 12 干扰词）`,
    derivedTargetErrorsCode: `q7_r${trialNumber}_target_errors`,
    words: wordMetas,
  };
});

export const ADAS_COG_CLINICAL_META: AdasCogClinicalMeta = {
  scaleCode: 'adas_cog',
  title: '阿尔茨海默病评价量表—认知分表（ADAS-Cog 第 1 套）',
  q1WordRecall: {
    instruction:
      '以每秒 1 词速度依次出示 10 个常用词（文盲由研究者朗读），每轮读完请患者自由回忆；共做 3 轮，记录每词是否回忆。',
    exactFractionNote:
      'Q1 得分 = 三轮未回忆词数之和 / 3（0–10 分，高分表示损害越重）。遇非整除（如 1+2+2 = 5/3）时由 Decimal 与 exactFraction 双轨精确保存，绝不中途截断舍入（AMB-03）。',
    trials: Q1_TRIALS,
  },
  q4Constructional: {
    fieldCode: 'q4_score',
    instruction:
      '向患者独立屏依次出示 4 幅标准几何图形请其临摹（正式画布不提供撤销/清空，手抖或不便触屏可一键切换纸笔拍照留档）。',
    figures: [
      {
        figureNumber: 1,
        stimulusAssetId: 'adas-circle',
        scaleCode: 'adas_cog',
        label: '图 1 · 圆形',
        kind: 'drawing_reference',
        itemCode: 'q4_score',
        patientVisible: true,
        allowCanvasUndo: false,
        sourcePageRef: 'F6 p2–3 · Q4(1)',
        criteria: '必须是闭合曲线且具有明显的圆形概念。',
      },
      {
        figureNumber: 2,
        stimulusAssetId: 'adas-rectangles',
        scaleCode: 'adas_cog',
        label: '图 2 · 交叉十字矩形框',
        kind: 'drawing_reference',
        itemCode: 'q4_score',
        patientVisible: true,
        allowCanvasUndo: false,
        sourcePageRef: 'F6 p2–3 · Q4(2)',
        criteria: '两个矩形均需完整闭合，且必须形成明显的十字交叉重叠区域。',
      },
      {
        figureNumber: 3,
        stimulusAssetId: 'adas-diamond',
        scaleCode: 'adas_cog',
        label: '图 3 · 菱形',
        kind: 'drawing_reference',
        itemCode: 'q4_score',
        patientVisible: true,
        allowCanvasUndo: false,
        sourcePageRef: 'F6 p2–3 · Q4(3)',
        criteria: '四条边闭合且呈现对称四角菱形轮廓。',
      },
      {
        figureNumber: 4,
        stimulusAssetId: 'adas-cube',
        scaleCode: 'adas_cog',
        label: '图 4 · 立方体',
        kind: 'drawing_reference',
        itemCode: 'q4_score',
        patientVisible: true,
        allowCanvasUndo: false,
        sourcePageRef: 'F6 p2–3 · Q4(4)',
        criteria: '必须呈现出三维立方体的立体感及合理透视连线。',
      },
    ],
    scoreAnchors: [
      { score: 0, label: '0 分 · 四幅图全部正确' },
      { score: 1, label: '1 分 · 错 1 幅' },
      { score: 2, label: '2 分 · 错 2 幅' },
      { score: 3, label: '3 分 · 错 3 幅' },
      { score: 4, label: '4 分 · 四幅图均错误' },
      { score: 5, label: '5 分 · 未作图、描原图、仅部分图形或文字替代' },
    ],
  },
  q7WordRecognition: {
    instruction:
      '先请患者朗读并记住 12 个目标词，随后进行 3 轮 24 词辨认（每轮混入 12 个底纹目标词与 12 个新干扰词），逐词判断受试者是否回答正确。',
    scoringNote:
      '按原件 F6 p4 规则：Q7 仅计算三轮中“底纹目标词”答错数的精确均值（0–12 分，保留精确分数如 1/3）；干扰词误报单独记录在 q7_distractor_errors 中，不计入 Q7 分数。',
    preLearningTargetWords: Q7_PRE_LEARNING_TARGETS,
    trials: Q7_TRIALS,
  },
  q8ReminderLinkage: {
    fieldCode: 'q8_score',
    linkedFromSection: 'q7_word_recognition',
    instruction:
      '在执行 Q7 三轮辨认过程中，每当患者忘记任务要求需要研究者再次提醒指令时，点击“+1 提醒指令”累计次数，系统自动通过 scoreAdasQ8FromReminders() 实时换算 Q8 建议分（0–5 分）并交研究者确认。',
    bands: [
      { score: 0, minReminders: 0, maxReminders: 0, label: '0 分 · 无需提醒（0 次）' },
      { score: 1, minReminders: 1, maxReminders: 1, label: '1 分 · 很轻（忘记 1 次）' },
      { score: 2, minReminders: 2, maxReminders: 2, label: '2 分 · 轻度（提醒 2 次）' },
      { score: 3, minReminders: 3, maxReminders: 4, label: '3 分 · 中度（提醒 3–4 次）' },
      { score: 4, minReminders: 5, maxReminders: 6, label: '4 分 · 中重度（提醒 5–6 次）' },
      { score: 5, minReminders: 7, maxReminders: null, label: '5 分 · 重度（提醒 ≥7 次）' },
    ],
  },
};
