import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FacialCalibrator, createInitialCalibrationProfile } from '../facialCalibration';
import { FacialIndicatorAnalyzer } from '../facialIndicatorAnalyzer';
import { FatigueEstimationEngine, SELF_ASSESSMENT_MAX_AGE_MS } from '../fatigueEngine';
import { buildActionableGuidance, generateBreakRecommendation } from '../recommendationEngine';
import { generateDemoSnapshot } from '../../services/demoSimulatorService';
import { DEFAULT_USER_PROFILE, storageService } from '../../services/storageService';
import {
  CognitiveDimensionAssessment,
  DemoScenario,
  RawFacialFrame,
  SelfAssessmentRecord,
  SessionRecord,
  UserProfile,
} from '../../types';

function makeFrame(overrides: Partial<RawFacialFrame> & { timestamp: number }): RawFacialFrame {
  return {
    faceDetected: true,
    eyeBlinkLeft: 0.12,
    eyeBlinkRight: 0.12,
    jawOpen: 0.05,
    headPose: { pitch: 0, yaw: 0, roll: 0, reliable: true },
    detectionConfidence: 0.9,
    lightingQuality: 'good',
    meanLuminance: 135,
    faceCentered: true,
    ...overrides,
  };
}

function makeCalibratedProfile() {
  const cal = createInitialCalibrationProfile();
  return {
    ...cal,
    completed: true,
    progress: 100,
    sampleCount: 30,
    baselineBlinkScore: 0.12,
    eyeClosureThreshold: 0.56,
    baselineJawOpen: 0.05,
    yawnJawThreshold: 0.45,
    baselinePitch: 0,
    baselineRoll: 0,
    calibratedAt: 1_000_000,
  };
}

const LOW_RISK_PROFILE: UserProfile = {
  occupation: 'Estudiante',
  habitualActivity: 'Estudio diario',
  activityType: 'study',
  riskLevel: 'low',
  typicalSchedule: '09:00 - 14:00',
  typicalShiftHours: 5,
  isCurrentlyDriving: false,
  configuredAt: 1_000_000,
};

const HIGH_RISK_DRIVING_PROFILE: UserProfile = {
  occupation: 'Conductor profesional',
  habitualActivity: 'Rutas interurbanas',
  activityType: 'driving',
  riskLevel: 'high',
  typicalSchedule: '06:00 - 14:00',
  typicalShiftHours: 8,
  isCurrentlyDriving: true,
  configuredAt: 1_000_000,
};

