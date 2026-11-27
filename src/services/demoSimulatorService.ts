import {
  CognitiveDimensionAssessment,
  DemoScenario,
  EvaluationQualityLevel,
  FacialIndicators,
  LightingQuality,
  SelfAssessmentRecord,
} from '../types';

export interface DemoSnapshot {
  facialIndicators: FacialIndicators;
  simulatedAssessment: SelfAssessmentRecord | null;
  simulatedCognitiveDimension: CognitiveDimensionAssessment | null;
  simulatedCameraActive: boolean;
  simulatedActiveSeconds: number;
  simulatedSinceBreakSeconds: number;
}

interface ScenarioProfile {
  cameraActive: boolean;
  faceDetected: boolean;
  includeAssessment: boolean;
  includeHighKss: boolean;
  visualScoreBase: number;
  selfScoreBase: number;
  perclosBase: number;
  blinkRateBase: number;
  avgBlinkDurationBase: number;
  prolongedClosures: number;
  yawnsRecent: number;
  headDroopBase: number;
  headStabilityBase: number;
  activeSecondsBase: number;
  sinceBreakSecondsBase: number;
  tiredness: number;
  concentration: number;
  eyeStrain: number;
  needForBreak: number;
  confidence: number;
  detectionRatio: number;
  sampleCount: number;
  lightingQuality: LightingQuality;
  extremeHeadAngle: boolean;
  qualityLevel: EvaluationQualityLevel;
  qualityIssues: string[];
}

