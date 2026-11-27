import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Brain,
  CheckCircle2,
  Eye,
  Hand,
  Info,
  Layers,
  Moon,
  Palette,
  Play,
  Timer,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  COGNITIVE_TEST_LABELS,
  buildCognitiveChartsBundle,
  filterValidRealCognitiveResults,
  summarizeCognitivePrimaryMetric,
} from '../algorithms/cognitiveStatistics';
import {
  computePersonalBaseline,
  formatBaselineRemainingLabel,
} from '../algorithms/personalBaseline';
import { CompleteBatteryRunner } from '../components/cognitive/CompleteBatteryRunner';
import { GoNoGoTest } from '../components/cognitive/GoNoGoTest';
import { KarolinskaTest } from '../components/cognitive/KarolinskaTest';
import { NBackTest } from '../components/cognitive/NBackTest';
import { PVTTest } from '../components/cognitive/PVTTest';
import { StroopTest } from '../components/cognitive/StroopTest';
import { TestResultView } from '../components/cognitive/TestResultView';
import { detectDeviceType } from '../components/cognitive/cognitiveHelpers';
import { SafetyAlertBanner } from '../components/common/SafetyAlertBanner';
import { PausaAppController } from '../hooks/usePausaApp';
import {
  BaselineComparisonStatus,
  CognitiveTestResult,
  CognitiveTestType,
} from '../types/cognitive';
import { formatDateSpanish, formatTimeShort } from '../utils/formatters';

interface EvaluationCenterPageProps {
  app: PausaAppController;
}

type CenterViewMode = 'hub' | 'running_test' | 'result' | 'battery';
type MiniChartMetric = 'pvt' | 'stroop' | 'kss';

interface TestCatalogItem {
  id: CognitiveTestType;
  title: string;
  duration: string;
  indicators: string;
  summary: string;
  icon: React.ComponentType<{ className?: string }>;
}

const TEST_CATALOG: TestCatalogItem[] = [
  {
    id: 'pvt',
    title: 'Test de reacción (PVT breve)',
    duration: '3 min',
    indicators: 'Vigilancia psicomotora, velocidad de respuesta, respuestas lentas, omisiones y variabilidad. Adaptación breve (no equivale al PVT estándar de 10 min).',
    summary:
      'Espera el estímulo visual con intervalos aleatorios y responde cuanto antes con Espacio o clic/toque.',
    icon: Timer,
  },
  {
    id: 'stroop',
    title: 'Test Stroop',
    duration: '~1 min · 24 ensayos',
    indicators: 'Atención selectiva, control cognitivo e interferencia entre lectura y color real (12 congruentes y 12 incongruentes).',
    summary:
      'Indica el color de la tinta (con apoyo de símbolos y teclas 1–4) ignorando el texto escrito.',
    icon: Palette,
  },
  {
    id: 'gonogo',
    title: 'Test Go / No-Go',
    duration: '~1 min · 32 ensayos',
    indicators: 'Control de impulsos, inhibición motora (24 Go / 8 No-Go), errores impulsivos y omisiones atencionales.',
    summary:
      'Responde rápidamente ante el estímulo Go (verde) e inhibe la respuesta ante No-Go (rojo).',
    icon: Hand,
  },
  {
    id: 'nback',
    title: 'Memoria de trabajo (N-Back)',
    duration: '~1 min · 20 ítems',
    indicators: 'Actualización de memoria de trabajo, precisión, falsas alarmas y velocidad de decisión (niveles 1, 2 y 3).',
    summary:
      'Indica si la letra actual coincide con la presentada N pasos atrás (2-Back por defecto; niveles 1, 2 y 3).',
    icon: Layers,
  },
  {
    id: 'kss',
    title: 'Escala de somnolencia Karolinska',
    duration: '10–20 s',
    indicators: 'Nivel subjetivo de somnolencia percibida en escala validada de 1 a 9.',
    summary:
      'Autoevaluación rápida de tu estado actual de alerta o sueño. No sustituye pruebas objetivas.',
    icon: Moon,
  },
];

const STATUS_META: Record<
  BaselineComparisonStatus,
  { label: string; colorClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  habitual: {
    label: 'Rendimiento habitual',
    colorClass: 'text-emerald-700 dark:text-emerald-400',
    icon: CheckCircle2,
  },
  mild_variation: {
    label: 'Variaciones leves',
    colorClass: 'text-amber-700 dark:text-amber-400',
    icon: Info,
  },
  relevant_change: {
    label: 'Cambios relevantes',
    colorClass: 'text-orange-700 dark:text-orange-400',
    icon: AlertTriangle,
  },
  insufficient: {
    label: 'Evaluación insuficiente',
    colorClass: 'text-slate-600 dark:text-slate-300',
    icon: Info,
  },
};