describe('PAUSA 1.0 — Auditoría y calidad de detección facial', () => {
  it('FacialCalibrator rechaza fotogramas con baja iluminación, rostro descentrado o giro lateral extremo', () => {
    const calibrator = new FacialCalibrator();
    calibrator.addSample(makeFrame({ timestamp: 100, lightingQuality: 'low' }));
    calibrator.addSample(makeFrame({ timestamp: 200, faceCentered: false }));
    calibrator.addSample(
      makeFrame({ timestamp: 300, headPose: { pitch: 0, yaw: 30, roll: 0, reliable: true } })
    );
    assert.equal(calibrator.getProfile().sampleCount, 0);

    calibrator.addSample(makeFrame({ timestamp: 400 }));
    assert.equal(calibrator.getProfile().sampleCount, 1);
  });

  it('FacialIndicatorAnalyzer evita falsos cierres prolongados ante saltos de fotogramas (>1200ms)', () => {
    const analyzer = new FacialIndicatorAnalyzer();
    const cal = makeCalibratedProfile();
    let t = 10_000;

    // Warm up with stable open eyes
    for (let i = 0; i < 15; i++) {
      analyzer.processFrame(makeFrame({ timestamp: t }), cal);
      t += 100;
    }

    // Start eye closure at t, then simulate browser tab freeze of 2500ms
    analyzer.processFrame(makeFrame({ timestamp: t, eyeBlinkLeft: 0.82, eyeBlinkRight: 0.8 }), cal);
    t += 2500;
    const afterGap = analyzer.processFrame(
      makeFrame({ timestamp: t, eyeBlinkLeft: 0.82, eyeBlinkRight: 0.8 }),
      cal
    );

    // Continuity guard must reset closure timer instead of recording a fake 2.5s prolonged closure
    assert.equal(afterGap.prolongedClosuresCount, 0);
    assert.ok(afterGap.currentClosureDurationMs < 500);
  });

  it('FacialIndicatorAnalyzer ignora guiños unilaterales (asimetría alta) como cierre ocular bilateral', () => {
    const analyzer = new FacialIndicatorAnalyzer();
    const cal = makeCalibratedProfile();
    let t = 20_000;

    for (let i = 0; i < 12; i++) {
      // Left eye closed (0.88), right eye wide open (0.10) -> asymmetry 0.78
      analyzer.processFrame(makeFrame({ timestamp: t, eyeBlinkLeft: 0.88, eyeBlinkRight: 0.1 }), cal);
      t += 100;
    }
    const res = analyzer.processFrame(
      makeFrame({ timestamp: t, eyeBlinkLeft: 0.12, eyeBlinkRight: 0.12 }),
      cal
    );
    assert.equal(res.prolongedClosuresCount, 0);
    assert.equal(res.perclos, 0);
  });

  it('FacialIndicatorAnalyzer clasifica condiciones malas como unreliable y progresa a valid con muestras estables', () => {
    const analyzer = new FacialIndicatorAnalyzer();
    const cal = makeCalibratedProfile();
    let t = 30_000;

    const degraded = analyzer.processFrame(
      makeFrame({
        timestamp: t,
        lightingQuality: 'low',
        headPose: { pitch: 0, yaw: 38, roll: 0, reliable: true },
      }),
      cal
    );
    assert.equal(degraded.qualityLevel, 'unreliable');
    assert.equal(degraded.extremeHeadAngle, true);
    assert.ok((degraded.qualityIssues?.length ?? 0) >= 2);

    // Now feed 70 stable good frames (~7s)
    analyzer.reset();
    let latest = degraded;
    for (let i = 0; i < 70; i++) {
      t += 100;
      latest = analyzer.processFrame(makeFrame({ timestamp: t }), cal);
    }
    assert.equal(latest.qualityLevel, 'valid');
    assert.equal(latest.qualityIssues?.length, 0);
  });
});

