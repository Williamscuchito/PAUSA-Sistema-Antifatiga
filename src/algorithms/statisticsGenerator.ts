import {
  DateRangeFilter,
  FatigueCategory,
  SessionRecord,
} from '../types';
import { FATIGUE_CATEGORY_META, toLocalDateISO } from '../utils/formatters';

export interface WeeklyDayStat {
  dateISO: string;
  dayLabel: string;
  sessionsCount: number;
  activeMinutes: number;
  avgFatigue: number;
  breaksCount: number;
}

export interface CategoryDistributionItem {
  category: FatigueCategory;
  label: string;
  count: number;
  percentage: number;
  color: string;
}

export interface SessionComparisonPoint {
  id: string;
  label: string;
  dateISO: string;
  avgFatigue: number;
  maxFatigue: number;
  activeMinutes: number;
  breaksCount: number;
  assessmentsCount: number;
}

export interface RealStatisticsSummary {
  totalSessions: number;
  avgFatigue: number;
  maxFatigueObserved: number;
  totalActiveSeconds: number;
  avgSessionSeconds: number;
  totalBreaksCompleted: number;
  totalSelfAssessments: number;
  categoryDistribution: CategoryDistributionItem[];
  weeklySummary: WeeklyDayStat[];
  sessionComparison: SessionComparisonPoint[];
}

/**
 * Strictly excludes simulated/demo sessions so real statistics and history
 * are never contaminated by demo runs.
 */
export function filterRealSessions(sessions: SessionRecord[]): SessionRecord[] {
  return sessions.filter((s) => !s.isSimulated);
}

/**
 * Filters real sessions by a preset or custom date range (inclusive YYYY-MM-DD).
 */
export function filterSessionsByDateRange(
  sessions: SessionRecord[],
  filter: DateRangeFilter,
  referenceDate: Date = new Date()
): SessionRecord[] {
  const realSessions = filterRealSessions(sessions);
  if (filter.preset === 'all') {
    return realSessions;
  }

  const todayISO = toLocalDateISO(referenceDate);

  let startISO = filter.startDate;
  let endISO = filter.endDate;

  if (filter.preset === 'today') {
    startISO = todayISO;
    endISO = todayISO;
  } else if (filter.preset === '7d') {
    const start = new Date(referenceDate);
    start.setDate(start.getDate() - 6);
    startISO = toLocalDateISO(start);
    endISO = todayISO;
  } else if (filter.preset === '30d') {
    const start = new Date(referenceDate);
    start.setDate(start.getDate() - 29);
    startISO = toLocalDateISO(start);
    endISO = todayISO;
  }

  return realSessions.filter((s) => {
    if (startISO && s.dateISO < startISO) return false;
    if (endISO && s.dateISO > endISO) return false;
    return true;
  });
}

/**
 * Computes complete statistical metrics and Recharts datasets from real sessions.
 */
