import { ADAS_COG_CLINICAL_META } from './adas-cog-meta.js';
import { AVLT_CLINICAL_META } from './avlt-meta.js';
import { BNT_CLINICAL_META } from './bnt-meta.js';
import { CDR_CLINICAL_META } from './cdr-meta.js';
import { MMSE_CLINICAL_META } from './mmse-meta.js';
import { MOCAB_CLINICAL_META } from './mocab-meta.js';
import type {
  BaselineProfileClinicalMeta,
  CoreScaleClinicalMeta,
  ScdQ9ClinicalMeta,
  StimulusAssetMeta,
} from './types.js';

export const BASELINE_PROFILE_CLINICAL_META: BaselineProfileClinicalMeta = {
  scaleCode: 'baseline_profile',
  title: '基线资料（建档复用与既往史门控）',
  reuseSummary:
    '患者性别、年龄、出生日期、受教育年限与默认知情者关系在建档后一次确认、全 26 表自动复用（CDR 受试者记忆核验栏除外，按规程保持空白起步）。',
  reusedVisitFields: ['a1', 'a2', 'a3', 'a6', 'a7', 'a8', 'a9_1', 'a10'],
  conditionalGateFields: [
    { parentFieldCode: 'b1', triggerValue: '1', label: '脑血管病史详情' },
    { parentFieldCode: 'b2', triggerValue: '1', label: '高血压病史与血压水平' },
    { parentFieldCode: 'b3', triggerValue: '1', label: '糖尿病病史详情' },
    { parentFieldCode: 'b4', triggerValue: '1', label: '冠心病史详情' },
    { parentFieldCode: 'b11', triggerValue: '1', label: '痴呆家族史亲属人数' },
    {
      parentFieldCode: 'b12',
      triggerValue: '2',
      label: 'MRI 禁忌说明（注意 B12 编码 1=无、2=有）',
    },
    { parentFieldCode: 'c1', triggerValue: '1', label: '吸烟史与戒烟年数' },
    { parentFieldCode: 'c2', triggerValue: '1', label: '饮酒史与戒酒年数' },
  ],
};

export const SCD_Q9_CLINICAL_META: ScdQ9ClinicalMeta = {
  scaleCode: 'scd_q9',
  title: '主观认知下降自测表（SCD-Q9）',
  patientPrompt: '请结合您近期的真实感受回答，每题没有对错之分，慢慢选择即可。',
  binaryItemCodes: ['q1', 'q2', 'q3', 'q6', 'q8', 'q9'],
  frequencyItemCodes: ['q4', 'q5', 'q7'],
  positiveCutoffInclusive: 5,
  ambiguityNoteB05:
    '第 4、5、7 题频率项按“经常=1、偶尔=0.5、从未=0”精确计算（Decimal 步长 0.5）；选中“从未”时附带 B05 脚注校对留痕。',
};

export const CORE_8_SCALE_CODES = [
  'baseline_profile',
  'scd_q9',
  'mmse',
  'mocab',
  'bnt',
  'avlt',
  'cdr',
  'adas_cog',
] as const;

export type Core8ScaleCode = (typeof CORE_8_SCALE_CODES)[number];

export const CORE_SCALE_META_MAP: Readonly<Record<Core8ScaleCode, CoreScaleClinicalMeta>> = {
  baseline_profile: BASELINE_PROFILE_CLINICAL_META,
  scd_q9: SCD_Q9_CLINICAL_META,
  mmse: MMSE_CLINICAL_META,
  mocab: MOCAB_CLINICAL_META,
  bnt: BNT_CLINICAL_META,
  avlt: AVLT_CLINICAL_META,
  cdr: CDR_CLINICAL_META,
  adas_cog: ADAS_COG_CLINICAL_META,
};

export function getCoreScaleMeta(scaleCode: string): CoreScaleClinicalMeta | undefined {
  if (!Object.prototype.hasOwnProperty.call(CORE_SCALE_META_MAP, scaleCode)) {
    return undefined;
  }
  return CORE_SCALE_META_MAP[scaleCode as Core8ScaleCode];
}

/**
 * 全平台离线 SVG 刺激图资产注册总表（40 项：BNT 30 图 + MMSE 五边形 + MoCA-B 5 图 + ADAS Q4 4 图）
 */
