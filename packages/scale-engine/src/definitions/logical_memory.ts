import type { ScaleDefinition } from '@ad/shared-types';

export const LOGICAL_MEMORY_DEFINITION: ScaleDefinition = {
  scaleCode: 'logical_memory',
  scaleName: '逻辑记忆测试',
  shortName: '逻辑记忆',
  version: '2.0.0',
  category: 'neuropsych_specific',
  estimatedMinutes: 8,
  respondentRole: 'clinician',
  supportsDualBlind: false,
  supportsPatientScreen: false,
  supportsInformantQr: false,
  scoringStrategy: 'custom',
  maxScore: 25,
  sections: [
    {
      id: 'immediate',
      title: '即刻回忆（故事单元 + 主题单元）',
      order: 0,
    },
    {
      id: 'delayed',
      title: '30 分钟延迟回忆（故事单元 + 主题单元）',
      order: 1,
    },
  ],
  items: [
    {
      code: 'immediate_story',
      label: '即时回忆故事单元判定',
      sectionId: 'immediate',
      inputType: 'multi_choice',
      required: true,
      isDerived: false,
      patientVisible: false,
      informantOnly: false,
      allowCanvasUndo: false,
      options: [
        {
          value: 'six',
          label: '6 点钟（需要提到 6 点钟）',
        },
        {
          value: 'monday',
          label: '星期一（需要提到周一）',
        },
        {
          value: 'evening',
          label: '晚上（需要提到晚上）',
        },
        {
          value: 'wang',
          label: '王（需要提到王）',
        },
        {
          value: 'jianguo',
          label: '建国（需要提到建国）',
        },
        {
          value: 'shenzhen',
          label: '深圳（需要提到深圳）',
        },
        {
          value: 'tv_start',
          label: '看电视（表明他正在看电视）',
        },
        {
          value: 'put_on_coat',
          label: '穿外套（表明他正在换衣服）',
        },
        {
          value: 'go_out',
          label: '出门（表明他正要出门）',
        },
        {
          value: 'forecast',
          label: '天气预报（表明有关于天气的报导）',
        },
        {
          value: 'changed_plan',
          label: '改变出行计划（表明出行计划的中断）',
        },
        {
          value: 'storm_warning',
          label: '提醒暴风雨（表明有暴风雨的提醒）',
        },
        {
          value: 'surroundings',
          label: '深圳周边地区（表明暴风雨将来临）',
        },
        {
          value: 'next_hours',
          label: '在未来 2-3 小时（意指两到三小时的短句）',
        },
        {
          value: 'until_morning',
          label: '持续到早上（表明暴风雨将持续到明天早上）',
        },
        {
          value: 'forecaster',
          label: '预报员说（表明有人在报告暴风雨）',
        },
        {
          value: 'hail',
          label: '暴风雨会带来冰雹（表明可能有冰雹）',
        },
        {
          value: 'one_meter',
          label: '和多达 1 米（需要提到一米）',
        },
        {
          value: 'rain',
          label: '雨（需要提到雨）',
        },
        {
          value: 'drop',
          label: '造成气温下降（表明气温将会下降）',
        },
        {
          value: 'fifteen',
          label: '15 摄氏度（需要提到下降 15 摄氏度）',
        },
        {
          value: 'stay_home',
          label: '建国决定待在家里（表明他决定呆在家）',
        },
        {
          value: 'take_off_coat',
          label: '他脱掉了外套（表明他脱掉了外面一层衣服）',
        },
        {
          value: 'sit_down',
          label: '坐下（表明他坐下）',
        },
        {
          value: 'tv_end',
          label: '看电视（结尾，评分栏写“需要表明看老电影”）',
        },
      ],
      sourcePageRef: '基线 P21',
      scoringDomain: 'immediate',
    },
    {
      code: 'immediate_theme',
      label: '即时回忆主题单元判定',
      sectionId: 'immediate',
      inputType: 'multi_choice',
      required: true,
      isDerived: false,
      patientVisible: false,
      informantOnly: false,
      allowCanvasUndo: false,
      options: [
        {
          value: 'man',
          label: '表明主人公是个男的',
        },
        {
          value: 'ready_to_leave',
          label: '表明主人公准备好要走了',
        },
        {
          value: 'forecast',
          label: '表明有个天气预报',
        },
        {
          value: 'storm_area',
          label: '表明该地区将迎来暴风雨',
        },
        {
          value: 'storm_duration',
          label: '表明暴风雨的持续时间',
        },
        {
          value: 'storm_details',
          label: '表明暴风雨的情况',
        },
        {
          value: 'stay_inside',
          label: '表明主人公决定呆在屋内',
        },
        {
          value: 'tv_end',
          label: '表明主人公决定看老电影（故事原文为“看电视”）',
        },
      ],
      sourcePageRef: '基线 P21',
      scoringDomain: 'immediate',
    },
    {
      code: 'delayed_story',
      label: '30 分钟后回忆故事单元判定',
      sectionId: 'delayed',
      inputType: 'multi_choice',
      required: true,
      isDerived: false,
      patientVisible: false,
      informantOnly: false,
      allowCanvasUndo: false,
      options: [
        {
          value: 'six',
          label: '6 点钟（需要提到 6 点钟）',
        },
        {
          value: 'monday',
          label: '星期一（需要提到周一）',
        },
        {
          value: 'evening',
          label: '晚上（需要提到晚上）',
        },
        {
          value: 'wang',
          label: '王（需要提到王）',
        },
        {
          value: 'jianguo',
          label: '建国（需要提到建国）',
        },
        {
          value: 'shenzhen',
          label: '深圳（需要提到深圳）',
        },
        {
          value: 'tv_start',
          label: '看电视（表明他正在看电视）',
        },
        {
          value: 'put_on_coat',
          label: '穿外套（表明他正在换衣服）',
        },
        {
          value: 'go_out',
          label: '出门（表明他正要出门）',
        },
        {
          value: 'forecast',
          label: '天气预报（表明有关于天气的报导）',
        },
        {
          value: 'changed_plan',
          label: '改变出行计划（表明出行计划的中断）',
        },
        {
          value: 'storm_warning',
          label: '提醒暴风雨（表明有暴风雨的提醒）',
        },
        {
          value: 'surroundings',
          label: '深圳周边地区（表明暴风雨将来临）',
        },
        {
          value: 'next_hours',
          label: '在未来 2-3 小时（意指两到三小时的短句）',
        },
        {
          value: 'until_morning',
          label: '持续到早上（表明暴风雨将持续到明天早上）',
        },
        {
          value: 'forecaster',
          label: '预报员说（表明有人在报告暴风雨）',
        },
        {
          value: 'hail',
          label: '暴风雨会带来冰雹（表明可能有冰雹）',
        },
        {
          value: 'one_meter',
          label: '和多达 1 米（需要提到一米）',
        },
        {
          value: 'rain',
          label: '雨（需要提到雨）',
        },
        {
          value: 'drop',
          label: '造成气温下降（表明气温将会下降）',
        },
        {
          value: 'fifteen',
          label: '15 摄氏度（需要提到下降 15 摄氏度）',
        },
        {
          value: 'stay_home',
          label: '建国决定待在家里（表明他决定呆在家）',
        },
        {
          value: 'take_off_coat',
          label: '他脱掉了外套（表明他脱掉了外面一层衣服）',
        },
        {
          value: 'sit_down',
          label: '坐下（表明他坐下）',
        },
        {
          value: 'tv_end',
          label: '看电视（结尾，评分栏写“需要表明看老电影”）',
        },
      ],
      sourcePageRef: '基线 P22',
      scoringDomain: 'delayed',
    },
    {
      code: 'delayed_theme',
      label: '30 分钟后回忆主题单元判定',
      sectionId: 'delayed',
      inputType: 'multi_choice',
      required: true,
      isDerived: false,
      patientVisible: false,
      informantOnly: false,
      allowCanvasUndo: false,
      options: [
        {
          value: 'man',
          label: '表明主人公是个男的',
        },
        {
          value: 'ready_to_leave',
          label: '表明主人公准备好要走了',
        },
        {
          value: 'forecast',
          label: '表明有个天气预报',
        },
        {
          value: 'storm_area',
          label: '表明该地区将迎来暴风雨',
        },
        {
          value: 'storm_duration',
          label: '表明暴风雨的持续时间',
        },
        {
          value: 'storm_details',
          label: '表明暴风雨的情况',
        },
        {
          value: 'stay_inside',
          label: '表明主人公决定呆在屋内',
        },
        {
          value: 'tv_end',
          label: '表明主人公决定看老电影（故事原文为“看电视”）',
        },
      ],
      sourcePageRef: '基线 P22',
      scoringDomain: 'delayed',
    },
    {
      code: 'immediate_story_score',
      label: '即时回忆故事单元得分',
      sectionId: 'immediate',
      inputType: 'computed_readonly',
      required: false,
      isDerived: true,
      patientVisible: false,
      informantOnly: false,
      allowCanvasUndo: false,
      sourcePageRef: '基线 P21',
      scoringDomain: 'immediate',
    },
    {
      code: 'immediate_theme_score',
      label: '即时回忆主题单元得分',
      sectionId: 'immediate',
      inputType: 'computed_readonly',
      required: false,
      isDerived: true,
      patientVisible: false,
      informantOnly: false,
      allowCanvasUndo: false,
      sourcePageRef: '基线 P21',
      scoringDomain: 'immediate',
    },
    {
      code: 'delayed_theme_score',
      label: '延迟回忆主题单元得分',
      sectionId: 'delayed',
      inputType: 'computed_readonly',
      required: false,
      isDerived: true,
      patientVisible: false,
      informantOnly: false,
      allowCanvasUndo: false,
      sourcePageRef: '基线 P22',
      scoringDomain: 'delayed',
    },
    {
      code: 'delayed_result',
      label: '最终得分（30 分钟后正确回忆的故事单元数，满分 25 分）',
      sectionId: 'delayed',
      inputType: 'computed_readonly',
      required: false,
      isDerived: true,
      patientVisible: false,
      informantOnly: false,
      allowCanvasUndo: false,
      sourcePageRef: '基线 P22',
      scoringDomain: 'delayed',
    },
  ],
  delayedTimers: [
    {
      timerId: 'logical_memory_30min',
      label: '逻辑记忆 30 分钟延迟回忆',
      triggerAfterItemCode: 'immediate_story',
      targetItemCode: 'delayed_story',
      delaySeconds: 1800,
      advanceWarnSeconds: 60,
    },
  ],
  sourcePdfPages: ['F1 p21', 'F1 p22'],
};
