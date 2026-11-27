import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialCalibrationProfile } from '../facialCalibration';
import { FatigueEstimationEngine } from '../fatigueEngine';
import {
  buildCognitiveBatteryPopupPayload,
  buildCognitiveSinglePopupPayload,
  buildTimedFacialPopupPayload,
} from '../evaluationPopupBuilder';
import {
  compareResultToPersonalBaseline,
  computePersonalBaseline,
  formatBaselineRemainingLabel,
  getRemainingSessionsForBaseline,
} from '../personalBaseline';
import { buildActionableGuidance } from '../recommendationEngine';
import {
  TIMED_FACIAL_DESIGN_NOTE,
  TIMED_FACIAL_DURATION_MS,
  TimedFacialEvaluator,
  buildTimedFacialRecord,
} from '../timedFacialEvaluation';
import { storageService } from '../../services/storageService';
import {
  CognitiveTestResult,
  RawFacialFrame,
  TimedFacialEvaluationRecord,
  UserProfile,
} from '../../types';

function makeFrame(overrides: Partial<RawFacialFrame> & { timestamp: number }): RawFacialFrame {
  return {
    faceDetected: true,
    eyeBlinkLeft: 0.12,
    eyeBlinkRight: 0.12,
    jawOpen: 0.05,
    headPose: { pitch: 0, yaw: 0, roll: 0, reliable: true },
    detectionConfidence: 0.92,
    lightingQuality: 'good',
    meanLuminance: 140,
    faceCentered: true,
    ...overrides,
  };
}

function makeCalibrated() {
  return {
    ...createInitialCalibrationProfile(),
    completed: true,
    progress: 100,
    sampleCount: 30,
    baselineBlinkScore: 0.12,
    eyeClosureThreshold: 0.55,
    baselineJawOpen: 0.05,
    yawnJawThreshold: 0.45,
    baselinePitch: 0,
    baselineRoll: 0,
    calibratedAt: 1_000_000,
  };
}

const DRIVING_PROFILE: UserProfile = {
  occupation: 'Conductor profesional',
  habitualActivity: 'Transporte interurbano',
  activityType: 'driving',
  riskLevel: 'high',
  typicalSchedule: '06:00 - 14:00',
  typicalShiftHours: 8,
  isCurrentlyDriving: true,
  configuredAt: 1_000_000,
};

function makePvtResult(
  id: string,
  sessionBucketId: string,
  medianRtMs: number,
  completedAt: number,
  overrides: Partial<Extract<CognitiveTestResult, { testType: 'pvt' }>> = {}
): Extract<CognitiveTestResult, { testType: 'pvt' }> {
  return {
    id,
    testType: 'pvt',
    startedAt: completedAt - 180_000,
    completedAt,
    durationMs: 180_000,
    dateISO: '2026-11-25',
    valid: true,
    restedSelfReport: 'rested',
    sessionBucketId,
    deviceType: 'desktop',
    inputMethod: 'keyboard',
    isSimulated: false,
    metrics: {
      meanRtMs: medianRtMs + 6,
      medianRtMs,
      p90RtMs: medianRtMs + 45,
      rtStdDevMs: 24,
      rtMadMs: 14,
      slowResponsesCount: 0,
      slowThresholdMs: 500,
      slowThresholdSource: 'provisional_default',
      omissionsCount: 0,
      anticipationsCount: 0,
      validTrialsCount: 22,
      totalTrials: 22,
      trialRtsMs: [medianRtMs],
    },
    ...overrides,
  };
}

