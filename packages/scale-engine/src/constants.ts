import type { ScaleCategory } from '@ad/shared-types';

export const SCALE_ENGINE_VERSION = '2.0.0' as const;
export const SCALE_DEFINITION_VERSION = '2.0.0' as const;

/**
 * 全部 26 张临床量表标准编码（按 7 大临床工作流顺序排列，合计 943 字段）
 */
export const SCALE_CODES = [
  // 1. 建档病史与诊断 (3 表, 124 字段)
  'baseline_profile',
  'present_illness',
  'exam_diagnosis',
  // 2. SCD 主观认知筛查 (2 表, 66 字段)
  'scd_q9',
  'structured_interview',
  // 3. 核心认知筛查与分期 (4 表, 344 字段)
  'mmse',
  'mocab',
  'cdr',
  'adas_cog',
  // 4. 专项神经心理测验 (6 表, 177 字段)
  'avlt',
  'bnt',
  'vft',
  'stt',
  'logical_memory',
  'mes',
  // 5. 情绪与神经精神评估 (4 表, 128 字段)
  'hamd17',
  'hama14',
  'gds15',
  'npi',
  // 6. 日常功能与睡眠评估 (5 表, 87 字段)
  'faq',
  'ecog',
  'psqi',
  'rbdsq',
  'ess',
  // 7. 利手与情景参照 (2 表, 17 字段)
  'handedness',
  'scenario',
] as const;

export type ScaleCode = (typeof SCALE_CODES)[number];

export const SCALE_CATEGORY_ORDER: readonly ScaleCategory[] = [
  'baseline_history',
  'scd_screening',
  'core_cognition',
  'neuropsych_specific',
  'mood_neuropsych',
  'function_sleep',
  'handedness_context',
] as const;

export interface ClinicalAmbiguityEntry {
  readonly id: string;
  readonly scaleCode: ScaleCode;
  readonly sourceRef: string;
  readonly summary: string;
  readonly safePolicy: string;
}

/**
 * 12 项临床原件歧义签核台账（AMB-01 至 AMB-12）
 */
