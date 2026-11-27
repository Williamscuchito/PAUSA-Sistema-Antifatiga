import {
  CognitiveDimensionAssessment,
  EvaluationQualityLevel,
  EvaluationQualityReport,
  FacialIndicators,
  FatigueCategory,
  FatigueEstimate,
  FatigueWeights,
  SelfAssessmentInput,
  SelfAssessmentRecord,
} from '../types';

export const DEFAULT_FATIGUE_WEIGHTS: FatigueWeights = {
  visual: 0.4,
  selfAssessment: 0.4,
  activityTime: 0.2,
};

const MIN_RELIABLE_VISUAL_CONFIDENCE = 0.45;
const SELF_ASSESSMENT_FRESH_MS = 45 * 60_000; // 45 minutes full weight
export const SELF_ASSESSMENT_MAX_AGE_MS = 90 * 60_000; // expires after 90 minutes

/**
 * Maps numeric fatigue score (0..100) into the 4 defined orientative categories.
 */
export function classifyFatigue(score: number): FatigueCategory {
  const clamped = clamp(Math.round(score), 0, 100);
  if (clamped <= 34) return 'low';
  if (clamped <= 59) return 'moderate';
  if (clamped <= 79) return 'elevated';
  return 'very_high';
}

/**
 * Converts the 4-question 1..5 self-assessment into a 0..100 score.
 */
export function calculateSelfAssessmentScore(input: SelfAssessmentInput): number {
  const norm = (val: number) => (clamp(val, 1, 5) - 1) / 4; // 0..1
  // Slightly higher weight on perceived tiredness and need for break
  const weighted =
    norm(input.perceivedTiredness) * 0.32 +
    norm(input.concentrationLevel) * 0.22 +
    norm(input.eyeStrain) * 0.22 +
    norm(input.needForBreak) * 0.24;
  return Math.round(clamp(weighted * 100, 0, 100));
}

/**
 * Computes an orientative activity-time fatigue sub-score (0..100)
 * based on continuous time since last break and total active duration.
 */
export function calculateActivityTimeScore(
  activeSeconds: number,
  secondsSinceLastBreak: number,
  breakFrequencyMinutes: number
): number {
  const targetCycleSec = Math.max(15, breakFrequencyMinutes) * 60;
  // Smooth curve: 0 at start, ~40 at 1x target break frequency, ~80 at 2x
  const continuousRatio = secondsSinceLastBreak / targetCycleSec;
  const continuousScore = clamp(continuousRatio * 42, 0, 75);

  // Cumulative session duration adds modest gradual load (max +25 over 4 hours)
  const cumulativeScore = clamp((activeSeconds / (4 * 3600)) * 25, 0, 25);

  return Math.round(clamp(continuousScore + cumulativeScore, 0, 100));
}

export interface FatigueEngineInput {
  now: number;
  cameraActive: boolean;
  cameraEnabled?: boolean;
  facialIndicators: FacialIndicators | null;
  latestAssessment: SelfAssessmentRecord | null;
  activeSeconds: number;
  secondsSinceLastBreak: number;
  breakFrequencyMinutes: number;
  weights?: FatigueWeights;
  isSimulated?: boolean;
  immediateShift?: boolean;
  cognitiveDimension?: CognitiveDimensionAssessment | null;
  experimentalCognitiveIntegration?: boolean;
}

/**
 * Evaluates data quality separately from face tracking and fatigue signals.
 * Distinguishes:
 * - 'valid': reliable evidence available to support an orientative reading
 * - 'partial': some usable evidence, with notable limitations or single-source coverage
 * - 'unreliable': insufficient data or degraded camera conditions; must NOT be read as absence of fatigue
 */
