import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FatigueEstimationEngine,
  SELF_ASSESSMENT_MAX_AGE_MS,
  calculateActivityTimeScore,
  calculateSelfAssessmentScore,
  classifyFatigue,
} from '../fatigueEngine';
import {
  generateBreakRecommendation,
  resolveEffectiveCategory,
} from '../recommendationEngine';
import {
  generateGoNoGoTrials,
  generateNBackSequence,
  generateStroopTrials,
  getKssLabel,
  mad,
  median,
  scoreGoNoGo,
  scoreNBack,
  scorePVT,
  scoreStroop,
} from '../cognitiveScoring';
import {
  compareResultToPersonalBaseline,
  computePersonalBaseline,
  filterCompatibleResults,
  hasUsablePrimaryMetric,
} from '../personalBaseline';
import { evaluateCognitiveDimension } from '../cognitiveDimension';
import {
  buildCognitiveChartsBundle,
  exportCognitiveResultsToCSV,
  filterCognitiveResults,
} from '../cognitiveStatistics';
import {
  computeStatistics,
  exportSessionsToCSV,
  filterRealSessions,
  filterSessionsByDateRange,
} from '../statisticsGenerator';
import { FacialCalibrator } from '../facialCalibration';
import { FacialIndicatorAnalyzer } from '../facialIndicatorAnalyzer';
import { CognitiveTestResult } from '../../types/cognitive';
import { FacialIndicators, SessionRecord } from '../../types';

function makePvt(
  id: string,
  bucket: string,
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
    dateISO: '2026-11-24',
    valid: true,
    restedSelfReport: 'rested',
    sessionBucketId: bucket,
    deviceType: 'desktop',
    inputMethod: 'keyboard',
    isSimulated: false,
    metrics: {
      meanRtMs: medianRtMs + 8,
      medianRtMs,
      p90RtMs: medianRtMs + 60,
      rtStdDevMs: 28,
      rtMadMs: 16,
      slowResponsesCount: medianRtMs >= 420 ? 3 : 0,
      slowThresholdMs: 420,
      slowThresholdSource: 'personal_baseline',
      omissionsCount: 0,
      anticipationsCount: 0,
      validTrialsCount: medianRtMs > 0 ? 20 : 0,
      totalTrials: 20,
      trialRtsMs: medianRtMs > 0 ? [medianRtMs] : [],
    },
    ...overrides,
  };
}

function makeStroop(
  id: string,
  bucket: string,
  medianRtMs: number,
  accuracyPct: number,
  completedAt: number,
  overrides: Partial<Extract<CognitiveTestResult, { testType: 'stroop' }>> = {}
): Extract<CognitiveTestResult, { testType: 'stroop' }> {
  const correctCount = Math.round((accuracyPct / 100) * 24);
  const errorsCount = 24 - correctCount;
  return {
    id,
    testType: 'stroop',
    startedAt: completedAt - 60_000,
    completedAt,
    durationMs: 60_000,
    dateISO: '2026-11-24',
    valid: true,
    restedSelfReport: 'normal',
    sessionBucketId: bucket,
    deviceType: 'desktop',
    inputMethod: 'mouse',
    isSimulated: false,
    metrics: {
      meanRtMs: medianRtMs + 12,
      medianRtMs,
      accuracyPct,
      correctCount,
      errorsCount,
      omissionsCount: 0,
      congruentMeanRtMs: medianRtMs - 60,
      congruentMedianRtMs: medianRtMs - 60,
      incongruentMeanRtMs: medianRtMs + 70,
      incongruentMedianRtMs: medianRtMs + 70,
      interferenceEffectMs: 130,
      totalTrials: 24,
    },
    ...overrides,
  };
}

function makeVisual(score: number, overrides: Partial<FacialIndicators> = {}): FacialIndicators {
  return {
    timestamp: 1_000_000,
    faceDetected: true,
    eyesClosedNow: false,
    currentClosureDurationMs: 0,
    blinkRatePerMin: 15,
    avgBlinkDurationMs: 180,
    prolongedClosuresCount: 0,
    perclos: 10,
    yawnCountRecent: 0,
    isYawningNow: false,
    headDroopDegrees: 3,
    headTiltDegrees: 1,
    headStabilityScore: 90,
    visualFatigueScore: score,
    confidence: 0.9,
    isSimulated: false,
    ...overrides,
  };
}

// ==================== 1. MOTOR DE FATIGA ====================