export function computeStatistics(
  sessions: SessionRecord[],
  referenceDate: Date = new Date()
): RealStatisticsSummary {
  const real = filterRealSessions(sessions).sort((a, b) => a.startedAt - b.startedAt);
  const totalSessions = real.length;

  const totalActiveSeconds = real.reduce((sum, s) => sum + s.activeSeconds, 0);
  const avgSessionSeconds = totalSessions > 0 ? Math.round(totalActiveSeconds / totalSessions) : 0;
  const totalBreaksCompleted = real.reduce(
    (sum, s) => sum + s.breaks.filter((b) => b.completed).length,
    0
  );
  const totalSelfAssessments = real.reduce((sum, s) => sum + s.selfAssessments.length, 0);

  const avgFatigue =
    totalSessions > 0
      ? Math.round(real.reduce((sum, s) => sum + s.avgFatigue, 0) / totalSessions)
      : 0;
  const maxFatigueObserved =
    totalSessions > 0 ? Math.max(...real.map((s) => s.maxFatigue)) : 0;

  // Category distribution across all recorded fatigue samples (or session final categories if samples empty)
  const counts: Record<FatigueCategory, number> = {
    low: 0,
    moderate: 0,
    elevated: 0,
    very_high: 0,
  };

  let totalCategoryPoints = 0;
  for (const s of real) {
    if (s.samples.length > 0) {
      for (const sample of s.samples) {
        counts[sample.category] += 1;
        totalCategoryPoints += 1;
      }
    } else {
      counts[s.finalCategory] += 1;
      totalCategoryPoints += 1;
    }
  }

  const orderedCategories: FatigueCategory[] = ['low', 'moderate', 'elevated', 'very_high'];
  const categoryDistribution: CategoryDistributionItem[] = orderedCategories.map((cat) => ({
    category: cat,
    label: FATIGUE_CATEGORY_META[cat].label,
    count: counts[cat],
    percentage:
      totalCategoryPoints > 0 ? Math.round((counts[cat] / totalCategoryPoints) * 100) : 0,
    color: FATIGUE_CATEGORY_META[cat].strokeColor,
  }));

  // 7-day rolling weekly summary
  const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const weeklySummary: WeeklyDayStat[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(referenceDate);
    d.setDate(d.getDate() - offset);
    const iso = toLocalDateISO(d);
    const daySessions = real.filter((s) => s.dateISO === iso);
    const dayActiveMin = Math.round(
      daySessions.reduce((acc, s) => acc + s.activeSeconds, 0) / 60
    );
    const dayAvgFatigue =
      daySessions.length > 0
        ? Math.round(daySessions.reduce((acc, s) => acc + s.avgFatigue, 0) / daySessions.length)
        : 0;
    const dayBreaks = daySessions.reduce(
      (acc, s) => acc + s.breaks.filter((b) => b.completed).length,
      0
    );

    weeklySummary.push({
      dateISO: iso,
      dayLabel: `${dayNames[d.getDay()]} ${d.getDate()}`,
      sessionsCount: daySessions.length,
      activeMinutes: dayActiveMin,
      avgFatigue: dayAvgFatigue,
      breaksCount: dayBreaks,
    });
  }

  // Session comparison (latest 12 real sessions in chronological order)
  const sessionComparison: SessionComparisonPoint[] = real.slice(-12).map((s, idx) => {
    const d = new Date(s.startedAt);
    const label = `${d.getDate()}/${d.getMonth() + 1} · S${idx + 1}`;
    return {
      id: s.id,
      label,
      dateISO: s.dateISO,
      avgFatigue: s.avgFatigue,
      maxFatigue: s.maxFatigue,
      activeMinutes: Math.max(1, Math.round(s.activeSeconds / 60)),
      breaksCount: s.breaks.filter((b) => b.completed).length,
      assessmentsCount: s.selfAssessments.length,
    };
  });

  return {
    totalSessions,
    avgFatigue,
    maxFatigueObserved,
    totalActiveSeconds,
    avgSessionSeconds,
    totalBreaksCompleted,
    totalSelfAssessments,
    categoryDistribution,
    weeklySummary,
    sessionComparison,
  };
}

/**
 * Generates an RFC-4180 CSV string with UTF-8 BOM for real session records.
 */
export function exportSessionsToCSV(sessions: SessionRecord[]): string {
  const real = filterRealSessions(sessions).sort((a, b) => b.startedAt - a.startedAt);
  const headers = [
    'ID Sesión',
    'Fecha',
    'Hora Inicio',
    'Hora Fin',
    'Modo',
    'Duración Activa (min)',
    'Fatiga Promedio (0-100)',
    'Fatiga Máxima (0-100)',
    'Categoría Final',
    'Descansos Completados',
    'Autoevaluaciones',
  ];

  const escapeCell = (val: string | number): string => {
    const str = String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = real.map((s) => {
    const startStr = new Date(s.startedAt).toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const endStr = s.endedAt
      ? new Date(s.endedAt).toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'En curso';
    const modeLabel = s.mode === 'camera' ? 'Con cámara' : 'Sin cámara';
    const completedBreaks = s.breaks.filter((b) => b.completed).length;
    return [
      s.id,
      s.dateISO,
      startStr,
      endStr,
      modeLabel,
      (s.activeSeconds / 60).toFixed(1),
      s.avgFatigue,
      s.maxFatigue,
      FATIGUE_CATEGORY_META[s.finalCategory].label,
      completedBreaks,
      s.selfAssessments.length,
    ]
      .map(escapeCell)
      .join(',');
  });

  return `\uFEFF${headers.map(escapeCell).join(',')}\n${rows.join('\n')}`;
}