export function evaluateAssessmentQuality(params: {
  cameraEnabled: boolean;
  hasReliableVisual: boolean;
  facialIndicators: FacialIndicators | null;
  selfScore: number | null;
  selfFreshness: number;
  cognitiveDimension?: CognitiveDimensionAssessment | null;
  confidence: number;
  isSimulated: boolean;
}): EvaluationQualityReport {
  const {
    cameraEnabled,
    hasReliableVisual,
    facialIndicators,
    selfScore,
    selfFreshness,
    cognitiveDimension,
    confidence,
  } = params;

  const fi = facialIndicators;
  const cameraQuality: EvaluationQualityLevel | null =
    cameraEnabled && fi
      ? fi.qualityLevel ??
        (!fi.faceDetected || fi.confidence < MIN_RELIABLE_VISUAL_CONFIDENCE
          ? 'unreliable'
          : fi.confidence >= 0.72
            ? 'valid'
            : 'partial')
      : cameraEnabled
        ? 'unreliable'
        : null;

  const hasValidCognitive = Boolean(
    cognitiveDimension &&
      (cognitiveDimension.evaluatedTestsCount > 0 || cognitiveDimension.latestKssScore !== null)
  );

  const activeSources: string[] = [];
  if (hasReliableVisual) activeSources.push('Cámara local');
  if (selfScore !== null) activeSources.push('Autoevaluación reciente');
  if (hasValidCognitive) activeSources.push('Pruebas cognitivas recientes');

  const reasons: string[] = [];
  if (cameraEnabled) {
    if (!fi || !fi.faceDetected) {
      reasons.push('La cámara está activa pero no detecta el rostro de forma continua.');
    } else if (fi.qualityIssues && fi.qualityIssues.length > 0) {
      reasons.push(...fi.qualityIssues);
    } else if (!hasReliableVisual) {
      reasons.push('La confianza de la detección facial es baja para estimar señales oculares.');
    }
  }

  if (selfScore === null && !hasReliableVisual && !hasValidCognitive) {
    reasons.push(
      'Solo se dispone del tiempo de actividad. El tiempo transcurrido por sí solo no confirma fatiga ni descanso.'
    );
  } else if (selfScore === null) {
    reasons.push('Sin autoevaluación en los últimos 90 minutos.');
  } else if (selfFreshness < 0.7) {
    reasons.push('La última autoevaluación tiene más de 45 minutos; conviene actualizarla.');
  }

  // Face tracking status (kept strictly separate from fatigue signals)
  let faceTrackingLabel: string;
  if (!cameraEnabled) {
    faceTrackingLabel = 'Cámara desactivada (modo sin cámara)';
  } else if (!fi || !fi.faceDetected) {
    faceTrackingLabel = 'Rostro no detectado';
  } else if (cameraQuality === 'unreliable') {
    faceTrackingLabel = 'Rostro detectado con condiciones inadecuadas';
  } else if (cameraQuality === 'partial') {
    faceTrackingLabel = 'Seguimiento facial parcial';
  } else {
    faceTrackingLabel = 'Seguimiento facial estable';
  }

  // Overall 3-tier quality level
  let level: EvaluationQualityLevel;
  if (activeSources.length === 0) {
    level = 'unreliable';
  } else if (
    hasReliableVisual &&
    cameraQuality === 'valid' &&
    (selfScore !== null || hasValidCognitive)
  ) {
    level = 'valid';
  } else if (
    (hasReliableVisual && cameraQuality === 'valid') ||
    (selfScore !== null && selfFreshness >= 0.65) ||
    (cognitiveDimension && cognitiveDimension.evaluatedTestsCount >= 2)
  ) {
    // If camera is enabled and explicitly unreliable, downgrade to partial unless no backup exists
    level = cameraEnabled && cameraQuality === 'unreliable' ? 'partial' : 'valid';
  } else {
    level = 'partial';
  }

  // If ONLY unreliable camera is enabled with no self-assessment and no recent cognitive data
  if (cameraEnabled && cameraQuality === 'unreliable' && selfScore === null && !hasValidCognitive) {
    level = 'unreliable';
  }

  const label =
    level === 'valid'
      ? 'Evaluación válida'
      : level === 'partial'
        ? 'Evaluación parcialmente válida'
        : 'Evaluación no fiable';

  // Signals compatible with fatigue (explicitly separated from tracking & confidence)
  const detectedSignals: string[] = [];
  if (hasReliableVisual && fi) {
    if (fi.prolongedClosuresCount >= 2 || fi.perclos >= 22) {
      detectedSignals.push('cierres oculares prolongados o PERCLOS elevado');
    } else if (fi.prolongedClosuresCount === 1 || fi.perclos >= 16) {
      detectedSignals.push('ligero aumento del cierre ocular');
    }
    if (fi.yawnCountRecent >= 2) {
      detectedSignals.push('aperturas prolongadas de boca compatibles con bostezos');
    }
    if (fi.headStabilityScore < 72 || fi.headDroopDegrees >= 13) {
      detectedSignals.push('inclinación o descenso sostenido de la cabeza');
    }
  }
  if (selfScore !== null && selfScore >= 60) {
    detectedSignals.push('cansancio elevado en la autoevaluación');
  } else if (selfScore !== null && selfScore >= 35) {
    detectedSignals.push('cansancio moderado en la autoevaluación');
  }
  if (cognitiveDimension?.highSleepinessAlert) {
    detectedSignals.push(`somnolencia muy alta en Karolinska (KSS ${cognitiveDimension.latestKssScore})`);
  } else if (
    cognitiveDimension &&
    (cognitiveDimension.status === 'relevant_change' ||
      cognitiveDimension.status === 'mild_variation')
  ) {
    detectedSignals.push('variación desfavorable en pruebas cognitivas recientes');
  }

  const signalsDetectedSummary =
    level === 'unreliable'
      ? 'No se pueden valorar señales con fiabilidad por falta de datos o condiciones inadecuadas.'
      : detectedSignals.length > 0
        ? `Señales compatibles con fatiga: ${detectedSignals.join(', ')}.`
        : 'Sin señales destacables en los datos disponibles (esto no garantiza que estés descansado).';

  const confidenceLabel =
    level === 'unreliable'
      ? 'Confianza baja'
      : confidence >= 0.72 && level === 'valid'
        ? 'Confianza alta'
        : confidence >= 0.48
          ? 'Confianza media'
          : 'Confianza baja';

  return {
    level,
    label,
    faceTrackingLabel,
    signalsDetectedSummary,
    confidenceLabel,
    reasons: reasons.slice(0, 4),
    activeSources,
  };
}