test('AUDIT FatigueEngine: missing/unreliable camera or expired self-assessment never count as normal signals', () => {
  const engine = new FatigueEstimationEngine();
  const now = 2_000_000;

  // Low-confidence visual signal (<0.45) must be ignored completely (not treated as 0-fatigue)
  const lowConf = engine.estimate({
    now,
    cameraActive: true,
    facialIndicators: makeVisual(5, { confidence: 0.3 }),
    latestAssessment: null,
    activeSeconds: 7200,
    secondsSinceLastBreak: 7200,
    breakFrequencyMinutes: 50,
  });
  assert.equal(lowConf.breakdown.usedCamera, false);
  assert.equal(lowConf.breakdown.visualScore, null);
  assert.equal(lowConf.breakdown.visualWeightApplied, 0);
  assert.equal(lowConf.breakdown.activityOnlySafeguardApplied, true);
  assert.ok(lowConf.score <= 34);

  // Face not detected must also drop camera weight to 0
  engine.reset();
  const noFace = engine.estimate({
    now,
    cameraActive: true,
    facialIndicators: makeVisual(0, { faceDetected: false, confidence: 0.95 }),
    latestAssessment: {
      id: 'sa-1',
      timestamp: now - 60_000,
      perceivedTiredness: 4,
      concentrationLevel: 4,
      eyeStrain: 4,
      needForBreak: 4,
      computedScore: 75,
    },
    activeSeconds: 3600,
    secondsSinceLastBreak: 3000,
    breakFrequencyMinutes: 50,
  });
  assert.equal(noFace.breakdown.usedCamera, false);
  assert.equal(noFace.breakdown.visualWeightApplied, 0);
  assert.equal(noFace.breakdown.selfAssessmentWeightApplied, 67);
  assert.equal(noFace.breakdown.activityWeightApplied, 33);

  // Expired self-assessment (> 90 min) must be ignored and trigger activity-only safeguard
  engine.reset();
  const expiredSelf = engine.estimate({
    now,
    cameraActive: false,
    facialIndicators: null,
    latestAssessment: {
      id: 'sa-old',
      timestamp: now - (SELF_ASSESSMENT_MAX_AGE_MS + 10_000),
      perceivedTiredness: 5,
      concentrationLevel: 5,
      eyeStrain: 5,
      needForBreak: 5,
      computedScore: 100,
    },
    activeSeconds: 10_800,
    secondsSinceLastBreak: 10_800,
    breakFrequencyMinutes: 50,
  });
  assert.equal(expiredSelf.breakdown.selfAssessmentScore, null);
  assert.equal(expiredSelf.breakdown.selfAssessmentWeightApplied, 0);
  assert.equal(expiredSelf.breakdown.activityOnlySafeguardApplied, true);
  assert.ok(expiredSelf.score <= 34);
  assert.equal(expiredSelf.confidence, 0.25);
});

