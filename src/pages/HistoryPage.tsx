import { useMemo, useState } from 'react';
import { ArrowLeft, Brain, Camera, Download, Eye, History, Play, Trash2 } from 'lucide-react';
import {
  COGNITIVE_TEST_LABELS,
  exportCognitiveResultsToCSV,
  filterCognitiveResults,
  filterValidRealCognitiveResults,
  summarizeCognitivePrimaryMetric,
} from '../algorithms/cognitiveStatistics';
import {
  exportSessionsToCSV,
  filterSessionsByDateRange,
} from '../algorithms/statisticsGenerator';
import { TestResultView } from '../components/cognitive/TestResultView';
import { PausaAppController } from '../hooks/usePausaApp';
import {
  CognitiveTestResult,
  CognitiveTestType,
  DateRangeFilter,
  InputDeviceType,
  NBackDifficulty,
} from '../types';
import {
  ACTION_STATE_META,
  FATIGUE_CATEGORY_META,
  MONITORING_MODE_LABELS,
  QUALITY_LEVEL_META,
  formatDateSpanish,
  formatDuration,
  formatMinutesLabel,
  formatTimeShort,
  toLocalDateISO,
} from '../utils/formatters';

interface HistoryPageProps {
  app: PausaAppController;
}

type HistoryTab = 'sessions' | 'cognitive' | 'facial';

const PRESETS: Array<{ id: DateRangeFilter['preset']; label: string }> = [
  { id: 'today', label: 'Hoy' },
  { id: '7d', label: '7 días' },
  { id: '30d', label: '30 días' },
  { id: 'all', label: 'Todo' },
  { id: 'custom', label: 'Personalizado' },
];

const RESTED_LABELS = {
  rested: 'Descansado',
  normal: 'Normal',
  tired: 'Cansado',
} as const;

