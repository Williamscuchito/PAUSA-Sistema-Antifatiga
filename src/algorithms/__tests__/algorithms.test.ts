import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FacialCalibrator,
  extractHeadPoseFromMatrix,
} from '../facialCalibration';
import { FacialIndicatorAnalyzer } from '../facialIndicatorAnalyzer';
import {
  FatigueEstimationEngine,
  calculateSelfAssessmentScore,
  classifyFatigue,
} from '../fatigueEngine';
import { generateBreakRecommendation } from '../recommendationEngine';
import {
  computeStatistics,
  exportSessionsToCSV,
  filterRealSessions,
  filterSessionsByDateRange,
} from '../statisticsGenerator';
import { RawFacialFrame, SessionRecord } from '../../types';

function makeFrame(overrides: Partial<RawFacialFrame> = {}): RawFacialFrame {
  return {
    timestamp: Date.now(),
    faceDetected: true,
    eyeBlinkLeft: 0.1,
    eyeBlinkRight: 0.1,
    jawOpen: 0.04,
    headPose: { pitch: 2, yaw: 0, roll: 0, reliable: true },
    detectionConfidence: 0.9,
    ...overrides,
  };
}

test('extractHeadPoseFromMatrix computes reliable Euler angles from identity matrix', () => {
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const pose = extractHeadPoseFromMatrix(identity);
  assert.equal(pose.reliable, true);
  assert.equal(pose.pitch, 0);
  assert.equal(pose.yaw, 0);
  assert.equal(pose.roll, 0);

  const missing = extractHeadPoseFromMatrix(undefined);
  assert.equal(missing.reliable, false);
});

test('FacialCalibrator completes after target valid frames and resists stray blinks', () => {
  const calibrator = new FacialCalibrator(15);
  let t = 1_000;

  // Feed 3 mid-blink frames (should be ignored)
  for (let i = 0; i < 3; i++) {
    const p = calibrator.addSample(makeFrame({ timestamp: t, eyeBlinkLeft: 0.85, eyeBlinkRight: 0.85 }));
    assert.equal(p.sampleCount, 0);
    t += 100;
  }

  // Feed 15 normal resting frames
  for (let i = 0; i < 15; i++) {
    calibrator.addSample(makeFrame({ timestamp: t, eyeBlinkLeft: 0.12, eyeBlinkRight: 0.14, jawOpen: 0.05 }));
    t += 100;
  }

  const profile = calibrator.getProfile();
  assert.equal(profile.completed, true);
  assert.equal(profile.progress, 100);
  assert.ok(profile.eyeClosureThreshold >= 0.42 && profile.eyeClosureThreshold <= 0.52);
  assert.ok(profile.yawnJawThreshold >= 0.36 && profile.yawnJawThreshold <= 0.45);
});

test('FacialIndicatorAnalyzer distinguishes normal blinks from prolonged closures and speech from yawns', () => {
  const calibrator = new FacialCalibrator(10);
  let t = 10_000;
  for (let i = 0; i < 10; i++) {
    calibrator.addSample(makeFrame({ timestamp: t }));
    t += 100;
  }
  const profile = calibrator.getProfile();
  const analyzer = new FacialIndicatorAnalyzer();

  // Normal blink: 200ms closed -> should NOT count as prolonged closure
  analyzer.processFrame(makeFrame({ timestamp: t, eyeBlinkLeft: 0.1, eyeBlinkRight: 0.1 }), profile);
  t += 100;
  analyzer.processFrame(makeFrame({ timestamp: t, eyeBlinkLeft: 0.75, eyeBlinkRight: 0.75 }), profile);
  t += 200;
  let metrics = analyzer.processFrame(makeFrame({ timestamp: t, eyeBlinkLeft: 0.1, eyeBlinkRight: 0.1 }), profile);
  assert.equal(metrics.prolongedClosuresCount, 0);

  // Brief mouth opening (600ms, like speaking) -> should NOT count as yawn
  t += 100;
  analyzer.processFrame(makeFrame({ timestamp: t, jawOpen: 0.6 }), profile);
  t += 600;
  metrics = analyzer.processFrame(makeFrame({ timestamp: t, jawOpen: 0.05 }), profile);
  assert.equal(metrics.yawnCountRecent, 0);

  // Prolonged eye closure (800ms) -> SHOULD count as 1 prolonged closure
  t += 200;
  analyzer.processFrame(makeFrame({ timestamp: t, eyeBlinkLeft: 0.8, eyeBlinkRight: 0.8 }), profile);
  t += 800;
  metrics = analyzer.processFrame(makeFrame({ timestamp: t, eyeBlinkLeft: 0.1, eyeBlinkRight: 0.1 }), profile);
  assert.equal(metrics.prolongedClosuresCount, 1);

  // Sustained wide mouth opening (1800ms) -> SHOULD count as 1 yawn
  t += 200;
  analyzer.processFrame(makeFrame({ timestamp: t, jawOpen: 0.65 }), profile);
  t += 1_800;
  metrics = analyzer.processFrame(makeFrame({ timestamp: t, jawOpen: 0.65 }), profile);
  assert.equal(metrics.yawnCountRecent, 1);
  assert.equal(metrics.isYawningNow, true);
});