const SCENARIO_PROFILES: Record<DemoScenario, ScenarioProfile> = {
  low: {
    cameraActive: true,
    faceDetected: true,
    includeAssessment: true,
    includeHighKss: false,
    visualScoreBase: 16,
    selfScoreBase: 18,
    perclosBase: 8.5,
    blinkRateBase: 16.5,
    avgBlinkDurationBase: 165,
    prolongedClosures: 0,
    yawnsRecent: 0,
    headDroopBase: 2.1,
    headStabilityBase: 95,
    activeSecondsBase: 18 * 60,
    sinceBreakSecondsBase: 18 * 60,
    tiredness: 1,
    concentration: 1,
    eyeStrain: 2,
    needForBreak: 1,
    confidence: 0.91,
    detectionRatio: 0.96,
    sampleCount: 140,
    lightingQuality: 'good',
    extremeHeadAngle: false,
    qualityLevel: 'valid',
    qualityIssues: [],
  },
  moderate: {
    cameraActive: true,
    faceDetected: true,
    includeAssessment: true,
    includeHighKss: false,
    visualScoreBase: 46,
    selfScoreBase: 48,
    perclosBase: 17.5,
    blinkRateBase: 11.5,
    avgBlinkDurationBase: 260,
    prolongedClosures: 1,
    yawnsRecent: 1,
    headDroopBase: 8.4,
    headStabilityBase: 82,
    activeSecondsBase: 55 * 60,
    sinceBreakSecondsBase: 48 * 60,
    tiredness: 3,
    concentration: 3,
    eyeStrain: 3,
    needForBreak: 3,
    confidence: 0.89,
    detectionRatio: 0.94,
    sampleCount: 135,
    lightingQuality: 'good',
    extremeHeadAngle: false,
    qualityLevel: 'valid',
    qualityIssues: [],
  },
  elevated: {
    cameraActive: true,
    faceDetected: true,
    includeAssessment: true,
    includeHighKss: false,
    visualScoreBase: 71,
    selfScoreBase: 72,
    perclosBase: 26.8,
    blinkRateBase: 8.2,
    avgBlinkDurationBase: 380,
    prolongedClosures: 3,
    yawnsRecent: 2,
    headDroopBase: 14.5,
    headStabilityBase: 66,
    activeSecondsBase: 105 * 60,
    sinceBreakSecondsBase: 78 * 60,
    tiredness: 4,
    concentration: 4,
    eyeStrain: 4,
    needForBreak: 4,
    confidence: 0.88,
    detectionRatio: 0.92,
    sampleCount: 130,
    lightingQuality: 'good',
    extremeHeadAngle: false,
    qualityLevel: 'valid',
    qualityIssues: [],
  },
  very_high: {
    cameraActive: true,
    faceDetected: true,
    includeAssessment: true,
    includeHighKss: false,
    visualScoreBase: 89,
    selfScoreBase: 90,
    perclosBase: 38.4,
    blinkRateBase: 6.4,
    avgBlinkDurationBase: 510,
    prolongedClosures: 5,
    yawnsRecent: 4,
    headDroopBase: 21.0,
    headStabilityBase: 48,
    activeSecondsBase: 165 * 60,
    sinceBreakSecondsBase: 115 * 60,
    tiredness: 5,
    concentration: 5,
    eyeStrain: 5,
    needForBreak: 5,
    confidence: 0.9,
    detectionRatio: 0.93,
    sampleCount: 132,
    lightingQuality: 'good',
    extremeHeadAngle: false,
    qualityLevel: 'valid',
    qualityIssues: [],
  },
  insufficient_data: {
    cameraActive: false,
    faceDetected: false,
    includeAssessment: false,
    includeHighKss: false,
    visualScoreBase: 0,
    selfScoreBase: 0,
    perclosBase: 0,
    blinkRateBase: 0,
    avgBlinkDurationBase: 0,
    prolongedClosures: 0,
    yawnsRecent: 0,
    headDroopBase: 0,
    headStabilityBase: 100,
    activeSecondsBase: 40 * 60,
    sinceBreakSecondsBase: 40 * 60,
    tiredness: 1,
    concentration: 1,
    eyeStrain: 1,
    needForBreak: 1,
    confidence: 0,
    detectionRatio: 0,
    sampleCount: 0,
    lightingQuality: 'unknown',
    extremeHeadAngle: false,
    qualityLevel: 'unreliable',
    qualityIssues: [
      'Sin cámara activa ni autoevaluación reciente. Solo existe tiempo de actividad.',
    ],
  },
  unreliable_camera: {
    cameraActive: true,
    faceDetected: true,
    includeAssessment: false,
    includeHighKss: false,
    visualScoreBase: 18,
    selfScoreBase: 0,
    perclosBase: 0,
    blinkRateBase: 0,
    avgBlinkDurationBase: 0,
    prolongedClosures: 0,
    yawnsRecent: 0,
    headDroopBase: 4.5,
    headStabilityBase: 76,
    activeSecondsBase: 32 * 60,
    sinceBreakSecondsBase: 32 * 60,
    tiredness: 1,
    concentration: 1,
    eyeStrain: 1,
    needForBreak: 1,
    confidence: 0.24,
    detectionRatio: 0.34,
    sampleCount: 6,
    lightingQuality: 'low',
    extremeHeadAngle: true,
    qualityLevel: 'unreliable',
    qualityIssues: [
      'Iluminación insuficiente para medir los ojos con fiabilidad.',
      'Cabeza demasiado girada o inclinada para medir los ojos con fiabilidad.',
      'Seguimiento facial intermitente (pérdida frecuente del rostro).',
    ],
  },
  high_sleepiness_kss: {
    cameraActive: true,
    faceDetected: true,
    includeAssessment: true,
    includeHighKss: true,
    visualScoreBase: 54,
    selfScoreBase: 76,
    perclosBase: 21.4,
    blinkRateBase: 9.2,
    avgBlinkDurationBase: 340,
    prolongedClosures: 2,
    yawnsRecent: 2,
    headDroopBase: 12.2,
    headStabilityBase: 70,
    activeSecondsBase: 95 * 60,
    sinceBreakSecondsBase: 70 * 60,
    tiredness: 5,
    concentration: 4,
    eyeStrain: 4,
    needForBreak: 5,
    confidence: 0.86,
    detectionRatio: 0.91,
    sampleCount: 120,
    lightingQuality: 'good',
    extremeHeadAngle: false,
    qualityLevel: 'valid',
    qualityIssues: [],
  },
};

/**
 * Generates smooth, deterministic simulated facial & fatigue signals for Simulation Mode.
 * Every output is explicitly marked with isSimulated: true and is strictly isolated from real history.
 */
