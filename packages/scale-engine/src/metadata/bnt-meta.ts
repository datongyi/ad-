import { BNT_CARD_KEYS } from '../constants.js';
import { BNT_DEFINITION } from '../definitions/bnt.js';
import type { BntCardMeta, BntClinicalMeta, BntRecognitionOptionMeta } from './types.js';

/**
 * 原件 F1 p16–17 逐图语义提示语与汉语标准音位提示（首字声母/读音提示）
 */
const BNT_CUE_TABLE: readonly {
  readonly itemId: string;
  readonly name: string;
  readonly semanticCue: string;
  readonly phonemicCue: string;
  readonly sourcePageRef: string;
}[] = [
  {
    itemId: 'item_01',
    name: '树',
    semanticCue: '植物',
    phonemicCue: '首音 sh-（提示：shù）',
    sourcePageRef: 'F1 p16 · F2 p1 · 原题 2',
  },
  {
    itemId: 'item_02',
    name: '笔',
    semanticCue: '用来书写',
    phonemicCue: '首音 b-（提示：bǐ）',
    sourcePageRef: 'F1 p16 · F2 p2 · 原题 3',
  },
  {
    itemId: 'item_03',
    name: '剪刀',
    semanticCue: '工具',
    phonemicCue: '首字 jiǎn（剪…）',
    sourcePageRef: 'F1 p16 · F2 p3 · 原题 6',
  },
  {
    itemId: 'item_04',
    name: '花',
    semanticCue: '植物',
    phonemicCue: '首音 h-（提示：huā）',
    sourcePageRef: 'F1 p16 · F2 p4 · 原题 8',
  },
  {
    itemId: 'item_05',
    name: '锯子',
    semanticCue: '木工器材',
    phonemicCue: '首字 jù（锯…）',
    sourcePageRef: 'F1 p16 · F2 p5 · 原题 9',
  },
  {
    itemId: 'item_06',
    name: '扫把',
    semanticCue: '用来清洁',
    phonemicCue: '首字 sào（扫…）',
    sourcePageRef: 'F1 p16 · F2 p6 · 原题 12',
  },
  {
    itemId: 'item_07',
    name: '冬菇',
    semanticCue: '食物',
    phonemicCue: '首字 dōng（冬… / 蘑…）',
    sourcePageRef: 'F1 p16 · F2 p7 · 原题 14',
  },
  {
    itemId: 'item_08',
    name: '衣架',
    semanticCue: '衣柜内有',
    phonemicCue: '首字 yī（衣…）',
    sourcePageRef: 'F1 p16 · F2 p8 · 原题 15',
  },
  {
    itemId: 'item_09',
    name: '轮椅',
    semanticCue: '病人用',
    phonemicCue: '首字 lún（轮…）',
    sourcePageRef: 'F1 p16 · F2 p9 · 原题 16',
  },
  {
    itemId: 'item_10',
    name: '骆驼',
    semanticCue: '动物',
    phonemicCue: '首字 luò（骆…）',
    sourcePageRef: 'F1 p16 · F2 p10 · 原题 17',
  },
  {
    itemId: 'item_11',
    name: '羽毛球拍',
    semanticCue: '运动用品',
    phonemicCue: '首字 yǔ（羽…）',
    sourcePageRef: 'F1 p16 · F2 p11 · 原题 21',
  },
  {
    itemId: 'item_12',
    name: '蜗牛',
    semanticCue: '动物',
    phonemicCue: '首字 wō（蜗…）',
    sourcePageRef: 'F1 p16 · F2 p12 · 原题 22',
  },
  {
    itemId: 'item_13',
    name: '海马',
    semanticCue: '海洋生物',
    phonemicCue: '首字 hǎi（海…）',
    sourcePageRef: 'F1 p16 · F2 p13 · 原题 24',
  },
  {
    itemId: 'item_14',
    name: '飞标',
    semanticCue: '用来投掷',
    phonemicCue: '首字 fēi（飞…）',
    sourcePageRef: 'F1 p16 · F2 p14 · 原题 25',
  },
  {
    itemId: 'item_15',
    name: '口琴',
    semanticCue: '乐器',
    phonemicCue: '首字 kǒu（口…）',
    sourcePageRef: 'F1 p16 · F2 p15 · 原题 30',
  },
  {
    itemId: 'item_16',
    name: '犀牛',
    semanticCue: '动物',
    phonemicCue: '首字 xī（犀…）',
    sourcePageRef: 'F1 p16 · F2 p16 · 原题 31',
  },
  {
    itemId: 'item_17',
    name: '冰屋',
    semanticCue: '用来居住',
    phonemicCue: '首字 bīng（冰…）',
    sourcePageRef: 'F1 p17 · F2 p17 · 原题 33',
  },
  {
    itemId: 'item_18',
    name: '仙人掌',
    semanticCue: '植物',
    phonemicCue: '首字 xiān（仙…）',
    sourcePageRef: 'F1 p17 · F2 p18 · 原题 36',
  },
  {
    itemId: 'item_19',
    name: '扶手电梯',
    semanticCue: '上下用',
    phonemicCue: '首字 fú（扶…）',
    sourcePageRef: 'F1 p17 · F2 p19 · 原题 37',
  },
  {
    itemId: 'item_20',
    name: '竖琴',
    semanticCue: '乐器',
    phonemicCue: '首字 shù（竖…）',
    sourcePageRef: 'F1 p17 · F2 p20 · 原题 38',
  },
  {
    itemId: 'item_21',
    name: '听诊器',
    semanticCue: '医生用',
    phonemicCue: '首字 tīng（听…）',
    sourcePageRef: 'F1 p17 · F2 p21 · 原题 42',
  },
  {
    itemId: 'item_22',
    name: '金字塔',
    semanticCue: '在埃及找到',
    phonemicCue: '首字 jīn（金…）',
    sourcePageRef: 'F1 p17 · F2 p22 · 原题 43',
  },
  {
    itemId: 'item_23',
    name: '漏斗',
    semanticCue: '倒水',
    phonemicCue: '首字 lòu（漏…）',
    sourcePageRef: 'F1 p17 · F2 p23 · 原题 46',
  },
  {
    itemId: 'item_24',
    name: '手风琴',
    semanticCue: '乐器',
    phonemicCue: '首字 shǒu（手…）',
    sourcePageRef: 'F1 p17 · F2 p24 · 原题 47',
  },
  {
    itemId: 'item_25',
    name: '圆规',
    semanticCue: '绘画',
    phonemicCue: '首字 yuán（圆…）',
    sourcePageRef: 'F1 p17 · F2 p25 · 原题 50',
  },
  {
    itemId: 'item_26',
    name: '三脚架',
    semanticCue: '摄影用',
    phonemicCue: '首字 sān（三…）',
    sourcePageRef: 'F1 p17 · F2 p26 · 原题 52',
  },
  {
    itemId: 'item_27',
    name: '钳',
    semanticCue: '用具',
    phonemicCue: '首音 q-（提示：qián）',
    sourcePageRef: 'F1 p17 · F2 p27 · 原题 54',
  },
  {
    itemId: 'item_28',
    name: '花棚',
    semanticCue: '公园有',
    phonemicCue: '首字 huā / péng（花… / 棚…）',
    sourcePageRef: 'F1 p17 · F2 p28 · 原题 57',
  },
  {
    itemId: 'item_29',
    name: '量角器',
    semanticCue: '文具',
    phonemicCue: '首字 liáng（量…）',
    sourcePageRef: 'F1 p17 · F2 p29 · 原题 59',
  },
  {
    itemId: 'item_30',
    name: '算盘',
    semanticCue: '计数用',
    phonemicCue: '首字 suàn（算…）',
    sourcePageRef: 'F1 p17 · F2 p30 · 原题 60',
  },
];

