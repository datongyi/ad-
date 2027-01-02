import type { ScaleEvaluationResult } from '@ad/shared-types';
import type { CdrClinicalMeta, CdrReadableConflictSummary } from './types.js';

export function formatCdrConflictReadable(
  result: ScaleEvaluationResult,
): CdrReadableConflictSummary {
  const cdrSb =
    typeof result.subscores['cdr_sb'] === 'string' ? result.subscores['cdr_sb'] : result.totalScore;
  const globalVal =
    typeof result.subscores['global_cdr'] === 'string' ? result.subscores['global_cdr'] : null;

  if (!result.needsReview) {
    return {
      hasConflict: false,
      headline:
        globalVal !== null
          ? `Global CDR = ${globalVal}，六域总和 CDR-SB = ${cdrSb ?? '—'}`
          : '六域尚未录齐，暂未计算 Global CDR',
      detail:
        globalVal !== null
          ? '六域评分已唯一命中标准决策条款，无规则冲突。'
          : '请完成全部六个认知与功能域的评分。',
      cdrSb,
      candidateScores: globalVal !== null ? [globalVal] : [],
      reviewerPrompt: '',
    };
  }

  const candidateScores = [
    ...new Set(
      result.ambiguityCandidates.map((c) => c.candidateScore).filter((s) => s !== 'needs_review'),
    ),
  ];
  const ruleSummaries = result.ambiguityCandidates
    .map((c) => `${c.label}（${c.explanation}）`)
    .join('；');

  return {
    hasConflict: true,
    headline: `命中 CDR 规则边界冲突（AMB-01），Global CDR 暂缓签发`,
    detail: `六域总和 CDR-SB = ${cdrSb ?? '—'} 已准确计算；但当前六域组合同时触发多个候选条款：${ruleSummaries}。系统严格不靠顺序覆盖，已保留全部候选值等待复核医师人工裁决。`,
    cdrSb,
    candidateScores,
    reviewerPrompt:
      candidateScores.length > 0
        ? `请复核医师结合双路访谈证据，在候选 Global CDR [${candidateScores.join(' / ')}] 中人工确认并签核。`
        : '请复核医师结合双路访谈证据，手工确认最终 Global CDR 并签核。',
  };
}

