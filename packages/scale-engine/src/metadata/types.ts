import type { EduLevelCode, ScaleEvaluationResult } from '@ad/shared-types';
import type { ScaleCode } from '../constants.js';

export type StimulusKind = 'line_art' | 'drawing_reference' | 'composite_visual' | 'attention_grid';

export interface StimulusAssetMeta {
  readonly stimulusAssetId: string;
  readonly scaleCode: ScaleCode;
  readonly label: string;
  readonly kind: StimulusKind;
  readonly itemCode: string;
  readonly patientVisible: boolean;
  readonly allowCanvasUndo: boolean;
  readonly timeLimitSeconds?: number;
  readonly sourcePageRef: string;
}

// --- 1. BNT-30 ---
export interface BntRecognitionOptionMeta {
  readonly code: string;
  readonly label: string;
  readonly isCorrect: boolean;
}

export interface BntCardMeta {
  readonly index: number;
  readonly itemId: string;
  readonly sourceNo: number;
  readonly stimulusAssetId: string;
  readonly name: string;
  readonly acceptedNames: readonly string[];
  readonly semanticCue: string;
  readonly phonemicCue: string;
  readonly recognitionOptions: readonly BntRecognitionOptionMeta[];
  readonly timeLimitSeconds: number;
  readonly fieldCodes: {
    readonly spontaneous: string;
    readonly semanticReply: string;
    readonly recognition: string;
  };
  readonly sourcePageRef: string;
}

export interface BntClinicalMeta {
  readonly scaleCode: 'bnt';
  readonly title: string;
  readonly perCardTimeLimitSeconds: number;
  readonly cueProgressionOrder: readonly ['spontaneous', 'semantic', 'phonemic', 'recognition'];
  readonly clinicianGuide: string;
  readonly cards: readonly BntCardMeta[];
  readonly educationCutoffs: readonly {
    readonly label: string;
    readonly minEduYears: number;
    readonly maxEduYears: number | null;
    readonly cutoffMaxInclusive: number;
  }[];
}

// --- 2. MoCA-B ---
export interface MocabRecallWordMeta {
  readonly code: string;
  readonly word: string;
  readonly categoryCue: string;
  readonly multipleChoiceCue: readonly [string, string, string];
}

export interface MocabEducationCutoffMeta {
  readonly eduLevel: EduLevelCode;
  readonly label: string;
  readonly eduYearsRange: string;
  readonly cutoffMaxInclusive: number;
  readonly explanation: string;
}

export interface MocabClinicalMeta {
  readonly scaleCode: 'mocab';
  readonly title: string;
  readonly recallWords: readonly MocabRecallWordMeta[];
  readonly immediateTrialFieldCodes: readonly [string, string];
  readonly delayedFieldCodes: {
    readonly free: string;
    readonly category: string;
    readonly multiple: string;
  };
  readonly stimuli: {
    readonly trail: StimulusAssetMeta & { readonly instruction: string };
    readonly visual: StimulusAssetMeta & {
      readonly instruction: string;
      readonly objects: readonly { readonly code: string; readonly label: string }[];
    };
    readonly animals: StimulusAssetMeta & {
      readonly instruction: string;
      readonly animals: readonly {
        readonly code: string;
        readonly label: string;
        readonly rejectNote: string;
      }[];
    };
    readonly attentionWhite: StimulusAssetMeta & {
      readonly instruction: string;
      readonly clinicianAnswerKey: string;
    };
    readonly attentionBlack: StimulusAssetMeta & {
      readonly instruction: string;
      readonly clinicianAnswerKey: string;
    };
  };
  readonly educationBonusPolicy: 'NO_EDUCATION_BONUS';
  readonly educationBonusNote: string;
  readonly educationCutoffs: readonly MocabEducationCutoffMeta[];
}

// --- 3. MMSE ---
export interface MmseSerial7StepMeta {
  readonly step: number;
  readonly itemCode: string;
  readonly promptLabel: string;
  readonly idealExpected: number;
  readonly ruleHint: string;
}

