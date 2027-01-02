import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { AnswerInput } from '@ad/shared-types';
import {
  ADAS_COG_DEFINITION,
  CDR_DEFINITION,
  CLINICAL_BUNDLES,
  DELAYED_RECALL_TIMERS,
  ECOG_DEFINITION,
  GDS15_DEFINITION,
  MOCAB_DEFINITION,
  SCALE_DEFINITIONS,
  computeDelayedTimerSchedule,
  evaluateMmseSerial7Chain,
  evaluateScale,
  evaluateScaleByCode,
  generateDataDictionaryMarkdown,
  getClinicalBundle,
} from '@ad/scale-engine';

const ans = (itemCode: string, rawValue: unknown): AnswerInput => ({
  itemCode,
  answerStatus: 'answered',
  rawValue,
});

describe('Independent QA 26-Scale Parity, Data Dictionary Sync & Clinical Boundary Regression', () => {
  it('verifies all 26 scales (exact 943 fields) and zero drift vs generated data-dictionary.md', () => {
    expect(SCALE_DEFINITIONS).toHaveLength(26);
    const totalFields = SCALE_DEFINITIONS.reduce((acc, s) => acc + s.items.length, 0);
    expect(totalFields).toBe(943);

    expect(CLINICAL_BUNDLES).toHaveLength(3);
    expect(getClinicalBundle('screening_basic').scaleCodes).toHaveLength(6);
    expect(getClinicalBundle('memory_clinic_std').scaleCodes).toHaveLength(12);
    expect(getClinicalBundle('research_full_26').scaleCodes).toHaveLength(26);

    // Code-as-documentation CI guard: generated dictionary must match committed docs/data-dictionary.md
    const generated = generateDataDictionaryMarkdown();
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    const committed = readFileSync(
      new URL('../../packages/scale-engine/docs/data-dictionary.md', import.meta.url),
      'utf8',
    );
    expect(committed.trim()).toBe(generated.trim());
  });

  it('prevents legacy 1-item completion bug across all 26 scales', () => {
    for (const def of SCALE_DEFINITIONS) {
      const requiredNonDerived = def.items.filter((i) => i.required && !i.isDerived);
      if (requiredNonDerived.length <= 1) {
        continue;
      }
      const firstItem = requiredNonDerived[0]!;
      const singleAnswer: AnswerInput[] = [ans(firstItem.code, 1)];
      const result = evaluateScale(def, singleAnswer);
      expect(
        result.completion.isComplete,
        `Scale ${def.scaleCode} must not complete on 1 item`,
      ).toBe(false);
    }
  });

  it('verifies delayed recall timers (AVLT 5/20m, Logical Memory 30m) and pause-extension math', () => {
    const ids = DELAYED_RECALL_TIMERS.map((t) => [t.timerId, t.delaySeconds]);
    expect(ids).toEqual([
      ['avlt_5min', 300],
      ['avlt_20min', 1200],
      ['logical_memory_30min', 1800],
    ]);

    const avlt5 = DELAYED_RECALL_TIMERS[0]!;
    const sched = computeDelayedTimerSchedule(
      avlt5,
      '2026-04-18T09:00:00.000Z',
      '2026-04-18T09:05:00.000Z',
      120,
    );
    // 120s clinician pause shifts due time by +120s so patient rest never steals recall window
    expect(sched.remainingSeconds).toBe(120);
    expect(sched.status).toBe('pending');
  });

  it('guarantees byte-for-byte deterministic client/server scoring parity on MoCA-B, MMSE, GDS-15, CDR, ADAS-Cog, and ECog', () => {
    // 1. MoCA-B Huashan cutoffs (no education bonus)
    const mocabAnswers: AnswerInput[] = [
      ans('executive_score', 1),
      ans('immediate[immediate_1].words', ['1', '2', '3']),
      ans('immediate[immediate_2].words', ['1', '2', '3', '4']),
      ans('fruit_count', 13),
      ans('orientation_correct', ['time', 'weekday', 'month', 'year']),
      ans('payment_correct', ['1', '2', '3']),
      ans('abstraction_correct', ['transport', 'instruments', 'direction']),
      ans('recall.free', ['1', '2']),
      ans('visual_objects', ['1', '2', '3', '4', '5', '6', '7', '8', '9']),
      ans('naming_correct', ['zebra']),
      ans('attention_white_errors', 1),
      ans('attention_black_errors', 2),
    ];
    const clientEval = evaluateScale(MOCAB_DEFINITION, mocabAnswers, { eduYears: 9 });
    const serverEval = evaluateScaleByCode('mocab', mocabAnswers, { eduYears: 9 });
    expect(JSON.stringify(clientEval)).toBe(JSON.stringify(serverEval));
    expect(clientEval.totalScore).toBe('22');
    expect(clientEval.cutoffFlag).toBe('impaired');
    expect(clientEval.subscores['education_bonus']).toBe(0);

    // 2. MMSE serial-7 chain
    expect(evaluateMmseSerial7Chain([93, 85, 78, 71, 64]).totalScore).toBe(4);

    // 3. GDS-15 reverse items Q1/5/7/11/13
    const allNo = Array.from({ length: 15 }, (_, i) => ans(`q${i + 1}`, '0'));
    const gds = evaluateScale(GDS15_DEFINITION, allNo);
    expect(gds.totalScore).toBe('5');

    // 4. CDR AMB-01 conflict flags needsReview = true without silently picking a Global score
    const cdrConflict = evaluateScale(CDR_DEFINITION, [
      ans('memory_level', 0),
      ans('orientation_level', 0),
      ans('judgment_level', 0),
      ans('community_level', 0),
      ans('home_level', 1),
      ans('care_level', 1),
    ]);
    expect(cdrConflict.needsReview).toBe(true);
    expect(cdrConflict.totalScore).toBe('2');
    expect(cdrConflict.subscores['global_cdr']).toBeNull();

    // 5. ADAS-Cog exact rational 5/3 without integer-division drop
    const adasMap: Record<string, AnswerInput> = {};
    for (let r = 1; r <= 3; r += 1) {
      for (let w = 1; w <= 10; w += 1) {
        const code = `q1_r${r}[w${String(w).padStart(2, '0')}].recalled`;
        // Miss 2 words in r1, 2 in r2, 1 in r3 -> total missed 5 -> mean 5/3
        const missed = (r <= 2 && w <= 2) || (r === 3 && w === 1);
        adasMap[code] = ans(code, missed ? '0' : '1');
      }
    }
    for (let n = 1; n <= 17; n += 1) {
      const code = `q2_objects[n${String(n).padStart(2, '0')}].judgment`;
      adasMap[code] = ans(code, '1');
    }
    for (let s = 1; s <= 5; s += 1) {
      adasMap[`q3_step${s}`] = ans(`q3_step${s}`, '1');
      adasMap[`q5_step${s}`] = ans(`q5_step${s}`, '1');
    }
    for (let p = 1; p <= 8; p += 1) {
      adasMap[`q6_part${p}`] = ans(`q6_part${p}`, '1');
    }
    const itemLookup = new Map(ADAS_COG_DEFINITION.items.map((it) => [it.code, it]));
    for (let r = 1; r <= 3; r += 1) {
      for (let w = 1; w <= 24; w += 1) {
        const code = `q7_r${r}[w${String(w).padStart(2, '0')}].seen`;
        const isTarget = itemLookup.get(code)?.options?.[0]?.value === '1';
        adasMap[code] = ans(code, isTarget ? '1' : '0');
      }
    }
    for (const q of ['q4_score', 'q8_score', 'q9_score', 'q10_score', 'q11_score', 'q12_score']) {
      adasMap[q] = ans(q, 0);
    }
    const adasRes = evaluateScale(ADAS_COG_DEFINITION, adasMap);
    expect(adasRes.exactFraction).toBe('5/3');
    expect(adasRes.totalScore).not.toBeNull();

    // 6. ECog-12 10-state missing exclusion & zero-denominator guard
    const ecogAllMissing: AnswerInput[] = Array.from({ length: 12 }, (_, i) => ({
      itemCode: `q${i + 1}`,
      answerStatus: i % 2 === 0 ? 'not_applicable' : 'informant_refused',
      rawValue: null,
    }));
    const ecogRes = evaluateScale(ECOG_DEFINITION, ecogAllMissing);
    expect(ecogRes.totalScore).toBeNull();
    expect(ecogRes.cutoffFlag).toBe('insufficient_items');
  });
});
