import {
  ActionableGuidance,
  AlertSensitivity,
  BreakActivity,
  BreakRecommendation,
  CameraStatus,
  CognitiveDimensionAssessment,
  EvaluationQualityReport,
  FacialIndicators,
  FatigueCategory,
  FatigueEstimate,
  RecommendationActionState,
  SafetyProtocolAlert,
  SelfAssessmentRecord,
  SessionStatus,
  UserProfile,
} from '../types';
import { SELF_ASSESSMENT_MAX_AGE_MS } from './fatigueEngine';

export const BREAK_ACTIVITIES: BreakActivity[] = [
  {
    id: 'visual-rest',
    title: 'Descansar la vista (regla 20-20-20)',
    description:
      'Aparta la mirada de la pantalla y enfoca un punto lejano a unos 6 metros durante al menos 20 segundos, parpadeando con suavidad.',
    category: 'visual',
  },
  {
    id: 'walk-stretch',
    title: 'Levantarse y caminar',
    description:
      'Ponte de pie, camina unos minutos por la habitación o pasillo y activa la circulación lejos del escritorio.',
    category: 'mobility',
  },
  {
    id: 'gentle-mobility',
    title: 'Realizar movimientos suaves',
    description:
      'Haz rotaciones lentas de hombros, estiramiento suave de cuello y apertura de muñecas sin forzar.',
    category: 'mobility',
  },
  {
    id: 'hydrate',
    title: 'Hidratarse',
    description:
      'Bebe un vaso de agua fresca y aprovecha para ventilar brevemente tu espacio de trabajo.',
    category: 'hydration',
  },
  {
    id: 'posture-reset',
    title: 'Relajar la postura',
    description:
      'Alinea espalda y cuello, suelta la tensión de la mandíbula y deja caer los hombros con tres respiraciones profundas.',
    category: 'posture',
  },
  {
    id: 'screen-disconnect',
    title: 'Alejarse brevemente de la pantalla',
    description:
      'Desconecta completamente de dispositivos durante unos minutos para recuperar claridad mental antes de retomar.',
    category: 'disconnect',
  },
];

const SENSITIVITY_OFFSETS: Record<AlertSensitivity, number> = {
  low: 7, // requires higher score before escalating
  medium: 0,
  high: -6, // triggers slightly earlier
};

export const PRUDENT_APTITUDE_DISCLAIMER =
  'PAUSA es una herramienta orientativa. Nunca declara si una persona es apta o no apta para conducir, trabajar u operar maquinaria, ni sustituye protocolos laborales o requisitos legales. La ausencia de alertas no supone autorización para continuar.';

export function isHighRiskProfile(profile?: UserProfile | null): boolean {
  if (!profile) return false;
  return (
    profile.riskLevel === 'high' ||
    profile.activityType === 'driving' ||
    profile.activityType === 'machinery'
  );
}

export interface RecommendationContext {
  estimate: FatigueEstimate;
  facialIndicators: FacialIndicators | null;
  latestAssessment: SelfAssessmentRecord | null;
  secondsSinceLastBreak: number;
  breakFrequencyMinutes: number;
  sensitivity: AlertSensitivity;
  rotationIndex?: number;
  cognitiveDimension?: CognitiveDimensionAssessment | null;
  profile?: UserProfile | null;
  cameraStatus?: CameraStatus;
  sessionStatus?: SessionStatus;
}

/**
 * Determines the effective category adjusted for user alert sensitivity
 * (never overrides the activity-only safeguard).
 */
export function resolveEffectiveCategory(
  estimate: FatigueEstimate,
  sensitivity: AlertSensitivity
): FatigueCategory {
  if (
    estimate.breakdown.activityOnlySafeguardApplied &&
    !estimate.experimentalCognitiveApplied
  ) {
    return 'low';
  }
  const offset = SENSITIVITY_OFFSETS[sensitivity];
  const adjustedScore = Math.max(0, Math.min(100, estimate.score - offset));
  if (adjustedScore <= 34) return 'low';
  if (adjustedScore <= 59) return 'moderate';
  if (adjustedScore <= 79) return 'elevated';
  return 'very_high';
}