describe('Evaluación facial temporizada de 2 minutos (TimedFacialEvaluator)', () => {
  it('Mantiene duración por defecto de 2 minutos (120 s), cuenta regresiva visible y auto-finalización en 00:00', () => {
    assert.equal(TIMED_FACIAL_DURATION_MS, 120_000);
    assert.match(TIMED_FACIAL_DESIGN_NOTE, /no constituye una duración clínicamente validada/i);

    const evaluator = new TimedFacialEvaluator();
    const cal = makeCalibrated();
    const t0 = 10_000_000;

    const init = evaluator.start(t0);
    assert.equal(init.status, 'running');
    assert.equal(init.remainingSeconds, 120);
    assert.equal(init.readyToFinish, false);

    // Feed 300 valid frames across 120 seconds (every 400 ms)
    let lastProgress = init;
    for (let elapsed = 400; elapsed <= 120_000; elapsed += 400) {
      const out = evaluator.processFrame(makeFrame({ timestamp: t0 + elapsed }), cal);
      lastProgress = out.progress;
    }

    assert.equal(lastProgress.remainingSeconds, 0);
    assert.equal(lastProgress.readyToFinish, true);
    assert.equal(lastProgress.validFrames, 300);
    assert.equal(lastProgress.discardedFrames, 0);

    const summary = evaluator.finalize(t0 + 120_000, cal);
    assert.equal(summary.isReliable, true);
    assert.equal(summary.qualityLevel, 'valid');
    assert.equal(summary.validFrames, 300);
    assert.equal(summary.indicators.perclos, 0);
    assert.equal(summary.indicators.prolongedClosuresCount, 0);
  });

  it('Descarta fotogramas inválidos e interrupciones sin contabilizarlos jamás como señales de fatiga', () => {
    const evaluator = new TimedFacialEvaluator();
    const cal = makeCalibrated();
    const t0 = 20_000_000;
    evaluator.start(t0, 120_000);

    // 250 valid open-eye frames
    for (let i = 1; i <= 250; i++) {
      evaluator.processFrame(makeFrame({ timestamp: t0 + i * 250 }), cal);
    }

    // Start an eye closure then trigger a tab-hidden interruption & 3-second browser pause
    const pauseAt = t0 + 251 * 250;
    evaluator.processFrame(
      makeFrame({ timestamp: pauseAt, eyeBlinkLeft: 0.85, eyeBlinkRight: 0.85 }),
      cal
    );
    evaluator.recordInterruption();

    // Feed 40 invalid frames (no face / low light / extreme yaw)
    for (let i = 1; i <= 20; i++) {
      evaluator.processFrame(
        makeFrame({ timestamp: pauseAt + 3_000 + i * 250, faceDetected: false }),
        cal
      );
    }
    for (let i = 1; i <= 20; i++) {
      evaluator.processFrame(
        makeFrame({
          timestamp: pauseAt + 8_500 + i * 250,
          lightingQuality: 'low',
          eyeBlinkLeft: 0.9,
          eyeBlinkRight: 0.9,
        }),
        cal
      );
    }

    // Resume with 100 valid open-eye frames
    const resumeAt = pauseAt + 14_000;
    for (let i = 1; i <= 100; i++) {
      evaluator.processFrame(makeFrame({ timestamp: resumeAt + i * 250 }), cal);
    }

    const summary = evaluator.finalize(t0 + 120_000, cal);
    assert.equal(summary.isReliable, true);
    assert.equal(summary.discardedFrames, 40);
    assert.ok(summary.interruptionCount >= 1);
    // Interruptions and poor-lighting frames must NEVER create fake prolonged closures or high PERCLOS
    assert.equal(summary.indicators.prolongedClosuresCount, 0);
    assert.ok(summary.indicators.perclos < 2);
  });

  it('Muestras insuficientes al finalizar -> EVALUACIÓN NO FIABLE (nunca conclusión normal)', () => {
    const evaluator = new TimedFacialEvaluator();
    const cal = makeCalibrated();
    const t0 = 30_000_000;
    evaluator.start(t0, 120_000);

    // Only 30 valid frames and 220 invalid frames (~12% valid)
    for (let i = 1; i <= 30; i++) {
      evaluator.processFrame(makeFrame({ timestamp: t0 + i * 400 }), cal);
    }
    for (let i = 31; i <= 250; i++) {
      evaluator.processFrame(
        makeFrame({ timestamp: t0 + i * 400, faceDetected: false }),
        cal
      );
    }

    const summary = evaluator.finalize(t0 + 120_000, cal);
    assert.equal(summary.isReliable, false);
    assert.equal(summary.qualityLevel, 'unreliable');
    assert.ok(summary.qualityReasons.length >= 2);

    const engine = new FatigueEstimationEngine();
    const est = engine.estimate({
      now: t0 + 120_000,
      cameraActive: true,
      cameraEnabled: true,
      facialIndicators: summary.indicators,
      latestAssessment: null,
      activeSeconds: 120,
      secondsSinceLastBreak: 120,
      breakFrequencyMinutes: 50,
    });

    const guidance = buildActionableGuidance({
      estimate: est,
      facialIndicators: summary.indicators,
      latestAssessment: null,
      secondsSinceLastBreak: 120,
      breakFrequencyMinutes: 50,
      sensitivity: 'medium',
      cameraStatus: 'no_face',
    });

    assert.equal(guidance.state, 'unreliable');
    assert.equal(guidance.stateLabel, 'EVALUACIÓN NO FIABLE');

    const record = buildTimedFacialRecord({
      startedAt: t0,
      completedAt: t0 + 120_000,
      finalized: summary,
      actionState: guidance.state,
      stateLabel: guidance.stateLabel,
      fatigueScore: null,
      isSimulated: false,
    });
    const popup = buildTimedFacialPopupPayload(record, guidance);
    assert.equal(popup.guidance.state, 'unreliable');
    assert.equal(popup.dataQualityLevel, 'unreliable');
    assert.match(popup.mainResultValue, /sin resultado concluyente/i);
  });

  it('Señales preocupantes reales durante 2 minutos -> DESCANSO RECOMENDADO + ALERTA DE SEGURIDAD en perfil conducción', () => {
    const evaluator = new TimedFacialEvaluator();
    const cal = makeCalibrated();
    const t0 = 40_000_000;
    evaluator.start(t0, 120_000);

    // Simulate 360 valid frames over 120s with 4 prolonged bilateral closures (~1s each),
    // 2 sustained yawns (~2s each), and persistent 18 deg head droop
    for (let i = 0; i < 360; i++) {
      const ts = t0 + (i + 1) * 330;
      const inProlongedClosure =
        (i >= 30 && i <= 33) ||
        (i >= 100 && i <= 103) ||
        (i >= 180 && i <= 183) ||
        (i >= 260 && i <= 263) ||
        i % 3 === 0; // elevated PERCLOS (~35%)
      const inYawn = (i >= 50 && i <= 57) || (i >= 200 && i <= 207);

      evaluator.processFrame(
        makeFrame({
          timestamp: ts,
          eyeBlinkLeft: inProlongedClosure ? 0.88 : 0.12,
          eyeBlinkRight: inProlongedClosure ? 0.86 : 0.12,
          jawOpen: inYawn ? 0.72 : 0.05,
          headPose: { pitch: 18, yaw: 0, roll: 0, reliable: true },
        }),
        cal
      );
    }

    const summary = evaluator.finalize(t0 + 120_000, cal);
    assert.equal(summary.isReliable, true);
    assert.ok(summary.indicators.prolongedClosuresCount >= 3);
    assert.ok(summary.indicators.yawnCountRecent >= 2);
    assert.ok(summary.indicators.perclos >= 30);
    assert.ok(summary.indicators.visualFatigueScore >= 70);

    const engine = new FatigueEstimationEngine();
    const est = engine.estimate({
      now: t0 + 120_000,
      cameraActive: true,
      cameraEnabled: true,
      facialIndicators: summary.indicators,
      latestAssessment: null,
      activeSeconds: 2400,
      secondsSinceLastBreak: 2400,
      breakFrequencyMinutes: 50,
      immediateShift: true,
    });

    const guidance = buildActionableGuidance({
      estimate: est,
      facialIndicators: summary.indicators,
      latestAssessment: null,
      secondsSinceLastBreak: 2400,
      breakFrequencyMinutes: 50,
      sensitivity: 'medium',
      profile: DRIVING_PROFILE,
      cameraStatus: 'active',
    });

    assert.equal(guidance.state, 'rest_recommended');
    assert.equal(guidance.safetyAlert?.active, true);
    assert.equal(guidance.safetyAlert?.severity, 'critical');
  });
});

