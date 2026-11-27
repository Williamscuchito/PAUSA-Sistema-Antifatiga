import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  History,
  Info,
  RotateCcw,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { COGNITIVE_TEST_LABELS } from '../../algorithms/cognitiveStatistics';
import { compareResultToPersonalBaseline } from '../../algorithms/personalBaseline';
import { CognitiveTestResult } from '../../types/cognitive';
import { formatDateSpanish, formatDuration, formatTimeShort } from '../../utils/formatters';

interface TestResultViewProps {
  result: CognitiveTestResult;
  allResults: CognitiveTestResult[];
  theme: 'light' | 'dark';
  onRepeat: () => void;
  onBackToCenter: () => void;
  onViewHistory: () => void;
  batteryNextLabel?: string;
  onBatteryNext?: () => void;
}

export function TestResultView({
  result,
  allResults,
  theme,
  onRepeat,
  onBackToCenter,
  onViewHistory,
  batteryNextLabel,
  onBatteryNext,
}: TestResultViewProps) {
  const comparison = compareResultToPersonalBaseline(result, allResults);

  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0F172A' : '#FFFFFF',
    borderColor: theme === 'dark' ? '#1E293B' : '#E2E8F0',
    borderRadius: '8px',
    fontSize: '12px',
  };

  const StatusIcon =
    comparison.status === 'relevant_change'
      ? AlertTriangle
      : comparison.status === 'habitual'
        ? CheckCircle2
        : Info;

  const statusColorClass =
    comparison.status === 'relevant_change'
      ? 'text-orange-700 dark:text-orange-400'
      : comparison.status === 'mild_variation'
        ? 'text-amber-700 dark:text-amber-400'
        : comparison.status === 'habitual'
          ? 'text-emerald-700 dark:text-emerald-400'
          : 'text-slate-600 dark:text-slate-300';

  const statusLabel =
    comparison.status === 'relevant_change'
      ? 'Cambio relevante respecto a tu referencia'
      : comparison.status === 'mild_variation'
        ? 'Variación leve respecto a tu referencia'
        : comparison.status === 'habitual'
          ? 'Rendimiento habitual'
          : 'Resultado preliminar (referencia en construcción)';

  const contextualRecommendation = buildContextualRecommendation(result, comparison.status);

  return (
    <div className="space-y-6">
      {/* Header card */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#0F5E73] dark:text-[#2DD4BF]">
              Resultado registrado localmente
            </p>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              {COGNITIVE_TEST_LABELS[result.testType]}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {formatDateSpanish(result.dateISO)} · {formatTimeShort(result.completedAt)} · Duración:{' '}
              {formatDuration(Math.max(1, Math.round(result.durationMs / 1000)))} ·{' '}
              {result.deviceType === 'mobile' ? 'Móvil' : 'Escritorio'} (
              {result.inputMethod === 'keyboard'
                ? 'Teclado'
                : result.inputMethod === 'touch'
                  ? 'Táctil'
                  : 'Ratón'}
              )
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onBatteryNext && batteryNextLabel ? (
              <button
                type="button"
                onClick={onBatteryNext}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] text-sm font-medium transition-colors whitespace-nowrap"
              >
                <span>{batteryNextLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onRepeat}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Repetir prueba</span>
                </button>
                <button
                  type="button"
                  onClick={onViewHistory}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ver historial</span>
                </button>
                <button
                  type="button"
                  onClick={onBackToCenter}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Centro de evaluación</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Metrics Grid specific to test type */}
        {result.testType === 'pvt' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <MetricTile label="Tiempo mediano" value={`${result.metrics.medianRtMs} ms`} sub={`Media: ${result.metrics.meanRtMs} ms`} />
            <MetricTile label="Percentil 90" value={`${result.metrics.p90RtMs} ms`} sub={`MAD: ${result.metrics.rtMadMs} ms · DE: ${result.metrics.rtStdDevMs} ms`} />
            <MetricTile
              label="Respuestas lentas"
              value={String(result.metrics.slowResponsesCount)}
              sub={
                result.metrics.slowThresholdSource === 'personal_baseline'
                  ? `Umbral personal ≥ ${result.metrics.slowThresholdMs} ms`
                  : `Umbral provisional ≥ ${result.metrics.slowThresholdMs} ms`
              }
            />
            <MetricTile
              label="Omisiones / Anticipadas"
              value={`${result.metrics.omissionsCount} / ${result.metrics.anticipationsCount}`}
              sub={`${result.metrics.validTrialsCount} respuestas válidas`}
            />
          </div>
        )}

        {result.testType === 'stroop' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <MetricTile label="Precisión" value={`${result.metrics.accuracyPct} %`} sub={`${result.metrics.correctCount} aciertos · ${result.metrics.errorsCount} errores`} />
            <MetricTile label="Tiempo mediano" value={`${result.metrics.medianRtMs} ms`} sub={`Media: ${result.metrics.meanRtMs} ms`} />
            <MetricTile
              label="Congruente / Incongruente"
              value={`${result.metrics.congruentMedianRtMs} / ${result.metrics.incongruentMedianRtMs} ms`}
              sub="Medianas de respuesta correcta"
            />
            <MetricTile
              label="Efecto interferencia"
              value={`${result.metrics.interferenceEffectMs >= 0 ? '+' : ''}${result.metrics.interferenceEffectMs} ms`}
              sub="Diferencia incongruente − congruente"
            />
          </div>
        )}

        {result.testType === 'gonogo' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <MetricTile label="Precisión global" value={`${result.metrics.accuracyPct} %`} sub={`${result.metrics.goCorrectCount}/${result.metrics.goTotalTrials} Go · ${result.metrics.noGoCorrectInhibitionsCount}/${result.metrics.noGoTotalTrials} No-Go`} />
            <MetricTile label="Tiempo mediano Go" value={`${result.metrics.goMedianRtMs} ms`} sub={`Media Go: ${result.metrics.goMeanRtMs} ms`} />
            <MetricTile label="Errores impulsivos (No-Go)" value={String(result.metrics.noGoImpulsiveErrorsCount)} sub="Pulsaciones cuando debía inhibirse" />
            <MetricTile label="Omisiones (Go)" value={String(result.metrics.goOmissionsCount)} sub="Estímulos Go sin respuesta" />
          </div>
        )}

        {result.testType === 'nback' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <MetricTile label={`Precisión (${result.metrics.difficulty}-Back)`} value={`${result.metrics.accuracyPct} %`} sub={`${result.metrics.hitsCount + result.metrics.correctRejectionsCount} de ${result.metrics.totalScoredTrials} ítems`} />
            <MetricTile label="Aciertos / Rechazos" value={`${result.metrics.hitsCount} / ${result.metrics.correctRejectionsCount}`} sub={`Coincidencias objetivo: ${result.metrics.targetMatchesCount}`} />
            <MetricTile label="Falsas alarmas / Omisiones" value={`${result.metrics.falseAlarmsCount} / ${result.metrics.omissionsCount}`} sub={`Pérdidas de coincidencia: ${result.metrics.missesCount}`} />
            <MetricTile label="Tiempo mediano" value={`${result.metrics.medianRtMs} ms`} sub={`Media: ${result.metrics.meanRtMs} ms`} />
          </div>
        )}

        {result.testType === 'kss' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <MetricTile label="Puntuación Karolinska" value={`${result.metrics.score} / 9`} sub={result.metrics.label} />
            <MetricTile
              label="Tipo de registro"
              value="Autoevaluación subjetiva"
              sub="No constituye medición objetiva ni diagnóstico"
            />
            <MetricTile
              label="Evaluaciones KSS previas"
              value={String(allResults.filter((r) => r.testType === 'kss' && r.valid).length)}
              sub="Guardadas localmente en este dispositivo"
            />
          </div>
        )}
      </section>

      {/* Visualization + Baseline Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Visualización de esta ejecución
          </h3>

          {result.testType === 'pvt' && result.metrics.trialRtsMs.length > 0 && (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={result.metrics.trialRtsMs.map((rt, i) => ({
                    ensayo: `#${i + 1}`,
                    rtMs: rt,
                  }))}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="ensayo" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} unit=" ms" />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => [`${v} ms`, 'Tiempo de reacción']} />
                  <Line type="monotone" dataKey="rtMs" stroke="#0F5E73" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          {result.testType === 'pvt' && result.metrics.trialRtsMs.length === 0 && (
            <div className="h-56 flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-6 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                No se registraron respuestas válidas con tiempo de reacción en esta ejecución (todas las presentaciones finalizaron en omisión).
              </p>
            </div>
          )}

          {result.testType === 'stroop' && (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { tipo: 'Congruentes', mediana: result.metrics.congruentMedianRtMs, media: result.metrics.congruentMeanRtMs },
                    { tipo: 'Incongruentes', mediana: result.metrics.incongruentMedianRtMs, media: result.metrics.incongruentMeanRtMs },
                  ]}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="tipo" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} unit=" ms" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="mediana" name="Mediana (ms)" fill="#0F5E73" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="media" name="Media (ms)" fill="#0D9488" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {result.testType === 'gonogo' && (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { categoria: 'Go correctos', cantidad: result.metrics.goCorrectCount },
                    { categoria: 'Inhibiciones ok', cantidad: result.metrics.noGoCorrectInhibitionsCount },
                    { categoria: 'Impulsivos', cantidad: result.metrics.noGoImpulsiveErrorsCount },
                    { categoria: 'Omisiones', cantidad: result.metrics.goOmissionsCount },
                  ]}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="categoria" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="cantidad" name="Ensayos" fill="#0F5E73" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {result.testType === 'nback' && (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { categoria: 'Aciertos', cantidad: result.metrics.hitsCount },
                    { categoria: 'Rechazos ok', cantidad: result.metrics.correctRejectionsCount },
                    { categoria: 'Falsas alarmas', cantidad: result.metrics.falseAlarmsCount },
                    { categoria: 'Omisiones', cantidad: result.metrics.omissionsCount },
                  ]}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="categoria" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="cantidad" name="Ítems" fill="#0D9488" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {result.testType === 'kss' && (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={allResults
                    .filter((r): r is Extract<CognitiveTestResult, { testType: 'kss' }> => r.testType === 'kss' && r.valid)
                    .sort((a, b) => a.completedAt - b.completedAt)
                    .slice(-12)
                    .map((r) => ({
                      hora: formatTimeShort(r.completedAt),
                      nivel: r.metrics.score,
                    }))}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="hora" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                  <YAxis domain={[1, 9]} ticks={[1, 3, 5, 7, 9]} tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => [`${v} / 9`, 'Nivel KSS']} />
                  <Line type="monotone" dataKey="nivel" stroke="#0F5E73" strokeWidth={2.5} dot={{ r: 4 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Personal Baseline Comparison & Contextual Recommendation */}
        <section className="lg:col-span-5 rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Comparación con tu referencia personal
            </h3>
            <div className={`inline-flex items-center gap-1.5 text-sm font-semibold ${statusColorClass}`}>
              <StatusIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{statusLabel}</span>
            </div>
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {comparison.deltaLabel}
            </p>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {comparison.summary}
            </p>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Recomendación contextual
            </h4>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {contextualRecommendation}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              Resultado orientativo. No constituye un diagnóstico médico ni sirve para evaluar aptitud para conducir u operar maquinaria.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