const bntItemLookup = new Map(BNT_DEFINITION.items.map((it) => [it.code, it]));

const BNT_CARDS: readonly BntCardMeta[] = BNT_CARD_KEYS.map((cardKey, idx) => {
  const cue = BNT_CUE_TABLE[idx]!;
  const recCode = `cards[${cardKey.itemId}].recognition`;
  const recDef = bntItemLookup.get(recCode);
  const recognitionOptions: readonly BntRecognitionOptionMeta[] = (recDef?.options ?? []).map(
    (opt) => ({
      code: String(opt.value),
      label: opt.label,
      isCorrect: String(opt.value) === cardKey.recognitionCorrectCode,
    }),
  );

  return {
    index: idx + 1,
    itemId: cardKey.itemId,
    sourceNo: cardKey.sourceNo,
    stimulusAssetId: `bnt-${String(idx + 1).padStart(2, '0')}`,
    name: cue.name,
    acceptedNames: cardKey.acceptedNames,
    semanticCue: cue.semanticCue,
    phonemicCue: cue.phonemicCue,
    recognitionOptions,
    timeLimitSeconds: 20,
    fieldCodes: {
      spontaneous: `cards[${cardKey.itemId}].spontaneous`,
      semanticReply: `cards[${cardKey.itemId}].semantic_reply`,
      recognition: recCode,
    },
    sourcePageRef: cue.sourcePageRef,
  };
});

export const BNT_CLINICAL_META: BntClinicalMeta = {
  scaleCode: 'bnt',
  title: '波士顿命名测试（BNT-30）',
  perCardTimeLimitSeconds: 20,
  cueProgressionOrder: ['spontaneous', 'semantic', 'phonemic', 'recognition'],
  clinicianGuide:
    '向患者独立屏逐张展示线描图（仅显图形，不显答案与提示）。每张温和计时 20 秒：先记录自发命名，明显误解图意可给语义提示（再给 20 秒），仍未能说出可给音位提示，最后进入三选一辨认；自发、语义提示与辨认分层独立统计（AMB-06）。',
  cards: BNT_CARDS,
  educationCutoffs: [
    { label: '初中（7–9 年）', minEduYears: 7, maxEduYears: 9, cutoffMaxInclusive: 19 },
    { label: '高中（10–12 年）', minEduYears: 10, maxEduYears: 12, cutoffMaxInclusive: 21 },
    { label: '大学及以上（>12 年）', minEduYears: 13, maxEduYears: null, cutoffMaxInclusive: 22 },
  ],
};