export interface MmseClinicalMeta {
  readonly scaleCode: 'mmse';
  readonly title: string;
  readonly threeWords: readonly [string, string, string];
  readonly serial7: {
    readonly startValue: number;
    readonly stepDelta: number;
    readonly chainRulePlainText: string;
    readonly steps: readonly MmseSerial7StepMeta[];
  };
  readonly pentagonDrawing: StimulusAssetMeta & {
    readonly instruction: string;
    readonly scoringCriteria: string;
  };
  readonly educationCutoffs: readonly {
    readonly label: string;
    readonly eduYearsRange: string;
    readonly cutoffMaxInclusive: number;
  }[];
}

// --- 4. AVLT-H ---
export type AvltCategoryCode = 'flowers' | 'occupations' | 'clothes';

export interface AvltWordMeta {
  readonly code: string;
  readonly order: number;
  readonly word: string;
  readonly categoryCode: AvltCategoryCode;
  readonly categoryLabel: string;
}

export interface AvltCategoryMeta {
  readonly categoryCode: AvltCategoryCode;
  readonly categoryLabel: string;
  readonly cueFieldCode: string;
  readonly wordCodes: readonly string[];
}

export interface AvltRecognitionWordMeta {
  readonly fieldCode: string;
  readonly column: 'left' | 'right';
  readonly row: number;
  readonly word: string;
  readonly isTarget: boolean;
  readonly correctAnswerCode: '1' | '0';
}

export interface AvltClinicalMeta {
  readonly scaleCode: 'avlt';
  readonly title: string;
  readonly words: readonly AvltWordMeta[];
  readonly categories: readonly AvltCategoryMeta[];
  readonly immediateTrials: readonly {
    readonly trial: 1 | 2 | 3;
    readonly label: string;
    readonly fieldCode: string;
  }[];
  readonly delayedTrials: readonly {
    readonly trial: 'n4' | 'n5';
    readonly label: string;
    readonly fieldCode: string;
    readonly delaySeconds: number;
    readonly timerId: string;
  }[];
  readonly recognitionWords: readonly AvltRecognitionWordMeta[];
  readonly ageCutoffs: readonly {
    readonly ageRange: string;
    readonly n5MaxInclusive: number;
    readonly n7MaxInclusive: number;
  }[];
}

// --- 5. CDR ---
export type CdrDomainKey = 'memory' | 'orientation' | 'judgment' | 'community' | 'home' | 'care';

export interface CdrDualComparePairMeta {
  readonly pairId: string;
  readonly domainKey: CdrDomainKey;
  readonly title: string;
  readonly informantFieldCodes: readonly string[];
  readonly patientFieldCodes: readonly string[];
  readonly patientFieldStartsBlank: boolean;
  readonly clinicianHint: string;
}

export interface CdrDomainAnchorMeta {
  readonly level: 0 | 0.5 | 1 | 2 | 3;
  readonly shortLabel: string;
  readonly plainAnchor: string;
  readonly originalAnchor: string;
  readonly hotkey: string;
}

export interface CdrDomainMeta {
  readonly domainKey: CdrDomainKey;
  readonly fieldCode: string;
  readonly title: string;
  readonly isPrimaryAxis: boolean;
  readonly anchors: readonly CdrDomainAnchorMeta[];
}

export interface CdrConflictGuideMeta {
  readonly ambiguityId: 'AMB-01';
  readonly headline: string;
  readonly plainExplanation: string;
  readonly clinicianActionSteps: readonly string[];
  readonly classicExamples: readonly {
    readonly label: string;
    readonly domains: readonly [number, number, number, number, number, number];
    readonly cdrSb: string;
    readonly conflictingRules: string;
  }[];
}

export interface CdrReadableConflictSummary {
  readonly hasConflict: boolean;
  readonly headline: string;
  readonly detail: string;
  readonly cdrSb: string | null;
  readonly candidateScores: readonly string[];
  readonly reviewerPrompt: string;
}