describe('PAUSA 1.0 — Estados de recomendación accionables y calidad de evaluación', () => {
  it('Solo tiempo de actividad -> EVALUACIÓN NO FIABLE (nunca se interpreta como ausencia de fatiga)', () => {
    const engine = new FatigueEstimationEngine();
    const now = 500_000;
    const est = engine.estimate({
      now,
      cameraActive: false,
      cameraEnabled: false,
      facialIndicators: null,
      latestAssessment: null,
      activeSeconds: 3600,
      secondsSinceLastBreak: 3600,
      breakFrequencyMinutes: 50,
    });

    assert.equal(est.evaluationQuality?.level, 'unreliable');
    const guidance = buildActionableGuidance({
      estimate: est,
      facialIndicators: null,
      latestAssessment: null,
      secondsSinceLastBreak: 3600,
      breakFrequencyMinutes: 50,
      sensitivity: 'medium',
      profile: LOW_RISK_PROFILE,
    });
    assert.equal(guidance.state, 'unreliable');
    assert.equal(guidance.stateLabel, 'EVALUACIÓN NO FIABLE');
  });

  it('Autoevaluación caducada (>90 min) sin cámara vuelve a EVALUACIÓN NO FIABLE', () => {
    const engine = new FatigueEstimationEngine();
    const now = 10_000_000;
    const expired: SelfAssessmentRecord = {
      id: 'sa-old',
      timestamp: now - SELF_ASSESSMENT_MAX_AGE_MS - 60_000,
      perceivedTiredness: 4,
      concentrationLevel: 4,
      eyeStrain: 4,
      needForBreak: 4,
      computedScore: 75,
    };

    const est = engine.estimate({
      now,
      cameraActive: false,
      facialIndicators: null,
      latestAssessment: expired,
      activeSeconds: 1800,
      secondsSinceLastBreak: 1800,
      breakFrequencyMinutes: 50,
    });

    const guidance = buildActionableGuidance({
      estimate: est,
      facialIndicators: null,
      latestAssessment: expired,
      secondsSinceLastBreak: 1800,
      breakFrequencyMinutes: 50,
      sensitivity: 'medium',
      profile: LOW_RISK_PROFILE,
    });

    assert.equal(est.breakdown.selfAssessmentScore, null);
    assert.equal(guidance.state, 'unreliable');
  });

  it('Señales estables con datos válidos -> SIN SEÑALES CLARAS con aviso prudente', () => {
    const snap = generateDemoSnapshot('low', 1, 1_000_000);
    const engine = new FatigueEstimationEngine();
    const est = engine.estimate({
      now: 1_000_000,
      cameraActive: true,
      facialIndicators: { ...snap.facialIndicators, isSimulated: false },
      latestAssessment: snap.simulatedAssessment,
      activeSeconds: 600,
      secondsSinceLastBreak: 600,
      breakFrequencyMinutes: 50,
      isSimulated: false,
      immediateShift: true,
    });

    const guidance = buildActionableGuidance({
      estimate: est,
      facialIndicators: { ...snap.facialIndicators, isSimulated: false },
      latestAssessment: snap.simulatedAssessment,
      secondsSinceLastBreak: 600,
      breakFrequencyMinutes: 50,
      sensitivity: 'medium',
      profile: LOW_RISK_PROFILE,
    });

    assert.equal(guidance.state, 'no_clear_signals');
    assert.equal(guidance.stateLabel, 'SIN SEÑALES CLARAS');
    assert.match(guidance.needRestAnswer, /no garantiza que estés descansado/i);
  });

  it('Una sola señal visual débil sin respaldo subjetivo no escala directo a DESCANSO RECOMENDADO', () => {
    const snap = generateDemoSnapshot('moderate', 1, 2_000_000);
    const singleWeakVisual = {
      ...snap.facialIndicators,
      prolongedClosuresCount: 1,
      perclos: 19,
      yawnCountRecent: 0,
      headStabilityScore: 85,
      headDroopDegrees: 6,
      visualFatigueScore: 66,
      isSimulated: false,
    };

    const engine = new FatigueEstimationEngine();
    const est = engine.estimate({
      now: 2_000_000,
      cameraActive: true,
      facialIndicators: singleWeakVisual,
      latestAssessment: null,
      activeSeconds: 2000,
      secondsSinceLastBreak: 2000,
      breakFrequencyMinutes: 50,
      immediateShift: true,
    });

    const guidance = buildActionableGuidance({
      estimate: est,
      facialIndicators: singleWeakVisual,
      latestAssessment: null,
      secondsSinceLastBreak: 2000,
      breakFrequencyMinutes: 50,
      sensitivity: 'medium',
      profile: LOW_RISK_PROFILE,
    });

    assert.equal(guidance.state, 'caution');
    assert.equal(guidance.stateLabel, 'PRECAUCIÓN');
  });
});