test('AUDIT FatigueEngine: experimental cognitive mode is opt-in, transparent, and coherent with recommendations', () => {
  const now = 1_700_500_000_000;
  const cogResults: CognitiveTestResult[] = [
    makePvt('p1', 's1', 270, now - 4 * 86_400_000),
    makePvt('p2', 's2', 275, now - 3 * 86_400_000),
    makePvt('p3', 's3', 272, now - 2 * 86_400_000),
    makePvt('p4', 's4', 410, now - 120_000, { restedSelfReport: 'tired' }),
    {
      id: 'kss-8',
      testType: 'kss',
      startedAt: now - 60_000,
      completedAt: now - 30_000,
      durationMs: 30_000,
      dateISO: '2026-11-24',
      valid: true,
      restedSelfReport: 'tired',
      sessionBucketId: 's4',
      deviceType: 'desktop',
      inputMethod: 'mouse',
      isSimulated: false,
      metrics: { score: 8, label: getKssLabel(8), context: 'standalone' },
    },
  ];
  const cogDim = evaluateCognitiveDimension(cogResults, now);
  assert.equal(cogDim.status, 'relevant_change');
  assert.equal(cogDim.experimentalScoreDelta, 18);

  // Experimental OFF -> activity-only stays strictly capped <= 34
  const engineOff = new FatigueEstimationEngine();
  const estOff = engineOff.estimate({
    now,
    cameraActive: false,
    facialIndicators: null,
    latestAssessment: null,
    activeSeconds: 5 * 3600,
    secondsSinceLastBreak: 5 * 3600,
    breakFrequencyMinutes: 50,
    cognitiveDimension: cogDim,
    experimentalCognitiveIntegration: false,
  });
  assert.equal(estOff.experimentalCognitiveApplied, false);
  assert.ok(estOff.score <= 34);
  assert.equal(resolveEffectiveCategory(estOff, 'medium'), 'low');

  // Experimental ON with activity-only base -> applies +18 transparently and keeps explanation + recommendation coherent
  const engineOn = new FatigueEstimationEngine();
  const estOn = engineOn.estimate({
    now,
    cameraActive: false,
    facialIndicators: null,
    latestAssessment: null,
    activeSeconds: 5 * 3600,
    secondsSinceLastBreak: 5 * 3600,
    breakFrequencyMinutes: 50,
    cognitiveDimension: cogDim,
    experimentalCognitiveIntegration: true,
  });
  assert.equal(estOn.experimentalCognitiveApplied, true);
  assert.equal(estOn.score, estOff.score + 18);
  assert.ok(estOn.explanation.includes('ajuste experimental orientativo (+18 pts)'));
  assert.equal(resolveEffectiveCategory(estOn, 'medium'), classifyFatigue(estOn.score));

  // Experimental ON with insufficient cognitive dimension -> must NOT alter score
  const emptyDim = evaluateCognitiveDimension([], now);
  const engineInsuff = new FatigueEstimationEngine();
  const estInsuff = engineInsuff.estimate({
    now,
    cameraActive: false,
    facialIndicators: null,
    latestAssessment: null,
    activeSeconds: 3600,
    secondsSinceLastBreak: 3600,
    breakFrequencyMinutes: 50,
    cognitiveDimension: emptyDim,
    experimentalCognitiveIntegration: true,
  });
  assert.equal(estInsuff.experimentalCognitiveApplied, false);
  assert.ok(estInsuff.score <= 34);
});

test('AUDIT FatigueEngine: extreme/invalid inputs clamp cleanly without NaN', () => {
  assert.equal(
    calculateSelfAssessmentScore({
      perceivedTiredness: -10,
      concentrationLevel: 0,
      eyeStrain: 1,
      needForBreak: 1,
    }),
    0
  );
  assert.equal(
    calculateSelfAssessmentScore({
      perceivedTiredness: 99,
      concentrationLevel: 50,
      eyeStrain: 5,
      needForBreak: 5,
    }),
    100
  );
  assert.equal(calculateActivityTimeScore(-100, -50, 0), 0);
  assert.equal(calculateActivityTimeScore(100_000, 100_000, 10), 100);

  const engine = new FatigueEstimationEngine();
  const est = engine.estimate({
    now: 1_000_000,
    cameraActive: true,
    facialIndicators: makeVisual(50),
    latestAssessment: null,
    activeSeconds: 1200,
    secondsSinceLastBreak: 1200,
    breakFrequencyMinutes: 50,
    weights: { visual: 0, selfAssessment: 0, activityTime: 0 },
  });
  assert.ok(Number.isFinite(est.score));
  assert.ok(est.score >= 0 && est.score <= 100);
});

// ==================== 2. PRUEBAS COGNITIVAS ====================