export function generateDemoSnapshot(scenario: DemoScenario, tick: number, now: number): DemoSnapshot {
  const p = SCENARIO_PROFILES[scenario];
  const waveA = Math.sin(tick * 0.45);
  const waveB = Math.cos(tick * 0.3);

  const isDegraded = scenario === 'insufficient_data' || scenario === 'unreliable_camera';

  const visualFatigueScore = isDegraded
    ? p.visualScoreBase
    : Math.round(Math.min(100, Math.max(0, p.visualScoreBase + waveA * 3.2)));
  const perclos = isDegraded
    ? 0
    : Math.round(Math.max(2, p.perclosBase + waveA * 1.8) * 10) / 10;
  const blinkRatePerMin = isDegraded
    ? 0
    : Math.round(Math.max(3, p.blinkRateBase + waveB * 1.1) * 10) / 10;
  const headDroopDegrees = isDegraded
    ? p.headDroopBase
    : Math.round(Math.max(0, p.headDroopBase + waveA * 1.4) * 10) / 10;
  const headStabilityScore = isDegraded
    ? p.headStabilityBase
    : Math.round(Math.min(100, Math.max(25, p.headStabilityBase - waveA * 3)));

  const eyesClosedNow =
    !isDegraded &&
    ((scenario === 'very_high' && tick % 5 === 0) ||
      (scenario === 'elevated' && tick % 8 === 0) ||
      (scenario === 'high_sleepiness_kss' && tick % 7 === 0));
  const isYawningNow =
    !isDegraded &&
    ((scenario === 'very_high' && tick % 9 === 2) ||
      (scenario === 'elevated' && tick % 13 === 4) ||
      (scenario === 'high_sleepiness_kss' && tick % 10 === 3));

  const facialIndicators: FacialIndicators = {
    timestamp: now,
    faceDetected: scenario === 'unreliable_camera' ? tick % 3 !== 0 : p.faceDetected,
    eyesClosedNow,
    currentClosureDurationMs: eyesClosedNow ? (scenario === 'very_high' ? 840 : 560) : 0,
    blinkRatePerMin,
    avgBlinkDurationMs: isDegraded ? 0 : Math.round(p.avgBlinkDurationBase + waveB * 18),
    prolongedClosuresCount: p.prolongedClosures,
    perclos,
    yawnCountRecent: p.yawnsRecent,
    isYawningNow,
    headDroopDegrees,
    headTiltDegrees: isDegraded
      ? 0
      : Math.round(Math.abs(waveB * (scenario === 'very_high' ? 9 : 3.5)) * 10) / 10,
    headStabilityScore,
    visualFatigueScore,
    confidence: p.confidence,
    detectionRatio: p.detectionRatio,
    sampleCount: p.sampleCount,
    lightingQuality: p.lightingQuality,
    extremeHeadAngle: p.extremeHeadAngle,
    qualityLevel: p.qualityLevel,
    qualityIssues: [...p.qualityIssues],
    isSimulated: true,
  };

  const simulatedAssessment: SelfAssessmentRecord | null = p.includeAssessment
    ? {
        id: `demo-sa-${scenario}`,
        timestamp: now - 120_000, // 2 minutes ago
        perceivedTiredness: p.tiredness,
        concentrationLevel: p.concentration,
        eyeStrain: p.eyeStrain,
        needForBreak: p.needForBreak,
        computedScore: p.selfScoreBase,
      }
    : null;

  const simulatedCognitiveDimension: CognitiveDimensionAssessment | null = p.includeHighKss
    ? {
        status: 'relevant_change',
        evaluatedTestsCount: 1,
        testsWithBaselineCount: 0,
        unfavorableTestsCount: 1,
        repeatedPatternTests: [],
        latestByTest: {},
        comparisonsByTest: {},
        latestKssScore: 8,
        latestKssTimestamp: now,
        headline: 'SIMULACIÓN: Somnolencia muy elevada (Karolinska nivel 8)',
        explanation:
          'Escenario simulado con puntuación KSS 8/9 ("Con sueño, haciendo algún esfuerzo por mantenerse despierto"). No corresponde a una prueba real guardada.',
        recommendationTitle: 'Descanso prioritario recomendado (simulado)',
        recommendationDetail:
          'Permite comprobar cómo PAUSA activa el protocolo de descanso recomendado y la alerta de seguridad en actividades de riesgo.',
        priorityBreakSuggested: true,
        highSleepinessAlert: true,
        experimentalScoreDelta: 12,
        updatedAt: now,
      }
    : null;

  return {
    facialIndicators,
    simulatedAssessment,
    simulatedCognitiveDimension,
    simulatedCameraActive: p.cameraActive,
    simulatedActiveSeconds: p.activeSecondsBase + tick * 5,
    simulatedSinceBreakSeconds: p.sinceBreakSecondsBase + tick * 5,
  };
}
