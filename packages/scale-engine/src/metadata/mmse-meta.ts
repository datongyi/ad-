import type { MmseClinicalMeta } from './types.js';

export const MMSE_CLINICAL_META: MmseClinicalMeta = {
  scaleCode: 'mmse',
  title: '简明精神状态检查（MMSE）',
  threeWords: ['皮球', '国旗', '树木'],
  serial7: {
    startValue: 100,
    stepDelta: 7,
    chainRulePlainText:
      '第 1 步以 100 减 7（=93）判分；第 2–5 步均以上一次患者实际说出的数字减 7 判分（例如答 93→85→78→71→64 时，仅第 2 步扣分，后三步相对前答各减 7 均得分，共 4/5 分）。',
    steps: [
      {
        step: 1,
        itemCode: 'score_14',
        promptLabel: '第 1 次减 7（100 − 7）',
        idealExpected: 93,
        ruleHint: '等于 100 − 7（93）记 1 分',
      },
      {
        step: 2,
        itemCode: 'score_15',
        promptLabel: '第 2 次减 7',
        idealExpected: 86,
        ruleHint: '等于“第 1 次实际口答 − 7”记 1 分',
      },
      {
        step: 3,
        itemCode: 'score_16',
        promptLabel: '第 3 次减 7',
        idealExpected: 79,
        ruleHint: '等于“第 2 次实际口答 − 7”记 1 分',
      },
      {
        step: 4,
        itemCode: 'score_17',
        promptLabel: '第 4 次减 7',
        idealExpected: 72,
        ruleHint: '等于“第 3 次实际口答 − 7”记 1 分',
      },
      {
        step: 5,
        itemCode: 'score_18',
        promptLabel: '第 5 次减 7',
        idealExpected: 65,
        ruleHint: '等于“第 4 次实际口答 − 7”记 1 分',
      },
    ],
  },
  pentagonDrawing: {
    stimulusAssetId: 'mmse-pentagons',
    scaleCode: 'mmse',
    label: 'MMSE 交叉双五边形临摹',
    kind: 'drawing_reference',
    itemCode: 'score_30',
    patientVisible: true,
    allowCanvasUndo: false,
    sourcePageRef: 'F1 p15 · F4 p3',
    instruction:
      '向患者展示交叉双五边形范图，请其照样画出；正式作答隐藏撤销与清空，不便触屏可一键改用纸笔拍照留档。',
    scoringCriteria:
      '两个五边形均闭合且共具 10 个角，两图交叉重叠区域构成一个四边形时记 1 分，否则记 0 分。',
  },
  educationCutoffs: [
    { label: '文盲', eduYearsRange: '0 年', cutoffMaxInclusive: 17 },
    { label: '小学', eduYearsRange: '1–6 年', cutoffMaxInclusive: 20 },
    { label: '中学及以上', eduYearsRange: '> 6 年', cutoffMaxInclusive: 24 },
  ],
};
