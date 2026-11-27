import {
  CognitiveTestResult,
  CognitiveTestType,
  InputDeviceType,
  NBackDifficulty,
} from '../types/cognitive';
import { DateRangeFilter } from '../types';
import { formatDateSpanish, formatTimeShort, toLocalDateISO } from '../utils/formatters';

export interface CognitiveFilterOptions {
  dateRange: DateRangeFilter;
  testType: CognitiveTestType | 'all';
  deviceType: InputDeviceType | 'all';
  nbackDifficulty: NBackDifficulty | 'all';
}

export function filterValidRealCognitiveResults(
  results: CognitiveTestResult[]
): CognitiveTestResult[] {
  return results.filter((r) => r.valid && !r.isSimulated);
}

export function filterCognitiveResults(
  results: CognitiveTestResult[],
  options: CognitiveFilterOptions,
  referenceDate: Date = new Date()
): CognitiveTestResult[] {
  const real = filterValidRealCognitiveResults(results);
  const todayISO = toLocalDateISO(referenceDate);

  let startISO = options.dateRange.startDate;
  let endISO = options.dateRange.endDate;

  if (options.dateRange.preset === 'today') {
    startISO = todayISO;
    endISO = todayISO;
  } else if (options.dateRange.preset === '7d') {
    const start = new Date(referenceDate);
    start.setDate(start.getDate() - 6);
    startISO = toLocalDateISO(start);
    endISO = todayISO;
  } else if (options.dateRange.preset === '30d') {
    const start = new Date(referenceDate);
    start.setDate(start.getDate() - 29);
    startISO = toLocalDateISO(start);
    endISO = todayISO;
  } else if (options.dateRange.preset === 'all') {
    startISO = '';
    endISO = '';
  }

  return real.filter((r) => {
    if (options.testType !== 'all' && r.testType !== options.testType) return false;
    if (options.deviceType !== 'all' && r.testType !== 'kss' && r.deviceType !== options.deviceType) {
      return false;
    }
    if (
      options.nbackDifficulty !== 'all' &&
      r.testType === 'nback' &&
      r.metrics.difficulty !== options.nbackDifficulty
    ) {
      return false;
    }
    if (startISO && r.dateISO < startISO) return false;
    if (endISO && r.dateISO > endISO) return false;
    return true;
  });
}

export interface PVTChartPoint {
  id: string;
  label: string;
  medianRtMs: number;
  meanRtMs: number;
  p90RtMs: number;
  slowResponses: number;
}

export interface StroopChartPoint {
  id: string;
  label: string;
  accuracyPct: number;
  medianRtMs: number;
  interferenceMs: number;
}

export interface GoNoGoChartPoint {
  id: string;
  label: string;
  accuracyPct: number;
  impulsiveErrors: number;
  omissions: number;
  goMedianRtMs: number;
}

export interface NBackChartPoint {
  id: string;
  label: string;
  accuracyPct: number;
  medianRtMs: number;
  falseAlarms: number;
  difficulty: NBackDifficulty;
}

export interface KSSChartPoint {
  id: string;
  label: string;
  score: number;
}

export interface CognitiveChartsBundle {
  pvtSeries: PVTChartPoint[];
  stroopSeries: StroopChartPoint[];
  goNoGoSeries: GoNoGoChartPoint[];
  nbackSeries: NBackChartPoint[];
  kssSeries: KSSChartPoint[];
  totalEvaluations: number;
}

function shortLabel(ts: number): string {
  const d = new Date(ts);
  return `${d.getDate()}/${d.getMonth() + 1} ${formatTimeShort(ts)}`;
}

/**
 * Builds clean Recharts datasets without mixing incompatible N-Back difficulty levels or devices.
 */