test('FatigueEstimationEngine enforces 40/40/20 weights, redistributes without camera, and never flags fatigue on activity time alone', () => {
  const engine = new FatigueEstimationEngine();
  const now = 1_000_000;

  // 1. Activity time ONLY (even after 3 hours without break!) must stay capped <= 34 ('low')
  const activityOnly = engine.estimate({
    now,
    cameraActive: false,
    facialIndicators: null,
    latestAssessment: null,
    activeSeconds: 3 * 3600,
    secondsSinceLastBreak: 3 * 3600,
    breakFrequencyMinutes: 50,
  });
  assert.equal(activityOnly.breakdown.activityOnlySafeguardApplied, true);
  assert.ok(activityOnly.score <= 34);
  assert.equal(activityOnly.category, 'low');

  // 1b. Transitioning from activity-only to a fresh self-assessment should reflect immediately (not stall at 8)
  const afterAssessment = engine.estimate({
    now: now + 5_000,
    cameraActive: false,
    facialIndicators: null,
    latestAssessment: {
      id: 'sa-fresh',
      timestamp: now + 5_000,
      perceivedTiredness: 4,
      concentrationLevel: 4,
      eyeStrain: 4,
      needForBreak: 4,
      computedScore: 75,
    },
    activeSeconds: 30,
    secondsSinceLastBreak: 30,
    breakFrequencyMinutes: 50,
    immediateShift: true,
  });
  assert.ok(afterAssessment.score >= 45, `Expected >= 45 after high self-assessment, got ${afterAssessment.score}`);
  assert.equal(afterAssessment.category, 'moderate');

  // 2. Without camera, weights redistribute between self-assessment (~67%) and activity (~33%)
  engine.reset();
  const noCam = engine.estimate({
    now,
    cameraActive: false,
    facialIndicators: null,
    latestAssessment: {
      id: 'sa-1',
      timestamp: now - 5_000,
      perceivedTiredness: 4,
      concentrationLevel: 4,
      eyeStrain: 4,
      needForBreak: 4,
      computedScore: 75,
    },
    activeSeconds: 60 * 60,
    secondsSinceLastBreak: 50 * 60,
    breakFrequencyMinutes: 50,
  });
  assert.equal(noCam.breakdown.usedCamera, false);
  assert.equal(noCam.breakdown.visualWeightApplied, 0);
  assert.equal(noCam.breakdown.selfAssessmentWeightApplied, 67);
  assert.equal(noCam.breakdown.activityWeightApplied, 33);
  assert.ok(noCam.score >= 60);

  // 3. With all 3 sources active and reliable -> 40/40/20 weights
  engine.reset();
  const full = engine.estimate({
    now,
    cameraActive: true,
    facialIndicators: {
      timestamp: now,
      faceDetected: true,
      eyesClosedNow: false,
      currentClosureDurationMs: 0,
      blinkRatePerMin: 12,
      avgBlinkDurationMs: 320,
      prolongedClosuresCount: 2,
      perclos: 25,
      yawnCountRecent: 1,
      isYawningNow: false,
      headDroopDegrees: 10,
      headTiltDegrees: 2,
      headStabilityScore: 75,
      visualFatigueScore: 70,
      confidence: 0.9,
      isSimulated: false,
    },
    latestAssessment: {
      id: 'sa-2',
      timestamp: now - 10_000,
      perceivedTiredness: 4,
      concentrationLevel: 3,
      eyeStrain: 4,
      needForBreak: 4,
      computedScore: 70,
    },
    activeSeconds: 90 * 60,
    secondsSinceLastBreak: 60 * 60,
    breakFrequencyMinutes: 50,
  });
  assert.equal(full.breakdown.usedCamera, true);
  assert.equal(full.breakdown.visualWeightApplied, 40);
  assert.equal(full.breakdown.selfAssessmentWeightApplied, 40);
  assert.equal(full.breakdown.activityWeightApplied, 20);
  assert.equal(classifyFatigue(full.score), 'elevated');
});