/**
 * Independent Fatigue Estimation Engine.
 * Combines visual indicators (40%), self-assessment (40%), and activity time (20%),
 * redistributes weights cleanly when camera is absent/unreliable, enforces the rule
 * that activity time alone never flags fatigue, and applies temporal smoothing.
 */
export class FatigueEstimationEngine {
  private smoothedScore: number | null = null;
  private wasActivityOnly = true;

  reset(initialScore?: number): void {
    this.smoothedScore = typeof initialScore === 'number' ? clamp(initialScore, 0, 100) : null;
    this.wasActivityOnly = true;
  }

  estimate(input: FatigueEngineInput): FatigueEstimate {
    const baseWeights = normalizeWeights(input.weights ?? DEFAULT_FATIGUE_WEIGHTS);

    // 1. Evaluate availability & freshness of each source
    const hasReliableVisual =
      input.cameraActive &&
      input.facialIndicators !== null &&
      input.facialIndicators.faceDetected &&
      input.facialIndicators.qualityLevel !== 'unreliable' &&
      input.facialIndicators.confidence >= MIN_RELIABLE_VISUAL_CONFIDENCE;

    const visualScore = hasReliableVisual ? clamp(input.facialIndicators!.visualFatigueScore, 0, 100) : null;

    let selfScore: number | null = null;
    let selfFreshness = 0;
    if (input.latestAssessment) {
      const ageMs = Math.max(0, input.now - input.latestAssessment.timestamp);
      if (ageMs <= SELF_ASSESSMENT_MAX_AGE_MS) {
        selfScore = clamp(input.latestAssessment.computedScore, 0, 100);
        selfFreshness =
          ageMs <= SELF_ASSESSMENT_FRESH_MS
            ? 1
            : clamp(
                1 - (ageMs - SELF_ASSESSMENT_FRESH_MS) / (SELF_ASSESSMENT_MAX_AGE_MS - SELF_ASSESSMENT_FRESH_MS),
                0.25,
                1
              );
      }
    }

    const activityScore = calculateActivityTimeScore(
      input.activeSeconds,
      input.secondsSinceLastBreak,
      input.breakFrequencyMinutes
    );

    // 2. Compute effective weights with clean redistribution
    let wVisual = 0;
    let wSelf = 0;
    let wActivity = 0;
    let activityOnlySafeguardApplied = false;

    if (visualScore !== null && selfScore !== null) {
      // All 3 sources available
      const effectiveSelfBase = baseWeights.selfAssessment * selfFreshness;
      const sum = baseWeights.visual + effectiveSelfBase + baseWeights.activityTime;
      wVisual = baseWeights.visual / sum;
      wSelf = effectiveSelfBase / sum;
      wActivity = baseWeights.activityTime / sum;
    } else if (visualScore !== null && selfScore === null) {
      // Visual + Activity (redistribute self-assessment weight proportionally, keeping visual dominant)
      const sum = baseWeights.visual + baseWeights.activityTime;
      wVisual = sum > 0 ? baseWeights.visual / sum : 0.67;
      wActivity = sum > 0 ? baseWeights.activityTime / sum : 0.33;
      wSelf = 0;
    } else if (visualScore === null && selfScore !== null) {
      // No camera: redistribute weights between self-assessment and activity time
      // Keep self-assessment dominant (e.g. 0.40 / 0.60 = 67% self, 33% activity by default)
      const effectiveSelfBase = baseWeights.selfAssessment * selfFreshness;
      const sum = effectiveSelfBase + baseWeights.activityTime;
      wSelf = sum > 0 ? effectiveSelfBase / sum : 0.67;
      wActivity = sum > 0 ? baseWeights.activityTime / sum : 0.33;
      wVisual = 0;
    } else {
      // ONLY activity time available -> Safeguard: activity time alone can NEVER classify user as fatigued
      wVisual = 0;
      wSelf = 0;
      wActivity = 1;
      activityOnlySafeguardApplied = true;
    }

    // 3. Weighted combination
    let rawScore =
      (visualScore ?? 0) * wVisual +
      (selfScore ?? 0) * wSelf +
      activityScore * wActivity;

    if (activityOnlySafeguardApplied) {
      // Cap score strictly inside "Fatiga baja" (max 34) when only elapsed time exists
      rawScore = Math.min(rawScore * 0.45, 34);
    }

    // Optional experimental cognitive adjustment (strictly opt-in and transparent; never invents validated clinical weights)
    let experimentalCognitiveApplied = false;
    let experimentalCognitiveDelta = 0;
    if (
      input.experimentalCognitiveIntegration &&
      input.cognitiveDimension &&
      input.cognitiveDimension.status !== 'insufficient' &&
      input.cognitiveDimension.experimentalScoreDelta > 0
    ) {
      experimentalCognitiveDelta = input.cognitiveDimension.experimentalScoreDelta;
      rawScore = clamp(rawScore + experimentalCognitiveDelta, 0, 100);
      experimentalCognitiveApplied = true;
    }

    rawScore = clamp(rawScore, 0, 100);

    // 4. Temporal smoothing & jump limiting (EMA + max step clamp)
    // When exiting activity-only placeholder state or recording an explicit fresh self-assessment,
    // adopt the new calibrated evidence promptly instead of lagging behind at 0.
    const exitingActivityOnly = this.wasActivityOnly && !activityOnlySafeguardApplied;
    this.wasActivityOnly = activityOnlySafeguardApplied;

    let finalScore: number;
    if (this.smoothedScore === null || exitingActivityOnly || input.immediateShift) {
      this.smoothedScore = rawScore;
      finalScore = this.smoothedScore;
    } else if (input.isSimulated) {
      const alpha = 0.65;
      this.smoothedScore = this.smoothedScore * (1 - alpha) + rawScore * alpha;
      finalScore = this.smoothedScore;
    } else {
      const alpha = 0.24;
      const emaTarget = this.smoothedScore * (1 - alpha) + rawScore * alpha;
      const maxDelta = 8; // prevent abrupt unjustified spikes during continuous monitoring
      const delta = clamp(emaTarget - this.smoothedScore, -maxDelta, maxDelta);
      this.smoothedScore = clamp(this.smoothedScore + delta, 0, 100);
      finalScore = this.smoothedScore;
    }

    const roundedScore = Math.round(finalScore);
    const category = classifyFatigue(roundedScore);

    // 5. Overall confidence (0..1)
    let confidence = 0.25;
    if (visualScore !== null && selfScore !== null) {
      confidence = clamp(
        0.5 * input.facialIndicators!.confidence + 0.4 * selfFreshness + 0.1,
        0.5,
        0.96
      );
    } else if (visualScore !== null) {
      confidence = clamp(0.65 * input.facialIndicators!.confidence + 0.15, 0.4, 0.85);
    } else if (selfScore !== null) {
      confidence = clamp(0.65 * selfFreshness + 0.15, 0.4, 0.82);
    } else {
      // Activity-only has intentionally low confidence
      confidence = 0.25;
    }

    // 6. Determine dominant factor & human-readable Spanish explanation
    const dominantFactor = determineDominantFactor({
      visualScore,
      wVisual,
      selfScore,
      wSelf,
      activityScore,
      wActivity,
      activityOnlySafeguardApplied,
    });

    const explanation = buildExplanation({
      category,
      dominantFactor,
      hasReliableVisual,
      selfScore,
      activityOnlySafeguardApplied,
      experimentalCognitiveApplied,
      experimentalCognitiveDelta,
      facialIndicators: input.facialIndicators,
      secondsSinceLastBreak: input.secondsSinceLastBreak,
      isSimulated: Boolean(input.isSimulated),
    });

    const evaluationQuality = evaluateAssessmentQuality({
      cameraEnabled: input.cameraEnabled ?? input.cameraActive,
      hasReliableVisual,
      facialIndicators: input.facialIndicators,
      selfScore,
      selfFreshness,
      cognitiveDimension: input.cognitiveDimension,
      confidence,
      isSimulated: Boolean(input.isSimulated),
    });

    return {
      score: roundedScore,
      rawScore: Math.round(rawScore),
      category,
      confidence: Math.round(confidence * 100) / 100,
      dominantFactor,
      explanation,
      breakdown: {
        visualScore,
        visualWeightApplied: Math.round(wVisual * 100),
        selfAssessmentScore: selfScore,
        selfAssessmentWeightApplied: Math.round(wSelf * 100),
        activityScore,
        activityWeightApplied: Math.round(wActivity * 100),
        usedCamera: hasReliableVisual,
        activityOnlySafeguardApplied,
      },
      evaluationQuality,
      cognitiveDimension: input.cognitiveDimension ?? undefined,
      experimentalCognitiveApplied,
      timestamp: input.now,
      isSimulated: Boolean(input.isSimulated),
    };
  }
}