describe('Referencias personales por sesiones independientes y etiquetas preliminares', () => {
  it('3 repeticiones en la MISMA sesión no completan la referencia; 3 sesiones independientes sí la completan', () => {
    const t0 = 50_000_000;
    const sameSessionRuns = [
      makePvtResult('p-same-1', 'ses-100', 270, t0),
      makePvtResult('p-same-2', 'ses-100', 274, t0 + 300_000),
      makePvtResult('p-same-3', 'ses-100', 272, t0 + 600_000),
    ];

    const baselineSame = computePersonalBaseline(sameSessionRuns, {
      testType: 'pvt',
      deviceType: 'desktop',
      inputMethod: 'keyboard',
    });
    assert.equal(baselineSame.sufficient, false);
    assert.equal(baselineSame.distinctSessionsCount, 1);
    assert.equal(getRemainingSessionsForBaseline(baselineSame), 2);
    assert.match(formatBaselineRemainingLabel(baselineSame), /Faltan 2 sesiones independientes/i);

    const compSame = compareResultToPersonalBaseline(sameSessionRuns[2], sameSessionRuns);
    assert.equal(compSame.status, 'insufficient');
    assert.match(compSame.deltaLabel, /Resultado preliminar/i);
    assert.match(compSame.summary, /No necesitas repetir la prueba ahora/i);

    // Now 3 independent sessions
    const independentRuns = [
      makePvtResult('p-ind-1', 'ses-100', 270, t0),
      makePvtResult('p-ind-2', 'ses-200', 280, t0 + 86_400_000),
      makePvtResult('p-ind-3', 'ses-300', 275, t0 + 2 * 86_400_000),
    ];
    const baselineInd = computePersonalBaseline(independentRuns, {
      testType: 'pvt',
      deviceType: 'desktop',
      inputMethod: 'keyboard',
    });
    assert.equal(baselineInd.sufficient, true);
    assert.equal(baselineInd.distinctSessionsCount, 3);
    assert.equal(getRemainingSessionsForBaseline(baselineInd), 0);
    assert.equal(baselineInd.medianPrimary, 275);
    assert.equal(baselineInd.madPrimary, 5);
  });

  it('buildCognitiveSinglePopupPayload y buildCognitiveBatteryPopupPayload muestran aviso preliminar coherente', () => {
    const t0 = 60_000_000;
    const singleRun = makePvtResult('p-first', 'ses-1', 285, t0);

    const engine = new FatigueEstimationEngine();
    const est = engine.estimate({
      now: t0,
      cameraActive: false,
      facialIndicators: null,
      latestAssessment: null,
      activeSeconds: 300,
      secondsSinceLastBreak: 300,
      breakFrequencyMinutes: 50,
    });
    const guidance = buildActionableGuidance({
      estimate: est,
      facialIndicators: null,
      latestAssessment: null,
      secondsSinceLastBreak: 300,
      breakFrequencyMinutes: 50,
      sensitivity: 'medium',
    });

    const singlePopup = buildCognitiveSinglePopupPayload(singleRun, [singleRun], guidance);
    assert.equal(singlePopup.guidance.state, guidance.state);
    assert.match(singlePopup.preliminaryNotice ?? '', /Faltan 2 sesiones independientes/i);
    assert.match(singlePopup.designNote ?? '', /10 minutos/i);

    const batteryPopup = buildCognitiveBatteryPopupPayload([singleRun], 6, [singleRun], guidance);
    assert.equal(batteryPopup.source, 'cognitive_battery');
    assert.equal(batteryPopup.mainResultValue, '1 de 6 pruebas válidas');
    assert.match(batteryPopup.preliminaryNotice ?? '', /fase preliminar/i);
  });
});

