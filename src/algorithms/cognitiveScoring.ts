import {
  GoNoGoMetrics,
  KSSMetrics,
  NBackDifficulty,
  NBackMetrics,
  PVTMetrics,
  StroopMetrics,
} from '../types/cognitive';

// ==================== Robust Statistical Helpers ====================

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const clampedP = Math.min(1, Math.max(0, p));
  const index = clampedP * (sorted.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

export function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  const variance = values.reduce((acc, v) => acc + (v - m) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Median Absolute Deviation (MAD) — robust dispersion measure resistant to outliers.
 */
export function mad(values: number[]): number {
  if (values.length === 0) return 0;
  const med = median(values);
  const absDevs = values.map((v) => Math.abs(v - med));
  return median(absDevs);
}

function round1(v: number): number {
  const r = Math.round(v * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

// ==================== 1. PVT Scoring ====================

export interface PVTTrialRecord {
  status: 'valid' | 'omission' | 'anticipation';
  rtMs: number | null;
}

export function scorePVT(
  trials: PVTTrialRecord[],
  personalSlowThresholdMs?: number | null
): PVTMetrics {
  const validRts = trials
    .filter(
      (t) =>
        t.status === 'valid' &&
        t.rtMs !== null &&
        Number.isFinite(t.rtMs) &&
        t.rtMs > 0
    )
    .map((t) => Math.round(t.rtMs!));

  const omissionsCount = trials.filter((t) => t.status === 'omission').length;
  const anticipationsCount = trials.filter((t) => t.status === 'anticipation').length;

  const hasPersonalThreshold =
    typeof personalSlowThresholdMs === 'number' && personalSlowThresholdMs > 0;
  const slowThresholdMs = hasPersonalThreshold ? Math.round(personalSlowThresholdMs) : 500;
  const slowResponsesCount = validRts.filter((rt) => rt >= slowThresholdMs).length;

  return {
    meanRtMs: Math.round(mean(validRts)),
    medianRtMs: Math.round(median(validRts)),
    p90RtMs: Math.round(percentile(validRts, 0.9)),
    rtStdDevMs: Math.round(stdDev(validRts)),
    rtMadMs: Math.round(mad(validRts)),
    slowResponsesCount,
    slowThresholdMs,
    slowThresholdSource: hasPersonalThreshold ? 'personal_baseline' : 'provisional_default',
    omissionsCount,
    anticipationsCount,
    validTrialsCount: validRts.length,
    totalTrials: validRts.length + omissionsCount,
    trialRtsMs: validRts,
  };
}

// ==================== 2. Stroop Generator & Scoring ====================

export type StroopColorId = 'red' | 'blue' | 'green' | 'amber';

export interface StroopColorSpec {
  id: StroopColorId;
  word: string;
  label: string;
  hex: string;
  darkHex: string;
  symbol: string;
  shortcut: string;
}

export const STROOP_COLORS: StroopColorSpec[] = [
  {
    id: 'red',
    word: 'ROJO',
    label: 'Rojo',
    hex: '#DC2626',
    darkHex: '#F87171',
    symbol: '▲',
    shortcut: '1',
  },
  {
    id: 'blue',
    word: 'AZUL',
    label: 'Azul',
    hex: '#2563EB',
    darkHex: '#60A5FA',
    symbol: '●',
    shortcut: '2',
  },
  {
    id: 'green',
    word: 'VERDE',
    label: 'Verde',
    hex: '#16A34A',
    darkHex: '#4ADE80',
    symbol: '■',
    shortcut: '3',
  },
  {
    id: 'amber',
    word: 'ÁMBAR',
    label: 'Ámbar',
    hex: '#D97706',
    darkHex: '#FBBF24',
    symbol: '◆',
    shortcut: '4',
  },
];

export interface StroopStimulus {
  wordColorId: StroopColorId;
  inkColorId: StroopColorId;
  congruent: boolean;
}

export interface StroopTrialRecord {
  congruent: boolean;
  correct: boolean;
  omitted: boolean;
  rtMs: number | null;
}

/**
 * Generates a balanced Stroop trial list (50% congruent, 50% incongruent)
 * with equal representation across all 4 ink colors so button layout never biases scores.
 */
export function generateStroopTrials(totalTrials = 24, rng: () => number = Math.random): StroopStimulus[] {
  const colorIds: StroopColorId[] = ['red', 'blue', 'green', 'amber'];
  const half = Math.floor(totalTrials / 2);
  const trials: StroopStimulus[] = [];

  for (let i = 0; i < half; i++) {
    const c = colorIds[i % colorIds.length];
    trials.push({ wordColorId: c, inkColorId: c, congruent: true });
  }

  for (let i = 0; i < totalTrials - half; i++) {
    const ink = colorIds[i % colorIds.length];
    const others = colorIds.filter((c) => c !== ink);
    const word = others[Math.floor(rng() * others.length)];
    trials.push({ wordColorId: word, inkColorId: ink, congruent: false });
  }

  // Fisher-Yates shuffle avoiding > 2 identical consecutive ink colors
  for (let i = trials.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [trials[i], trials[j]] = [trials[j], trials[i]];
  }
  return trials;
}

export function scoreStroop(trials: StroopTrialRecord[]): StroopMetrics {
  const totalTrials = trials.length;
  const correctTrials = trials.filter(
    (t) => t.correct && !t.omitted && t.rtMs !== null && Number.isFinite(t.rtMs) && t.rtMs > 0
  );
  const omissionsCount = trials.filter((t) => t.omitted).length;
  const errorsCount = trials.filter((t) => !t.correct && !t.omitted).length;

  const correctRts = correctTrials.map((t) => t.rtMs!);
  const allAnsweredRts = trials
    .filter((t) => !t.omitted && t.rtMs !== null && Number.isFinite(t.rtMs) && t.rtMs > 0)
    .map((t) => t.rtMs!);
  // Prefer correct-trial RTs so rapid guessing/errors do not produce artificially fast RT medians
  const primaryRts = correctRts.length > 0 ? correctRts : allAnsweredRts;

  const congruentRts = correctTrials.filter((t) => t.congruent).map((t) => t.rtMs!);
  const incongruentRts = correctTrials.filter((t) => !t.congruent).map((t) => t.rtMs!);

  const congruentMedianRtMs = Math.round(median(congruentRts));
  const incongruentMedianRtMs = Math.round(median(incongruentRts));
  const congruentMeanRtMs = Math.round(mean(congruentRts));
  const incongruentMeanRtMs = Math.round(mean(incongruentRts));

  // Interference effect: positive value means incongruent trials took longer than congruent trials
  const interferenceEffectMs =
    congruentRts.length > 0 && incongruentRts.length > 0
      ? Math.round(incongruentMedianRtMs - congruentMedianRtMs)
      : 0;

  return {
    meanRtMs: Math.round(mean(primaryRts)),
    medianRtMs: Math.round(median(primaryRts)),
    accuracyPct: totalTrials > 0 ? round1((correctTrials.length / totalTrials) * 100) : 0,
    correctCount: correctTrials.length,
    errorsCount,
    omissionsCount,
    congruentMeanRtMs,
    congruentMedianRtMs,
    incongruentMeanRtMs,
    incongruentMedianRtMs,
    interferenceEffectMs,
    totalTrials,
  };
}

// ==================== 3. Go / No-Go Generator & Scoring ====================

export type GoNoGoStimulusType = 'go' | 'nogo';

export interface GoNoGoTrialRecord {
  stimulus: GoNoGoStimulusType;
  responded: boolean;
  rtMs: number | null;
}

/**
 * Generates randomized Go/No-Go sequence where Go stimuli are dominant (~75%)
 * to establish a genuine prepotent response tendency.
 */
export function generateGoNoGoTrials(
  totalTrials = 32,
  goRatio = 0.75,
  rng: () => number = Math.random
): GoNoGoStimulusType[] {
  const goCount = Math.round(totalTrials * goRatio);
  const noGoCount = Math.max(1, totalTrials - goCount);
  const seq: GoNoGoStimulusType[] = [
    ...Array<GoNoGoStimulusType>(goCount).fill('go'),
    ...Array<GoNoGoStimulusType>(noGoCount).fill('nogo'),
  ];

  for (let i = seq.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [seq[i], seq[j]] = [seq[j], seq[i]];
  }

  // Ensure first 2 trials are 'go' so user builds prepotent rhythm before first inhibition
  for (let idx = 0; idx < Math.min(2, seq.length); idx++) {
    if (seq[idx] !== 'go') {
      const swapIdx = seq.findIndex((s, i) => i >= 2 && s === 'go');
      if (swapIdx !== -1) {
        [seq[idx], seq[swapIdx]] = [seq[swapIdx], seq[idx]];
      }
    }
  }

  return seq;
}

export function scoreGoNoGo(trials: GoNoGoTrialRecord[]): GoNoGoMetrics {
  const goTrials = trials.filter((t) => t.stimulus === 'go');
  const noGoTrials = trials.filter((t) => t.stimulus === 'nogo');

  const goCorrect = goTrials.filter(
    (t) => t.responded && t.rtMs !== null && Number.isFinite(t.rtMs) && t.rtMs > 0
  );
  const goOmissionsCount = goTrials.filter((t) => !t.responded).length;

  const noGoCorrectInhibitionsCount = noGoTrials.filter((t) => !t.responded).length;
  const noGoImpulsiveErrorsCount = noGoTrials.filter((t) => t.responded).length;

  const goRts = goCorrect.map((t) => t.rtMs!);
  const totalCorrect = goCorrect.length + noGoCorrectInhibitionsCount;
  const total = trials.length;

  return {
    goMeanRtMs: Math.round(mean(goRts)),
    goMedianRtMs: Math.round(median(goRts)),
    goCorrectCount: goCorrect.length,
    goOmissionsCount,
    noGoCorrectInhibitionsCount,
    noGoImpulsiveErrorsCount,
    accuracyPct: total > 0 ? round1((totalCorrect / total) * 100) : 0,
    goTotalTrials: goTrials.length,
    noGoTotalTrials: noGoTrials.length,
  };
}

// ==================== 4. N-Back Generator & Scoring ====================

export const NBACK_LETTERS = ['B', 'C', 'D', 'F', 'G', 'H', 'K', 'L', 'M', 'P', 'R', 'T'] as const;

export interface NBackStimulusItem {
  letter: string;
  index: number;
  isScored: boolean;
  isMatch: boolean;
}

export interface NBackTrialRecord {
  isMatch: boolean;
  response: 'match' | 'nomatch' | 'omission';
  rtMs: number | null;
}

/**
 * Generates a controlled N-Back sequence guaranteeing ~35% matches and ~65% non-matches
 * across scored trials (after N warmup items).
 */
export function generateNBackSequence(
  difficulty: NBackDifficulty = 2,
  scoredTrials = 20,
  rng: () => number = Math.random
): NBackStimulusItem[] {
  const totalLen = difficulty + scoredTrials;
  const targetMatchCount = Math.max(3, Math.round(scoredTrials * 0.35));

  // Decide which scored positions will be matches
  const matchFlags = [
    ...Array<boolean>(targetMatchCount).fill(true),
    ...Array<boolean>(Math.max(1, scoredTrials - targetMatchCount)).fill(false),
  ];
  for (let i = matchFlags.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [matchFlags[i], matchFlags[j]] = [matchFlags[j], matchFlags[i]];
  }

  const letters: string[] = [];
  const items: NBackStimulusItem[] = [];

  for (let i = 0; i < totalLen; i++) {
    if (i < difficulty) {
      const letter = NBACK_LETTERS[Math.floor(rng() * NBACK_LETTERS.length)];
      letters.push(letter);
      items.push({ letter, index: i, isScored: false, isMatch: false });
    } else {
      const shouldMatch = matchFlags[i - difficulty];
      const nBackLetter = letters[i - difficulty];
      let letter: string;
      if (shouldMatch) {
        letter = nBackLetter;
      } else {
        const candidates = NBACK_LETTERS.filter((l) => l !== nBackLetter);
        letter = candidates[Math.floor(rng() * candidates.length)];
      }
      letters.push(letter);
      items.push({
        letter,
        index: i,
        isScored: true,
        isMatch: shouldMatch,
      });
    }
  }

  return items;
}

export function scoreNBack(
  difficulty: NBackDifficulty,
  trials: NBackTrialRecord[]
): NBackMetrics {
  let hitsCount = 0;
  let correctRejectionsCount = 0;
  let falseAlarmsCount = 0;
  let missesCount = 0;
  let omissionsCount = 0;

  const validRts: number[] = [];
  let targetMatchesCount = 0;

  for (const t of trials) {
    if (t.isMatch) targetMatchesCount += 1;

    if (t.response === 'omission') {
      omissionsCount += 1;
      if (t.isMatch) missesCount += 1;
      continue;
    }

    if (t.rtMs !== null && Number.isFinite(t.rtMs) && t.rtMs > 0) {
      validRts.push(t.rtMs);
    }

    if (t.isMatch && t.response === 'match') {
      hitsCount += 1;
    } else if (!t.isMatch && t.response === 'nomatch') {
      correctRejectionsCount += 1;
    } else if (!t.isMatch && t.response === 'match') {
      falseAlarmsCount += 1;
    } else if (t.isMatch && t.response === 'nomatch') {
      missesCount += 1;
    }
  }

  const totalScoredTrials = trials.length;
  const totalCorrect = hitsCount + correctRejectionsCount;

  return {
    difficulty,
    accuracyPct:
      totalScoredTrials > 0 ? round1((totalCorrect / totalScoredTrials) * 100) : 0,
    hitsCount,
    correctRejectionsCount,
    falseAlarmsCount,
    missesCount,
    omissionsCount,
    meanRtMs: Math.round(mean(validRts)),
    medianRtMs: Math.round(median(validRts)),
    totalScoredTrials,
    targetMatchesCount,
  };
}

// ==================== 5. Karolinska Sleepiness Scale (KSS) ====================

export const KSS_LEVELS: ReadonlyArray<{
  score: KSSMetrics['score'];
  label: string;
  shortLabel: string;
}> = [
  { score: 1, label: 'Extremadamente alerta', shortLabel: 'Extremadamente alerta' },
  { score: 2, label: 'Muy alerta', shortLabel: 'Muy alerta' },
  { score: 3, label: 'Alerta', shortLabel: 'Alerta' },
  { score: 4, label: 'Algo alerta', shortLabel: 'Algo alerta' },
  { score: 5, label: 'Ni alerta ni somnoliento', shortLabel: 'Neutro' },
  { score: 6, label: 'Algunas señales de somnolencia', shortLabel: 'Señales iniciales' },
  {
    score: 7,
    label: 'Somnoliento, pero sin dificultad para mantenerse despierto',
    shortLabel: 'Somnoliento leve',
  },
  {
    score: 8,
    label: 'Somnoliento, con cierto esfuerzo para mantenerse despierto',
    shortLabel: 'Somnoliento (esfuerzo)',
  },
  {
    score: 9,
    label: 'Extremadamente somnoliento, luchando contra el sueño',
    shortLabel: 'Somnolencia extrema',
  },
];

export function getKssLabel(score: number): string {
  return KSS_LEVELS.find((l) => l.score === score)?.label ?? 'Sin especificar';
}
