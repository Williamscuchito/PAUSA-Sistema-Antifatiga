import {
  BaselineComparison,
  CognitiveTestResult,
  CognitiveTestType,
  InputDeviceType,
  InputMethod,
  NBackDifficulty,
  PersonalBaseline,
} from '../types/cognitive';
import { mad, median } from './cognitiveScoring';

export const MIN_SESSIONS_FOR_BASELINE = 3;

export function getRemainingSessionsForBaseline(
  baseline: Pick<PersonalBaseline, 'distinctSessionsCount' | 'requiredSessions'>
): number {
  return Math.max(0, baseline.requiredSessions - baseline.distinctSessionsCount);
}

export function formatBaselineRemainingLabel(
  baseline: Pick<PersonalBaseline, 'sufficient' | 'distinctSessionsCount' | 'requiredSessions'>
): string {
  if (baseline.sufficient) {
    return `Referencia activa (${baseline.distinctSessionsCount} sesiones independientes)`;
  }
  const remaining = getRemainingSessionsForBaseline(baseline);
  if (remaining === 1) {
    return `Preliminar · Falta 1 sesión independiente (${baseline.distinctSessionsCount}/${baseline.requiredSessions})`;
  }
  return `Preliminar · Faltan ${remaining} sesiones independientes (${baseline.distinctSessionsCount}/${baseline.requiredSessions})`;
}

interface PrimaryMetricExtractor {
  name: string;
  unit: string;
  higherIsWorse: boolean;
  minMadFloor: number;
  extract: (r: CognitiveTestResult) => number;
  secondaryName?: string;
  extractSecondary?: (r: CognitiveTestResult) => number;
}

const EXTRACTORS: Record<CognitiveTestType, PrimaryMetricExtractor> = {
  pvt: {
    name: 'Tiempo mediano de reacción',
    unit: 'ms',
    higherIsWorse: true,
    minMadFloor: 20, // ms floor so hyper-consistent baselines don't over-trigger
    extract: (r) => (r.testType === 'pvt' ? r.metrics.medianRtMs : 0),
    secondaryName: 'Omisiones + lentas',
    extractSecondary: (r) =>
      r.testType === 'pvt'
        ? r.metrics.omissionsCount + r.metrics.slowResponsesCount
        : 0,
  },
  stroop: {
    name: 'Tiempo mediano Stroop',
    unit: 'ms',
    higherIsWorse: true,
    minMadFloor: 35,
    extract: (r) => (r.testType === 'stroop' ? r.metrics.medianRtMs : 0),
    secondaryName: 'Precisión Stroop',
    extractSecondary: (r) => (r.testType === 'stroop' ? r.metrics.accuracyPct : 100),
  },
  gonogo: {
    name: 'Precisión Go / No-Go',
    unit: '%',
    higherIsWorse: false, // lower accuracy is worse
    minMadFloor: 3.5,
    extract: (r) => (r.testType === 'gonogo' ? r.metrics.accuracyPct : 100),
    secondaryName: 'Tiempo mediano Go',
    extractSecondary: (r) => (r.testType === 'gonogo' ? r.metrics.goMedianRtMs : 0),
  },
  nback: {
    name: 'Precisión N-Back',
    unit: '%',
    higherIsWorse: false, // lower accuracy is worse
    minMadFloor: 5,
    extract: (r) => (r.testType === 'nback' ? r.metrics.accuracyPct : 100),
    secondaryName: 'Tiempo mediano N-Back',
    extractSecondary: (r) => (r.testType === 'nback' ? r.metrics.medianRtMs : 0),
  },
  kss: {
    name: 'Somnolencia percibida (KSS)',
    unit: 'pts',
    higherIsWorse: true,
    minMadFloor: 0.75,
    extract: (r) => (r.testType === 'kss' ? r.metrics.score : 1),
  },
};

export interface BaselineQuery {
  testType: CognitiveTestType;
  deviceType: InputDeviceType;
  inputMethod: InputMethod;
  difficulty?: NBackDifficulty;
  excludeResultId?: string;
}

/**
 * Checks whether a cognitive test result contains a usable primary measurement
 * (prevents 100%-omission / 0 ms runs from polluting baselines or appearing "faster").
 */