export const CLINICAL_AMBIGUITY_REGISTRY: readonly ClinicalAmbiguityEntry[] = [
  {
    id: 'AMB-01',
    scaleCode: 'cdr',
    sourceRef: 'F5 p7 条款 3.1/4.3、3.3/4.1、4.1/4.4',
    summary: '部分六域组合同时命中多条 Global CDR 条款且给出不同候选值（如 M=0, 其余 0/0/0/1/1）',
    safePolicy: '保留六域与 CDR-SB 精确和，置 needsReview=true 并输出全部候选规则，交复核医师裁决',
  },
  {
    id: 'AMB-02',
    scaleCode: 'adas_cog',
    sourceRef: 'F6 p5 Q11/Q12',
    summary: 'Q11 恰好 2 次理解错误无锚；Q12 二分档文字存在排印重复',
    safePolicy: '保存原始评定与上下文，标记临床复核提醒',
  },
  {
    id: 'AMB-03',
    scaleCode: 'adas_cog',
    sourceRef: 'F6 p1 Q1、p4 Q7、p5 Q8',
    summary: '三轮均值可产生三分之一循环小数，Q7 仅计目标词漏认、干扰词误报单列',
    safePolicy: '全程使用 Decimal 与 exactFraction 精确保存分子分母（如 5/3），绝不中途舍入丢分',
  },
  {
    id: 'AMB-04',
    scaleCode: 'psqi',
    sourceRef: 'F1 p27–28 H12；F4 p8–9',
    summary: '入睡恰 60 分钟、实睡恰 6 小时、效率恰 85% 或 84–85%/74–75% 小数存在区间重叠或空档',
    safePolicy: '保留原始起卧与时长数据，命中边界时阻断受影响分量与总分并置 needsReview=true',
  },
  {
    id: 'AMB-05',
    scaleCode: 'mocab',
    sourceRef: 'F1 p30 H15；F4 p10/12；F2 p31；F3 p1',
    summary: '定向时间误差措辞与教育层别映射需独立留痕；华山版本不加教育补分',
    safePolicy: '保留 0–30 原始总分，仅按独立教育层别套用 19/22/24 截断，绝不加教育分',
  },
  {
    id: 'AMB-06',
    scaleCode: 'bnt',
    sourceRef: 'F1 p16–17 H5；F2 p1–30；F4 p3–4',
    summary: 'BNT 原图号非连续且语义提示后正确是否合并计分需留痕',
    safePolicy: '独立统计自发正确、语义提示正确与辨认正确，保留原图号与页码映射',
  },
  {
    id: 'AMB-07',
    scaleCode: 'logical_memory',
    sourceRef: 'F1 p21–22 末行',
    summary: '故事正文末句为“看电视”，评分锚点写“看老电影”',
    safePolicy: '保持故事单元与主题单元分列计数，命中 tv_end 时附带审校提醒',
  },
  {
    id: 'AMB-08',
    scaleCode: 'hama14',
    sourceRef: 'F1 p12 与 F4 p2',
    summary: '恰 7 分在原表写“超过 7”而操作说明写“≥7”',
    safePolicy: '保留精确总分，当 total === 7 时输出双候选界值提示',
  },
  {
    id: 'AMB-09',
    scaleCode: 'faq',
    sourceRef: 'F1 p24；F4 p6–7',
    summary: '含 NA（不适用）条目时合计口径需显式展示分母',
    safePolicy: '仅对有效作答项求和，记录 valid_count 与 na_count；全 NA 时返回 null 防误判',
  },
  {
    id: 'AMB-10',
    scaleCode: 'rbdsq',
    sourceRef: 'F1 p28–29；F4 p9',
    summary: '第 6 题总起行与 6.1–6.4 子项同列，卷末满分 13 仅计 1–5、6.1–6.4、7–10',
    safePolicy: '第 6 题作为条件跳题门控不计入 13 分；若第 6 题选“是”但子项全“否”触发复核提示',
  },
  {
    id: 'AMB-11',
    scaleCode: 'scenario',
    sourceRef: 'F1 p31–32 H16',
    summary: '认知情景题原件缺编号 2（依次为 1、3、4）',
    safePolicy: '严格保留原编号 1/3/4 及缺号事实，不补造题目、不生成虚假总分',
  },
  {
    id: 'AMB-12',
    scaleCode: 'adas_cog',
    sourceRef: 'F6 全册（原册页码 13–17）',
    summary: '完整 12 项（满分 75）需由受训研究者施测并经复核签核',
    safePolicy: '保留逐试逐词原始记录及派生明细，高分代表认知损害更重',
  },
] as const;

export const GDS15_REVERSE_ITEMS = new Set<string>(['q1', 'q5', 'q7', 'q11', 'q13']);

/**
 * AVLT-H 24 词再认表目标词编码（共 12 个目标词，回答 '1' 正确；其余 12 个干扰词回答 '0' 正确）
 */
export const AVLT_RECOGNITION_TARGET_KEYS = new Set<string>([
  'recognition[l01].answer', // 士兵
  'recognition[l03].answer', // 百合
  'recognition[l06].answer', // 玉兰
  'recognition[l09].answer', // 头巾
  'recognition[l10].answer', // 司机
  'recognition[r01].answer', // 长裤
  'recognition[r02].answer', // 手套
  'recognition[r04].answer', // 海棠
  'recognition[r06].answer', // 木工
  'recognition[r08].answer', // 大衣
  'recognition[r10].answer', // 律师
  'recognition[r12].answer', // 腊梅
]);

/**
 * BNT-30 每张图卡的标准目标词（含临床常见等价词）与三选一辨认正确编码
 */
export interface BntCardKey {
  readonly itemId: string;
  readonly sourceNo: number;
  readonly acceptedNames: readonly string[];
  readonly recognitionCorrectCode: string;
}

