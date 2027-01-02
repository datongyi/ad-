import { describe, expect, it } from 'vitest';
import {
  ANSWER_STATUSES,
  ClinicalBundleDefinitionSchema,
  ScaleDefinitionSchema,
  ScaleEvaluationResultSchema,
} from '@ad/shared-types';
import {
  CLINICAL_AMBIGUITY_REGISTRY,
  CLINICAL_BUNDLES,
  DELAYED_RECALL_TIMERS,
  SCALE_CODES,
  SCALE_DEFINITIONS,
  SCALE_ENGINE_VERSION,
  computeDelayedTimerSchedule,
  evaluateScale,
  generateDataDictionaryMarkdown,
  getAllScaleVersionSeeds,
  getClinicalBundle,
  getDelayedTimersForScale,
  getScaleDefinition,
  listScaleDefinitions,
  sha256Hex,
} from '../index.js';

describe('26 量表目录与 Schema 完整性校验（943 字段真源）', () => {
  it('注册恰好 26 张量表且精确包含 943 个字段，每张表均通过 Zod ScaleDefinitionSchema 校验', () => {
    expect(SCALE_CODES).toHaveLength(26);
    expect(SCALE_DEFINITIONS).toHaveLength(26);

    let totalFields = 0;
    const seenScaleCodes = new Set<string>();

    for (const def of SCALE_DEFINITIONS) {
      expect(seenScaleCodes.has(def.scaleCode)).toBe(false);
      seenScaleCodes.add(def.scaleCode);

      const parsed = ScaleDefinitionSchema.parse(def);
      expect(parsed.scaleCode).toBe(def.scaleCode);

      // 每张表内部 item code 必须唯一，sectionId 必须存在
      const sectionIds = new Set(def.sections.map((s) => s.id));
      const itemCodes = new Set<string>();
      for (const item of def.items) {
        expect(itemCodes.has(item.code)).toBe(false);
        itemCodes.add(item.code);
        expect(sectionIds.has(item.sectionId)).toBe(true);
      }

      // 所有 skipWhen 的 sourceItemCode 必须引用本表合法题项
      for (const item of def.items) {
        for (const cond of item.skipWhen ?? []) {
          expect(itemCodes.has(cond.sourceItemCode)).toBe(true);
        }
      }

      totalFields += def.items.length;
    }

    expect(totalFields).toBe(943);
  });

  it('7 大临床主题分类统计准确（3+2+4+6+4+5+2 = 26）', () => {
    expect(listScaleDefinitions('baseline_history')).toHaveLength(3);
    expect(listScaleDefinitions('scd_screening')).toHaveLength(2);
    expect(listScaleDefinitions('core_cognition')).toHaveLength(4);
    expect(listScaleDefinitions('neuropsych_specific')).toHaveLength(6);
    expect(listScaleDefinitions('mood_neuropsych')).toHaveLength(4);
    expect(listScaleDefinitions('function_sleep')).toHaveLength(5);
    expect(listScaleDefinitions('handedness_context')).toHaveLength(2);
    expect(listScaleDefinitions()).toHaveLength(26);
  });

  it('3 套临床预设组合套餐（screening_basic / memory_clinic_std / research_full_26）通过校验', () => {
    expect(CLINICAL_BUNDLES).toHaveLength(3);
    for (const bundle of CLINICAL_BUNDLES) {
      ClinicalBundleDefinitionSchema.parse(bundle);
      for (const sc of bundle.scaleCodes) {
        expect(getScaleDefinition(sc)).toBeDefined();
      }
    }

    expect(getClinicalBundle('screening_basic').scaleCodes).toEqual([
      'baseline_profile',
      'scd_q9',
      'mmse',
      'mocab',
      'gds15',
      'faq',
    ]);
    expect(getClinicalBundle('memory_clinic_std').scaleCodes).toHaveLength(12);
    expect(getClinicalBundle('research_full_26').scaleCodes).toHaveLength(26);
  });

  it('跨表延时回忆提醒配置准确（AVLT 5/20 分钟、逻辑记忆 30 分钟）并支持纯函数倒计时调度', () => {
    expect(DELAYED_RECALL_TIMERS).toHaveLength(3);
    expect(getDelayedTimersForScale('avlt').map((t) => t.delaySeconds)).toEqual([300, 1200]);
    expect(getDelayedTimersForScale('logical_memory').map((t) => t.delaySeconds)).toEqual([1800]);

    const avlt5 = DELAYED_RECALL_TIMERS[0]!;
    const triggerAt = '2026-05-01T09:00:00.000Z';

    const pending = computeDelayedTimerSchedule(avlt5, triggerAt, '2026-05-01T09:02:00.000Z');
    expect(pending.status).toBe('pending');
    expect(pending.remainingSeconds).toBe(180);

    const warning = computeDelayedTimerSchedule(avlt5, triggerAt, '2026-05-01T09:04:15.000Z');
    expect(warning.status).toBe('warning');
    expect(warning.remainingSeconds).toBe(45);

    const due = computeDelayedTimerSchedule(avlt5, triggerAt, '2026-05-01T09:05:00.000Z');
    expect(due.status).toBe('due');
    expect(due.remainingSeconds).toBe(0);

    // 休息暂停 120 秒顺延到期时间
    const paused = computeDelayedTimerSchedule(avlt5, triggerAt, '2026-05-01T09:05:00.000Z', 120);
    expect(paused.status).toBe('pending');
    expect(paused.remainingSeconds).toBe(120);

    const overdue = computeDelayedTimerSchedule(avlt5, triggerAt, '2026-05-01T09:07:00.000Z');
    expect(overdue.status).toBe('overdue');
  });

  it('SHA-256 与 scale_versions 种子校验和确定性一致（含 FIPS 180-4 标准向量验证）', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');

    const seedsA = getAllScaleVersionSeeds();
    const seedsB = getAllScaleVersionSeeds();
    expect(seedsA).toHaveLength(26);
    seedsA.forEach((seed, idx) => {
      expect(seed.checksumSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(seed.checksumSha256).toBe(seedsB[idx]!.checksumSha256);
    });
  });

  it('全部 26 表空作答均通过 ScaleEvaluationResultSchema 且严格判未完卷（totalScore=null）', () => {
    for (const def of SCALE_DEFINITIONS) {
      const res = evaluateScale(def, []);
      ScaleEvaluationResultSchema.parse(res);
      expect(res.engineVersion).toBe(SCALE_ENGINE_VERSION);
      expect(res.totalScore).toBeNull();
      expect(res.completion.isComplete).toBe(false);
      expect(res.completion.missingRequiredItems.length).toBeGreaterThan(0);
    }
  });

  it('Markdown 数据字典自动生成器覆盖全部 26 表、943 字段、10 态与 12 项临床歧义', () => {
    const md = generateDataDictionaryMarkdown();
    expect(md).toContain('**26** 张');
    expect(md).toContain('**943** 个');
    for (const status of ANSWER_STATUSES) {
      expect(md).toContain(`\`${status}\``);
    }
    for (const amb of CLINICAL_AMBIGUITY_REGISTRY) {
      expect(md).toContain(`\`${amb.id}\``);
    }
    for (const code of SCALE_CODES) {
      expect(md).toContain(`### ${code} —`);
    }
  });
});