test('Self-assessment score and break recommendation map categories to orientative durations', () => {
  const highSelf = calculateSelfAssessmentScore({
    perceivedTiredness: 5,
    concentrationLevel: 5,
    eyeStrain: 5,
    needForBreak: 5,
  });
  assert.equal(highSelf, 100);

  const engine = new FatigueEstimationEngine();
  const est = engine.estimate({
    now: 500_000,
    cameraActive: false,
    facialIndicators: null,
    latestAssessment: {
      id: 'sa-high',
      timestamp: 499_000,
      perceivedTiredness: 5,
      concentrationLevel: 5,
      eyeStrain: 5,
      needForBreak: 5,
      computedScore: 100,
    },
    activeSeconds: 7200,
    secondsSinceLastBreak: 6000,
    breakFrequencyMinutes: 50,
  });
  assert.equal(est.category, 'very_high');

  const rec = generateBreakRecommendation({
    estimate: est,
    facialIndicators: null,
    latestAssessment: null,
    secondsSinceLastBreak: 6000,
    breakFrequencyMinutes: 50,
    sensitivity: 'medium',
  });
  assert.equal(rec.category, 'very_high');
  assert.equal(rec.suggestedMinutesMin, 10);
  assert.equal(rec.suggestedMinutesMax, 15);
});

test('statisticsGenerator strictly excludes simulated sessions and produces valid CSV', () => {
  const realSession: SessionRecord = {
    id: 'real-1',
    dateISO: '2026-11-24',
    startedAt: new Date('2026-11-24T09:00:00').getTime(),
    endedAt: new Date('2026-11-24T10:00:00').getTime(),
    activeSeconds: 3600,
    pausedSeconds: 0,
    mode: 'no-camera',
    isSimulated: false,
    samples: [
      {
        timestamp: new Date('2026-11-24T09:30:00').getTime(),
        elapsedSeconds: 1800,
        score: 42,
        category: 'moderate',
        visualScore: null,
        selfScore: 45,
        activityScore: 35,
      },
    ],
    breaks: [
      {
        id: 'b-1',
        startedAt: new Date('2026-11-24T09:40:00').getTime(),
        endedAt: new Date('2026-11-24T09:43:00').getTime(),
        plannedDurationSeconds: 180,
        actualDurationSeconds: 180,
        completed: true,
        activityTitle: 'Hidratarse',
        fatigueBefore: 42,
        reason: 'Fatiga moderada',
      },
    ],
    selfAssessments: [],
    recommendationsCount: 1,
    avgFatigue: 42,
    maxFatigue: 48,
    finalCategory: 'moderate',
  };

  const demoSession: SessionRecord = {
    ...realSession,
    id: 'demo-1',
    mode: 'demo',
    isSimulated: true,
    avgFatigue: 95,
    maxFatigue: 99,
  };

  const mixed = [realSession, demoSession];
  assert.equal(filterRealSessions(mixed).length, 1);

  const stats = computeStatistics(mixed, new Date('2026-11-24T14:00:00'));
  assert.equal(stats.totalSessions, 1);
  assert.equal(stats.avgFatigue, 42);
  assert.equal(stats.totalBreaksCompleted, 1);

  const filtered = filterSessionsByDateRange(
    mixed,
    { preset: 'today', startDate: '', endDate: '' },
    new Date('2026-11-24T14:00:00')
  );
  assert.equal(filtered.length, 1);

  const csv = exportSessionsToCSV(mixed);
  assert.ok(csv.includes('real-1'));
  assert.ok(!csv.includes('demo-1'));
  assert.ok(csv.includes('Fatiga moderada'));
});