function MetricTile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">{label}</span>
      <span className="font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums block">
        {value}
      </span>
      <span className="text-[11px] text-slate-500 dark:text-slate-400 block leading-snug">
        {sub}
      </span>
    </div>
  );
}

function buildContextualRecommendation(
  result: CognitiveTestResult,
  status: 'insufficient' | 'habitual' | 'mild_variation' | 'relevant_change'
): string {
  if (result.testType === 'kss') {
    if (result.metrics.score >= 8) {
      return 'Has reportado una somnolencia muy elevada. Conviene interrumpir actividades que requieran atención sostenida y descansar antes de continuar.';
    }
    if (result.metrics.score >= 6) {
      return 'Se perciben señales de somnolencia. Considera una pausa breve lejos de la pantalla o complementar con una prueba de atención breve.';
    }
    return 'Nivel subjetivo de alerta adecuado. Mantén tus pausas programadas a lo largo de la jornada.';
  }

  if (status === 'relevant_change') {
    return 'El rendimiento se ha alejado de tu mediana habitual. Si también percibes cansancio o somnolencia, realiza una pausa de 5 a 10 minutos y vuelve a evaluar después.';
  }
  if (status === 'mild_variation') {
    return 'Se aprecia una variación leve que puede deberse a una distracción puntual o cansancio inicial. Observa si se repite en la siguiente evaluación.';
  }
  if (status === 'habitual') {
    return 'Rendimiento dentro de tu rango habitual en esta prueba. Recuerda que un resultado normal no descarta cansancio físico o visual.';
  }
  return 'Resultado preliminar: tu referencia personal se completará de forma natural al acumular 3 sesiones independientes con el mismo dispositivo y método de entrada. No necesitas repetir la prueba hoy ni completar las 5 pruebas para usar PAUSA.';
}