function normalizeWeights(w: FatigueWeights): FatigueWeights {
  const visual = Math.max(0, w.visual);
  const selfAssessment = Math.max(0, w.selfAssessment);
  const activityTime = Math.max(0.05, w.activityTime);
  const sum = visual + selfAssessment + activityTime;
  if (sum <= 0) return { ...DEFAULT_FATIGUE_WEIGHTS };
  return {
    visual: visual / sum,
    selfAssessment: selfAssessment / sum,
    activityTime: activityTime / sum,
  };
}

function determineDominantFactor(params: {
  visualScore: number | null;
  wVisual: number;
  selfScore: number | null;
  wSelf: number;
  activityScore: number;
  wActivity: number;
  activityOnlySafeguardApplied: boolean;
}): 'visual' | 'self_assessment' | 'activity' | 'balanced' {
  if (params.activityOnlySafeguardApplied) return 'activity';

  const vContrib = (params.visualScore ?? 0) * params.wVisual;
  const sContrib = (params.selfScore ?? 0) * params.wSelf;
  const aContrib = params.activityScore * params.wActivity;

  const max = Math.max(vContrib, sContrib, aContrib);
  if (max < 8) return 'balanced';
  if (vContrib === max && vContrib > sContrib + 5) return 'visual';
  if (sContrib === max && sContrib > vContrib + 5) return 'self_assessment';
  if (aContrib === max && aContrib > vContrib + 5 && aContrib > sContrib + 5) return 'activity';
  return 'balanced';
}

