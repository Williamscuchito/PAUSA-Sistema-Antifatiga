import { useMemo, useState } from 'react';
import { BarChart3, Brain, Play } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildCognitiveChartsBundle,
  filterCognitiveResults,
  filterValidRealCognitiveResults,
} from '../algorithms/cognitiveStatistics';
import {
  computeStatistics,
  filterSessionsByDateRange,
} from '../algorithms/statisticsGenerator';
import { PausaAppController } from '../hooks/usePausaApp';
import { DateRangeFilter, InputDeviceType, NBackDifficulty } from '../types';
import { formatMinutesLabel, toLocalDateISO } from '../utils/formatters';

interface StatisticsPageProps {
  app: PausaAppController;
}

type StatsTab = 'sessions' | 'cognitive';

const PRESETS: Array<{ id: DateRangeFilter['preset']; label: string }> = [
  { id: '7d', label: 'Últimos 7 días' },
  { id: '30d', label: 'Últimos 30 días' },
  { id: 'all', label: 'Todo el historial' },
];

export function StatisticsPage({ app }: StatisticsPageProps) {
  const [activeTab, setActiveTab] = useState<StatsTab>('sessions');
  const [filter, setFilter] = useState<DateRangeFilter>({
    preset: '30d',
    startDate: '',
    endDate: toLocalDateISO(),
  });
  const [cogDeviceFilter, setCogDeviceFilter] = useState<InputDeviceType | 'all'>('all');
  const [nbackDifficulty, setNBackDifficulty] = useState<NBackDifficulty>(2);

  const filteredSessions = useMemo(
    () => filterSessionsByDateRange(app.savedSessions, filter),
    [app.savedSessions, filter]
  );

  const stats = useMemo(() => computeStatistics(filteredSessions), [filteredSessions]);

  const validCognitiveAll = useMemo(
    () => filterValidRealCognitiveResults(app.cognitiveResults),
    [app.cognitiveResults]
  );

  const filteredCognitive = useMemo(
    () =>
      filterCognitiveResults(app.cognitiveResults, {
        dateRange: filter,
        testType: 'all',
        deviceType: cogDeviceFilter,
        nbackDifficulty: 'all',
      }),
    [app.cognitiveResults, filter, cogDeviceFilter]
  );

  const cogBundle = useMemo(
    () => buildCognitiveChartsBundle(filteredCognitive, cogDeviceFilter, nbackDifficulty),
    [filteredCognitive, cogDeviceFilter, nbackDifficulty]
  );

  const tooltipStyle = {
    backgroundColor: app.settings.theme === 'dark' ? '#0F172A' : '#FFFFFF',
    borderColor: app.settings.theme === 'dark' ? '#1E293B' : '#E2E8F0',
    borderRadius: '8px',
    fontSize: '12px',
  };

  const latestPvt = cogBundle.pvtSeries[cogBundle.pvtSeries.length - 1];
  const latestStroop = cogBundle.stroopSeries[cogBundle.stroopSeries.length - 1];
  const latestKss = cogBundle.kssSeries[cogBundle.kssSeries.length - 1];

  return (
    <div className="space-y-6">
      {/* Top Segmented Switcher & Period Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Sección de estadísticas"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sessions'}
            onClick={() => setActiveTab('sessions')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'sessions'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Sesiones y fatiga
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cognitive'}
            onClick={() => setActiveTab('cognitive')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
              activeTab === 'cognitive'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Rendimiento cognitivo ({validCognitiveAll.length})
          </button>
        </div>

        <div
          role="group"
          aria-label="Periodo estadístico"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900"
        >
          {PRESETS.map((p) => {
            const active = filter.preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setFilter((prev) => ({ ...prev, preset: p.id }))}
                aria-pressed={active}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: EXISTING SESSIONS & FATIGUE STATISTICS */}
      {activeTab === 'sessions' && (
        <>
          {stats.totalSessions === 0 ? (
            <div className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 px-6 py-16 text-center space-y-3">
              <BarChart3 className="h-9 w-9 mx-auto text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <div className="space-y-1">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Aún no hay suficientes sesiones reales para mostrar estadísticas
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Los gráficos estadísticos reflejan exclusivamente tus sesiones reales guardadas. Finaliza una sesión de monitoreo para analizar tu evolución de fatiga y descansos.
                </p>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    app.setActiveRoute('dashboard');
                    if (app.sessionStatus === 'idle') {
                      app.startSession('no-camera');
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] text-xs font-medium transition-colors"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Comenzar sesión real</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex justify-end">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Basado exclusivamente en {stats.totalSessions}{' '}
                  {stats.totalSessions === 1 ? 'sesión real' : 'sesiones reales'}
                </span>
              </div>

              {/* KPI Summary Strip */}
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 space-y-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Promedio de fatiga</span>
                  <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {stats.avgFatigue} / 100
                  </p>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Pico observado: {stats.maxFatigueObserved}
                  </span>
                </div>

                <div className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 space-y-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Duración promedio</span>
                  <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatMinutesLabel(stats.avgSessionSeconds)}
                  </p>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Total: {formatMinutesLabel(stats.totalActiveSeconds)}
                  </span>
                </div>

                <div className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 space-y-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Descansos realizados</span>
                  <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {stats.totalBreaksCompleted}
                  </p>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    En {stats.totalSessions} {stats.totalSessions === 1 ? 'sesión' : 'sesiones'}
                  </span>
                </div>

                <div className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 space-y-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Autoevaluaciones</span>
                  <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {stats.totalSelfAssessments}
                  </p>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Cuestionarios registrados
                  </span>
                </div>
              </section>

              {/* Row 1: Fatigue Comparison across Sessions + Category Distribution */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-8 rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Comparación de fatiga entre sesiones
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Índice promedio y máximo alcanzado por sesión
                    </p>
                  </div>

                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={stats.sessionComparison}
                        margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <YAxis
                          domain={[0, 100]}
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Line
                          type="monotone"
                          dataKey="avgFatigue"
                          name="Fatiga promedio"
                          stroke="#0F5E73"
                          strokeWidth={2.5}
                          dot={{ r: 3.5 }}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="maxFatigue"
                          name="Fatiga máxima"
                          stroke="#EA580C"
                          strokeWidth={2}
                          strokeDasharray="4 4"
                          dot={{ r: 3 }}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="lg:col-span-4 rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Distribución de niveles
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Proporción del tiempo por categoría
                    </p>
                  </div>

                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={stats.categoryDistribution.filter((d) => d.count > 0)}
                          dataKey="count"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius={44}
                          outerRadius={70}
                          paddingAngle={2}
                          isAnimationActive={false}
                        >
                          {stats.categoryDistribution
                            .filter((d) => d.count > 0)
                            .map((entry) => (
                              <Cell key={entry.category} fill={entry.color} />
                            ))}
                        </Pie>
                        <Tooltip contentStyle={tooltipStyle} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <ul className="space-y-2 text-xs">
                    {stats.categoryDistribution.map((item) => (
                      <li key={item.category} className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: item.color }}
                            aria-hidden="true"
                          />
                          <span className="text-slate-700 dark:text-slate-200">{item.label}</span>
                        </div>
                        <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {item.percentage} %
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              {/* Row 2: Weekly Summary + Session Duration & Breaks */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Resumen semanal (últimos 7 días)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Minutos de actividad y fatiga promedio por día
                    </p>
                  </div>

                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={stats.weeklySummary}
                        margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                        <XAxis
                          dataKey="dayLabel"
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar
                          dataKey="activeMinutes"
                          name="Minutos activos"
                          fill="#0F5E73"
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={false}
                        />
                        <Bar
                          dataKey="avgFatigue"
                          name="Fatiga promedio"
                          fill="#0D9488"
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={false}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Duración y descansos por sesión
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Relación entre duración activa (min) y número de descansos completados
                    </p>
                  </div>

                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={stats.sessionComparison}
                        margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar
                          dataKey="activeMinutes"
                          name="Duración (min)"
                          fill="#167A93"
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={false}
                        />
                        <Bar
                          dataKey="breaksCount"
                          name="Descansos"
                          fill="#16A34A"
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={false}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 2: COGNITIVE PERFORMANCE STATISTICS */}
      {activeTab === 'cognitive' && (
        <>
          {cogBundle.totalEvaluations === 0 ? (
            <div className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 px-6 py-16 text-center space-y-3">
              <Brain className="h-9 w-9 mx-auto text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <div className="space-y-1">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Aún no hay evaluaciones cognitivas reales en este periodo
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Completa pruebas en el Centro de evaluación para analizar tu evolución en tiempo de reacción (PVT), Stroop, Go / No-Go, N-Back y somnolencia Karolinska.
                </p>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => app.setActiveRoute('evaluation')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] text-xs font-medium transition-colors"
                >
                  <Brain className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ir al centro de evaluación</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Device & N-Back Comparability Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 px-5 py-3.5 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                    <span>Dispositivo:</span>
                    <select
                      value={cogDeviceFilter}
                      onChange={(e) => setCogDeviceFilter(e.target.value as InputDeviceType | 'all')}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="all">Todos</option>
                      <option value="desktop">Escritorio</option>
                      <option value="mobile">Móvil</option>
                    </select>
                  </label>

                  <div className="flex items-center gap-2">
                    <span className="text-slate-600 dark:text-slate-300">Nivel N-Back:</span>
                    <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900">
                      {([1, 2, 3] as NBackDifficulty[]).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setNBackDifficulty(lvl)}
                          aria-pressed={nbackDifficulty === lvl}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                            nbackDifficulty === lvl
                              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {lvl}-Back
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  {cogBundle.totalEvaluations}{' '}
                  {cogBundle.totalEvaluations === 1 ? 'evaluación válida' : 'evaluaciones válidas'} (sin datos simulados)
                </span>
              </div>

              {/* Cognitive KPI Strip */}
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 space-y-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Evaluaciones válidas</span>
                  <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {cogBundle.totalEvaluations}
                  </p>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    En el periodo seleccionado
                  </span>
                </div>

                <div className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 space-y-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Última mediana PVT</span>
                  <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {latestPvt ? `${latestPvt.medianRtMs} ms` : '—'}
                  </p>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {latestPvt ? `P90: ${latestPvt.p90RtMs} ms` : 'Sin registros PVT'}
                  </span>
                </div>

                <div className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 space-y-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Última precisión Stroop</span>
                  <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {latestStroop ? `${latestStroop.accuracyPct} %` : '—'}
                  </p>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {latestStroop
                      ? `Interferencia: ${latestStroop.interferenceMs >= 0 ? '+' : ''}${latestStroop.interferenceMs} ms`
                      : 'Sin registros Stroop'}
                  </span>
                </div>

                <div className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 space-y-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Última somnolencia KSS</span>
                  <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {latestKss ? `${latestKss.score} / 9` : '—'}
                  </p>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Escala subjetiva Karolinska
                  </span>
                </div>
              </section>

              {/* Charts Row 1: PVT + Stroop */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Evolución tiempo de reacción (PVT breve)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Mediana y percentil 90 en milisegundos
                    </p>
                  </div>
                  {cogBundle.pvtSeries.length > 0 ? (
                    <div className="h-60 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={cogBundle.pvtSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                          <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} unit=" ms" />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Line type="monotone" dataKey="medianRtMs" name="Mediana (ms)" stroke="#0F5E73" strokeWidth={2.5} dot={{ r: 3.5 }} isAnimationActive={false} />
                          <Line type="monotone" dataKey="p90RtMs" name="Percentil 90 (ms)" stroke="#EA580C" strokeWidth={2} strokeDasharray="4 4" dot={{ r: 3 }} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <EmptySeriesHint text="Completa un test PVT breve para visualizar la tendencia de velocidad de reacción." />
                  )}
                </section>

                <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Evolución Test Stroop
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Precisión (%) y efecto de interferencia (ms)
                    </p>
                  </div>
                  {cogBundle.stroopSeries.length > 0 ? (
                    <div className="h-60 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={cogBundle.stroopSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                          <YAxis yAxisId="left" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} unit="%" />
                          <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} unit=" ms" />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Line yAxisId="left" type="monotone" dataKey="accuracyPct" name="Precisión (%)" stroke="#0D9488" strokeWidth={2.5} dot={{ r: 3.5 }} isAnimationActive={false} />
                          <Line yAxisId="right" type="monotone" dataKey="interferenceMs" name="Interferencia (ms)" stroke="#0F5E73" strokeWidth={2} strokeDasharray="4 4" dot={{ r: 3 }} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <EmptySeriesHint text="Completa un test Stroop para seguir tu precisión y efecto de interferencia." />
                  )}
                </section>
              </div>

              {/* Charts Row 2: Go/No-Go + N-Back */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Errores en Test Go / No-Go
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Errores impulsivos (No-Go) frente a omisiones atencionales (Go)
                    </p>
                  </div>
                  {cogBundle.goNoGoSeries.length > 0 ? (
                    <div className="h-60 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={cogBundle.goNoGoSeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Bar dataKey="impulsiveErrors" name="Errores impulsivos" fill="#DC2626" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                          <Bar dataKey="omissions" name="Omisiones Go" fill="#D97706" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <EmptySeriesHint text="Completa un test Go / No-Go para observar el balance entre impulsividad y omisiones." />
                  )}
                </section>

                <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Evolución Memoria de trabajo ({nbackDifficulty}-Back)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Precisión (%) estrictamente separada por nivel de dificultad
                    </p>
                  </div>
                  {cogBundle.nbackSeries.length > 0 ? (
                    <div className="h-60 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={cogBundle.nbackSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} unit="%" />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Line type="monotone" dataKey="accuracyPct" name={`Precisión ${nbackDifficulty}-Back (%)`} stroke="#0F5E73" strokeWidth={2.5} dot={{ r: 3.5 }} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <EmptySeriesHint text={`Aún no hay evaluaciones en nivel ${nbackDifficulty}-Back. Cambia el selector superior o realiza una prueba en este nivel.`} />
                  )}
                </section>
              </div>

              {/* Charts Row 3: Karolinska Sleepiness Scale */}
              <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Evolución de somnolencia subjetiva (Escala Karolinska)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Autoevaluación percibida del 1 (extremadamente alerta) al 9 (muy somnoliento)
                  </p>
                </div>
                {cogBundle.kssSeries.length > 0 ? (
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={cogBundle.kssSeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                        <YAxis domain={[1, 9]} ticks={[1, 3, 5, 7, 9]} tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                        <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => [`${v} / 9`, 'Somnolencia KSS']} />
                        <Line type="monotone" dataKey="score" name="Nivel KSS" stroke="#EA580C" strokeWidth={2.5} dot={{ r: 4 }} isAnimationActive={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <EmptySeriesHint text="Registra tu nivel en la escala Karolinska para seguir cómo varía tu somnolencia a lo largo del día." />
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function EmptySeriesHint({ text }: { text: string }) {
  return (
    <div className="h-60 flex items-center justify-center text-center px-6 rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs leading-relaxed">{text}</p>
    </div>
  );
}