export function buildCognitiveChartsBundle(
  results: CognitiveTestResult[],
  deviceFilter: InputDeviceType | 'all' = 'all',
  nbackDifficulty: NBackDifficulty = 2
): CognitiveChartsBundle {
  const real = filterValidRealCognitiveResults(results).sort(
    (a, b) => a.completedAt - b.completedAt
  );

  const matchDevice = (r: CognitiveTestResult) =>
    deviceFilter === 'all' || r.deviceType === deviceFilter;

  const pvtSeries: PVTChartPoint[] = real
    .filter((r): r is Extract<CognitiveTestResult, { testType: 'pvt' }> =>
      r.testType === 'pvt' && matchDevice(r)
    )
    .slice(-20)
    .map((r) => ({
      id: r.id,
      label: shortLabel(r.completedAt),
      medianRtMs: r.metrics.medianRtMs,
      meanRtMs: r.metrics.meanRtMs,
      p90RtMs: r.metrics.p90RtMs,
      slowResponses: r.metrics.slowResponsesCount,
    }));

  const stroopSeries: StroopChartPoint[] = real
    .filter((r): r is Extract<CognitiveTestResult, { testType: 'stroop' }> =>
      r.testType === 'stroop' && matchDevice(r)
    )
    .slice(-20)
    .map((r) => ({
      id: r.id,
      label: shortLabel(r.completedAt),
      accuracyPct: r.metrics.accuracyPct,
      medianRtMs: r.metrics.medianRtMs,
      interferenceMs: r.metrics.interferenceEffectMs,
    }));

  const goNoGoSeries: GoNoGoChartPoint[] = real
    .filter((r): r is Extract<CognitiveTestResult, { testType: 'gonogo' }> =>
      r.testType === 'gonogo' && matchDevice(r)
    )
    .slice(-20)
    .map((r) => ({
      id: r.id,
      label: shortLabel(r.completedAt),
      accuracyPct: r.metrics.accuracyPct,
      impulsiveErrors: r.metrics.noGoImpulsiveErrorsCount,
      omissions: r.metrics.goOmissionsCount,
      goMedianRtMs: r.metrics.goMedianRtMs,
    }));

  // Strictly filter N-Back by chosen difficulty so 1-Back, 2-Back, and 3-Back are NEVER mixed!
  const nbackSeries: NBackChartPoint[] = real
    .filter(
      (r): r is Extract<CognitiveTestResult, { testType: 'nback' }> =>
        r.testType === 'nback' &&
        r.metrics.difficulty === nbackDifficulty &&
        matchDevice(r)
    )
    .slice(-20)
    .map((r) => ({
      id: r.id,
      label: shortLabel(r.completedAt),
      accuracyPct: r.metrics.accuracyPct,
      medianRtMs: r.metrics.medianRtMs,
      falseAlarms: r.metrics.falseAlarmsCount,
      difficulty: r.metrics.difficulty,
    }));

  const kssSeries: KSSChartPoint[] = real
    .filter((r): r is Extract<CognitiveTestResult, { testType: 'kss' }> => r.testType === 'kss')
    .slice(-25)
    .map((r) => ({
      id: r.id,
      label: shortLabel(r.completedAt),
      score: r.metrics.score,
    }));

  return {
    pvtSeries,
    stroopSeries,
    goNoGoSeries,
    nbackSeries,
    kssSeries,
    totalEvaluations: real.length,
  };
}

export const COGNITIVE_TEST_LABELS: Record<CognitiveTestType, string> = {
  pvt: 'Test de reacción (PVT breve)',
  stroop: 'Test Stroop',
  gonogo: 'Test Go / No-Go',
  nback: 'Memoria de trabajo (N-Back)',
  kss: 'Escala Karolinska (KSS)',
};

export function summarizeCognitivePrimaryMetric(r: CognitiveTestResult): string {
  switch (r.testType) {
    case 'pvt':
      return `Mediana ${r.metrics.medianRtMs} ms · P90 ${r.metrics.p90RtMs} ms · Lentas ${r.metrics.slowResponsesCount}`;
    case 'stroop':
      return `Precisión ${r.metrics.accuracyPct}% · Mediana ${r.metrics.medianRtMs} ms · Interferencia ${r.metrics.interferenceEffectMs >= 0 ? '+' : ''}${r.metrics.interferenceEffectMs} ms`;
    case 'gonogo':
      return `Precisión ${r.metrics.accuracyPct}% · Impulsivos ${r.metrics.noGoImpulsiveErrorsCount} · Omisiones ${r.metrics.goOmissionsCount}`;
    case 'nback':
      return `${r.metrics.difficulty}-Back · Precisión ${r.metrics.accuracyPct}% · Falsas alarmas ${r.metrics.falseAlarmsCount}`;
    case 'kss':
      return `Nivel ${r.metrics.score}/9 · ${r.metrics.label}`;
  }
}

/**
 * Exports valid real cognitive evaluations to RFC-4180 CSV with UTF-8 BOM.
 */
export function exportCognitiveResultsToCSV(results: CognitiveTestResult[]): string {
  const real = filterValidRealCognitiveResults(results).sort(
    (a, b) => b.completedAt - a.completedAt
  );

  const headers = [
    'ID Evaluación',
    'Fecha',
    'Hora',
    'Prueba',
    'Duración (s)',
    'Estado previo',
    'Dispositivo',
    'Método entrada',
    'Nivel N-Back',
    'Resumen indicadores',
  ];

  const escapeCell = (val: string | number): string => {
    const str = String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const restedLabels = {
    rested: 'Descansado',
    normal: 'Normal',
    tired: 'Cansado',
  } as const;

  const rows = real.map((r) => [
    r.id,
    formatDateSpanish(r.dateISO),
    formatTimeShort(r.completedAt),
    COGNITIVE_TEST_LABELS[r.testType],
    (r.durationMs / 1000).toFixed(1),
    restedLabels[r.restedSelfReport],
    r.deviceType === 'mobile' ? 'Móvil' : 'Escritorio',
    r.inputMethod === 'keyboard' ? 'Teclado' : r.inputMethod === 'touch' ? 'Táctil' : 'Ratón',
    r.testType === 'nback' ? `${r.metrics.difficulty}-Back` : '-',
    summarizeCognitivePrimaryMetric(r),
  ]);

  return `\uFEFF${headers.map(escapeCell).join(',')}\n${rows
    .map((row) => row.map(escapeCell).join(','))
    .join('\n')}`;
}