export const STIMULUS_ASSET_CATALOG: readonly StimulusAssetMeta[] = [
  ...BNT_CLINICAL_META.cards.map((card): StimulusAssetMeta => ({
    stimulusAssetId: card.stimulusAssetId,
    scaleCode: 'bnt',
    label: `BNT 图 ${card.index}/30 · ${card.name}（原题 ${card.sourceNo}）`,
    kind: 'line_art',
    itemCode: card.fieldCodes.spontaneous,
    patientVisible: true,
    allowCanvasUndo: false,
    timeLimitSeconds: card.timeLimitSeconds,
    sourcePageRef: card.sourcePageRef,
  })),
  {
    stimulusAssetId: MMSE_CLINICAL_META.pentagonDrawing.stimulusAssetId,
    scaleCode: 'mmse',
    label: MMSE_CLINICAL_META.pentagonDrawing.label,
    kind: MMSE_CLINICAL_META.pentagonDrawing.kind,
    itemCode: MMSE_CLINICAL_META.pentagonDrawing.itemCode,
    patientVisible: true,
    allowCanvasUndo: false,
    sourcePageRef: MMSE_CLINICAL_META.pentagonDrawing.sourcePageRef,
  },
  {
    stimulusAssetId: MOCAB_CLINICAL_META.stimuli.trail.stimulusAssetId,
    scaleCode: 'mocab',
    label: MOCAB_CLINICAL_META.stimuli.trail.label,
    kind: MOCAB_CLINICAL_META.stimuli.trail.kind,
    itemCode: MOCAB_CLINICAL_META.stimuli.trail.itemCode,
    patientVisible: true,
    allowCanvasUndo: false,
    sourcePageRef: MOCAB_CLINICAL_META.stimuli.trail.sourcePageRef,
  },
  {
    stimulusAssetId: MOCAB_CLINICAL_META.stimuli.visual.stimulusAssetId,
    scaleCode: 'mocab',
    label: MOCAB_CLINICAL_META.stimuli.visual.label,
    kind: MOCAB_CLINICAL_META.stimuli.visual.kind,
    itemCode: MOCAB_CLINICAL_META.stimuli.visual.itemCode,
    patientVisible: true,
    allowCanvasUndo: false,
    timeLimitSeconds: 60,
    sourcePageRef: MOCAB_CLINICAL_META.stimuli.visual.sourcePageRef,
  },
  {
    stimulusAssetId: MOCAB_CLINICAL_META.stimuli.animals.stimulusAssetId,
    scaleCode: 'mocab',
    label: MOCAB_CLINICAL_META.stimuli.animals.label,
    kind: MOCAB_CLINICAL_META.stimuli.animals.kind,
    itemCode: MOCAB_CLINICAL_META.stimuli.animals.itemCode,
    patientVisible: true,
    allowCanvasUndo: false,
    sourcePageRef: MOCAB_CLINICAL_META.stimuli.animals.sourcePageRef,
  },
  {
    stimulusAssetId: MOCAB_CLINICAL_META.stimuli.attentionWhite.stimulusAssetId,
    scaleCode: 'mocab',
    label: MOCAB_CLINICAL_META.stimuli.attentionWhite.label,
    kind: MOCAB_CLINICAL_META.stimuli.attentionWhite.kind,
    itemCode: MOCAB_CLINICAL_META.stimuli.attentionWhite.itemCode,
    patientVisible: true,
    allowCanvasUndo: false,
    sourcePageRef: MOCAB_CLINICAL_META.stimuli.attentionWhite.sourcePageRef,
  },
  {
    stimulusAssetId: MOCAB_CLINICAL_META.stimuli.attentionBlack.stimulusAssetId,
    scaleCode: 'mocab',
    label: MOCAB_CLINICAL_META.stimuli.attentionBlack.label,
    kind: MOCAB_CLINICAL_META.stimuli.attentionBlack.kind,
    itemCode: MOCAB_CLINICAL_META.stimuli.attentionBlack.itemCode,
    patientVisible: true,
    allowCanvasUndo: false,
    sourcePageRef: MOCAB_CLINICAL_META.stimuli.attentionBlack.sourcePageRef,
  },
  ...ADAS_COG_CLINICAL_META.q4Constructional.figures.map((fig): StimulusAssetMeta => ({
    stimulusAssetId: fig.stimulusAssetId,
    scaleCode: 'adas_cog',
    label: fig.label,
    kind: fig.kind,
    itemCode: fig.itemCode,
    patientVisible: true,
    allowCanvasUndo: false,
    sourcePageRef: fig.sourcePageRef,
  })),
];

const STIMULUS_ASSET_MAP = new Map<string, StimulusAssetMeta>(
  STIMULUS_ASSET_CATALOG.map((asset) => [asset.stimulusAssetId, asset]),
);

export function getStimulusAssetMeta(stimulusAssetId: string): StimulusAssetMeta | undefined {
  return STIMULUS_ASSET_MAP.get(stimulusAssetId);
}