function getFallbackQualityReport(estimate: FatigueEstimate): EvaluationQualityReport {
  if (estimate.evaluationQuality) return estimate.evaluationQuality;
  const isUnreliable =
    estimate.breakdown.activityOnlySafeguardApplied && !estimate.experimentalCognitiveApplied;
  return {
    level: isUnreliable ? 'unreliable' : estimate.confidence >= 0.7 ? 'valid' : 'partial',
    label: isUnreliable
      ? 'Evaluación no fiable'
      : estimate.confidence >= 0.7
        ? 'Evaluación válida'
        : 'Evaluación parcialmente válida',
    faceTrackingLabel: estimate.breakdown.usedCamera
      ? 'Seguimiento facial estable'
      : 'Sin señal visual activa',
    signalsDetectedSummary: isUnreliable
      ? 'No hay datos suficientes para valorar señales con fiabilidad.'
      : 'Valoración orientativa basada en las fuentes disponibles.',
    confidenceLabel:
      isUnreliable || estimate.confidence < 0.45
        ? 'Confianza baja'
        : estimate.confidence >= 0.72
          ? 'Confianza alta'
          : 'Confianza media',
    reasons: isUnreliable
      ? ['Solo se dispone del tiempo de actividad.']
      : [],
    activeSources: [
      ...(estimate.breakdown.usedCamera ? ['Cámara local'] : []),
      ...(estimate.breakdown.selfAssessmentScore !== null ? ['Autoevaluación reciente'] : []),
    ],
  };
}

/**
 * Counts how many independent concerning visual signals are active.
 * Prevents a single weak/isolated indicator from escalating straight to DESCANSO RECOMENDADO.
 */
function hasStrongVisualPattern(fi: FacialIndicators | null): boolean {
  if (!fi || !fi.faceDetected || fi.qualityLevel === 'unreliable' || fi.confidence < 0.45) {
    return false;
  }
  let strongSignals = 0;
  if (fi.prolongedClosuresCount >= 2 || fi.perclos >= 24) strongSignals += 1;
  if (fi.yawnCountRecent >= 2) strongSignals += 1;
  if (fi.headStabilityScore < 70 || fi.headDroopDegrees >= 14) strongSignals += 1;
  return strongSignals >= 2 || fi.perclos >= 30 || fi.prolongedClosuresCount >= 3;
}

function buildSafetyProtocolAlert(params: {
  state: RecommendationActionState;
  profile?: UserProfile | null;
  estimate: FatigueEstimate;
  cog?: CognitiveDimensionAssessment | null;
  hasFreshHighSelf: boolean;
  strongVisual: boolean;
}): SafetyProtocolAlert | null {
  const { state, profile, cog, hasFreshHighSelf, strongVisual } = params;
  const highRisk = isHighRiskProfile(profile);
  const isDriving = profile?.activityType === 'driving';
  const isCurrentlyDriving = Boolean(isDriving && profile?.isCurrentlyDriving);
  const kssAlert = Boolean(cog?.highSleepinessAlert);

  const triggeredBy: SafetyProtocolAlert['triggeredBy'] = [];
  if (highRisk) triggeredBy.push('high_risk_profile');
  if (kssAlert) triggeredBy.push('kss_high_sleepiness');
  if (strongVisual) triggeredBy.push('visual_signals');
  if (hasFreshHighSelf) triggeredBy.push('self_assessment');
  if (cog?.priorityBreakSuggested || cog?.status === 'relevant_change') {
    triggeredBy.push('cognitive_change');
  }

  const drivingGuidance = isDriving
    ? isCurrentlyDriving
      ? 'NO interactúes con la aplicación ni realices pruebas mientras conduces. Detén el vehículo en un lugar seguro en cuanto sea posible, sin maniobras bruscas. Sigue los protocolos de seguridad y solicita un relevo si corresponde.'
      : 'No inicies la conducción si notas somnolencia. Si ya estás en ruta, no manipules la aplicación al volante: detente en un lugar seguro en cuanto puedas sin maniobras bruscas y sigue los protocolos de seguridad.'
    : undefined;

  // Critical alert: KSS >= 8 (always critical) OR rest_recommended with high-risk profile
  if (kssAlert || (highRisk && state === 'rest_recommended')) {
    const coreMessage = highRisk
      ? 'No se recomienda iniciar o continuar esta actividad en este momento. Se han identificado señales preocupantes de fatiga. Descansa y solicita un relevo si corresponde.'
      : 'Has reportado somnolencia muy elevada (Karolinska ≥ 8). No se recomienda iniciar ni continuar tareas exigentes o de riesgo en este momento. Detente y descansa.';

    return {
      active: true,
      severity: 'critical',
      title: 'ALERTA DE SEGURIDAD',
      message: coreMessage,
      drivingGuidance,
      disclaimer: PRUDENT_APTITUDE_DISCLAIMER,
      triggeredBy,
    };
  }

  // Caution safety notice for high-risk profiles when state is 'caution'
  if (highRisk && state === 'caution') {
    return {
      active: true,
      severity: 'caution',
      title: 'PRECAUCIÓN EN ACTIVIDAD DE ALTO RIESGO',
      message:
        'Tu perfil corresponde a una actividad de alto riesgo y se observan señales iniciales de cansancio. Planifica una pausa en condiciones seguras antes de que la fatiga aumente y solicita apoyo o relevo si lo necesitas.',
      drivingGuidance,
      disclaimer: PRUDENT_APTITUDE_DISCLAIMER,
      triggeredBy,
    };
  }

  return null;
}