export function EvaluationCenterPage({ app }: EvaluationCenterPageProps) {
  const [mode, setMode] = useState<CenterViewMode>('hub');
  const [selectedTest, setSelectedTest] = useState<CognitiveTestType>('pvt');
  const [activeResult, setActiveResult] = useState<CognitiveTestResult | null>(null);
  const [chartTab, setChartTab] = useState<MiniChartMetric | null>(null);

  const validResults = useMemo(
    () =>
      filterValidRealCognitiveResults(app.cognitiveResults).sort(
        (a, b) => b.completedAt - a.completedAt
      ),
    [app.cognitiveResults]
  );

  const latestResult = validResults[0] ?? null;
  const deviceType = useMemo(() => detectDeviceType(), []);

  const chartsBundle = useMemo(
    () => buildCognitiveChartsBundle(validResults, 'all', 2),
    [validResults]
  );

  // Pick a smart default mini-chart series based on available data
  const effectiveChartTab: MiniChartMetric = useMemo(() => {
    if (chartTab) return chartTab;
    if (chartsBundle.pvtSeries.length > 0) return 'pvt';
    if (chartsBundle.stroopSeries.length > 0) return 'stroop';
    if (chartsBundle.kssSeries.length > 0) return 'kss';
    return 'pvt';
  }, [chartTab, chartsBundle]);

  const baselinesByTest = useMemo(() => {
    const defaultInput = deviceType === 'mobile' ? 'touch' : 'keyboard';
    const resolveInput = (
      testType: CognitiveTestType,
      difficulty?: 1 | 2 | 3
    ) => {
      const latestMatch = validResults.find(
        (r) =>
          r.testType === testType &&
          r.deviceType === deviceType &&
          (difficulty === undefined || (r.testType === 'nback' && r.metrics.difficulty === difficulty))
      );
      return latestMatch ? latestMatch.inputMethod : defaultInput;
    };

    const latestNBack = validResults.find(
      (r): r is Extract<CognitiveTestResult, { testType: 'nback' }> =>
        r.testType === 'nback' && r.deviceType === deviceType
    );
    const nbackDiff = latestNBack ? latestNBack.metrics.difficulty : 2;

    return {
      pvt: computePersonalBaseline(validResults, {
        testType: 'pvt',
        deviceType,
        inputMethod: resolveInput('pvt'),
      }),
      stroop: computePersonalBaseline(validResults, {
        testType: 'stroop',
        deviceType,
        inputMethod: resolveInput('stroop'),
      }),
      gonogo: computePersonalBaseline(validResults, {
        testType: 'gonogo',
        deviceType,
        inputMethod: resolveInput('gonogo'),
      }),
      nback: computePersonalBaseline(validResults, {
        testType: 'nback',
        deviceType,
        inputMethod: resolveInput('nback', nbackDiff),
        difficulty: nbackDiff,
      }),
      kss: computePersonalBaseline(validResults, {
        testType: 'kss',
        deviceType,
        inputMethod: deviceType === 'mobile' ? 'touch' : 'mouse',
      }),
    };
  }, [validResults, deviceType]);

  const handleStartTest = (type: CognitiveTestType) => {
    setSelectedTest(type);
    setMode('running_test');
  };

  const handleTestComplete = (result: CognitiveTestResult) => {
    app.addCognitiveResult(result, { openPopup: true });
    setActiveResult(result);
    setMode('result');
  };

  const tooltipStyle = {
    backgroundColor: app.settings.theme === 'dark' ? '#0F172A' : '#FFFFFF',
    borderColor: app.settings.theme === 'dark' ? '#1E293B' : '#E2E8F0',
    borderRadius: '8px',
    fontSize: '12px',
  };

  // Running a single cognitive test
  if (mode === 'running_test') {
    return (
      <div className="space-y-4">
        {selectedTest === 'pvt' && (
          <PVTTest
            allResults={validResults}
            activeSessionStartedAt={app.sessionStartedAt}
            onComplete={handleTestComplete}
            onCancel={() => setMode('hub')}
          />
        )}
        {selectedTest === 'stroop' && (
          <StroopTest
            activeSessionStartedAt={app.sessionStartedAt}
            theme={app.settings.theme}
            onComplete={handleTestComplete}
            onCancel={() => setMode('hub')}
          />
        )}
        {selectedTest === 'gonogo' && (
          <GoNoGoTest
            activeSessionStartedAt={app.sessionStartedAt}
            onComplete={handleTestComplete}
            onCancel={() => setMode('hub')}
          />
        )}
        {selectedTest === 'nback' && (
          <NBackTest
            activeSessionStartedAt={app.sessionStartedAt}
            onComplete={handleTestComplete}
            onCancel={() => setMode('hub')}
          />
        )}
        {selectedTest === 'kss' && (
          <KarolinskaTest
            activeSessionStartedAt={app.sessionStartedAt}
            context="standalone"
            onComplete={handleTestComplete}
            onCancel={() => setMode('hub')}
          />
        )}
      </div>
    );
  }

  // Viewing an individual test result
  if (mode === 'result' && activeResult) {
    return (
      <TestResultView
        result={activeResult}
        allResults={validResults}
        theme={app.settings.theme}
        onRepeat={() => {
          setSelectedTest(activeResult.testType);
          setMode('running_test');
        }}
        onBackToCenter={() => setMode('hub')}
        onViewHistory={() => app.setActiveRoute('history')}
      />
    );
  }

  // Running the ordered 6-step complete evaluation battery
  if (mode === 'battery') {
    return (
      <CompleteBatteryRunner
        allResults={validResults}
        activeSessionStartedAt={app.sessionStartedAt}
        theme={app.settings.theme}
        onSaveResult={(result) => app.addCognitiveResult(result, { openPopup: false })}
        onBatteryFinished={(completedResults, totalSteps) =>
          app.openBatteryCompletePopup(completedResults, totalSteps)
        }
        onExit={() => setMode('hub')}
        onViewHistory={() => app.setActiveRoute('history')}
      />
    );
  }

  // Hub view
  const dim = app.cognitiveDimension;
  const dimMeta = STATUS_META[dim.status];
  const DimIcon = dimMeta.icon;

  return (
    <div className="space-y-6">
      <SafetyAlertBanner
        alert={app.actionableGuidance.safetyAlert}
        isSimulated={app.actionableGuidance.isSimulated}
        onStartBreak={() => app.startBreak(app.currentRecommendation ?? undefined, 720)}
        onOpenProfile={() => app.setActiveRoute('profile')}
      />

      {/* Intro & Complete Battery CTA */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0F5E73]/10 text-[#0F5E73] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]">
              <Brain className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              Centro de Evaluación Cognitiva
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Evalúa atención sostenida, velocidad de reacción, control inhibitorio, memoria de trabajo y somnolencia subjetiva directamente en el navegador, sin necesidad de cámara. Cada prueba compara tu resultado con tu propia referencia personal acumulada.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Herramienta orientativa y local. No constituye diagnóstico médico ni sirve para evaluar si estás en condiciones de conducir u operar maquinaria.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setMode('battery')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] dark:bg-[#167A93] dark:hover:bg-[#1C8CA8] text-sm font-medium transition-colors whitespace-nowrap"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>Iniciar evaluación completa</span>
          </button>
          <button
            type="button"
            onClick={() => handleStartTest('kss')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Registro rápido KSS</span>
          </button>
        </div>
      </section>

      {/* Current Cognitive Dimension + Evolution Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Cognitive Status & Latest Evaluation */}
        <section className="lg:col-span-6 rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Estado de rendimiento cognitivo
              </h3>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {validResults.length}{' '}
                {validResults.length === 1 ? 'evaluación válida' : 'evaluaciones válidas'}
              </span>
            </div>

            <div className={`inline-flex items-center gap-1.5 text-sm font-semibold ${dimMeta.colorClass}`}>
              <DimIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{dimMeta.label}</span>
            </div>

            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {dim.headline}
            </p>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {dim.explanation}
            </p>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {dim.recommendationTitle}
              </p>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {dim.recommendationDetail}
              </p>
            </div>
          </div>

          {/* Latest Evaluation Footer */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block mb-1.5">
              Última evaluación realizada
            </span>
            {latestResult ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {COGNITIVE_TEST_LABELS[latestResult.testType]}
                  </p>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatDateSpanish(latestResult.dateISO)} · {formatTimeShort(latestResult.completedAt)} ·{' '}
                    {summarizeCognitivePrimaryMetric(latestResult)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveResult(latestResult);
                    setMode('result');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F5E73] dark:text-[#2DD4BF] hover:underline whitespace-nowrap shrink-0"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ver detalle</span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Todavía no has completado ninguna evaluación cognitiva en este dispositivo.
              </p>
            )}
          </div>
        </section>

        {/* Evolution Mini-Chart */}
        <section className="lg:col-span-6 rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Evolución del rendimiento cognitivo
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Seguimiento histórico de tus evaluaciones válidas
              </p>
            </div>
            <div
              role="group"
              aria-label="Seleccionar serie de evolución"
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900"
            >
              {(
                [
                  { id: 'pvt', label: 'PVT (ms)' },
                  { id: 'stroop', label: 'Stroop (%)' },
                  { id: 'kss', label: 'KSS (1–9)' },
                ] as const
              ).map((tab) => {
                const active = effectiveChartTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setChartTab(tab.id)}
                    aria-pressed={active}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {effectiveChartTab === 'pvt' && chartsBundle.pvtSeries.length > 0 ? (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartsBundle.pvtSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} unit=" ms" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Line type="monotone" dataKey="medianRtMs" name="Mediana PVT (ms)" stroke="#0F5E73" strokeWidth={2.2} dot={{ r: 3.5 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : effectiveChartTab === 'stroop' && chartsBundle.stroopSeries.length > 0 ? (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartsBundle.stroopSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} unit="%" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Line type="monotone" dataKey="accuracyPct" name="Precisión Stroop (%)" stroke="#0D9488" strokeWidth={2.2} dot={{ r: 3.5 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : effectiveChartTab === 'kss' && chartsBundle.kssSeries.length > 0 ? (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartsBundle.kssSeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                  <YAxis domain={[1, 9]} ticks={[1, 3, 5, 7, 9]} tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Line type="monotone" dataKey="score" name="Somnolencia KSS" stroke="#EA580C" strokeWidth={2.2} dot={{ r: 3.5 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-52 flex flex-col items-center justify-center text-center px-6 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 space-y-1.5">
              <Activity className="h-6 w-6 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Sin registros en esta serie todavía
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                Completa una prueba individual o inicia la evaluación completa para visualizar tu evolución en el tiempo.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">
              Análisis completo de las 5 pruebas disponible en Estadísticas.
            </span>
            <button
              type="button"
              onClick={() => app.setActiveRoute('statistics')}
              className="font-medium text-[#0F5E73] dark:text-[#2DD4BF] hover:underline whitespace-nowrap"
            >
              Ver estadísticas
            </button>
          </div>
        </section>
      </div>

      {/* Individual Test Cards */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Pruebas cognitivas disponibles
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cada prueba incluye instrucciones claras, práctica breve opcional, control de interrupciones y guardado local.
            </p>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Dispositivo detectado: {deviceType === 'mobile' ? 'Móvil' : 'Escritorio'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {TEST_CATALOG.map((item) => {
            const Icon = item.icon;
            const baseline = baselinesByTest[item.id];
            const lastForTest = validResults.find((r) => r.testType === item.id);

            return (
              <article
                key={item.id}
                className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0F5E73]/10 text-[#0F5E73] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                        {item.title}
                      </h4>
                    </div>
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {item.duration}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.summary}
                  </p>

                  <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    <strong className="font-medium text-slate-700 dark:text-slate-300">Evalúa:</strong>{' '}
                    {item.indicators}
                  </p>
                </div>

                <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  {/* Baseline & Latest Status */}
                  <div className="space-y-1 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">
                        Referencia personal
                        {item.id !== 'kss' && baseline.validEvaluationsCount > 0
                          ? ` (${
                              baseline.inputMethod === 'keyboard'
                                ? 'teclado'
                                : baseline.inputMethod === 'touch'
                                  ? 'táctil'
                                  : 'ratón'
                            }${item.id === 'nback' && baseline.difficulty ? ` · ${baseline.difficulty}-Back` : ''})`
                          : ''}
                      </span>
                      <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200 text-right">
                        {baseline.sufficient && baseline.medianPrimary !== null
                          ? `Mediana ${baseline.medianPrimary} ${baseline.primaryMetricUnit} (±${baseline.madPrimary})`
                          : formatBaselineRemainingLabel(baseline)}
                      </span>
                    </div>
                    {lastForTest && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Última vez</span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 truncate max-w-[65%] text-right">
                          {formatDateSpanish(lastForTest.dateISO)} · {formatTimeShort(lastForTest.completedAt)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleStartTest(item.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] dark:bg-[#167A93] dark:hover:bg-[#1C8CA8] text-xs font-medium transition-colors whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Iniciar prueba</span>
                    </button>

                    {lastForTest && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveResult(lastForTest);
                          setMode('result');
                        }}
                        className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#0F5E73] dark:hover:text-[#2DD4BF] whitespace-nowrap"
                      >
                        Ver último resultado
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Personal Baseline Transparency Note */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Cómo se construye tu referencia personal (sin repeticiones forzadas)
          </h3>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            PAUSA construye tu referencia personal de forma progresiva con mediana y MAD a partir de al menos 3 sesiones independientes en el mismo dispositivo y método de entrada (y por nivel de N-Back). No necesitas repetir la misma prueba varias veces en una sesión ni completar las 5 pruebas para usar PAUSA: mientras no llegues a 3 sesiones independientes, cada resultado se muestra claramente como preliminar. La práctica inicial, las pruebas canceladas y las interrumpidas al cambiar de pestaña nunca se guardan.
          </p>
        </div>
      </section>
    </div>
  );
}
