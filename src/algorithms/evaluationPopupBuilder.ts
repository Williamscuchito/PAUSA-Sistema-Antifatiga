import {
  ActionableGuidance,
  CognitiveTestResult,
  EvaluationPopupPayload,
  TimedFacialEvaluationRecord,
} from '../types';
import {
  QUALITY_LEVEL_META,
  formatDuration,
} from '../utils/formatters';
import {
  COGNITIVE_TEST_LABELS,
  summarizeCognitivePrimaryMetric,
} from './cognitiveStatistics';
import {
  compareResultToPersonalBaseline,
  formatBaselineRemainingLabel,
} from './personalBaseline';
import { TIMED_FACIAL_DESIGN_NOTE } from './timedFacialEvaluation';

/**
 * Builds the automatic popup payload after completing a timed 2-minute facial evaluation.
 * Uses the exact same ActionableGuidance object rendered on Dashboard and Recommendation Engine.
 */
export function buildTimedFacialPopupPayload(
  record: TimedFacialEvaluationRecord,
  guidance: ActionableGuidance
): EvaluationPopupPayload {
  const validPct = Math.round(record.validRatio * 100);
  const qualityMeta = QUALITY_LEVEL_META[record.qualityLevel];

  const mainResultValue = record.isReliable
    ? `PERCLOS ${record.indicators.perclos.toFixed(1)} % · Subíndice visual ${record.indicators.visualFatigueScore}/100`
    : 'Sin resultado concluyente';

  const mainResultSubtext = record.isReliable
    ? `Cierres prolongados: ${record.indicators.prolongedClosuresCount} · Bostezos sostenidos: ${record.indicators.yawnCountRecent} · Estabilidad postural: ${record.indicators.headStabilityScore}/100`
    : 'Las condiciones durante los 2 minutos no permitieron recopilar suficientes muestras válidas.';

  const dataQualityDetail = `${record.validFrames} muestras válidas de ${record.totalFrames} fotogramas (${validPct} %) · ${record.discardedFrames} descartados${
    record.interruptionCount > 0 ? ` · ${record.interruptionCount} interrupciones descartadas` : ''
  }.`;

  return {
    id: `popup-${record.id}`,
    source: 'timed_facial',
    sourceTitle: 'Evaluación facial temporizada (2 min)',
    completedAt: record.completedAt,
    durationLabel: formatDuration(Math.max(1, Math.round(record.durationMs / 1000))),
    mainResultTitle: 'Resumen de indicadores faciales válidos',
    mainResultValue,
    mainResultSubtext,
    dataQualityLabel: qualityMeta.label,
    dataQualityLevel: record.qualityLevel,
    dataQualityDetail,
    dataQualityReasons: record.qualityReasons,
    guidance,
    isSimulated: record.isSimulated,
    designNote: TIMED_FACIAL_DESIGN_NOTE,
    detailTarget: 'monitoring',
  };
}

/**
 * Builds the automatic popup payload after completing an individual cognitive test.
 * Reflects preliminary vs personal-baseline status without altering the authoritative guidance.
 */