/**
 * Authoritative 4-state actionable guidance engine shared across Dashboard,
 * Monitoring, Evaluation Center, and Alerts.
 * Profile ONLY adapts wording, safety priority, and risk protocol — NEVER alters metrics.
 */
export function buildActionableGuidance(ctx: RecommendationContext): ActionableGuidance {
  const quality = getFallbackQualityReport(ctx.estimate);
  const effectiveCategory = resolveEffectiveCategory(ctx.estimate, ctx.sensitivity);
  const cog = ctx.cognitiveDimension ?? ctx.estimate.cognitiveDimension ?? null;
  const profile = ctx.profile ?? null;
  const highRisk = isHighRiskProfile(profile);
  const isDriving = profile?.activityType === 'driving';
  const isCurrentlyDriving = Boolean(isDriving && profile?.isCurrentlyDriving);

  const hasFreshSelf =
    ctx.latestAssessment !== null &&
    Math.max(0, ctx.estimate.timestamp - ctx.latestAssessment.timestamp) <= SELF_ASSESSMENT_MAX_AGE_MS;
  const selfScore = hasFreshSelf ? ctx.latestAssessment!.computedScore : null;
  const hasFreshHighSelf = selfScore !== null && selfScore >= 65;
  const strongVisual = hasStrongVisualPattern(ctx.facialIndicators);

  const kssAlert = Boolean(cog?.highSleepinessAlert);
  const cogPriorityBreak = Boolean(cog?.priorityBreakSuggested);
  const cogIsolated = cog?.status === 'mild_variation';
  const minsSinceBreak = Math.round(ctx.secondsSinceLastBreak / 60);
  const longStretch = minsSinceBreak >= ctx.breakFrequencyMinutes;

  // Single-weak-signal safeguard: if only 1 minor visual cue without self-assessment/cognitive support,
  // cap escalation to 'caution' instead of jumping straight to 'rest_recommended'.
  const onlySingleWeakVisual =
    ctx.estimate.breakdown.usedCamera &&
    !hasFreshSelf &&
    !kssAlert &&
    !cogPriorityBreak &&
    !strongVisual &&
    ctx.estimate.score < 74;

  // Determine the 4 explicit states
  let state: RecommendationActionState;
  if (kssAlert) {
    state = 'rest_recommended';
  } else if (quality.level === 'unreliable') {
    state = 'unreliable';
  } else if (
    (effectiveCategory === 'very_high' || effectiveCategory === 'elevated' || cogPriorityBreak) &&
    !onlySingleWeakVisual
  ) {
    state = 'rest_recommended';
  } else if (
    effectiveCategory === 'moderate' ||
    onlySingleWeakVisual ||
    cogIsolated ||
    longStretch
  ) {
    state = 'caution';
  } else {
    state = 'no_clear_signals';
  }

  const safetyAlert = buildSafetyProtocolAlert({
    state,
    profile,
    estimate: ctx.estimate,
    cog,
    hasFreshHighSelf,
    strongVisual,
  });

  // Build concise, low-cognitive-load copy per state
  if (state === 'unreliable') {
    const cameraIssue =
      ctx.cameraStatus === 'no_face' ||
      (ctx.facialIndicators && ctx.facialIndicators.qualityLevel === 'unreliable');
    const reason =
      quality.reasons[0] ??
      'Faltan datos recientes (cámara válida, autoevaluación o prueba cognitiva) para valorar tu estado.';

    return {
      state,
      stateLabel: 'EVALUACIÓN NO FIABLE',
      headline: 'No hemos podido evaluar tu estado con suficiente confianza',
      needRestAnswer:
        'No hemos podido evaluar tu estado con suficiente confianza. Comprueba las condiciones y vuelve a intentarlo. La falta de datos no significa que estés descansado.',
      shortReason: reason,
      actionTitle: isCurrentlyDriving
        ? 'No manipules la aplicación mientras conduces'
        : cameraIssue
          ? 'Mejora las condiciones de cámara o responde la autoevaluación rápida'
          : 'Completa una autoevaluación rápida (20 segundos)',
      actionDescription: isCurrentlyDriving
        ? 'Si notas cansancio, detente en un lugar seguro cuando puedas. Realiza evaluaciones solo con el vehículo estacionado.'
        : cameraIssue
          ? 'Asegúrate de tener buena iluminación frontal y el rostro centrado, o responde 4 preguntas rápidas sin usar la cámara.'
          : 'El tiempo de actividad por sí solo no mide fatiga. Responde 4 preguntas rápidas o completa una evaluación facial de 2 minutos.',
      primaryButtonLabel: cameraIssue ? 'Revisar cámara o repetir' : 'Hacer autoevaluación rápida',
      primaryButtonAction: cameraIssue ? 'go_monitoring' : 'open_assessment',
      suggestedMinutesMin: 0,
      suggestedMinutesMax: 0,
      prudentDisclaimer: PRUDENT_APTITUDE_DISCLAIMER,
      evaluationQuality: quality,
      safetyAlert,
      isSimulated: ctx.estimate.isSimulated,
      updatedAt: ctx.estimate.timestamp,
    };
  }

  if (state === 'rest_recommended') {
    const isSevere = kssAlert || effectiveCategory === 'very_high';
    const minM = isSevere ? 10 : 5;
    const maxM = isSevere ? 15 : 10;

    const shortReason = kssAlert
      ? `Somnolencia muy elevada en la escala Karolinska (nivel ${cog?.latestKssScore ?? 8}/9).`
      : cogPriorityBreak
        ? cog?.headline ?? 'Variaciones desfavorables repetidas en pruebas cognitivas recientes.'
        : strongVisual && hasFreshHighSelf
          ? 'Coinciden señales visuales de cansancio y tu autoevaluación reciente.'
          : strongVisual
            ? 'Se han observado cierres oculares prolongados, bostezos frecuentes o descenso postural.'
            : 'Tu autoevaluación y los indicadores acumulados reflejan cansancio elevado.';

    return {
      state,
      stateLabel: 'DESCANSO RECOMENDADO',
      headline: highRisk
        ? 'Detente en condiciones seguras y descansa'
        : 'Se identificaron señales preocupantes: conviene descansar ahora',
      needRestAnswer: highRisk
        ? 'Se identificaron señales preocupantes. Te recomendamos descansar antes de retomar tu actividad y solicitar un relevo si corresponde.'
        : `Se identificaron señales preocupantes. Te recomendamos descansar entre ${minM} y ${maxM} minutos antes de retomar tu actividad.`,
      shortReason,
      actionTitle: isCurrentlyDriving
        ? 'Detente en un lugar seguro sin maniobras bruscas'
        : highRisk
          ? `Descansa ${minM}–${maxM} min y solicita relevo si corresponde`
          : `Haz una pausa de ${minM} a ${maxM} minutos ahora`,
      actionDescription: isCurrentlyDriving
        ? 'No uses el dispositivo mientras conduces. Para en un área segura en cuanto sea posible, descansa y sigue el protocolo de tu empresa.'
        : 'Aléjate de la tarea y de las pantallas, hidrátate y descansa antes de decidir si continúas.',
      primaryButtonLabel: `Iniciar pausa (${minM}–${maxM} min)`,
      primaryButtonAction: 'start_break',
      suggestedMinutesMin: minM,
      suggestedMinutesMax: maxM,
      prudentDisclaimer: PRUDENT_APTITUDE_DISCLAIMER,
      evaluationQuality: quality,
      safetyAlert,
      isSimulated: ctx.estimate.isSimulated,
      updatedAt: ctx.estimate.timestamp,
    };
  }

  if (state === 'caution') {
    const shortReason = cogIsolated
      ? 'Se ha observado una variación puntual en tu última prueba cognitiva respecto a tu referencia.'
      : longStretch
        ? `Llevas ${minsSinceBreak} min seguidos sin pausa (por encima de tu intervalo de ${ctx.breakFrequencyMinutes} min).`
        : 'Se detectan señales iniciales o moderadas de cansancio en los indicadores disponibles.';

    return {
      state,
      stateLabel: 'PRECAUCIÓN',
      headline: highRisk
        ? 'Señales iniciales: planifica un descanso pronto'
        : 'Empiezan a aparecer señales de cansancio',
      needRestAnswer:
        'Se identificaron algunas señales que justifican prestar atención a tu estado. Considera realizar una pausa breve (2–5 minutos).',
      shortReason,
      actionTitle: isCurrentlyDriving
        ? 'Prevé una parada en la próxima área segura'
        : 'Haz una micropausa de 2 a 3 minutos',
      actionDescription: isCurrentlyDriving
        ? 'No interactúes con PAUSA al volante. Cuando pares en un lugar seguro, estira las piernas y evalúa si necesitas un relevo.'
        : 'Descansa la vista, mueve los hombros y bebe agua. Si llevas tiempo sin responder, actualiza tu autoevaluación.',
      primaryButtonLabel: 'Hacer pausa breve (3 min)',
      primaryButtonAction: 'start_break',
      suggestedMinutesMin: 2,
      suggestedMinutesMax: 5,
      prudentDisclaimer: PRUDENT_APTITUDE_DISCLAIMER,
      evaluationQuality: quality,
      safetyAlert,
      isSimulated: ctx.estimate.isSimulated,
      updatedAt: ctx.estimate.timestamp,
    };
  }

  // state === 'no_clear_signals'
  return {
    state,
    stateLabel: 'SIN SEÑALES CLARAS',
    headline: 'Sin señales claras de fatiga en los datos actuales',
    needRestAnswer:
      'No se identificaron señales suficientes para recomendar un descanso inmediato. Esto no garantiza que estés descansado.',
    shortReason:
      quality.activeSources.length > 0
        ? `Datos estables en: ${quality.activeSources.join(' y ')}.`
        : 'Indicadores dentro de rangos habituales.',
    actionTitle:
      ctx.sessionStatus === 'idle'
        ? 'Inicia una sesión cuando comiences tu jornada'
        : `Mantén tu próxima pausa en ${Math.max(1, ctx.breakFrequencyMinutes - minsSinceBreak)} min`,
    actionDescription:
      'Recuerda descansar la vista periódicamente, hidratarte y escuchar tus propias sensaciones: si te sientes cansado, haz una pausa aunque no haya alertas.',
    primaryButtonLabel:
      ctx.sessionStatus === 'idle' ? 'Iniciar sesión de control' : 'Hacer pausa preventiva (2 min)',
    primaryButtonAction: ctx.sessionStatus === 'idle' ? 'start_session' : 'start_break',
    suggestedMinutesMin: 0,
    suggestedMinutesMax: 2,
    prudentDisclaimer: PRUDENT_APTITUDE_DISCLAIMER,
    evaluationQuality: quality,
    safetyAlert,
    isSimulated: ctx.estimate.isSimulated,
    updatedAt: ctx.estimate.timestamp,
  };
}