describe('PAUSA 1.0 — Perfil de usuario y protocolo de alto riesgo', () => {
  it('El perfil de alto riesgo activa ALERTA DE SEGURIDAD y guía de conducción SIN alterar ninguna métrica de fatiga', () => {
    const snap = generateDemoSnapshot('very_high', 2, 3_000_000);
    const engineLow = new FatigueEstimationEngine();
    const engineHigh = new FatigueEstimationEngine();

    const estLow = engineLow.estimate({
      now: 3_000_000,
      cameraActive: true,
      facialIndicators: snap.facialIndicators,
      latestAssessment: snap.simulatedAssessment,
      activeSeconds: snap.simulatedActiveSeconds,
      secondsSinceLastBreak: snap.simulatedSinceBreakSeconds,
      breakFrequencyMinutes: 50,
      isSimulated: true,
      immediateShift: true,
    });

    const estHigh = engineHigh.estimate({
      now: 3_000_000,
      cameraActive: true,
      facialIndicators: snap.facialIndicators,
      latestAssessment: snap.simulatedAssessment,
      activeSeconds: snap.simulatedActiveSeconds,
      secondsSinceLastBreak: snap.simulatedSinceBreakSeconds,
      breakFrequencyMinutes: 50,
      isSimulated: true,
      immediateShift: true,
    });

    // Strict guarantee: profile NEVER alters physiological/fatigue scores
    assert.equal(estLow.score, estHigh.score);
    assert.equal(estLow.rawScore, estHigh.rawScore);
    assert.equal(estLow.breakdown.visualScore, estHigh.breakdown.visualScore);

    const lowGuidance = buildActionableGuidance({
      estimate: estLow,
      facialIndicators: snap.facialIndicators,
      latestAssessment: snap.simulatedAssessment,
      secondsSinceLastBreak: snap.simulatedSinceBreakSeconds,
      breakFrequencyMinutes: 50,
      sensitivity: 'medium',
      profile: LOW_RISK_PROFILE,
    });

    const highGuidance = buildActionableGuidance({
      estimate: estHigh,
      facialIndicators: snap.facialIndicators,
      latestAssessment: snap.simulatedAssessment,
      secondsSinceLastBreak: snap.simulatedSinceBreakSeconds,
      breakFrequencyMinutes: 50,
      sensitivity: 'medium',
      profile: HIGH_RISK_DRIVING_PROFILE,
    });

    assert.equal(lowGuidance.state, 'rest_recommended');
    assert.equal(lowGuidance.safetyAlert, null);

    assert.equal(highGuidance.state, 'rest_recommended');
    assert.ok(highGuidance.safetyAlert?.active);
    assert.equal(highGuidance.safetyAlert?.severity, 'critical');
    assert.equal(highGuidance.safetyAlert?.title, 'ALERTA DE SEGURIDAD');
    assert.match(highGuidance.safetyAlert!.message, /solicita un relevo/i);
    assert.match(highGuidance.safetyAlert!.drivingGuidance ?? '', /NO interactúes/i);
    assert.match(highGuidance.safetyAlert!.disclaimer, /apta o no apta/i);
  });

  it('KSS >= 8 activa DESCANSO RECOMENDADO y ALERTA DE SEGURIDAD crítica', () => {
    const now = 4_000_000;
    const kssCog: CognitiveDimensionAssessment = {
      status: 'relevant_change',
      evaluatedTestsCount: 1,
      testsWithBaselineCount: 0,
      unfavorableTestsCount: 1,
      repeatedPatternTests: [],
      latestByTest: {},
      comparisonsByTest: {},
      latestKssScore: 8,
      latestKssTimestamp: now,
      headline: 'Somnolencia muy elevada (KSS 8)',
      explanation: 'Nivel 8 en escala Karolinska.',
      recommendationTitle: 'Descanso prioritario',
      recommendationDetail: 'Detente y descansa.',
      priorityBreakSuggested: true,
      highSleepinessAlert: true,
      experimentalScoreDelta: 12,
      updatedAt: now,
    };

    const engine = new FatigueEstimationEngine();
    const est = engine.estimate({
      now,
      cameraActive: false,
      facialIndicators: null,
      latestAssessment: null,
      activeSeconds: 600,
      secondsSinceLastBreak: 600,
      breakFrequencyMinutes: 50,
      cognitiveDimension: kssCog,
    });

    const guidance = buildActionableGuidance({
      estimate: est,
      facialIndicators: null,
      latestAssessment: null,
      secondsSinceLastBreak: 600,
      breakFrequencyMinutes: 50,
      sensitivity: 'medium',
      cognitiveDimension: kssCog,
      profile: HIGH_RISK_DRIVING_PROFILE,
    });

    assert.equal(guidance.state, 'rest_recommended');
    assert.equal(guidance.safetyAlert?.severity, 'critical');
    assert.equal(guidance.safetyAlert?.title, 'ALERTA DE SEGURIDAD');

    const rec = generateBreakRecommendation({
      estimate: est,
      facialIndicators: null,
      latestAssessment: null,
      secondsSinceLastBreak: 600,
      breakFrequencyMinutes: 50,
      sensitivity: 'medium',
      cognitiveDimension: kssCog,
      profile: HIGH_RISK_DRIVING_PROFILE,
    });
    assert.equal(rec.actionState, 'rest_recommended');
    assert.equal(rec.category, 'very_high');
  });
});