export function HistoryPage({ app }: HistoryPageProps) {
  const [activeTab, setActiveTab] = useState<HistoryTab>('sessions');
  const [filter, setFilter] = useState<DateRangeFilter>({
    preset: 'all',
    startDate: '',
    endDate: toLocalDateISO(),
  });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Cognitive tab filters & detail inspection
  const [cogTestFilter, setCogTestFilter] = useState<CognitiveTestType | 'all'>('all');
  const [cogDeviceFilter, setCogDeviceFilter] = useState<InputDeviceType | 'all'>('all');
  const [cogNBackFilter, setCogNBackFilter] = useState<NBackDifficulty | 'all'>('all');
  const [confirmDeleteCogId, setConfirmDeleteCogId] = useState<string | null>(null);
  const [confirmDeleteFacialId, setConfirmDeleteFacialId] = useState<string | null>(null);
  const [inspectingResult, setInspectingResult] = useState<CognitiveTestResult | null>(null);

  const validCognitiveAll = useMemo(
    () => filterValidRealCognitiveResults(app.cognitiveResults),
    [app.cognitiveResults]
  );

  const realFacialEvaluations = useMemo(
    () =>
      app.facialEvaluations
        .filter((ev) => ev.completed && !ev.cancelled && !ev.isSimulated)
        .sort((a, b) => b.completedAt - a.completedAt),
    [app.facialEvaluations]
  );

  const filteredSessions = useMemo(
    () =>
      filterSessionsByDateRange(app.savedSessions, filter).sort(
        (a, b) => b.startedAt - a.startedAt
      ),
    [app.savedSessions, filter]
  );

  const filteredCognitive = useMemo(
    () =>
      filterCognitiveResults(app.cognitiveResults, {
        dateRange: filter,
        testType: cogTestFilter,
        deviceType: cogDeviceFilter,
        nbackDifficulty: cogNBackFilter,
      }).sort((a, b) => b.completedAt - a.completedAt),
    [app.cognitiveResults, filter, cogTestFilter, cogDeviceFilter, cogNBackFilter]
  );

  const filteredFacial = useMemo(() => {
    const todayIso = toLocalDateISO();
    const nowMs = Date.now();
    return realFacialEvaluations.filter((ev) => {
      if (filter.preset === 'all') return true;
      if (filter.preset === 'today') return ev.dateISO === todayIso;
      if (filter.preset === '7d') return nowMs - ev.completedAt <= 7 * 86_400_000;
      if (filter.preset === '30d') return nowMs - ev.completedAt <= 30 * 86_400_000;
      if (filter.startDate && ev.dateISO < filter.startDate) return false;
      if (filter.endDate && ev.dateISO > filter.endDate) return false;
      return true;
    });
  }, [realFacialEvaluations, filter]);

  const downloadCSV = (csv: string, filename: string) => {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportSessionsCSV = () => {
    if (filteredSessions.length === 0) return;
    downloadCSV(
      exportSessionsToCSV(filteredSessions),
      `pausa-historial-${toLocalDateISO()}.csv`
    );
  };

  const handleExportCognitiveCSV = () => {
    if (filteredCognitive.length === 0) return;
    downloadCSV(
      exportCognitiveResultsToCSV(filteredCognitive),
      `pausa-evaluaciones-cognitivas-${toLocalDateISO()}.csv`
    );
  };

  if (inspectingResult) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setInspectingResult(null)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F5E73] dark:text-[#2DD4BF] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Volver al historial de evaluaciones</span>
        </button>
        <TestResultView
          result={inspectingResult}
          allResults={validCognitiveAll}
          theme={app.settings.theme}
          onRepeat={() => {
            setInspectingResult(null);
            app.setActiveRoute('evaluation');
          }}
          onBackToCenter={() => {
            setInspectingResult(null);
            app.setActiveRoute('evaluation');
          }}
          onViewHistory={() => setInspectingResult(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Segmented Switcher: Sessions vs Cognitive Evaluations */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Tipo de historial"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sessions'}
            onClick={() => setActiveTab('sessions')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
              activeTab === 'sessions'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Sesiones de monitoreo ({app.savedSessions.length})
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
            Evaluaciones cognitivas ({validCognitiveAll.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'facial'}
            onClick={() => setActiveTab('facial')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
              activeTab === 'facial'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Evaluaciones faciales ({realFacialEvaluations.length})
          </button>
        </div>
      </div>

      {/* Toolbar: Date Filters + Specific Filters + Export CSV */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Filtrar historial por periodo"
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/80"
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

            {filter.preset === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span>Desde</span>
                  <input
                    type="date"
                    value={filter.startDate}
                    onChange={(e) =>
                      setFilter((prev) => ({ ...prev, startDate: e.target.value }))
                    }
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span>Hasta</span>
                  <input
                    type="date"
                    value={filter.endDate}
                    onChange={(e) =>
                      setFilter((prev) => ({ ...prev, endDate: e.target.value }))
                    }
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab === 'sessions' ? (
              <>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {filteredSessions.length}{' '}
                  {filteredSessions.length === 1 ? 'registro real' : 'registros reales'}
                </span>
                <button
                  type="button"
                  onClick={handleExportSessionsCSV}
                  disabled={filteredSessions.length === 0}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Exportar CSV</span>
                </button>
              </>
            ) : activeTab === 'cognitive' ? (
              <>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {filteredCognitive.length}{' '}
                  {filteredCognitive.length === 1 ? 'evaluación válida' : 'evaluaciones válidas'}
                </span>
                <button
                  type="button"
                  onClick={handleExportCognitiveCSV}
                  disabled={filteredCognitive.length === 0}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Exportar CSV</span>
                </button>
              </>
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {filteredFacial.length}{' '}
                {filteredFacial.length === 1 ? 'evaluación facial real' : 'evaluaciones faciales reales'}
              </span>
            )}
          </div>
        </div>

        {/* Cognitive-specific secondary filters */}
        {activeTab === 'cognitive' && (
          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
            <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span>Prueba</span>
              <select
                value={cogTestFilter}
                onChange={(e) => setCogTestFilter(e.target.value as CognitiveTestType | 'all')}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">Todas las pruebas</option>
                <option value="pvt">PVT breve</option>
                <option value="stroop">Test Stroop</option>
                <option value="gonogo">Test Go / No-Go</option>
                <option value="nback">Memoria N-Back</option>
                <option value="kss">Escala Karolinska (KSS)</option>
              </select>
            </label>

            <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span>Dispositivo</span>
              <select
                value={cogDeviceFilter}
                onChange={(e) => setCogDeviceFilter(e.target.value as InputDeviceType | 'all')}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">Todos</option>
                <option value="desktop">Escritorio</option>
                <option value="mobile">Móvil</option>
              </select>
            </label>

            {(cogTestFilter === 'all' || cogTestFilter === 'nback') && (
              <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span>Nivel N-Back</span>
                <select
                  value={cogNBackFilter}
                  onChange={(e) =>
                    setCogNBackFilter(
                      e.target.value === 'all' ? 'all' : (Number(e.target.value) as NBackDifficulty)
                    )
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="all">Todos</option>
                  <option value="1">1-Back</option>
                  <option value="2">2-Back</option>
                  <option value="3">3-Back</option>
                </select>
              </label>
            )}
          </div>
        )}
      </section>

      {/* Tab 1: Real Monitoring Sessions Table */}
      {activeTab === 'sessions' && (
        <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 overflow-hidden">
          {filteredSessions.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-5">Fecha y horario</th>
                    <th className="py-3.5 px-4">Modo</th>
                    <th className="py-3.5 px-4 text-right">Duración</th>
                    <th className="py-3.5 px-4 text-right">Fatiga prom.</th>
                    <th className="py-3.5 px-4 text-right">Máxima</th>
                    <th className="py-3.5 px-4">Categoría</th>
                    <th className="py-3.5 px-4 text-right">Descansos</th>
                    <th className="py-3.5 px-4 text-right">Evaluaciones</th>
                    <th className="py-3.5 px-5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredSessions.map((s) => {
                    const cat = FATIGUE_CATEGORY_META[s.finalCategory];
                    return (
                      <tr
                        key={s.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/35 transition-colors"
                      >
                        <td className="py-3.5 px-5 whitespace-nowrap">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {formatDateSpanish(s.dateISO)}
                          </div>
                          <div className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatTimeShort(s.startedAt)} –{' '}
                            {s.endedAt ? formatTimeShort(s.endedAt) : 'En curso'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {MONITORING_MODE_LABELS[s.mode]}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                          {formatMinutesLabel(s.activeSeconds)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                          {s.avgFatigue}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                          {s.maxFatigue}
                        </td>
                        <td className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${cat.textColorClass}`}>
                          {cat.label}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-200 tabular-nums">
                          {s.breaks.filter((b) => b.completed).length}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-200 tabular-nums">
                          {s.selfAssessments.length}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          {confirmDeleteId === s.id ? (
                            <div className="inline-flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  app.deleteSavedSession(s.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="font-semibold text-red-600 dark:text-red-400 hover:underline"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(s.id)}
                              aria-label={`Eliminar sesión del ${formatDateSpanish(s.dateISO)}`}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-6 py-16 text-center space-y-3">
              <History className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  No hay sesiones reales en este periodo
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  PAUSA nunca mezcla simulaciones del modo demostración con tu historial real. Inicia y finaliza una sesión para comenzar a construir tu registro local.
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
                  <span>Iniciar primera sesión real</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Cognitive Evaluations Table */}
      {activeTab === 'cognitive' && (
        <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 overflow-hidden">
          {filteredCognitive.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-5">Fecha y hora</th>
                    <th className="py-3.5 px-4">Prueba</th>
                    <th className="py-3.5 px-4 text-right">Duración</th>
                    <th className="py-3.5 px-4">Dispositivo</th>
                    <th className="py-3.5 px-4">Estado previo</th>
                    <th className="py-3.5 px-4">Resumen de indicadores</th>
                    <th className="py-3.5 px-5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredCognitive.map((r) => (
                    <tr
                      key={r.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/35 transition-colors"
                    >
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {formatDateSpanish(r.dateISO)}
                        </div>
                        <div className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatTimeShort(r.completedAt)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {COGNITIVE_TEST_LABELS[r.testType]}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                        {formatDuration(Math.max(1, Math.round(r.durationMs / 1000)))}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {r.deviceType === 'mobile' ? 'Móvil' : 'Escritorio'} ·{' '}
                        {r.inputMethod === 'keyboard'
                          ? 'Teclado'
                          : r.inputMethod === 'touch'
                            ? 'Táctil'
                            : 'Ratón'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {RESTED_LABELS[r.restedSelfReport]}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-700 dark:text-slate-200 tabular-nums">
                        {summarizeCognitivePrimaryMetric(r)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {confirmDeleteCogId === r.id ? (
                          <div className="inline-flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                app.deleteCognitiveResult(r.id);
                                setConfirmDeleteCogId(null);
                              }}
                              className="font-semibold text-red-600 dark:text-red-400 hover:underline"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCogId(null)}
                              className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setInspectingResult(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-[#0F5E73] dark:text-[#2DD4BF] hover:bg-[#0F5E73]/10 dark:hover:bg-[#2DD4BF]/10 transition-colors"
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Ver detalle</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCogId(r.id)}
                              aria-label={`Eliminar evaluación ${COGNITIVE_TEST_LABELS[r.testType]}`}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-6 py-16 text-center space-y-3">
              <Brain className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  No hay evaluaciones cognitivas válidas con estos filtros
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Solo se registran pruebas reales completadas sin interrupciones ni cambios de pestaña. Las prácticas iniciales y pruebas canceladas no se guardan.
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
          )}
        </section>
      )}

      {/* Tab 3: Timed 2-minute Facial Evaluations Table */}
      {activeTab === 'facial' && (
        <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 overflow-hidden">
          {filteredFacial.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-5">Fecha y hora</th>
                    <th className="py-3.5 px-4">Estado</th>
                    <th className="py-3.5 px-4">Calidad</th>
                    <th className="py-3.5 px-4 text-right">Muestras válidas</th>
                    <th className="py-3.5 px-4 text-right">PERCLOS</th>
                    <th className="py-3.5 px-4 text-right">Cierres ≥ 500 ms</th>
                    <th className="py-3.5 px-5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredFacial.map((ev) => {
                    const stMeta = ACTION_STATE_META[ev.actionState];
                    const qMeta = QUALITY_LEVEL_META[ev.qualityLevel];
                    return (
                      <tr
                        key={ev.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/35 transition-colors"
                      >
                        <td className="py-3.5 px-5 whitespace-nowrap">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {formatDateSpanish(ev.dateISO)}
                          </div>
                          <div className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatTimeShort(ev.completedAt)} · {formatDuration(Math.round(ev.durationMs / 1000))}
                          </div>
                        </td>
                        <td className={`py-3.5 px-4 text-xs font-semibold whitespace-nowrap ${stMeta.textColorClass}`}>
                          {ev.stateLabel}
                        </td>
                        <td className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${qMeta.textColorClass}`}>
                          {qMeta.label}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                          {ev.validFrames}/{ev.totalFrames} ({Math.round(ev.validRatio * 100)} %)
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                          {ev.isReliable ? `${ev.indicators.perclos.toFixed(1)} %` : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                          {ev.isReliable ? ev.indicators.prolongedClosuresCount : '—'}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          {confirmDeleteFacialId === ev.id ? (
                            <div className="inline-flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  app.deleteFacialEvaluation(ev.id);
                                  setConfirmDeleteFacialId(null);
                                }}
                                className="font-semibold text-red-600 dark:text-red-400 hover:underline"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteFacialId(null)}
                                className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteFacialId(ev.id)}
                              aria-label={`Eliminar evaluación facial del ${formatDateSpanish(ev.dateISO)}`}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-6 py-16 text-center space-y-3">
              <Camera className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  No hay evaluaciones faciales temporizadas en este periodo
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Solo se guardan evaluaciones faciales reales de 2 minutos completadas hasta el final. Las evaluaciones canceladas o simuladas nunca se registran aquí.
                </p>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => app.setActiveRoute('monitoring')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] text-xs font-medium transition-colors"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ir a Monitoreo facial</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