test('AUDIT CognitiveScoring: zero-RT omissions, invalid RTs, and Stroop error-rushing protection', () => {
  // PVT with 100% omissions + anticipations + invalid negative/NaN RT
  const pvtAllOmissions = scorePVT([
    { status: 'omission', rtMs: null },
    { status: 'omission', rtMs: null },
    { status: 'anticipation', rtMs: null },
    { status: 'valid', rtMs: -50 },
    { status: 'valid', rtMs: Number.NaN },
  ]);
  assert.equal(pvtAllOmissions.validTrialsCount, 0);
  assert.equal(pvtAllOmissions.omissionsCount, 2);
  assert.equal(pvtAllOmissions.anticipationsCount, 1);
  assert.equal(pvtAllOmissions.medianRtMs, 0);
  assert.equal(pvtAllOmissions.slowThresholdSource, 'provisional_default');
  assert.equal(pvtAllOmissions.slowThresholdMs, 500);

  // Stroop: rapid random incorrect clicks (150 ms) must NOT drag down medianRtMs when correct trials exist
  const stroopMixed = scoreStroop([
    { congruent: true, correct: true, omitted: false, rtMs: 650 },
    { congruent: false, correct: true, omitted: false, rtMs: 850 },
    { congruent: false, correct: false, omitted: false, rtMs: 120 },
    { congruent: false, correct: false, omitted: false, rtMs: 130 },
    { congruent: false, correct: false, omitted: false, rtMs: 140 },
  ]);
  assert.equal(stroopMixed.correctCount, 2);
  assert.equal(stroopMixed.errorsCount, 3);
  assert.equal(stroopMixed.medianRtMs, 750); // median of [650, 850], NOT dragged to 140
  assert.equal(stroopMixed.interferenceEffectMs, 200);
  assert.equal(stroopMixed.accuracyPct, 40);

  // Stroop with 100% omissions -> 0 accuracy, 0 interference (no NaN)
  const stroopOmitted = scoreStroop([
    { congruent: true, correct: false, omitted: true, rtMs: null },
    { congruent: false, correct: false, omitted: true, rtMs: null },
  ]);
  assert.equal(stroopOmitted.accuracyPct, 0);
  assert.equal(stroopOmitted.omissionsCount, 2);
  assert.equal(stroopOmitted.interferenceEffectMs, 0);
  assert.equal(stroopOmitted.medianRtMs, 0);

  // Go/No-Go all omissions vs all impulsive
  const gngOmit = scoreGoNoGo([
    { stimulus: 'go', responded: false, rtMs: null },
    { stimulus: 'go', responded: false, rtMs: null },
    { stimulus: 'nogo', responded: false, rtMs: null },
  ]);
  assert.equal(gngOmit.goCorrectCount, 0);
  assert.equal(gngOmit.goOmissionsCount, 2);
  assert.equal(gngOmit.noGoCorrectInhibitionsCount, 1);
  assert.equal(gngOmit.goMedianRtMs, 0);

  // N-Back 1-Back, 2-Back, 3-Back sequence integrity
  for (const diff of [1, 2, 3] as const) {
    const seq = generateNBackSequence(diff, 20);
    assert.equal(seq.length, diff + 20);
    for (let i = 0; i < diff; i++) {
      assert.equal(seq[i].isScored, false);
    }
    for (let i = diff; i < seq.length; i++) {
      assert.equal(seq[i].isScored, true);
      assert.equal(seq[i].isMatch, seq[i].letter === seq[i - diff].letter);
    }
  }

  // KSS out-of-range fallback
  assert.equal(getKssLabel(9), 'Extremadamente somnoliento, luchando contra el sueño');
  assert.equal(getKssLabel(99), 'Sin especificar');
});

// ==================== 3. REFERENCIAS PERSONALES ====================

test('AUDIT PersonalBaseline: zero-RT omission runs never poison baselines or score as "better"', () => {
  const t0 = 1_700_000_000_000;
  const goodRuns: CognitiveTestResult[] = [
    makePvt('p1', 's1', 280, t0),
    makePvt('p2', 's2', 285, t0 + 86_400_000),
    makePvt('p3', 's3', 275, t0 + 2 * 86_400_000),
  ];

  // Zero-RT (100% omission) run
  const allOmissionPvt = makePvt('p-zero', 's4', 0, t0 + 3 * 86_400_000, {
    metrics: {
      meanRtMs: 0,
      medianRtMs: 0,
      p90RtMs: 0,
      rtStdDevMs: 0,
      rtMadMs: 0,
      slowResponsesCount: 0,
      slowThresholdMs: 420,
      slowThresholdSource: 'personal_baseline',
      omissionsCount: 20,
      anticipationsCount: 0,
      validTrialsCount: 0,
      totalTrials: 20,
      trialRtsMs: [],
    },
  });

  assert.equal(hasUsablePrimaryMetric(allOmissionPvt), false);

  // Must be excluded from compatible pool so baseline stays 280 ms
  const pool = filterCompatibleResults([...goodRuns, allOmissionPvt], {
    testType: 'pvt',
    deviceType: 'desktop',
    inputMethod: 'keyboard',
  });
  assert.equal(pool.length, 3);

  // Comparing the 0-ms omission run must report relevant_change / worse (NEVER better / habitual!)
  const comp = compareResultToPersonalBaseline(allOmissionPvt, [...goodRuns, allOmissionPvt]);
  assert.equal(comp.status, 'relevant_change');
  assert.equal(comp.direction, 'worse');
  assert.equal(comp.deltaValue, null);
});