export interface CdrClinicalMeta {
  readonly scaleCode: 'cdr';
  readonly title: string;
  readonly privacyGuardNote: string;
  readonly dualComparePairs: readonly CdrDualComparePairMeta[];
  readonly domains: readonly CdrDomainMeta[];
  readonly amb01ConflictGuide: CdrConflictGuideMeta;
  readonly formatConflictReadable: (result: ScaleEvaluationResult) => CdrReadableConflictSummary;
}

// --- 6. ADAS-Cog ---
export interface AdasWordRecallItemMeta {
  readonly index: number;
  readonly word: string;
  readonly fieldCode: string;
}

export interface AdasWordRecallTrialMeta {
  readonly trialNumber: 1 | 2 | 3;
  readonly label: string;
  readonly derivedMissedCode: string;
  readonly words: readonly AdasWordRecallItemMeta[];
}

export interface AdasConstructionalFigureMeta extends StimulusAssetMeta {
  readonly figureNumber: 1 | 2 | 3 | 4;
  readonly criteria: string;
}

export interface AdasRecognitionWordMeta {
  readonly index: number;
  readonly word: string;
  readonly fieldCode: string;
  readonly isTarget: boolean;
  readonly visualStyle: 'shaded_target' | 'plain_distractor';
  readonly correctOptionCode: '1' | '0';
  readonly errorOptionCode: '1' | '0';
}

export interface AdasRecognitionTrialMeta {
  readonly trialNumber: 1 | 2 | 3;
  readonly label: string;
  readonly derivedTargetErrorsCode: string;
  readonly words: readonly AdasRecognitionWordMeta[];
}

export interface AdasQ8ReminderBandMeta {
  readonly score: 0 | 1 | 2 | 3 | 4 | 5;
  readonly minReminders: number;
  readonly maxReminders: number | null;
  readonly label: string;
}

export interface AdasCogClinicalMeta {
  readonly scaleCode: 'adas_cog';
  readonly title: string;
  readonly q1WordRecall: {
    readonly instruction: string;
    readonly exactFractionNote: string;
    readonly trials: readonly AdasWordRecallTrialMeta[];
  };
  readonly q4Constructional: {
    readonly fieldCode: 'q4_score';
    readonly instruction: string;
    readonly figures: readonly AdasConstructionalFigureMeta[];
    readonly scoreAnchors: readonly { readonly score: number; readonly label: string }[];
  };
  readonly q7WordRecognition: {
    readonly instruction: string;
    readonly scoringNote: string;
    readonly preLearningTargetWords: readonly string[];
    readonly trials: readonly AdasRecognitionTrialMeta[];
  };
  readonly q8ReminderLinkage: {
    readonly fieldCode: 'q8_score';
    readonly linkedFromSection: 'q7_word_recognition';
    readonly instruction: string;
    readonly bands: readonly AdasQ8ReminderBandMeta[];
  };
}

// --- 7 & 8. Baseline Profile & SCD-Q9 ---
export interface BaselineProfileClinicalMeta {
  readonly scaleCode: 'baseline_profile';
  readonly title: string;
  readonly reuseSummary: string;
  readonly reusedVisitFields: readonly string[];
  readonly conditionalGateFields: readonly {
    readonly parentFieldCode: string;
    readonly triggerValue: string;
    readonly label: string;
  }[];
}

export interface ScdQ9ClinicalMeta {
  readonly scaleCode: 'scd_q9';
  readonly title: string;
  readonly patientPrompt: string;
  readonly binaryItemCodes: readonly string[];
  readonly frequencyItemCodes: readonly string[];
  readonly positiveCutoffInclusive: number;
  readonly ambiguityNoteB05: string;
}

export type CoreScaleClinicalMeta =
  | BaselineProfileClinicalMeta
  | ScdQ9ClinicalMeta
  | MmseClinicalMeta
  | MocabClinicalMeta
  | BntClinicalMeta
  | AvltClinicalMeta
  | CdrClinicalMeta
  | AdasCogClinicalMeta;