function buildExplanation(params: {
  category: FatigueCategory;
  dominantFactor: 'visual' | 'self_assessment' | 'activity' | 'balanced';
  hasReliableVisual: boolean;
  selfScore: number | null;
  activityOnlySafeguardApplied: boolean;
  experimentalCognitiveApplied: boolean;
  experimentalCognitiveDelta: number;
  facialIndicators: FacialIndicators | null;
  secondsSinceLastBreak: number;
  isSimulated: boolean;
}): string {
  if (params.isSimulated) {
    return 'Estimación generada en modo demostración con señales simuladas. No corresponde a mediciones reales.';
  }

  if (params.activityOnlySafeguardApplied) {
    if (params.experimentalCognitiveApplied) {
      return `Sin cámara ni autoevaluación reciente, la base de actividad se mantiene acotada y se ha sumado un ajuste experimental orientativo (+${params.experimentalCognitiveDelta} pts) por variaciones en tus pruebas cognitivas recientes. Resultado orientativo, no constituye un diagnóstico médico.`;
    }
    return 'Solo se dispone del tiempo de actividad. El tiempo por sí solo no determina fatiga; realiza una autoevaluación o activa la cámara para una estimación más precisa.';
  }

  const parts: string[] = [];

  if (params.hasReliableVisual && params.facialIndicators) {
    const fi = params.facialIndicators;
    if (fi.prolongedClosuresCount >= 2 || fi.perclos >= 22) {
      parts.push('se observaron cierres oculares prolongados o mayor porcentaje de ojos cerrados');
    } else if (fi.yawnCountRecent >= 2) {
      parts.push('se detectaron aperturas prolongadas de boca compatibles con bostezos');
    } else if (fi.headStabilityScore < 72) {
      parts.push('se apreció inclinación o descenso sostenido de la cabeza');
    } else {
      parts.push('los indicadores faciales se mantienen dentro de rangos estables');
    }
  }

  if (params.selfScore !== null) {
    if (params.selfScore >= 60) {
      parts.push('tu última autoevaluación refleja cansancio notable');
    } else if (params.selfScore >= 35) {
      parts.push('tu autoevaluación indica fatiga moderada');
    } else {
      parts.push('tu autoevaluación reporta un buen nivel de energía');
    }
  }

  const minsSinceBreak = Math.round(params.secondsSinceLastBreak / 60);
  if (minsSinceBreak >= 45) {
    parts.push(`llevas ${minsSinceBreak} min desde tu último descanso`);
  }

  const detail = parts.length > 0 ? `Estimación basada en que ${parts.join(' y ')}.` : '';
  const expNote = params.experimentalCognitiveApplied
    ? ` Incluye ajuste experimental orientativo (+${params.experimentalCognitiveDelta} pts) por pruebas cognitivas recientes.`
    : '';
  return `${detail}${expNote} Resultado orientativo, no constituye un diagnóstico médico.`.trim();
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