test('AUDIT PersonalBaseline: input method, device, N-Back difficulty separation, rested preference & chronological repeated pattern', () => {
  const t0 = 1_700_000_000_000;

  // Input method separation (mouse vs keyboard on desktop)
  const mouseStroops = [
    makeStroop('st-m1', 's1', 700, 96, t0, { inputMethod: 'mouse' }),
    makeStroop('st-m2', 's2', 710, 96, t0 + 86_400_000, { inputMethod: 'mouse' }),
    makeStroop('st-m3', 's3', 705, 96, t0 + 2 * 86_400_000, { inputMethod: 'mouse' }),
  ];
  const kbBaseline = computePersonalBaseline(mouseStroops, {
    testType: 'stroop',
    deviceType: 'desktop',
    inputMethod: 'keyboard',
  });
  const mouseBaseline = computePersonalBaseline(mouseStroops, {
    testType: 'stroop',
    deviceType: 'desktop',
    inputMethod: 'mouse',
  });
  assert.equal(kbBaseline.sufficient, false);
  assert.equal(mouseBaseline.sufficient, true);
  assert.equal(mouseBaseline.medianPrimary, 705);

  // Chronological isRepeatedPattern: viewing an earlier slow run must NOT look at a future slow run
  const seq: CognitiveTestResult[] = [
    makePvt('p1', 's1', 280, t0),
    makePvt('p2', 's2', 282, t0 + 1 * 86_400_000),
    makePvt('p3', 's3', 278, t0 + 2 * 86_400_000),
    makePvt('p4-slow-first', 's4', 390, t0 + 3 * 86_400_000, { restedSelfReport: 'tired' }),
    makePvt('p5-slow-second', 's5', 405, t0 + 4 * 86_400_000, { restedSelfReport: 'tired' }),
  ];
  const compFirstSlow = compareResultToPersonalBaseline(seq[3], seq);
  const compSecondSlow = compareResultToPersonalBaseline(seq[4], seq);
  assert.equal(compFirstSlow.status, 'relevant_change');
  assert.equal(compFirstSlow.isRepeatedPattern, false); // preceded by habitual p3!
  assert.equal(compSecondSlow.status, 'relevant_change');
  assert.equal(compSecondSlow.isRepeatedPattern, true); // preceded by slow p4!

  // Invalid and simulated runs are strictly excluded
  const contaminated: CognitiveTestResult[] = [
    ...mouseStroops,
    makeStroop('st-invalid', 's4', 1200, 10, t0 + 3 * 86_400_000, { valid: false }),
    makeStroop('st-sim', 's5', 1300, 10, t0 + 4 * 86_400_000, { isSimulated: true }),
  ];
  const cleanPool = filterCompatibleResults(contaminated, {
    testType: 'stroop',
    deviceType: 'desktop',
    inputMethod: 'mouse',
  });
  assert.equal(cleanPool.length, 3);
});

// ==================== 4. COGNITIVE DIMENSION & FACIAL ====================

