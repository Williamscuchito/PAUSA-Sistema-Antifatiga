export type CognitiveTestType = 'pvt' | 'stroop' | 'gonogo' | 'nback' | 'kss';

export type InputDeviceType = 'desktop' | 'mobile';
export type InputMethod = 'keyboard' | 'mouse' | 'touch';
export type RestedSelfReport = 'rested' | 'normal' | 'tired';
export type NBackDifficulty = 1 | 2 | 3;

export interface PVTMetrics {
  meanRtMs: number;
  medianRtMs: number;
  p90RtMs: number;
  rtStdDevMs: number;
  rtMadMs: number;
  slowResponsesCount: number;
  slowThresholdMs: number;
  slowThresholdSource: 'personal_baseline' | 'provisional_default';
  omissionsCount: number;
  anticipationsCount: number;
  validTrialsCount: number;
  totalTrials: number;
  trialRtsMs: number[];
}

export interface StroopMetrics {
  meanRtMs: number;
  medianRtMs: number;
  accuracyPct: number;
  correctCount: number;
  errorsCount: number;
  omissionsCount: number;
  congruentMeanRtMs: number;
  congruentMedianRtMs: number;
  incongruentMeanRtMs: number;
  incongruentMedianRtMs: number;
  interferenceEffectMs: number;
  totalTrials: number;
}

export interface GoNoGoMetrics {
  goMeanRtMs: number;
  goMedianRtMs: number;
  goCorrectCount: number;
  goOmissionsCount: number;
  noGoCorrectInhibitionsCount: number;
  noGoImpulsiveErrorsCount: number;
  accuracyPct: number;
  goTotalTrials: number;
  noGoTotalTrials: number;
}

export interface NBackMetrics {
  difficulty: NBackDifficulty;
  accuracyPct: number;
  hitsCount: number;
  correctRejectionsCount: number;
  falseAlarmsCount: number;
  missesCount: number;
  omissionsCount: number;
  meanRtMs: number;
  medianRtMs: number;
  totalScoredTrials: number;
  targetMatchesCount: number;
}

export interface KSSMetrics {
  score: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  label: string;
  context: 'standalone' | 'battery_pre' | 'battery_post';
}

export interface CognitiveTestResultBase {
  id: string;
  testType: CognitiveTestType;
  startedAt: number;
  completedAt: number;
  durationMs: number;
  dateISO: string;
  valid: boolean;
  invalidationReason?: 'tab_hidden' | 'cancelled' | 'incomplete';
  restedSelfReport: RestedSelfReport;
  sessionBucketId: string;
  deviceType: InputDeviceType;
  inputMethod: InputMethod;
  isSimulated: boolean;
  linkedSessionId?: string;
  batteryId?: string;
}

export type CognitiveTestResult =
  | (CognitiveTestResultBase & { testType: 'pvt'; metrics: PVTMetrics })
  | (CognitiveTestResultBase & { testType: 'stroop'; metrics: StroopMetrics })
  | (CognitiveTestResultBase & { testType: 'gonogo'; metrics: GoNoGoMetrics })
  | (CognitiveTestResultBase & { testType: 'nback'; metrics: NBackMetrics })
  | (CognitiveTestResultBase & { testType: 'kss'; metrics: KSSMetrics });

export type BaselineComparisonStatus =
  | 'insufficient'
  | 'habitual'
  | 'mild_variation'
  | 'relevant_change';

export interface PersonalBaseline {
  testType: CognitiveTestType;
  deviceType: InputDeviceType;
  inputMethod: InputMethod;
  difficulty?: NBackDifficulty;
  sufficient: boolean;
  validEvaluationsCount: number;
  distinctSessionsCount: number;
  requiredSessions: number;
  primaryMetricName: string;
  primaryMetricUnit: string;
  medianPrimary: number | null;
  madPrimary: number | null;
  secondaryMetricName?: string;
  secondaryMedian?: number | null;
  secondaryMad?: number | null;
  familiarizationExcluded: boolean;
  restedEvaluationsUsed: number;
}

export interface BaselineComparison {
  status: BaselineComparisonStatus;
  direction: 'better' | 'similar' | 'worse' | 'unknown';
  zRobust: number | null;
  isRepeatedPattern: boolean;
  deltaValue: number | null;
  deltaLabel: string;
  baseline: PersonalBaseline;
  summary: string;
}

export interface CognitiveDimensionAssessment {
  status: BaselineComparisonStatus;
  evaluatedTestsCount: number;
  testsWithBaselineCount: number;
  unfavorableTestsCount: number;
  repeatedPatternTests: CognitiveTestType[];
  latestByTest: Partial<Record<CognitiveTestType, CognitiveTestResult>>;
  comparisonsByTest: Partial<Record<CognitiveTestType, BaselineComparison>>;
  latestKssScore: number | null;
  latestKssTimestamp: number | null;
  headline: string;
  explanation: string;
  recommendationTitle: string;
  recommendationDetail: string;
  priorityBreakSuggested: boolean;
  highSleepinessAlert: boolean;
  /**
   * Optional transparent experimental adjustment (only applied when user opts in via Settings).
   * Explicitly NOT a validated clinical weighting.
   */
  experimentalScoreDelta: number;
  updatedAt: number;
}

export interface CompleteBatteryStep {
  id: string;
  testType: CognitiveTestType;
  label: string;
  kssContext?: 'battery_pre' | 'battery_post';
  status: 'pending' | 'active' | 'completed' | 'skipped';
  resultId?: string;
}
