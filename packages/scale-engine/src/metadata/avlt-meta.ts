import { AVLT_RECOGNITION_TARGET_KEYS } from '../constants.js';
import type { AvltClinicalMeta, AvltRecognitionWordMeta, AvltWordMeta } from './types.js';

const AVLT_WORDS: readonly AvltWordMeta[] = [
  { code: '01', order: 1, word: '大衣', categoryCode: 'clothes', categoryLabel: '服饰类' },
  { code: '02', order: 2, word: '司机', categoryCode: 'occupations', categoryLabel: '职业类' },
  { code: '03', order: 3, word: '海棠', categoryCode: 'flowers', categoryLabel: '花朵类' },
  { code: '04', order: 4, word: '木工', categoryCode: 'occupations', categoryLabel: '职业类' },
  { code: '05', order: 5, word: '长裤', categoryCode: 'clothes', categoryLabel: '服饰类' },
  { code: '06', order: 6, word: '百合', categoryCode: 'flowers', categoryLabel: '花朵类' },
  { code: '07', order: 7, word: '头巾', categoryCode: 'clothes', categoryLabel: '服饰类' },
  { code: '08', order: 8, word: '腊梅', categoryCode: 'flowers', categoryLabel: '花朵类' },
  { code: '09', order: 9, word: '士兵', categoryCode: 'occupations', categoryLabel: '职业类' },
  { code: '10', order: 10, word: '玉兰', categoryCode: 'flowers', categoryLabel: '花朵类' },
  { code: '11', order: 11, word: '律师', categoryCode: 'occupations', categoryLabel: '职业类' },
  { code: '12', order: 12, word: '手套', categoryCode: 'clothes', categoryLabel: '服饰类' },
];

const LEFT_WORDS = [
  '士兵',
  '纽扣',
  '百合',
  '西装',
  '耳环',
  '玉兰',
  '主任',
  '荷花',
  '头巾',
  '司机',
  '皮鞋',
  '玉米',
] as const;
const RIGHT_WORDS = [
  '长裤',
  '手套',
  '军人',
  '海棠',
  '杜鹃',
  '木工',
  '牡丹',
  '大衣',
  '衬衫',
  '律师',
  '校长',
  '腊梅',
] as const;

const RECOGNITION_WORDS: readonly AvltRecognitionWordMeta[] = [
  ...LEFT_WORDS.map((word, idx) => {
    const fieldCode = `recognition[l${String(idx + 1).padStart(2, '0')}].answer`;
    const isTarget = AVLT_RECOGNITION_TARGET_KEYS.has(fieldCode);
    return {
      fieldCode,
      column: 'left' as const,
      row: idx + 1,
      word,
      isTarget,
      correctAnswerCode: (isTarget ? '1' : '0') as '1' | '0',
    };
  }),
  ...RIGHT_WORDS.map((word, idx) => {
    const fieldCode = `recognition[r${String(idx + 1).padStart(2, '0')}].answer`;
    const isTarget = AVLT_RECOGNITION_TARGET_KEYS.has(fieldCode);
    return {
      fieldCode,
      column: 'right' as const,
      row: idx + 1,
      word,
      isTarget,
      correctAnswerCode: (isTarget ? '1' : '0') as '1' | '0',
    };
  }),
];

export const AVLT_CLINICAL_META: AvltClinicalMeta = {
  scaleCode: 'avlt',
  title: '听觉词汇学习测验—华山版（AVLT-H）',
  words: AVLT_WORDS,
  categories: [
    {
      categoryCode: 'flowers',
      categoryLabel: '花朵类',
      cueFieldCode: 'cues[n6_flowers].hits',
      wordCodes: ['08', '03', '10', '06'],
    },
    {
      categoryCode: 'occupations',
      categoryLabel: '职业类',
      cueFieldCode: 'cues[n6_occupations].hits',
      wordCodes: ['11', '02', '09', '04'],
    },
    {
      categoryCode: 'clothes',
      categoryLabel: '服饰类',
      cueFieldCode: 'cues[n6_clothes].hits',
      wordCodes: ['05', '12', '07', '01'],
    },
  ],
  immediateTrials: [
    { trial: 1, label: 'N1 · 第 1 次即刻自由回忆', fieldCode: 'learning[n1].hits' },
    { trial: 2, label: 'N2 · 第 2 次即刻自由回忆', fieldCode: 'learning[n2].hits' },
    {
      trial: 3,
      label: 'N3 · 第 3 次即刻自由回忆（完成后启动 5/20 分钟倒计时）',
      fieldCode: 'learning[n3].hits',
    },
  ],
  delayedTrials: [
    {
      trial: 'n4',
      label: 'N4 · 5 分钟短延迟自由回忆',
      fieldCode: 'delayed[n4].hits',
      delaySeconds: 300,
      timerId: 'avlt_5min',
    },
    {
      trial: 'n5',
      label: 'N5 · 20 分钟长延迟自由回忆',
      fieldCode: 'delayed[n5].hits',
      delaySeconds: 1200,
      timerId: 'avlt_20min',
    },
  ],
  recognitionWords: RECOGNITION_WORDS,
  ageCutoffs: [
    { ageRange: '50–59 岁', n5MaxInclusive: 5, n7MaxInclusive: 20 },
    { ageRange: '60–69 岁', n5MaxInclusive: 4, n7MaxInclusive: 19 },
    { ageRange: '70–79 岁', n5MaxInclusive: 3, n7MaxInclusive: 18 },
  ],
};