/**
 * Generates a personalized break recommendation matching the observed fatigue signals
 * and aligned with buildActionableGuidance.
 */
export function generateBreakRecommendation(ctx: RecommendationContext): BreakRecommendation {
  const effectiveCategory = resolveEffectiveCategory(ctx.estimate, ctx.sensitivity);
  const guidance = buildActionableGuidance(ctx);
  const rotation = ctx.rotationIndex ?? 0;

  // Pick most relevant activity based on specific signals
  const eyeStrainHigh =
    (ctx.facialIndicators?.faceDetected &&
      ctx.facialIndicators.qualityLevel !== 'unreliable' &&
      (ctx.facialIndicators.perclos >= 18 ||
        ctx.facialIndicators.prolongedClosuresCount >= 1 ||
        ctx.facialIndicators.blinkRatePerMin < 7)) ||
    (ctx.latestAssessment !== null && ctx.latestAssessment.eyeStrain >= 4);

  const yawnsOrDroop =
    ctx.facialIndicators?.faceDetected &&
    ctx.facialIndicators.qualityLevel !== 'unreliable' &&
    (ctx.facialIndicators.yawnCountRecent >= 2 || ctx.facialIndicators.headStabilityScore < 75);

  const longDeskStretch = ctx.secondsSinceLastBreak >= ctx.breakFrequencyMinutes * 60;

  let preferredIds: string[];
  if (effectiveCategory === 'very_high' || guidance.state === 'rest_recommended') {
    preferredIds = ['screen-disconnect', 'walk-stretch', 'hydrate', 'visual-rest'];
  } else if (eyeStrainHigh) {
    preferredIds = ['visual-rest', 'screen-disconnect', 'hydrate', 'posture-reset'];
  } else if (yawnsOrDroop) {
    preferredIds = ['walk-stretch', 'hydrate', 'gentle-mobility', 'screen-disconnect'];
  } else if (longDeskStretch) {
    preferredIds = ['gentle-mobility', 'posture-reset', 'walk-stretch', 'hydrate'];
  } else {
    preferredIds = ['posture-reset', 'visual-rest', 'hydrate', 'gentle-mobility'];
  }

  const chosenId = preferredIds[rotation % preferredIds.length];
  const primaryActivity =
    BREAK_ACTIVITIES.find((a) => a.id === chosenId) ?? BREAK_ACTIVITIES[0];
  const secondaryActivities = preferredIds
    .filter((id) => id !== primaryActivity.id)
    .slice(0, 2)
    .map((id) => BREAK_ACTIVITIES.find((a) => a.id === id))
    .filter((a): a is BreakActivity => Boolean(a));

  const id = `rec-${ctx.estimate.timestamp}-${Math.random().toString(36).slice(2, 7)}`;
  const cog = ctx.cognitiveDimension ?? ctx.estimate.cognitiveDimension;

  // Priority safety case: Very high subjective sleepiness (KSS >= 8)
  if (cog?.highSleepinessAlert) {
    const disconnectActivity =
      BREAK_ACTIVITIES.find((a) => a.id === 'screen-disconnect') ?? primaryActivity;
    return {
      id,
      createdAt: ctx.estimate.timestamp,
      category: 'very_high',
      actionState: 'rest_recommended',
      fatigueScore: Math.max(ctx.estimate.score, 82),
      reason:
        'Somnolencia percibida muy elevada en la escala Karolinska. Conviene interrumpir tareas de atención sostenida y descansar (no utilices PAUSA para valorar aptitud para conducir u operar maquinaria).',
      suggestedMinutesMin: 10,
      suggestedMinutesMax: 15,
      defaultDurationSeconds: 720,
      activity: disconnectActivity,
      secondaryActivities,
      status: 'active',
    };
  }

  // Unreliable evaluation case
  if (guidance.state === 'unreliable') {
    return {
      id,
      createdAt: ctx.estimate.timestamp,
      category: 'low',
      actionState: 'unreliable',
      fatigueScore: ctx.estimate.score,
      reason: `${guidance.shortReason} Realiza una autoevaluación o mejora las condiciones de la cámara.`,
      suggestedMinutesMin: 0,
      suggestedMinutesMax: 2,
      defaultDurationSeconds: 120,
      activity: primaryActivity,
      secondaryActivities,
      status: 'active',
    };
  }

  // Priority cognitive case: Multiple unfavorable cognitive tests + subjective tiredness or PVT + sleepiness
  if (cog?.priorityBreakSuggested && effectiveCategory === 'low') {
    return {
      id,
      createdAt: ctx.estimate.timestamp,
      category: 'elevated',
      actionState: 'rest_recommended',
      fatigueScore: ctx.estimate.score,
      reason: `${cog.headline}. ${cog.recommendationDetail}`,
      suggestedMinutesMin: 5,
      suggestedMinutesMax: 10,
      defaultDurationSeconds: 420,
      activity: primaryActivity,
      secondaryActivities,
      status: 'active',
    };
  }

  if (effectiveCategory === 'low') {
    const minsSinceBreak = Math.round(ctx.secondsSinceLastBreak / 60);
    return {
      id,
      createdAt: ctx.estimate.timestamp,
      category: 'low',
      actionState: guidance.state,
      fatigueScore: ctx.estimate.score,
      reason:
        minsSinceBreak >= ctx.breakFrequencyMinutes
          ? `Sin señales elevadas de fatiga, pero llevas ${minsSinceBreak} min de actividad continua. Conviene hacer una pausa preventiva breve.`
          : 'Sin señales claras de fatiga en los indicadores actuales (esto no garantiza que estés descansado). Mantén hábitos regulares de descanso.',
      suggestedMinutesMin: 0,
      suggestedMinutesMax: 2,
      defaultDurationSeconds: 120,
      activity: primaryActivity,
      secondaryActivities,
      status: 'active',
    };
  }

  if (effectiveCategory === 'moderate') {
    const reason = eyeStrainHigh
      ? 'Se detectan signos iniciales de fatiga y sobrecarga visual. Una micropausa de 2 a 3 minutos ayuda a recuperar enfoque.'
      : 'El índice estimado refleja fatiga moderada. Es un buen momento para realizar una micropausa orientativa de 2 a 3 minutos.';
    return {
      id,
      createdAt: ctx.estimate.timestamp,
      category: 'moderate',
      actionState: guidance.state,
      fatigueScore: ctx.estimate.score,
      reason,
      suggestedMinutesMin: 2,
      suggestedMinutesMax: 3,
      defaultDurationSeconds: 150, // 2m 30s
      activity: primaryActivity,
      secondaryActivities,
      status: 'active',
    };
  }

  if (effectiveCategory === 'elevated') {
    const reason = yawnsOrDroop
      ? 'Se observan señales acumuladas de cansancio (bostezos o postura descendente) y fatiga elevada. Conviene descansar de 5 a 10 minutos.'
      : 'Tu estimación se encuentra en fatiga elevada. Se recomienda realizar un descanso orientativo de 5 a 10 minutos lejos de la tarea actual.';
    return {
      id,
      createdAt: ctx.estimate.timestamp,
      category: 'elevated',
      actionState: guidance.state,
      fatigueScore: ctx.estimate.score,
      reason,
      suggestedMinutesMin: 5,
      suggestedMinutesMax: 10,
      defaultDurationSeconds: 420, // 7 min
      activity: primaryActivity,
      secondaryActivities,
      status: 'active',
    };
  }

  return {
    id,
    createdAt: ctx.estimate.timestamp,
    category: 'very_high',
    actionState: guidance.state,
    fatigueScore: ctx.estimate.score,
    reason:
      'El índice estimado indica fatiga muy elevada. Es aconsejable detener temporalmente la actividad y realizar un descanso orientativo de 10 a 15 minutos.',
    suggestedMinutesMin: 10,
    suggestedMinutesMax: 15,
    defaultDurationSeconds: 720, // 12 min
    activity: primaryActivity,
    secondaryActivities,
    status: 'active',
  };
}