describe('PAUSA 1.0 — Modo de simulación completo y aislamiento de datos', () => {
  const ALL_SCENARIOS: DemoScenario[] = [
    'low',
    'moderate',
    'elevated',
    'very_high',
    'insufficient_data',
    'unreliable_camera',
    'high_sleepiness_kss',
  ];

  it('Todos los 7 escenarios simulados producen isSimulated: true y estados esperados', () => {
    const now = 5_000_000;
    for (const sc of ALL_SCENARIOS) {
      const snap = generateDemoSnapshot(sc, 1, now);
      assert.equal(snap.facialIndicators.isSimulated, true, `Scenario ${sc} must be marked simulated`);

      const engine = new FatigueEstimationEngine();
      const est = engine.estimate({
        now,
        cameraActive: snap.simulatedCameraActive,
        cameraEnabled: snap.simulatedCameraActive,
        facialIndicators: snap.facialIndicators,
        latestAssessment: snap.simulatedAssessment,
        activeSeconds: snap.simulatedActiveSeconds,
        secondsSinceLastBreak: snap.simulatedSinceBreakSeconds,
        breakFrequencyMinutes: 50,
        isSimulated: true,
        immediateShift: true,
        cognitiveDimension: snap.simulatedCognitiveDimension,
      });

      assert.equal(est.isSimulated, true);
      const guidance = buildActionableGuidance({
        estimate: est,
        facialIndicators: snap.facialIndicators,
        latestAssessment: snap.simulatedAssessment,
        secondsSinceLastBreak: snap.simulatedSinceBreakSeconds,
        breakFrequencyMinutes: 50,
        sensitivity: 'medium',
        cognitiveDimension: snap.simulatedCognitiveDimension,
        profile: HIGH_RISK_DRIVING_PROFILE,
      });

      assert.equal(guidance.isSimulated, true);
      if (sc === 'insufficient_data' || sc === 'unreliable_camera') {
        assert.equal(guidance.state, 'unreliable');
      } else if (sc === 'high_sleepiness_kss' || sc === 'very_high' || sc === 'elevated') {
        assert.equal(guidance.state, 'rest_recommended');
        assert.equal(guidance.safetyAlert?.severity, 'critical');
      } else if (sc === 'low') {
        assert.equal(guidance.state, 'no_clear_signals');
      }
    }
  });

  it('storageService aísla sesiones simuladas y carga configuraciones legacy sin campo profile', () => {
    const store = new Map<string, string>();
    const fakeWindow = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    };

    const prevWindow = (globalThis as unknown as { window?: unknown }).window;
    (globalThis as unknown as { window: unknown }).window = fakeWindow;

    try {
      // Legacy settings JSON without `profile`
      store.set(
        'pausa_v1_settings',
        JSON.stringify({
          alias: 'Ana',
          theme: 'dark',
          breakFrequencyMinutes: 45,
        })
      );

      const loaded = storageService.loadSettings();
      assert.equal(loaded.alias, 'Ana');
      assert.equal(loaded.theme, 'dark');
      assert.equal(loaded.breakFrequencyMinutes, 45);
      assert.deepEqual(loaded.profile, DEFAULT_USER_PROFILE);

      // Verify simulated sessions are strictly stripped on save & load
      const fakeSimSession: SessionRecord = {
        id: 'sim-1',
        dateISO: '2026-11-25',
        startedAt: 1000,
        endedAt: 2000,
        activeSeconds: 60,
        pausedSeconds: 0,
        mode: 'demo',
        isSimulated: true,
        samples: [],
        breaks: [],
        selfAssessments: [],
        recommendationsCount: 1,
        avgFatigue: 80,
        maxFatigue: 85,
        finalCategory: 'very_high',
      };
      storageService.saveSessions([fakeSimSession]);
      assert.equal(storageService.loadSessions().length, 0);
    } finally {
      (globalThis as unknown as { window?: unknown }).window = prevWindow;
    }
  });
});
