import {
  ANSWER_STATUSES,
  ANSWER_STATUS_LABELS,
  SCALE_CATEGORY_LABELS,
  type ClinicalBundleDefinition,
  type ScaleDefinition,
} from '@ad/shared-types';
import {
  CLINICAL_BUNDLES,
  DELAYED_RECALL_TIMERS,
  type GlobalDelayedTimerConfig,
} from './bundles.js';
import { CLINICAL_AMBIGUITY_REGISTRY, SCALE_ENGINE_VERSION } from './constants.js';
import { SCALE_DEFINITIONS } from './definitions/index.js';
import {
  ADAS_COG_CLINICAL_META,
  AVLT_CLINICAL_META,
  BNT_CLINICAL_META,
  CDR_CLINICAL_META,
  MMSE_CLINICAL_META,
  MOCAB_CLINICAL_META,
  STIMULUS_ASSET_CATALOG,
} from './metadata/index.js';

function escapeMdCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

/**
 * 从 26 张声明式量表定义自动生成完整 Markdown《临床量表数据字典》（零手工维护漂移）。
 */
export function generateDataDictionaryMarkdown(
  definitions: readonly ScaleDefinition[] = SCALE_DEFINITIONS,
  bundles: readonly ClinicalBundleDefinition[] = CLINICAL_BUNDLES,
  timers: readonly GlobalDelayedTimerConfig[] = DELAYED_RECALL_TIMERS,
): string {
  const totalFields = definitions.reduce((acc, d) => acc + d.items.length, 0);
  const derivedFields = definitions.reduce(
    (acc, d) => acc + d.items.filter((i) => i.isDerived).length,
    0,
  );
  const lines: string[] = [];

  lines.push('# 智衡 AD 认知评估平台 — 26 量表临床数据字典（自动生成）');
  lines.push('');
  lines.push(
    `> **引擎版本**：\`@ad/scale-engine@${SCALE_ENGINE_VERSION}\` ｜ **量表总数**：**${definitions.length}** 张 ｜ **标准字段总数**：**${totalFields}** 个（其中只读自动派生字段 ${derivedFields} 个）`,
  );
  lines.push(
    '> 本文档由 `packages/scale-engine/scripts/generate-data-dictionary.ts` 从声明式量表 Schema 自动生成，禁止手工修改。',
  );
  lines.push('');

  // 1. 10 态作答枚举
  lines.push('## 一、端云唯一 10 态作答/缺失枚举（`AnswerStatus`）');
  lines.push('');
  lines.push('| 枚举值 | 中文标签 | 临床与计分语义 |');
  lines.push('|---|---|---|');
  for (const st of ANSWER_STATUSES) {
    const desc =
      st === 'answered'
        ? '有效作答（包含患者答错所得的 0 分），参与计分与完卷统计'
        : '临床规范缺失态，严禁折算为 0 分；均值类量表自动从分子分母剔除';
    lines.push(`| \`${st}\` | ${ANSWER_STATUS_LABELS[st]} | ${desc} |`);
  }
  lines.push('');

  // 2. 3 套临床预设套餐
  lines.push('## 二、三套预设临床量表套餐（`ClinicalBundle`）');
  lines.push('');
  lines.push('| 套餐编码 | 名称 | 预计耗时 | 包含量表数 | 量表列表 |');
  lines.push('|---|---|---|---:|---|');
  for (const b of bundles) {
    lines.push(
      `| \`${b.bundleCode}\` | ${escapeMdCell(b.name)} | ${escapeMdCell(b.estimatedMinutesRange)} | ${b.scaleCodes.length} | ${b.scaleCodes.map((c) => `\`${c}\``).join('、')} |`,
    );
  }
  lines.push('');

  // 3. 跨表延时回忆提醒
  lines.push('## 三、跨表延时回忆提醒配置（`DelayedTimerConfig`）');
  lines.push('');
  lines.push('| 提醒 ID | 所属量表 | 名称 | 触发锚点题项 | 目标题项 | 延迟时长 | 提前预警 |');
  lines.push('|---|---|---|---|---|---:|---:|');
  for (const t of timers) {
    lines.push(
      `| \`${t.timerId}\` | \`${t.scaleCode}\` | ${escapeMdCell(t.label)} | \`${t.triggerAfterItemCode}\` | \`${t.targetItemCode}\` | ${t.delaySeconds / 60} 分钟 (${t.delaySeconds}s) | ${t.advanceWarnSeconds}s |`,
    );
  }
  lines.push('');

  // 4. 26 表总览目录
  lines.push('## 四、26 张临床量表总览');
  lines.push('');
  lines.push(
    '| 序号 | 编码 | 量表名称 | 临床主题 | 计分策略 | 满分 | 字段数 | 必填项 | 派生项 | 原件页码 |',
  );
  lines.push('|---:|---|---|---|---|---:|---:|---:|---:|---|');
  definitions.forEach((def, idx) => {
    const reqCount = def.items.filter((i) => !i.isDerived && i.required).length;
    const derCount = def.items.filter((i) => i.isDerived).length;
    lines.push(
      `| ${idx + 1} | \`${def.scaleCode}\` | ${escapeMdCell(def.scaleName)} | ${SCALE_CATEGORY_LABELS[def.category]} | \`${def.scoringStrategy}\` | ${def.maxScore ?? '—'} | ${def.items.length} | ${reqCount} | ${derCount} | ${escapeMdCell(def.sourcePdfPages.join(', '))} |`,
    );
  });
  lines.push('');

  // 5. 12 项临床歧义台账
  lines.push('## 五、12 项原件临床歧义与引擎安全处置（AMB-01 至 AMB-12）');
  lines.push('');
  lines.push('| 编号 | 量表 | 原件定位 | 歧义说明 | 引擎安全策略 |');
  lines.push('|---|---|---|---|---|');
  for (const amb of CLINICAL_AMBIGUITY_REGISTRY) {
    lines.push(
      `| \`${amb.id}\` | \`${amb.scaleCode}\` | ${escapeMdCell(amb.sourceRef)} | ${escapeMdCell(amb.summary)} | ${escapeMdCell(amb.safePolicy)} |`,
    );
  }
  lines.push('');

  // 6. Phase 1 核心量表专属临床元数据与离线刺激图清单
  lines.push('## 六、核心量表专属临床元数据与离线刺激图清单（Phase 1）');
  lines.push('');
  lines.push(
    `- **离线刺激图总计**：**${STIMULUS_ASSET_CATALOG.length}** 项（BNT 30 张 \`bnt-01\`..\`bnt-30\`、MMSE \`mmse-pentagons\`、MoCA-B \`mocab-trail\`/\`mocab-vis\`/\`mocab-animals\`/\`mocab-att-white\`/\`mocab-att-black\`、ADAS Q4 \`adas-circle\`/\`adas-rectangles\`/\`adas-diamond\`/\`adas-cube\`）`,
  );
  lines.push(
    `- **BNT-30 词卡与提示链**：共 ${BNT_CLINICAL_META.cards.length} 题（自发 → 语义提示 → 音位提示 → 三选一辨认，每题限时 ${BNT_CLINICAL_META.perCardTimeLimitSeconds}s）`,
  );
  lines.push(
    `- **MoCA-B 5 词与华山截断**：${MOCAB_CLINICAL_META.recallWords.map((w) => w.word).join('、')}；截断 \`<=6年:19\` / \`7-12年:22\` / \`>12年:24\`（不加教育补分）`,
  );
  lines.push(
    `- **MMSE 减 7 链与画图**：${MMSE_CLINICAL_META.serial7.startValue} 连续减 ${MMSE_CLINICAL_META.serial7.stepDelta}（5 步链式判分）+ \`${MMSE_CLINICAL_META.pentagonDrawing.stimulusAssetId}\`（正式禁撤销）`,
  );
  lines.push(
    `- **AVLT-H 12 词（3 类）**：${AVLT_CLINICAL_META.categories.map((c) => `${c.categoryLabel}（${c.wordCodes.map((wc) => AVLT_CLINICAL_META.words.find((w) => w.code === wc)?.word ?? wc).join('、')}）`).join('；')}`,
  );
  lines.push(
    `- **CDR 双路对照与六域锚点**：${CDR_CLINICAL_META.dualComparePairs.length} 组家属/患者对照栏 + ${CDR_CLINICAL_META.domains.length} 域 × 5 档（0/0.5/1/2/3）通俗锚点 + AMB-01 冲突可读解释`,
  );
  lines.push(
    `- **ADAS-Cog 词阵与临摹**：Q1 三轮 × 10 词、Q4 四图（${ADAS_COG_CLINICAL_META.q4Constructional.figures.map((f) => `\`${f.stimulusAssetId}\``).join('/')}）、Q7 三轮 × 24 词（12 底纹目标 + 12 干扰）联动 Q8 提醒阶梯`,
  );
  lines.push('');

  // 7. 逐表 943 字段明细
  lines.push('## 七、全量 26 表逐字段字典（943 字段）');
  lines.push('');
  for (const def of definitions) {
    lines.push(`### ${def.scaleCode} — ${def.scaleName}（${def.items.length} 字段）`);
    lines.push('');
    lines.push(
      `- **分类**：${SCALE_CATEGORY_LABELS[def.category]} ｜ **计分策略**：\`${def.scoringStrategy}\` ｜ **作答角色**：\`${def.respondentRole}\` ｜ **双盲**：${def.supportsDualBlind ? '是' : '否'} ｜ **患者屏**：${def.supportsPatientScreen ? '是' : '否'} ｜ **家属扫码**：${def.supportsInformantQr ? '是' : '否'}`,
    );
    lines.push('');
    lines.push('| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |');
    lines.push('|---|---|---|---:|---:|---|---|---|');
    for (const item of def.items) {
      const skipStr =
        item.skipWhen && item.skipWhen.length > 0
          ? item.skipWhen
              .map((c) => `${c.sourceItemCode} ${c.operator} ${JSON.stringify(c.value ?? '')}`)
              .join(' OR ')
          : '—';
      let rangeOrOpts = '—';
      if (item.options && item.options.length > 0) {
        const preview = item.options.slice(0, 5).map((o) => `${String(o.value)}:${o.label}`);
        rangeOrOpts =
          preview.join(' / ') + (item.options.length > 5 ? ` …(共${item.options.length}项)` : '');
      } else if (item.min !== undefined || item.max !== undefined) {
        rangeOrOpts = `[${item.min ?? ''}..${item.max ?? ''}]${item.unit ? ` ${item.unit}` : ''}`;
      } else if (item.unit) {
        rangeOrOpts = `单位:${item.unit}`;
      }
      lines.push(
        `| \`${item.code}\` | ${escapeMdCell(item.label)} | \`${item.inputType}\` | ${item.required ? '是' : '否'} | ${item.isDerived ? '是' : '否'} | ${escapeMdCell(skipStr)} | ${escapeMdCell(rangeOrOpts)} | ${escapeMdCell(item.sourcePageRef ?? '—')} |`,
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}
