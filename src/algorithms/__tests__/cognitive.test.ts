import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateGoNoGoTrials,
  generateNBackSequence,
  generateStroopTrials,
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
} from '../personalBaseline';
import { evaluateCognitiveDimension } from '../cognitiveDimension';
import {
  buildCognitiveChartsBundle,
  exportCognitiveResultsToCSV,
} from '../cognitiveStatistics';
import { CognitiveTestResult } from '../../types/cognitive';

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
    dateISO: '2026-11-24',
    valid: true,
    restedSelfReport: 'rested',
    sessionBucketId,
    deviceType: 'desktop',
    inputMethod: 'keyboard',
    isSimulated: false,
    metrics: {
      meanRtMs: medianRtMs + 10,
      medianRtMs,
      p90RtMs: medianRtMs + 70,
      rtStdDevMs: 32,
      rtMadMs: 18,
      slowResponsesCount: medianRtMs > 420 ? 3 : 0,
      slowThresholdMs: 420,
      slowThresholdSource: 'personal_baseline',
      omissionsCount: 0,
      anticipationsCount: 0,
      validTrialsCount: 20,
      totalTrials: 20,
      trialRtsMs: [medianRtMs],
    },
    ...overrides,
  };
}

test('scorePVT separates anticipations, omissions, and computes median, P90, MAD, and slow responses', () => {
  const m = scorePVT(
    [
      { status: 'anticipation', rtMs: null },
      { status: 'valid', rtMs: 250 },
      { status: 'valid', rtMs: 280 },
      { status: 'valid', rtMs: 300 },
      { status: 'valid', rtMs: 320 },
      { status: 'valid', rtMs: 560 },
      { status: 'omission', rtMs: null },
    ],
    450
  );

  assert.equal(m.anticipationsCount, 1);
  assert.equal(m.omissionsCount, 1);
  assert.equal(m.validTrialsCount, 5);
  assert.equal(m.medianRtMs, 300);
  assert.equal(m.slowResponsesCount, 1);
  assert.equal(m.slowThresholdSource, 'personal_baseline');
  assert.ok(m.p90RtMs >= 460);
  assert.equal(median([10, 20, 30, 40]), 25);
  assert.equal(mad([250, 280, 300, 320, 560]), 20);
});

test('Stroop generator balances congruent/incongruent trials and computes interference effect', () => {
  const stimuli = generateStroopTrials(24);
  assert.equal(stimuli.length, 24);
  assert.equal(stimuli.filter((s) => s.congruent).length, 12);
  assert.equal(stimuli.filter((s) => !s.congruent).length, 12);

  const metrics = scoreStroop([
    { congruent: true, correct: true, omitted: false, rtMs: 600 },
    { congruent: true, correct: true, omitted: false, rtMs: 640 },
    { congruent: false, correct: true, omitted: false, rtMs: 820 },
    { congruent: false, correct: true, omitted: false, rtMs: 860 },
    { congruent: false, correct: false, omitted: false, rtMs: 700 },
  ]);

  assert.equal(metrics.congruentMedianRtMs, 620);
  assert.equal(metrics.incongruentMedianRtMs, 840);
  assert.equal(metrics.interferenceEffectMs, 220);
  assert.equal(metrics.errorsCount, 1);
  assert.equal(metrics.accuracyPct, 80);
});

test('Go/No-Go distinguishes impulsive inhibition errors from Go omissions', () => {
  const seq = generateGoNoGoTrials(32, 0.75);
  assert.equal(seq.filter((s) => s === 'go').length, 24);
  assert.equal(seq.filter((s) => s === 'nogo').length, 8);

  const metrics = scoreGoNoGo([
    { stimulus: 'go', responded: true, rtMs: 320 },
    { stimulus: 'go', responded: false, rtMs: null }, // omission
    { stimulus: 'nogo', responded: false, rtMs: null }, // correct inhibition
    { stimulus: 'nogo', responded: true, rtMs: 280 }, // impulsive commission error
  ]);

  assert.equal(metrics.goCorrectCount, 1);
  assert.equal(metrics.goOmissionsCount, 1);
  assert.equal(metrics.noGoCorrectInhibitionsCount, 1);
  assert.equal(metrics.noGoImpulsiveErrorsCount, 1);
  assert.equal(metrics.accuracyPct, 50);
});

test('N-Back generator guarantees controlled matches for 2-Back and scores hits/false alarms/omissions', () => {
  const seq = generateNBackSequence(2, 20);
  assert.equal(seq.length, 22);
  const scored = seq.filter((i) => i.isScored);
  assert.equal(scored.length, 20);
  const matches = scored.filter((i) => i.isMatch);
  assert.ok(matches.length >= 5 && matches.length <= 10);

  // Verify every flagged match actually matches index - 2
  for (let i = 2; i < seq.length; i++) {
    assert.equal(seq[i].isMatch, seq[i].letter === seq[i - 2].letter);
  }

  const metrics = scoreNBack(2, [
    { isMatch: true, response: 'match', rtMs: 520 },
    { isMatch: false, response: 'nomatch', rtMs: 490 },
    { isMatch: false, response: 'match', rtMs: 450 }, // false alarm
    { isMatch: true, response: 'omission', rtMs: null }, // omission + miss
  ]);

  assert.equal(metrics.difficulty, 2);
  assert.equal(metrics.hitsCount, 1);
  assert.equal(metrics.correctRejectionsCount, 1);
  assert.equal(metrics.falseAlarmsCount, 1);
  assert.equal(metrics.omissionsCount, 1);
  assert.equal(metrics.accuracyPct, 50);
});

