import assert from 'node:assert/strict';
import { SCALE_CODES, SCALE_ENGINE_VERSION } from '@ad/scale-engine';
import { ANSWER_STATUSES } from '@ad/shared-types';
import { parseAuthoritativeCohortCsv } from './cohort-importer.js';
import { CANONICAL_26_SCALES } from './norms.js';
import { generateDemoCohortDataset, generateGolden60Dataset } from './synthetic-generator.js';

function main(): void {
  const golden = generateGolden60Dataset();
  assert.equal(golden.engineVersion, SCALE_ENGINE_VERSION);
  assert.equal(golden.stats.assessmentCount, 60, '黄金回归集必须严格包含 60 份评估');
  assert.equal(
    golden.stats.coveredScaleCodes.length,
    SCALE_CODES.length,
    '必须覆盖全部 26 张规范量表',
  );
  assert.ok(golden.stats.cdrAmb01Count >= 1, '黄金回归集必须包含 CDR AMB-01 冲突病例');

  const seenStatuses = new Set<string>();
  for (const p of golden.patients) {
    for (const v of p.visits) {
      for (const a of v.assessments) {
        for (const ans of a.answers) seenStatuses.add(ans.answerStatus);
      }
    }
  }
  for (const st of ANSWER_STATUSES) {
    assert.ok(seenStatuses.has(st), `缺少 10 态枚举: ${st}`);
  }

  const demo = generateDemoCohortDataset({ patientCount: 1000 });
  assert.equal(demo.stats.patientCount, 1000);
  assert.ok(demo.stats.visitCount > 1800);
  assert.ok(demo.stats.cdrAmb01Count > 0);
  assert.ok(demo.stats.conflictCount > 0);

  const metaMap = new Map(CANONICAL_26_SCALES.map((m) => [m.scaleCode, m]));
  for (const p of demo.patients) {
    for (const v of p.visits) {
      for (const a of v.assessments) {
        assert.equal(a.engineVersion, SCALE_ENGINE_VERSION);
        const meta = metaMap.get(a.scaleCode);
        assert.ok(meta);
        if (a.totalScore !== null && meta.maxScore !== null) {
          const scoreNum = Number(a.totalScore);
          assert.ok(
            Number.isFinite(scoreNum) && scoreNum >= meta.minScore && scoreNum <= meta.maxScore,
            `检出非法临床分值 ${a.scaleCode}=${a.totalScore}`,
          );
        }
      }
    }
  }

  const adniRes = parseAuthoritativeCohortCsv(
    'RID,VISCODE,AGE,PTGENDER,PTEDUCAT,MMSE,MOCA,姓名\n1001,bl,74,F,12,26,22,张三',
    'adni',
  );
  assert.deepEqual(adniRes.blockedPiiColumns, ['姓名']);

  console.log(
    JSON.stringify(
      {
        status: 'ALL_PHASE1_DATASET_CHECKS_PASSED',
        engineVersion: SCALE_ENGINE_VERSION,
        golden: golden.stats,
        demo1000: demo.stats,
      },
      null,
      2,
    ),
  );
}

main();