export function hasUsablePrimaryMetric(r: CognitiveTestResult): boolean {
  switch (r.testType) {
    case 'pvt':
      return r.metrics.validTrialsCount > 0 && r.metrics.medianRtMs > 0;
    case 'stroop':
      return (
        r.metrics.totalTrials > 0 &&
        r.metrics.correctCount + r.metrics.errorsCount > 0 &&
        r.metrics.medianRtMs > 0
      );
    case 'gonogo':
      return r.metrics.goTotalTrials + r.metrics.noGoTotalTrials > 0;
    case 'nback':
      return r.metrics.totalScoredTrials > 0;
    case 'kss':
      return r.metrics.score >= 1 && r.metrics.score <= 9;
  }
}

/**
 * Filters valid, real, compatible historical results (same test, device, input method,
 * and N-Back difficulty) so incompatible measurements are never mixed.
 */
export function filterCompatibleResults(
  allResults: CognitiveTestResult[],
  query: BaselineQuery
): CognitiveTestResult[] {
  return allResults
    .filter((r) => {
      if (!r.valid || r.isSimulated) return false;
      if (!hasUsablePrimaryMetric(r)) return false;
      if (r.testType !== query.testType) return false;
      if (query.excludeResultId && r.id === query.excludeResultId) return false;
      // KSS is device/input independent; timed cognitive tests strictly separate device & input method
      if (r.testType !== 'kss') {
        if (r.deviceType !== query.deviceType) return false;
        if (r.inputMethod !== query.inputMethod) return false;
      }
      if (r.testType === 'nback' && query.difficulty !== undefined) {
        if (r.metrics.difficulty !== query.difficulty) return false;
      }
      return true;
    })
    .sort((a, b) => a.completedAt - b.completedAt);
}

/**
 * Builds a robust individual reference (Median + MAD) from compatible valid results.
 * - Requires at least 3 valid evaluations from distinct sessions.
 * - Excludes the very first familiarization run once >= 4 valid runs exist (to mitigate learning effect).
 * - Prioritizes evaluations marked as 'rested' or 'normal' when >= 3 exist.
 */
export function computePersonalBaseline(
  allResults: CognitiveTestResult[],
  query: BaselineQuery
): PersonalBaseline {
  const extractor = EXTRACTORS[query.testType];
  const compatible = filterCompatibleResults(allResults, query);

  const distinctSessions = new Set(compatible.map((r) => r.sessionBucketId));
  const sufficient =
    compatible.length >= MIN_SESSIONS_FOR_BASELINE &&
    distinctSessions.size >= MIN_SESSIONS_FOR_BASELINE;

  if (!sufficient) {
    return {
      testType: query.testType,
      deviceType: query.deviceType,
      inputMethod: query.inputMethod,
      difficulty: query.difficulty,
      sufficient: false,
      validEvaluationsCount: compatible.length,
      distinctSessionsCount: distinctSessions.size,
      requiredSessions: MIN_SESSIONS_FOR_BASELINE,
      primaryMetricName: extractor.name,
      primaryMetricUnit: extractor.unit,
      medianPrimary: null,
      madPrimary: null,
      familiarizationExcluded: false,
      restedEvaluationsUsed: compatible.filter((r) => r.restedSelfReport === 'rested').length,
    };
  }

  // Mitigate first-run learning/familiarization bias once we have >= 4 evaluations
  let pool = compatible;
  let familiarizationExcluded = false;
  if (query.testType !== 'kss' && compatible.length >= 4) {
    const withoutFirst = compatible.slice(1);
    const sessionsWithoutFirst = new Set(withoutFirst.map((r) => r.sessionBucketId));
    if (sessionsWithoutFirst.size >= MIN_SESSIONS_FOR_BASELINE) {
      pool = withoutFirst;
      familiarizationExcluded = true;
    }
  }

  // Prefer rested or normal baseline sessions if enough distinct sessions exist
  const restedOrNormal = pool.filter((r) => r.restedSelfReport !== 'tired');
  if (
    restedOrNormal.length >= MIN_SESSIONS_FOR_BASELINE &&
    new Set(restedOrNormal.map((r) => r.sessionBucketId)).size >= MIN_SESSIONS_FOR_BASELINE
  ) {
    pool = restedOrNormal;
  }

  const primaryValues = pool.map(extractor.extract);
  const medPrimary = round1(median(primaryValues));
  const madPrimary = round1(mad(primaryValues));

  let secondaryMedian: number | undefined;
  let secondaryMad: number | undefined;
  if (extractor.extractSecondary) {
    const secValues = pool.map(extractor.extractSecondary);
    secondaryMedian = round1(median(secValues));
    secondaryMad = round1(mad(secValues));
  }

  return {
    testType: query.testType,
    deviceType: query.deviceType,
    inputMethod: query.inputMethod,
    difficulty: query.difficulty,
    sufficient: true,
    validEvaluationsCount: compatible.length,
    distinctSessionsCount: distinctSessions.size,
    requiredSessions: MIN_SESSIONS_FOR_BASELINE,
    primaryMetricName: extractor.name,
    primaryMetricUnit: extractor.unit,
    medianPrimary: medPrimary,
    madPrimary,
    secondaryMetricName: extractor.secondaryName,
    secondaryMedian,
    secondaryMad,
    familiarizationExcluded,
    restedEvaluationsUsed: pool.filter((r) => r.restedSelfReport === 'rested').length,
  };
}

