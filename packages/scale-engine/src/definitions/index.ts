import type { ScaleCategory, ScaleDefinition } from '@ad/shared-types';
import { computeDefinitionChecksum } from '../checksum.js';
import { SCALE_CODES, type ScaleCode } from '../constants.js';
import { ADAS_COG_DEFINITION } from './adas_cog.js';
import { AVLT_DEFINITION } from './avlt.js';
import { BASELINE_PROFILE_DEFINITION } from './baseline_profile.js';
import { BNT_DEFINITION } from './bnt.js';
import { CDR_DEFINITION } from './cdr.js';
import { ECOG_DEFINITION } from './ecog.js';
import { ESS_DEFINITION } from './ess.js';
import { EXAM_DIAGNOSIS_DEFINITION } from './exam_diagnosis.js';
import { FAQ_DEFINITION } from './faq.js';
import { GDS15_DEFINITION } from './gds15.js';
import { HAMA14_DEFINITION } from './hama14.js';
import { HAMD17_DEFINITION } from './hamd17.js';
import { HANDEDNESS_DEFINITION } from './handedness.js';
import { LOGICAL_MEMORY_DEFINITION } from './logical_memory.js';
import { MES_DEFINITION } from './mes.js';
import { MMSE_DEFINITION } from './mmse.js';
import { MOCAB_DEFINITION } from './mocab.js';
import { NPI_DEFINITION } from './npi.js';
import { PRESENT_ILLNESS_DEFINITION } from './present_illness.js';
import { PSQI_DEFINITION } from './psqi.js';
import { RBDSQ_DEFINITION } from './rbdsq.js';
import { SCD_Q9_DEFINITION } from './scd_q9.js';
import { SCENARIO_DEFINITION } from './scenario.js';
import { STRUCTURED_INTERVIEW_DEFINITION } from './structured_interview.js';
import { STT_DEFINITION } from './stt.js';
import { VFT_DEFINITION } from './vft.js';

export {
  ADAS_COG_DEFINITION,
  AVLT_DEFINITION,
  BASELINE_PROFILE_DEFINITION,
  BNT_DEFINITION,
  CDR_DEFINITION,
  ECOG_DEFINITION,
  ESS_DEFINITION,
  EXAM_DIAGNOSIS_DEFINITION,
  FAQ_DEFINITION,
  GDS15_DEFINITION,
  HAMA14_DEFINITION,
  HAMD17_DEFINITION,
  HANDEDNESS_DEFINITION,
  LOGICAL_MEMORY_DEFINITION,
  MES_DEFINITION,
  MMSE_DEFINITION,
  MOCAB_DEFINITION,
  NPI_DEFINITION,
  PRESENT_ILLNESS_DEFINITION,
  PSQI_DEFINITION,
  RBDSQ_DEFINITION,
  SCD_Q9_DEFINITION,
  SCENARIO_DEFINITION,
  STRUCTURED_INTERVIEW_DEFINITION,
  STT_DEFINITION,
  VFT_DEFINITION,
};

export const SCALE_DEFINITION_MAP: Readonly<Record<ScaleCode, ScaleDefinition>> = {
  baseline_profile: BASELINE_PROFILE_DEFINITION,
  present_illness: PRESENT_ILLNESS_DEFINITION,
  exam_diagnosis: EXAM_DIAGNOSIS_DEFINITION,
  scd_q9: SCD_Q9_DEFINITION,
  structured_interview: STRUCTURED_INTERVIEW_DEFINITION,
  mmse: MMSE_DEFINITION,
  mocab: MOCAB_DEFINITION,
  cdr: CDR_DEFINITION,
  adas_cog: ADAS_COG_DEFINITION,
  avlt: AVLT_DEFINITION,
  bnt: BNT_DEFINITION,
  vft: VFT_DEFINITION,
  stt: STT_DEFINITION,
  logical_memory: LOGICAL_MEMORY_DEFINITION,
  mes: MES_DEFINITION,
  hamd17: HAMD17_DEFINITION,
  hama14: HAMA14_DEFINITION,
  gds15: GDS15_DEFINITION,
  npi: NPI_DEFINITION,
  faq: FAQ_DEFINITION,
  ecog: ECOG_DEFINITION,
  psqi: PSQI_DEFINITION,
  rbdsq: RBDSQ_DEFINITION,
  ess: ESS_DEFINITION,
  handedness: HANDEDNESS_DEFINITION,
  scenario: SCENARIO_DEFINITION,
};

/**
 * 按 7 大临床工作流排列的全部 26 张量表声明式定义（共 943 个字段）
 */
export const SCALE_DEFINITIONS: readonly ScaleDefinition[] = SCALE_CODES.map(
  (code) => SCALE_DEFINITION_MAP[code],
);

export function isScaleCode(value: string): value is ScaleCode {
  return Object.prototype.hasOwnProperty.call(SCALE_DEFINITION_MAP, value);
}

export function getScaleDefinition(scaleCode: string): ScaleDefinition | undefined {
  if (!isScaleCode(scaleCode)) return undefined;
  return SCALE_DEFINITION_MAP[scaleCode];
}

export function listScaleDefinitions(category?: ScaleCategory): readonly ScaleDefinition[] {
  if (!category) return SCALE_DEFINITIONS;
  return SCALE_DEFINITIONS.filter((def) => def.category === category);
}

export interface ScaleVersionSeed {
  readonly scaleCode: ScaleCode;
  readonly scaleName: string;
  readonly version: string;
  readonly schemaJson: Record<string, unknown>;
  readonly scoringRulesJson: Record<string, unknown>;
  readonly checksumSha256: string;
  readonly isActive: boolean;
}

/**
 * 生成可直接落库 scale_versions 表的标准化种子（带确定性 64 位 SHA-256 校验和）
 */
export function getScaleVersionSeed(scaleCode: ScaleCode): ScaleVersionSeed {
  const def = SCALE_DEFINITION_MAP[scaleCode];
  const scoringRulesJson: Record<string, unknown> = {
    scoringStrategy: def.scoringStrategy,
    maxScore: def.maxScore,
    delayedTimers: def.delayedTimers,
    supportsDualBlind: def.supportsDualBlind,
  };
  const schemaJson = def as unknown as Record<string, unknown>;
  return {
    scaleCode,
    scaleName: def.scaleName,
    version: def.version,
    schemaJson,
    scoringRulesJson,
    checksumSha256: computeDefinitionChecksum({ schemaJson, scoringRulesJson }),
    isActive: true,
  };
}

export function getAllScaleVersionSeeds(): readonly ScaleVersionSeed[] {
  return SCALE_CODES.map((code) => getScaleVersionSeed(code));
}