export function buildCognitiveSinglePopupPayload(
  result: CognitiveTestResult,
  allValidResults: CognitiveTestResult[],
  guidance: ActionableGuidance
): EvaluationPopupPayload {
  const comparison = compareResultToPersonalBaseline(result, allValidResults);
  const testLabel = COGNITIVE_TEST_LABELS[result.testType];
  const metricSummary = summarizeCognitivePrimaryMetric(result);

  const isPreliminary = !comparison.baseline.sufficient;
  const preliminaryNotice = isPreliminary
    ? `${formatBaselineRemainingLabel(comparison.baseline)}. No necesitas repetir esta prueba hoy ni hacer las 5 pruebas para usar PAUSA.`
    : undefined;

  const qualityLevel = guidance.evaluationQuality.level;
  const qualityMeta = QUALITY_LEVEL_META[qualityLevel];

  let designNote: string | undefined;
  if (result.testType === 'pvt') {
    designNote =
      'PVT breve (3 minutos): adaptación reducida orientada al uso cotidiano en PAUSA. No equivale al protocolo estándar de laboratorio de 10 minutos.';
  }

  return {
    id: `popup-${result.id}`,
    source: 'cognitive_single',
    sourceTitle: testLabel,
    completedAt: result.completedAt,
    durationLabel: formatDuration(Math.max(1, Math.round(result.durationMs / 1000))),
    mainResultTitle: isPreliminary
      ? 'Resultado principal (preliminar)'
      : 'Resultado principal frente a tu referencia personal',
    mainResultValue: metricSummary,
    mainResultSubtext: isPreliminary ? undefined : comparison.summary,
    preliminaryNotice,
    dataQualityLabel: qualityMeta.label,
    dataQualityLevel: qualityLevel,
    dataQualityDetail:
      'Ejecución válida completada sin interrupciones ni cambio de pestaña. ' +
      (comparison.baseline.sufficient
        ? `Comparada frente a ${comparison.baseline.distinctSessionsCount} sesiones independientes.`
        : 'Guardada para construir tu referencia personal progresiva.'),
    dataQualityReasons: guidance.evaluationQuality.reasons,
    guidance,
    isSimulated: result.isSimulated,
    designNote,
    detailTarget: 'evaluation_result',
  };
}

/**
 * Builds the automatic popup payload after finishing the Complete Cognitive Battery.
 */
export function buildCognitiveBatteryPopupPayload(
  completedResults: CognitiveTestResult[],
  totalSteps: number,
  allValidResults: CognitiveTestResult[],
  guidance: ActionableGuidance
): EvaluationPopupPayload {
  const now = completedResults[completedResults.length - 1]?.completedAt ?? Date.now();
  const totalDurationMs = completedResults.reduce((acc, r) => acc + r.durationMs, 0);
  const qualityLevel =
    completedResults.length === 0 ? 'unreliable' : guidance.evaluationQuality.level;
  const qualityMeta = QUALITY_LEVEL_META[qualityLevel];

  const preliminaryCount = completedResults.filter(
    (r) => !compareResultToPersonalBaseline(r, allValidResults).baseline.sufficient
  ).length;

  const summaryBits = completedResults
    .slice(0, 3)
    .map((r) => `${COGNITIVE_TEST_LABELS[r.testType]}: ${summarizeCognitivePrimaryMetric(r)}`);

  return {
    id: `popup-bat-${now}`,
    source: 'cognitive_battery',
    sourceTitle: 'Evaluación cognitiva completa',
    completedAt: now,
    durationLabel:
      totalDurationMs > 0
        ? formatDuration(Math.max(1, Math.round(totalDurationMs / 1000)))
        : '00:00',
    mainResultTitle: 'Pruebas completadas en la batería',
    mainResultValue: `${completedResults.length} de ${totalSteps} pruebas válidas`,
    mainResultSubtext:
      summaryBits.length > 0
        ? summaryBits.join(' · ')
        : 'No se completó ninguna prueba válida en esta batería.',
    preliminaryNotice:
      preliminaryCount > 0
        ? `${preliminaryCount} ${
            preliminaryCount === 1 ? 'prueba se encuentra' : 'pruebas se encuentran'
          } en fase preliminar (se requieren 3 sesiones independientes por prueba para activar su referencia personal).`
        : undefined,
    dataQualityLabel: qualityMeta.label,
    dataQualityLevel: qualityLevel,
    dataQualityDetail:
      completedResults.length > 0
        ? `Resultados guardados localmente sin mezclar pruebas omitidas o canceladas.`
        : 'No hay pruebas válidas completadas en esta ejecución.',
    dataQualityReasons: guidance.evaluationQuality.reasons,
    guidance,
    isSimulated: false,
    detailTarget: 'evaluation_battery',
  };
}