/**
 * Computes an individualized slow-response threshold for PVT based on user's baseline
 * (personal median + max(120 ms, 2.5 * robust SD)), or null if baseline is not yet ready.
 */
export function getPersonalPVTSlowThreshold(
  allResults: CognitiveTestResult[],
  deviceType: InputDeviceType,
  inputMethod: InputMethod
): number | null {
  const baseline = computePersonalBaseline(allResults, {
    testType: 'pvt',
    deviceType,
    inputMethod,
  });
  if (!baseline.sufficient || baseline.medianPrimary === null || baseline.madPrimary === null) {
    return null;
  }
  const robustSd = Math.max(25, baseline.madPrimary * 1.4826);
  return Math.round(baseline.medianPrimary + Math.max(120, robustSd * 2.5));
}

/**
 * Compares a single valid result against the user's personal baseline using robust Z-score (Median + MAD)
 * and checks recent prior evaluations to distinguish an isolated dip from a repeated pattern.
 */
export function compareResultToPersonalBaseline(
  result: CognitiveTestResult,
  allResults: CognitiveTestResult[]
): BaselineComparison {
  const difficulty = result.testType === 'nback' ? result.metrics.difficulty : undefined;
  const query: BaselineQuery = {
    testType: result.testType,
    deviceType: result.deviceType,
    inputMethod: result.inputMethod,
    difficulty,
    excludeResultId: result.id,
  };

  // Compute baseline excluding current run when >= 3 prior sessions exist so a sudden bad run
  // doesn't dilute its own baseline. When < 3 prior sessions exist, include the current valid
  // result so progress accurately reflects 1/3, 2/3, or activates on the 3rd distinct session.
  let baseline = computePersonalBaseline(allResults, query);
  if (!baseline.sufficient) {
    baseline = computePersonalBaseline(
      allResults.some((r) => r.id === result.id) ? allResults : [...allResults, result],
      { ...query, excludeResultId: undefined }
    );
  }

  if (!baseline.sufficient || baseline.medianPrimary === null || baseline.madPrimary === null) {
    const remaining = getRemainingSessionsForBaseline(baseline);
    const remainingPhrase =
      remaining === 1
        ? 'Falta 1 sesión independiente'
        : `Faltan ${remaining} sesiones independientes`;
    return {
      status: 'insufficient',
      direction: 'unknown',
      zRobust: null,
      isRepeatedPattern: false,
      deltaValue: null,
      deltaLabel: `Resultado preliminar · ${remainingPhrase} (${baseline.distinctSessionsCount}/${MIN_SESSIONS_FOR_BASELINE} sesiones)`,
      baseline,
      summary:
        remaining > 0
          ? `Resultado preliminar: ${remainingPhrase.toLowerCase()} para completar tu referencia personal (${baseline.distinctSessionsCount} de ${MIN_SESSIONS_FOR_BASELINE}). No necesitas repetir la prueba ahora ni hacer las 5 pruebas; la referencia se construye de forma progresiva al usar PAUSA en sesiones distintas.`
          : 'Resultado preliminar: se necesitan al menos 3 sesiones independientes válidas en el mismo dispositivo y método de entrada para establecer tu referencia personal.',
    };
  }

  // Guard: never interpret 0 ms / 100%-omission runs as "faster" or "habitual"
  if (!hasUsablePrimaryMetric(result)) {
    return {
      status: 'relevant_change',
      direction: 'worse',
      zRobust: null,
      isRepeatedPattern: false,
      deltaValue: null,
      deltaLabel: 'Sin respuestas válidas registradas (omisiones totales)',
      baseline,
      summary:
        'No se registraron tiempos de reacción válidos en esta ejecución (omisiones completas). Este resultado no se interpreta como habitual ni se incorpora a tu referencia personal.',
    };
  }

  const extractor = EXTRACTORS[result.testType];
  const currentVal = extractor.extract(result);
  const delta = round1(currentVal - baseline.medianPrimary);

  // Positive worseScore means performance shifted in the unfavorable direction
  const scaledMad = Math.max(extractor.minMadFloor, baseline.madPrimary * 1.4826);
  const rawZ = (currentVal - baseline.medianPrimary) / scaledMad;
  const worseZ = extractor.higherIsWorse ? rawZ : -rawZ;

  // Check secondary degradation (Stroop accuracy drop or high PVT omissions)
  let secondaryPenalty = 0;
  if (
    result.testType === 'stroop' &&
    typeof baseline.secondaryMedian === 'number' &&
    result.metrics.accuracyPct < baseline.secondaryMedian - 8
  ) {
    secondaryPenalty = 1.2;
  } else if (
    result.testType === 'pvt' &&
    result.metrics.totalTrials > 0 &&
    (result.metrics.omissionsCount >= 3 ||
      result.metrics.omissionsCount / result.metrics.totalTrials >= 0.3)
  ) {
    secondaryPenalty = 1.5;
  }

  const effectiveWorseZ = round1(worseZ + secondaryPenalty);

  // Determine whether the immediately preceding compatible run was ALSO unfavorable (chronological order)
  const priorCompatible = filterCompatibleResults(allResults, query).filter(
    (r) => r.completedAt < result.completedAt
  );
  const previousRun = priorCompatible[priorCompatible.length - 1];
  let isRepeatedPattern = false;
  if (previousRun && effectiveWorseZ >= 1.25) {
    const prevVal = extractor.extract(previousRun);
    const prevRawZ = (prevVal - baseline.medianPrimary) / scaledMad;
    const prevWorseZ = extractor.higherIsWorse ? prevRawZ : -prevRawZ;
    isRepeatedPattern = prevWorseZ >= 1.1;
  }

  let status: BaselineComparison['status'] = 'habitual';
  let direction: BaselineComparison['direction'] = 'similar';

  if (effectiveWorseZ >= 2.0) {
    status = 'relevant_change';
    direction = 'worse';
  } else if (effectiveWorseZ >= 1.15) {
    status = 'mild_variation';
    direction = 'worse';
  } else if (effectiveWorseZ <= -1.15) {
    status = 'habitual';
    direction = 'better';
  } else {
    status = 'habitual';
    direction = 'similar';
  }

  const sign = delta > 0 ? '+' : '';
  const deltaLabel = `${sign}${delta} ${extractor.unit} respecto a tu mediana (${baseline.medianPrimary} ${extractor.unit})`;

  let summary: string;
  if (status === 'relevant_change') {
    summary = isRepeatedPattern
      ? `Se observa un cambio relevante y repetido respecto a tu rendimiento habitual (${deltaLabel}).`
      : `Se observa un cambio relevante respecto a tu referencia personal (${deltaLabel}). Un resultado aislado puede deberse a distracción, interrupción o cansancio puntual.`;
  } else if (status === 'mild_variation') {
    summary = isRepeatedPattern
      ? `Variación leve mantenida en evaluaciones recientes respecto a tu mediana personal (${deltaLabel}).`
      : `Variación leve respecto a tu referencia personal (${deltaLabel}). Este resultado por sí solo no determina si existe fatiga.`;
  } else if (direction === 'better') {
    summary = `Rendimiento ligeramente superior a tu mediana personal (${deltaLabel}).`;
  } else {
    summary = `Resultado dentro de tu rango habitual (${deltaLabel}). No se observan cambios relevantes en esta prueba.`;
  }

  return {
    status,
    direction,
    zRobust: effectiveWorseZ,
    isRepeatedPattern,
    deltaValue: delta,
    deltaLabel,
    baseline,
    summary,
  };
}

function round1(v: number): number {
  const r = Math.round(v * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}