test('AUDIT CognitiveDimension: isolated Stroop dip (Case 2), KSS>=8 safety alert, and habitual caveat (Case 4)', () => {
  const now = 1_700_600_000_000;
  const baselineHistory: CognitiveTestResult[] = [
    makePvt('p1', 's1', 275, now - 4 * 86_400_000),
    makePvt('p2', 's2', 280, now - 3 * 86_400_000),
    makePvt('p3', 's3', 278, now - 2 * 86_400_000),
    makeStroop('st1', 's1', 680, 96, now - 4 * 86_400_000),
    makeStroop('st2', 's2', 690, 96, now - 3 * 86_400_000),
    makeStroop('st3', 's3', 685, 96, now - 2 * 86_400_000),
  ];

  // Case 4: Both habitual -> never claims user is fatigue-free
  const habitualSet: CognitiveTestResult[] = [
    ...baselineHistory,
    makePvt('p-now', 's4', 282, now - 120_000),
    makeStroop('st-now', 's4', 690, 96, now - 60_000),
  ];
  const dimHabitual = evaluateCognitiveDimension(habitualSet, now);
  assert.equal(dimHabitual.status, 'habitual');
  assert.ok(dimHabitual.explanation.includes('no garantiza ausencia de fatiga'));

  // Case 2: Stroop drops significantly while PVT remains habitual -> localized warning, not priority break
  const stroopOnlyDip: CognitiveTestResult[] = [
    ...baselineHistory,
    makePvt('p-now', 's4', 280, now - 120_000),
    makeStroop('st-slow', 's4', 920, 75, now - 60_000),
  ];
  const dimCase2 = evaluateCognitiveDimension(stroopOnlyDip, now);
  assert.equal(dimCase2.priorityBreakSuggested, false);
  assert.ok(dimCase2.headline.includes('Stroop'));

  // Safety rule: KSS 9 -> priority break & highSleepinessAlert even without baselines
  const kss9: CognitiveTestResult = {
    id: 'kss-9',
    testType: 'kss',
    startedAt: now - 20_000,
    completedAt: now - 10_000,
    durationMs: 10_000,
    dateISO: '2026-11-24',
    valid: true,
    restedSelfReport: 'tired',
    sessionBucketId: 's5',
    deviceType: 'desktop',
    inputMethod: 'mouse',
    isSimulated: false,
    metrics: { score: 9, label: getKssLabel(9), context: 'standalone' },
  };
  const dimKss9 = evaluateCognitiveDimension([kss9], now);
  assert.equal(dimKss9.highSleepinessAlert, true);
  assert.equal(dimKss9.priorityBreakSuggested, true);

  const engine = new FatigueEstimationEngine();
  const lowEst = engine.estimate({
    now,
    cameraActive: false,
    facialIndicators: null,
    latestAssessment: null,
    activeSeconds: 600,
    secondsSinceLastBreak: 600,
    breakFrequencyMinutes: 50,
    cognitiveDimension: dimKss9,
  });
  const rec = generateBreakRecommendation({
    estimate: lowEst,
    facialIndicators: null,
    latestAssessment: null,
    secondsSinceLastBreak: 600,
    breakFrequencyMinutes: 50,
    sensitivity: 'medium',
    cognitiveDimension: dimKss9,
  });
  assert.equal(rec.category, 'very_high');
  assert.equal(rec.suggestedMinutesMin, 10);
});

// ==================== 5. ESTADÍSTICAS, FILTROS Y CSV ====================

