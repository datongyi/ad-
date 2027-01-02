/**
 * 临床量表分项维度、参考界值标记与未答题编号的中文友好展示映射
 * 避免将底层英文字段名（如 total、scd_positive、q2）直接暴露给一线医生
 */

const CUTOFF_FLAG_LABELS: Record<string, string> = {
  normal: '参考范围内',
  impaired: '低于参考界值',
  borderline: '临界关注',
  scd_positive: '提示主观认知下降',
  needs_review_amb01: '存在规则冲突 · 需医师确认',
  needs_review_amb04: '存在边界歧义 · 需医师确认',
  insufficient_items: '有效题项不足',
  symptoms_present: '存在相关症状',
  no_symptoms: '未见明显症状',
  none: '未见异常',
  questionable: '可疑异常',
  mild: '轻度',
  moderate: '中度',
  severe: '重度',
  cdr_0: 'CDR 0（无损伤）',
  'cdr_0.5': 'CDR 0.5（可疑）',
  cdr_1: 'CDR 1（轻度）',
  cdr_2: 'CDR 2（中度）',
  cdr_3: 'CDR 3（重度）',
  mild_depression: '轻度抑郁倾向',
  moderate_depression: '中度抑郁倾向',
  severe_depression: '重度抑郁倾向',
  possible_depression: '提示抑郁关注',
  poor_sleep: '睡眠质量欠佳',
  rbd_positive: '提示 RBD 关注',
  excessive_sleepiness: '日间嗜睡关注',
  left_handed: '左利手',
  right_handed: '右利手',
  mixed_handed: '混合利手',
};

const SUBSCORE_LABELS: Record<string, string> = {
  total: '合计总分',
  total_score: '合计总分',
  cutoff_threshold: '教育分层参考界值',
  education_bonus: '教育加分（本表不加分）',
  bmi: '体质指数 (BMI)',
  diagnosis_code: '医师临床结论',
  patient_positive_domains: '本人阳性领域数',
  informant_positive_domains: '知情者阳性领域数',
  informant_status: '知情者情况',
  serial7_chain_score: '连续减 7 得分',
  immediate_trial1_count: '即刻回忆第 1 试词数',
  immediate_trial2_count: '即刻回忆第 2 试词数',
  executive_score: '执行功能',
  fluency_score: '词语流畅性',
  orientation_score: '定向力',
  calculation_score: '计算力',
  abstraction_score: '抽象思维',
  delayed_score: '延迟回忆',
  delayed_category_cued_count: '分类提示找回词数',
  delayed_multiple_cued_count: '多选提示找回词数',
  visual_count: '视知觉识别数',
  visual_score: '视知觉得分',
  naming_score: '命名得分',
  attention_white_score: '注意力（白底）',
  attention_black_score: '注意力（黑底）',
  memory: '记忆',
  orientation: '定向',
  judgment: '判断与解决问题',
  community: '社会事务',
  home: '家庭生活与爱好',
  home_hobbies: '家庭与爱好',
  care: '个人生活照料',
  personal_care: '个人照料',
  n7_left: 'N7 左列再认',
  n7_right: 'N7 右列再认',
  raw_word_count: '原始总词数',
  cdr_sb: 'CDR 框总分 (SB)',
  global_cdr: 'CDR 总体分期',
  matched_rules: '命中分期条款',
  present_domain_count: '阳性症状域数',
  symptom_total: '症状总分',
  distress_total: '照料者困扰总分',
  valid_count: '有效作答题数',
  na_count: '不适用题数',
  excluded_count: '排除未答题数',
  min_valid_threshold: '最低有效题数',
  item_sum: '有效题合计',
  mean: '有效题均分',
  sleep_hours: '实际睡眠时长 (小时)',
  sleep_efficiency_pct: '睡眠效率 (%)',
  sleep_quality_score: '主观睡眠质量',
  sleep_latency_score: '入睡时间',
  sleep_duration_score: '睡眠时间',
  sleep_efficiency_score: '睡眠效率',
  sleep_disturbances_score: '睡眠障碍',
  sleeping_medication_score: '催眠药物',
  daytime_dysfunction_score: '日间功能',
  left_total: '左手合计',
  right_total: '右手合计',
  laterality_index: '偏利指数',
  cognitive_mean: '认知情景均分',
  emotional_mean: '情绪情景均分',
};

const SUBSCORE_VALUE_LABELS: Record<string, string> = {
  available: '已提供',
  no_informant: '无知情者',
  informant_refused: '知情者拒答',
};

export function formatCutoffFlagLabel(flag: string | null | undefined): string | null {
  if (!flag) return null;
  return CUTOFF_FLAG_LABELS[flag] ?? flag;
}

export function formatSubscoreLabel(key: string): string {
  const direct = SUBSCORE_LABELS[key];
  if (direct) return direct;

  const qScore = /^q(\d+)_score$/i.exec(key);
  if (qScore?.[1]) return `第 ${qScore[1]} 题得分`;

  const qFrac = /^q(\d+)_exact_fraction$/i.exec(key);
  if (qFrac?.[1]) return `第 ${qFrac[1]} 题精确分数`;

  const qRound = /^q(\d+)_r(\d+)_missed$/i.exec(key);
  if (qRound?.[1] && qRound[2]) return `第 ${qRound[1]} 题第 ${qRound[2]} 轮漏词`;

  const qErr = /^q(\d+)_errors$/i.exec(key);
  if (qErr?.[1]) return `第 ${qErr[1]} 题错误数`;

  const qProd = /^q(\d+)_product$/i.exec(key);
  if (qProd?.[1]) return `症状 ${qProd[1]} 乘积分`;

  const qDist = /^q(\d+)_distress$/i.exec(key);
  if (qDist?.[1]) return `症状 ${qDist[1]} 困扰分`;

  return key;
}

export function formatSubscoreValue(value: string | number | null): string {
  if (value === null) return '—';
  if (typeof value === 'string' && SUBSCORE_VALUE_LABELS[value]) {
    return SUBSCORE_VALUE_LABELS[value];
  }
  return String(value);
}

export function formatItemChipLabel(itemCode: string): string {
  const qMatch = /^q(\d+)$/i.exec(itemCode);
  if (qMatch?.[1]) return `第 ${Number(qMatch[1])} 题`;

  const scoreMatch = /^score_0*(\d+)$/i.exec(itemCode);
  if (scoreMatch?.[1]) return `第 ${Number(scoreMatch[1])} 题`;

  const itemMatch = /^item_0*(\d+)$/i.exec(itemCode);
  if (itemMatch?.[1]) return `第 ${Number(itemMatch[1])} 项`;

  return itemCode;
}