export const CDR_CLINICAL_META: CdrClinicalMeta = {
  scaleCode: 'cdr',
  title: '临床痴呆评定量表（CDR）',
  privacyGuardNote:
    '临床红线：左栏展示家属（知情者）独立提交的近期事件与表现，仅限医护端对照参考；右栏受试者访谈始终保持空白起步，严禁将家属原话同步或泄露到患者屏幕。',
  dualComparePairs: [
    {
      pairId: 'memory_complaint',
      domainKey: 'memory',
      title: '记忆或思维问题主诉对照',
      informantFieldCodes: ['im_1', 'im_1a', 'im_4', 'im_5'],
      patientFieldCodes: ['pm_1'],
      patientFieldStartsBlank: true,
      clinicianHint: '对照家属观察与患者自知力，判断近一年记忆减退是否妨碍日常活动。',
    },
    {
      pairId: 'recent_events',
      domainKey: 'memory',
      title: '一周 / 一月内近期事件核验',
      informantFieldCodes: ['im_9_week', 'im_9_month'],
      patientFieldCodes: ['pm_2_week', 'pm_2_week_judgment', 'pm_2_month', 'pm_2_month_judgment'],
      patientFieldStartsBlank: true,
      clinicianHint:
        '先由家属独立填写近期事件细节，再请患者回忆并由医生判定正确程度（绝不向患者提示家属原话）。',
    },
    {
      pairId: 'personal_history',
      domainKey: 'memory',
      title: '出生日期、就学与职业退休史核验',
      informantFieldCodes: [
        'im_birth_date',
        'im_birth_place',
        'im_school_name',
        'im_school_place',
        'im_school_grade',
        'im_13',
        'im_14',
        'im_15',
      ],
      patientFieldCodes: [
        'patient_birth_date',
        'patient_birth_place',
        'pm_school_name',
        'pm_school_place',
        'pm_school_grade',
        'pm_7',
        'pm_8',
        'pm_9',
      ],
      patientFieldStartsBlank: true,
      clinicianHint:
        '按临床规程，患者侧历史信息栏必须空白起填，允许与建档主索引不一致并如实记录回忆偏差。',
    },
    {
      pairId: 'name_address_learning',
      domainKey: 'memory',
      title: '姓名与地址复述（最多 3 遍 + 延迟回忆）',
      informantFieldCodes: ['im_2', 'im_3', 'im_6', 'im_7', 'im_8'],
      patientFieldCodes: [
        'pm_learning1[name].correct',
        'pm_learning1[city].correct',
        'pm_learning1[street].correct',
        'pm_learning1[house].correct',
        'pm_recall[name].correct',
        'pm_recall[city].correct',
        'pm_recall[street].correct',
        'pm_recall[house].correct',
      ],
      patientFieldStartsBlank: true,
      clinicianHint: '第 1 遍或第 2 遍全对时自动跳过剩余学习遍次，稍后独立核查 4 项延迟回忆。',
    },
    {
      pairId: 'orientation_compare',
      domainKey: 'orientation',
      title: '时间与地点定向力对照',
      informantFieldCodes: ['io_1', 'io_2', 'io_3', 'io_4', 'io_5', 'io_6', 'io_7', 'io_8'],
      patientFieldCodes: [
        'po_1_answer',
        'po_1_judgment',
        'po_2_answer',
        'po_2_judgment',
        'po_3_answer',
        'po_3_judgment',
        'po_4_answer',
        'po_4_judgment',
        'po_5_answer',
        'po_5_judgment',
        'po_6_answer',
        'po_6_judgment',
        'po_7_answer',
        'po_7_judgment',
        'po_8_answer',
        'po_8_judgment',
      ],
      patientFieldStartsBlank: true,
      clinicianHint: '结合家属反馈的日常认路/时间困惑与患者现场定向作答综合评定定向域。',
    },
    {
      pairId: 'judgment_compare',
      domainKey: 'judgment',
      title: '判断与解决问题能力对照',
      informantFieldCodes: ['ij_1', 'ij_2', 'ij_3', 'ij_4', 'ij_5', 'ij_6'],
      patientFieldCodes: ['pj_1', 'pj_2', 'pj_3', 'pj_4', 'pj_5', 'pj_6', 'pj_7', 'pj_8', 'pj_9'],
      patientFieldStartsBlank: true,
      clinicianHint:
        '左看家属描述的理财、应急处理与社交得体度，右看患者异同辨别、换算与自知力表现。',
    },
    {
      pairId: 'community_home_care',
      domainKey: 'community',
      title: '社会事务、家务爱好与个人自理（家属知情者为主）',
      informantFieldCodes: [
        'ic_1',
        'ic_8',
        'ic_9',
        'ic_10',
        'ih_1a',
        'ih_4',
        'ih_5',
        'care_dressing',
        'care_grooming',
        'care_eating',
        'care_continence',
      ],
      patientFieldCodes: [],
      patientFieldStartsBlank: true,
      clinicianHint: '仅评定由认知减退引起的功能下降，躯体残障或单纯抑郁所致变化不计入痴呆域分。',
    },
  ],
  domains: [
    {
      domainKey: 'memory',
      fieldCode: 'memory_level',
      title: '记忆力（主轴）',
      isPrimaryAxis: true,
      anchors: [
        {
          level: 0,
          shortLabel: '0 · 正常',
          plainAnchor: '无记忆缺损，或仅偶发轻微健忘',
          originalAnchor: '无记忆缺损或只有轻微的、偶尔的健忘',
          hotkey: '0',
        },
        {
          level: 0.5,
          shortLabel: '0.5 · 可疑',
          plainAnchor: '经常轻微健忘，经提醒可回忆部分事件',
          originalAnchor: '经常性的轻微健忘',
          hotkey: '.',
        },
        {
          level: 1,
          shortLabel: '1 · 轻度',
          plainAnchor: '近事遗忘明显，已影响日常安排',
          originalAnchor: '中度记忆缺损',
          hotkey: '1',
        },
        {
          level: 2,
          shortLabel: '2 · 中度',
          plainAnchor: '仅记住老熟旧事，新近信息很快忘光',
          originalAnchor: '严重记忆缺损',
          hotkey: '2',
        },
        {
          level: 3,
          shortLabel: '3 · 重度',
          plainAnchor: '严重记忆丧失，仅存零星片段记忆',
          originalAnchor: '严重记忆丧失',
          hotkey: '3',
        },
      ],
    },
    {
      domainKey: 'orientation',
      fieldCode: 'orientation_level',
      title: '定向力',
      isPrimaryAxis: false,
      anchors: [
        {
          level: 0,
          shortLabel: '0 · 正常',
          plainAnchor: '时间、地点与人物定向完全准确',
          originalAnchor: '能完全正确定向',
          hotkey: '0',
        },
        {
          level: 0.5,
          shortLabel: '0.5 · 可疑',
          plainAnchor: '基本正常，仅对时间先后关联略有困难',
          originalAnchor: '对时间关联性有轻微的困难',
          hotkey: '.',
        },
        {
          level: 1,
          shortLabel: '1 · 轻度',
          plainAnchor: '时间关联中度困难，在陌生或部分场合易迷路',
          originalAnchor: '对时间关联性有中度困难',
          hotkey: '1',
        },
        {
          level: 2,
          shortLabel: '2 · 中度',
          plainAnchor: '时间定向严重混乱，经常分不清所在地点',
          originalAnchor: '对时间关联性有严重困难',
          hotkey: '2',
        },
        {
          level: 3,
          shortLabel: '3 · 重度',
          plainAnchor: '仅认得自己，时间与环境定向基本丧失',
          originalAnchor: '仅对病人自己有定向力',
          hotkey: '3',
        },
      ],
    },
    {
      domainKey: 'judgment',
      fieldCode: 'judgment_level',
      title: '判断与解决问题',
      isPrimaryAxis: false,
      anchors: [
        {
          level: 0,
          shortLabel: '0 · 正常',
          plainAnchor: '日常决策、事务与财务处理与既往一样好',
          originalAnchor: '能很好地解决日常问题、处理事务和财务',
          hotkey: '0',
        },
        {
          level: 0.5,
          shortLabel: '0.5 · 可疑',
          plainAnchor: '处理复杂问题或辨别异同略有下降',
          originalAnchor: '在解决问题、辨别事物间的异同点方面有轻微缺损',
          hotkey: '.',
        },
        {
          level: 1,
          shortLabel: '1 · 轻度',
          plainAnchor: '解决问题中度困难，通常仍能保持基本社交判断',
          originalAnchor: '在解决问题、辨别事物间的异同点方面有中度困难',
          hotkey: '1',
        },
        {
          level: 2,
          shortLabel: '2 · 中度',
          plainAnchor: '判断与解题能力严重受损，社交判断常失当',
          originalAnchor: '在解决问题、辨别事物间的异同点方面有严重损害',
          hotkey: '2',
        },
        {
          level: 3,
          shortLabel: '3 · 重度',
          plainAnchor: '已完全无法做出判断或解决日常问题',
          originalAnchor: '不能做判断',
          hotkey: '3',
        },
      ],
    },
    {
      domainKey: 'community',
      fieldCode: 'community_level',
      title: '社会事务',
      isPrimaryAxis: false,
      anchors: [
        {
          level: 0,
          shortLabel: '0 · 正常',
          plainAnchor: '能独立上班、购物及参与社交群体活动',
          originalAnchor: '和平常一样能独立处理工作、购物、义务劳动及社会群体活动',
          hotkey: '0',
        },
        {
          level: 0.5,
          shortLabel: '0.5 · 可疑',
          plainAnchor: '上述社会活动仅出现轻微效率下降',
          originalAnchor: '在这些活动方面仅有轻微损害',
          hotkey: '.',
        },
        {
          level: 1,
          shortLabel: '1 · 轻度',
          plainAnchor: '不能独立承担工作或购物，但仍可参与部分活动',
          originalAnchor: '已不能独立进行这些活动',
          hotkey: '1',
        },
        {
          level: 2,
          shortLabel: '2 · 中度',
          plainAnchor: '无法独自外出，但可在陪同下带出参加简单活动',
          originalAnchor: '不能独立进行室外活动，但可被带到家庭以外的场所参加活动',
          hotkey: '2',
        },
        {
          level: 3,
          shortLabel: '3 · 重度',
          plainAnchor: '病情严重，已无法带离家庭参与室外活动',
          originalAnchor: '不能独立进行室外活动，病重得不能被带到家庭以外的场所参加活动',
          hotkey: '3',
        },
      ],
    },
    {
      domainKey: 'home',
      fieldCode: 'home_level',
      title: '家务与业余爱好',
      isPrimaryAxis: false,
      anchors: [
        {
          level: 0,
          shortLabel: '0 · 正常',
          plainAnchor: '家务能力、业余爱好与智力兴趣均保持良好',
          originalAnchor: '家庭生活、业余爱好和需用智力的兴趣均很好保持',
          hotkey: '0',
        },
        {
          level: 0.5,
          shortLabel: '0.5 · 可疑',
          plainAnchor: '家务与兴趣爱好出现轻微减退',
          originalAnchor: '家庭生活、业余爱好和需用智力的兴趣有轻微损害',
          hotkey: '.',
        },
        {
          level: 1,
          shortLabel: '1 · 轻度',
          plainAnchor: '明确放弃较复杂的家务与费脑爱好',
          originalAnchor: '家庭活动有肯定的轻度障碍',
          hotkey: '1',
        },
        {
          level: 2,
          shortLabel: '2 · 中度',
          plainAnchor: '仅能做最简单的家务，兴趣范围明显缩小',
          originalAnchor: '仅能做简单的家务',
          hotkey: '2',
        },
        {
          level: 3,
          shortLabel: '3 · 重度',
          plainAnchor: '已丧失有意义的家庭日常活动能力',
          originalAnchor: '丧失有意义的家庭活动',
          hotkey: '3',
        },
      ],
    },
    {
      domainKey: 'care',
      fieldCode: 'care_level',
      title: '个人自理能力',
      isPrimaryAxis: false,
      anchors: [
        {
          level: 0,
          shortLabel: '0 · 正常',
          plainAnchor: '穿衣、洗漱、进食与如厕完全自理',
          originalAnchor: '完全自理',
          hotkey: '0',
        },
        {
          level: 0.5,
          shortLabel: '0.5 · 可疑',
          plainAnchor: '完全自理（原表与 0 档相同，仅作记录参考）',
          originalAnchor: '完全自理',
          hotkey: '.',
        },
        {
          level: 1,
          shortLabel: '1 · 轻度',
          plainAnchor: '个人生活基本可完成，但需要旁人督促或提醒',
          originalAnchor: '须旁人督促或提醒',
          hotkey: '1',
        },
        {
          level: 2,
          shortLabel: '2 · 中度',
          plainAnchor: '穿衣、个人卫生及日常琐事均需要协助',
          originalAnchor: '穿衣、个人卫生及个人事务料理都需要帮助',
          hotkey: '2',
        },
        {
          level: 3,
          shortLabel: '3 · 重度',
          plainAnchor: '高度依赖他人照料，常伴大小便失禁',
          originalAnchor: '个人自理方面依赖别人给予很大帮助',
          hotkey: '3',
        },
      ],
    },
  ],
  amb01ConflictGuide: {
    ambiguityId: 'AMB-01',
    headline: 'CDR Global 决策表规则重叠保护（AMB-01）',
    plainExplanation:
      '当六域组合同时满足华盛顿大学 CDR 纸面决策表中两条给出不同结果的条款（如条款 3.1 与 4.3、或 4.1 与 4.4）时，系统不会偷偷按代码顺序猜一个结果，而是保留准确的六域分和 CDR-SB 总和，同时亮出所有命中的候选条款，交由复核医师结合病史拍板签核并写入审计日志。',
    clinicianActionSteps: [
      '核对六个域分是否均由认知障碍（而非肢体疾病或抑郁）导致；',
      '查看系统列出的全部命中条款及候选 Global CDR 值；',
      '在复核签核弹窗中输入二次密码并选定最终 Global CDR，系统自动留痕。',
    ],
    classicExamples: [
      {
        label: '原件典型冲突（M=0，两项次域为 1）',
        domains: [0, 0, 0, 0, 1, 1],
        cdrSb: '2',
        conflictingRules: '条款 3.1 → Global 0 vs 条款 4.3 → Global 0.5',
      },
      {
        label: '黄金回归 G08（M=1，三项次域为 0）',
        domains: [1, 0, 0, 0, 1, 2],
        cdrSb: '4',
        conflictingRules: '条款 4.1 → Global 0 vs 条款 4.4 → Global 0.5',
      },
    ],
  },
  formatConflictReadable: formatCdrConflictReadable,
};