test('AUDIT Statistics & CSV: coherence across filters, demo exclusion, and RFC-4180 escaping', () => {
  const refDate = new Date('2026-11-24T12:00:00');
  const sessions: SessionRecord[] = [
    {
      id: 'real-today',
      dateISO: '2026-11-24',
      startedAt: new Date('2026-11-24T09:00:00').getTime(),
      endedAt: new Date('2026-11-24T09:30:00').getTime(),
      activeSeconds: 1800,
      pausedSeconds: 60,
      mode: 'no-camera',
      isSimulated: false,
      samples: [],
      breaks: [],
      selfAssessments: [],
      recommendationsCount: 0,
      avgFatigue: 30,
      maxFatigue: 34,
      finalCategory: 'low',
    },
    {
      id: 'real-old',
      dateISO: '2026-10-01',
      startedAt: new Date('2026-10-01T09:00:00').getTime(),
      endedAt: new Date('2026-10-01T10:00:00').getTime(),
      activeSeconds: 3600,
      pausedSeconds: 0,
      mode: 'camera',
      isSimulated: false,
      samples: [],
      breaks: [],
      selfAssessments: [],
      recommendationsCount: 2,
      avgFatigue: 64,
      maxFatigue: 72,
      finalCategory: 'elevated',
    },
    {
      id: 'sim-excluded',
      dateISO: '2026-11-24',
      startedAt: new Date('2026-11-24T11:00:00').getTime(),
      endedAt: new Date('2026-11-24T11:15:00').getTime(),
      activeSeconds: 900,
      pausedSeconds: 0,
      mode: 'demo',
      isSimulated: true,
      samples: [],
      breaks: [],
      selfAssessments: [],
      recommendationsCount: 3,
      avgFatigue: 92,
      maxFatigue: 98,
      finalCategory: 'very_high',
    },
  ];

  assert.equal(filterRealSessions(sessions).length, 2);
  assert.equal(
    filterSessionsByDateRange(sessions, { preset: 'today', startDate: '', endDate: '' }, refDate)
      .length,
    1
  );
  assert.equal(
    filterSessionsByDateRange(
      sessions,
      { preset: 'custom', startDate: '2026-10-01', endDate: '2026-10-31' },
      refDate
    ).length,
    1
  );

  const stats = computeStatistics(sessions, refDate);
  assert.equal(stats.totalSessions, 2);
  assert.equal(stats.avgFatigue, 47); // round((30 + 64) / 2)
  assert.equal(stats.maxFatigueObserved, 72);

  const sessionCsv = exportSessionsToCSV(sessions);
  assert.ok(sessionCsv.startsWith('\uFEFF'));
  assert.ok(sessionCsv.includes('real-today'));
  assert.ok(sessionCsv.includes('real-old'));
  assert.ok(!sessionCsv.includes('sim-excluded'));

  // Cognitive CSV properly quotes KSS labels containing commas
  const kssComma: CognitiveTestResult = {
    id: 'kss-comma',
    testType: 'kss',
    startedAt: refDate.getTime() - 10_000,
    completedAt: refDate.getTime(),
    durationMs: 10_000,
    dateISO: '2026-11-24',
    valid: true,
    restedSelfReport: 'tired',
    sessionBucketId: 'b1',
    deviceType: 'desktop',
    inputMethod: 'mouse',
    isSimulated: false,
    metrics: { score: 8, label: getKssLabel(8), context: 'standalone' },
  };
  const cogCsv = exportCognitiveResultsToCSV([kssComma]);
  assert.ok(cogCsv.startsWith('\uFEFF'));
  assert.ok(cogCsv.includes('"Nivel 8/9 · Somnoliento, con cierto esfuerzo para mantenerse despierto"'));

  // Cognitive filters exclude simulated/invalid and honor device & test filters
  const filteredCog = filterCognitiveResults(
    [
      kssComma,
      makePvt('pvt-desk', 'b1', 290, refDate.getTime(), { deviceType: 'desktop' }),
      makePvt('pvt-mob', 'b1', 340, refDate.getTime(), { deviceType: 'mobile', inputMethod: 'touch' }),
      makePvt('pvt-inv', 'b1', 300, refDate.getTime(), { valid: false }),
    ],
    {
      dateRange: { preset: 'today', startDate: '', endDate: '' },
      testType: 'pvt',
      deviceType: 'desktop',
      nbackDifficulty: 'all',
    },
    refDate
  );
  assert.equal(filteredCog.length, 1);
  assert.equal(filteredCog[0].id, 'pvt-desk');

  const bundle = buildCognitiveChartsBundle([kssComma], 'desktop', 2);
  assert.equal(bundle.kssSeries.length, 1);
  assert.equal(bundle.pvtSeries.length, 0);
});

test('AUDIT FacialCalibration & FacialAnalyzer: handles face loss without crashing or fake spikes', () => {
  const cal = new FacialCalibrator(5); // enforces >= 10 sample floor
  const analyzer = new FacialIndicatorAnalyzer();
  let t = 10_000;
  for (let i = 0; i < 10; i++) {
    cal.addSample({
      timestamp: t,
      faceDetected: true,
      eyeBlinkLeft: 0.1,
      eyeBlinkRight: 0.1,
      jawOpen: 0.04,
      headPose: { pitch: 0, yaw: 0, roll: 0, reliable: true },
      detectionConfidence: 0.9,
    });
    t += 100;
  }
  const profile = cal.getProfile();
  assert.equal(profile.completed, true);

  const lostFace = analyzer.processFrame(
    {
      timestamp: t + 100,
      faceDetected: false,
      eyeBlinkLeft: 0,
      eyeBlinkRight: 0,
      jawOpen: 0,
      headPose: { pitch: 0, yaw: 0, roll: 0, reliable: false },
      detectionConfidence: 0,
    },
    profile
  );
  assert.equal(lostFace.faceDetected, false);
  assert.equal(lostFace.confidence, 0);
  assert.equal(lostFace.eyesClosedNow, false);
});

test('AUDIT Math helpers: median, MAD, Stroop balance, GoNoGo first-2-Go invariant', () => {
  assert.equal(median([]), 0);
  assert.equal(mad([]), 0);
  assert.equal(median([300]), 300);
  assert.equal(mad([300]), 0);

  const stroop = generateStroopTrials(24);
  assert.equal(stroop.length, 24);
  assert.equal(stroop.filter((s) => s.congruent).length, 12);
  assert.equal(stroop.filter((s) => !s.congruent).length, 12);

  const gng = generateGoNoGoTrials(32, 0.75);
  assert.equal(gng.length, 32);
  assert.equal(gng[0], 'go');
  assert.equal(gng[1], 'go');
});