export const BNT_CARD_KEYS: readonly BntCardKey[] = [
  { itemId: 'item_01', sourceNo: 2, acceptedNames: ['树', '大树'], recognitionCorrectCode: '2' },
  { itemId: 'item_02', sourceNo: 3, acceptedNames: ['笔', '铅笔'], recognitionCorrectCode: '3' },
  { itemId: 'item_03', sourceNo: 6, acceptedNames: ['剪刀', '剪子'], recognitionCorrectCode: '1' },
  { itemId: 'item_04', sourceNo: 8, acceptedNames: ['花', '花朵'], recognitionCorrectCode: '3' },
  { itemId: 'item_05', sourceNo: 9, acceptedNames: ['锯子', '锯'], recognitionCorrectCode: '2' },
  { itemId: 'item_06', sourceNo: 12, acceptedNames: ['扫把', '扫帚'], recognitionCorrectCode: '3' },
  {
    itemId: 'item_07',
    sourceNo: 14,
    acceptedNames: ['冬菇', '蘑菇', '香菇'],
    recognitionCorrectCode: '1',
  },
  {
    itemId: 'item_08',
    sourceNo: 15,
    acceptedNames: ['衣架', '晾衣架'],
    recognitionCorrectCode: '2',
  },
  { itemId: 'item_09', sourceNo: 16, acceptedNames: ['轮椅'], recognitionCorrectCode: '3' },
  { itemId: 'item_10', sourceNo: 17, acceptedNames: ['骆驼'], recognitionCorrectCode: '1' },
  {
    itemId: 'item_11',
    sourceNo: 21,
    acceptedNames: ['羽毛球拍', '球拍'],
    recognitionCorrectCode: '2',
  },
  { itemId: 'item_12', sourceNo: 22, acceptedNames: ['蜗牛'], recognitionCorrectCode: '1' },
  { itemId: 'item_13', sourceNo: 24, acceptedNames: ['海马'], recognitionCorrectCode: '3' },
  { itemId: 'item_14', sourceNo: 25, acceptedNames: ['飞标', '飞镖'], recognitionCorrectCode: '2' },
  { itemId: 'item_15', sourceNo: 30, acceptedNames: ['口琴'], recognitionCorrectCode: '1' },
  { itemId: 'item_16', sourceNo: 31, acceptedNames: ['犀牛'], recognitionCorrectCode: '3' },
  { itemId: 'item_17', sourceNo: 33, acceptedNames: ['冰屋', '雪屋'], recognitionCorrectCode: '1' },
  { itemId: 'item_18', sourceNo: 36, acceptedNames: ['仙人掌'], recognitionCorrectCode: '2' },
  {
    itemId: 'item_19',
    sourceNo: 37,
    acceptedNames: ['扶手电梯', '自动扶梯', '电梯'],
    recognitionCorrectCode: '3',
  },
  { itemId: 'item_20', sourceNo: 38, acceptedNames: ['竖琴'], recognitionCorrectCode: '1' },
  { itemId: 'item_21', sourceNo: 42, acceptedNames: ['听诊器'], recognitionCorrectCode: '2' },
  { itemId: 'item_22', sourceNo: 43, acceptedNames: ['金字塔'], recognitionCorrectCode: '3' },
  { itemId: 'item_23', sourceNo: 46, acceptedNames: ['漏斗'], recognitionCorrectCode: '1' },
  { itemId: 'item_24', sourceNo: 47, acceptedNames: ['手风琴'], recognitionCorrectCode: '2' },
  { itemId: 'item_25', sourceNo: 50, acceptedNames: ['圆规'], recognitionCorrectCode: '3' },
  {
    itemId: 'item_26',
    sourceNo: 52,
    acceptedNames: ['三脚架', '三角架'],
    recognitionCorrectCode: '1',
  },
  {
    itemId: 'item_27',
    sourceNo: 54,
    acceptedNames: ['钳', '钳子', '夹子'],
    recognitionCorrectCode: '2',
  },
  {
    itemId: 'item_28',
    sourceNo: 57,
    acceptedNames: ['花棚', '棚架', '花架'],
    recognitionCorrectCode: '1',
  },
  { itemId: 'item_29', sourceNo: 59, acceptedNames: ['量角器'], recognitionCorrectCode: '3' },
  { itemId: 'item_30', sourceNo: 60, acceptedNames: ['算盘'], recognitionCorrectCode: '2' },
] as const;