test('PersonalBaseline requires >= 3 distinct sessions, separates devices, and detects relevant change vs repeated pattern', () => {
  const t0 = 1_700_000_000_000;
  // Only 2 distinct sessions -> insufficient
  const twoSessions = [
    makePvtResult('p1', 'sess-1', 280, t0),
    makePvtResult('p2', 'sess-1', 285, t0 + 60_000),
    makePvtResult('p3', 'sess-2', 290, t0 + 86_400_000),
  ];
  const insufficient = computePersonalBaseline(twoSessions, {
    testType: 'pvt',
    deviceType: 'desktop',
    inputMethod: 'keyboard',
  });
  assert.equal(insufficient.sufficient, false);

  // Add 3rd & 4th distinct sessions -> sufficient, excludes first familiarization run
  const fourSessions: CognitiveTestResult[] = [
    makePvtResult('p1', 'sess-1', 340, t0), // familiarization (slower)
    makePvtResult('p2', 'sess-2', 280, t0 + 1 * 86_400_000),
    makePvtResult('p3', 'sess-3', 285, t0 + 2 * 86_400_000),
    makePvtResult('p4', 'sess-4', 278, t0 + 3 * 86_400_000),
  ];

  const baseline = computePersonalBaseline(fourSessions, {
    testType: 'pvt',
    deviceType: 'desktop',
    inputMethod: 'keyboard',
  });
  assert.equal(baseline.sufficient, true);
  assert.equal(baseline.familiarizationExcluded, true);
  assert.equal(baseline.medianPrimary, 280);

  // Mobile query must remain insufficient (strict device separation)
  const mobileBaseline = computePersonalBaseline(fourSessions, {
    testType: 'pvt',
    deviceType: 'mobile',
    inputMethod: 'touch',
  });
  assert.equal(mobileBaseline.sufficient, false);

  // Slow run compared against desktop baseline -> relevant_change
  const slowRun = makePvtResult('p5', 'sess-5', 390, t0 + 4 * 86_400_000, {
    restedSelfReport: 'tired',
  });
  const comp = compareResultToPersonalBaseline(slowRun, [...fourSessions, slowRun]);
  assert.equal(comp.status, 'relevant_change');
  assert.equal(comp.direction, 'worse');
});

test('evaluateCognitiveDimension handles PVT deterioration + elevated KSS (Case 1) and high KSS safety alert', () => {
  const now = 1_700_500_000_000;
  const results: CognitiveTestResult[] = [
    makePvtResult('p1', 's1', 275, now - 4 * 86_400_000),
    makePvtResult('p2', 's2', 280, now - 3 * 86_400_000),
    makePvtResult('p3', 's3', 278, now - 2 * 86_400_000),
    makePvtResult('p4', 's4', 385, now - 300_000, { restedSelfReport: 'tired' }),
    {
      id: 'kss-1',
      testType: 'kss',
      startedAt: now - 120_000,
      completedAt: now - 100_000,
      durationMs: 20_000,
      dateISO: '2026-11-24',
      valid: true,
      restedSelfReport: 'tired',
      sessionBucketId: 's4',
      deviceType: 'desktop',
      inputMethod: 'mouse',
      isSimulated: false,
      metrics: {
        score: 7,
        label: 'Somnoliento, pero sin dificultad para mantenerse despierto',
        context: 'standalone',
      },
    },
  ];

  const dim = evaluateCognitiveDimension(results, now);
  assert.equal(dim.status, 'relevant_change');
  assert.equal(dim.priorityBreakSuggested, true);
  assert.equal(dim.highSleepinessAlert, false);

  // Verify CSV export & N-Back difficulty isolation
  const nback2: CognitiveTestResult = {
    id: 'nb-2',
    testType: 'nback',
    startedAt: now - 60_000,
    completedAt: now - 30_000,
    durationMs: 30_000,
    dateISO: '2026-11-24',
    valid: true,
    restedSelfReport: 'normal',
    sessionBucketId: 's4',
    deviceType: 'desktop',
    inputMethod: 'keyboard',
    isSimulated: false,
    metrics: {
      difficulty: 2,
      accuracyPct: 85,
      hitsCount: 6,
      correctRejectionsCount: 11,
      falseAlarmsCount: 2,
      missesCount: 1,
      omissionsCount: 0,
      meanRtMs: 620,
      medianRtMs: 590,
      totalScoredTrials: 20,
      targetMatchesCount: 7,
    },
  };
  const bundle2 = buildCognitiveChartsBundle([...results, nback2], 'all', 2);
  const bundle3 = buildCognitiveChartsBundle([...results, nback2], 'all', 3);
  assert.equal(bundle2.nbackSeries.length, 1);
  assert.equal(bundle3.nbackSeries.length, 0);

  const csv = exportCognitiveResultsToCSV([...results, nback2]);
  assert.ok(csv.includes('Test de reacción (PVT breve)'));
  assert.ok(csv.includes('2-Back'));
});