describe('Almacenamiento, deduplicación y aislamiento de simulaciones/cancelaciones', () => {
  it('storageService guarda evaluaciones faciales reales, descarta simuladas/canceladas y deduplica IDs', () => {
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
      const evaluator = new TimedFacialEvaluator();
      const cal = makeCalibrated();
      const t0 = 70_000_000;
      evaluator.start(t0, 60_000);
      for (let i = 1; i <= 160; i++) {
        evaluator.processFrame(makeFrame({ timestamp: t0 + i * 350 }), cal);
      }
      const fin = evaluator.finalize(t0 + 60_000, cal);

      const realRec: TimedFacialEvaluationRecord = buildTimedFacialRecord({
        id: 'fac-real-1',
        startedAt: t0,
        completedAt: t0 + 60_000,
        finalized: fin,
        actionState: 'no_clear_signals',
        stateLabel: 'SIN SEÑALES CLARAS',
        fatigueScore: 18,
        isSimulated: false,
      });

      const dupRec = { ...realRec };
      const simRec = { ...realRec, id: 'fac-sim-1', isSimulated: true };
      const cancelledRec = { ...realRec, id: 'fac-cancel-1', cancelled: true, completed: false };

      storageService.saveFacialEvaluations([realRec, dupRec, simRec, cancelledRec]);
      const loaded = storageService.loadFacialEvaluations();
      assert.equal(loaded.length, 1);
      assert.equal(loaded[0].id, 'fac-real-1');

      // Cognitive result deduplication
      const p1 = makePvtResult('cog-dup-1', 's1', 280, t0);
      storageService.saveCognitiveResults([p1, { ...p1 }, { ...p1, id: 'cog-sim', isSimulated: true }]);
      const loadedCog = storageService.loadCognitiveResults();
      assert.equal(loadedCog.length, 1);
      assert.equal(loadedCog[0].id, 'cog-dup-1');
    } finally {
      (globalThis as unknown as { window?: unknown }).window = prevWindow;
    }
  });
});
