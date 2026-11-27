import { useState } from 'react';
import {
  ArrowRight,
  Brain,
  Camera,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Coffee,
  Pause,
  Play,
  Square,
  Timer,
  User,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { isHighRiskProfile } from '../algorithms/recommendationEngine';
import { SafetyAlertBanner } from '../components/common/SafetyAlertBanner';
import { FatigueGauge } from '../components/dashboard/FatigueGauge';
import { PausaAppController } from '../hooks/usePausaApp';
import {
  ACTION_STATE_META,
  ACTIVITY_TYPE_LABELS,
  CAMERA_STATUS_LABELS,
  FATIGUE_CATEGORY_META,
  MONITORING_MODE_LABELS,
  QUALITY_LEVEL_META,
  RISK_LEVEL_LABELS,
  formatDuration,
  formatTimeShort,
} from '../utils/formatters';

interface DashboardPageProps {
  app: PausaAppController;
}

export function DashboardPage({ app }: DashboardPageProps) {
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  const { fatigueEstimate, actionableGuidance, currentRecommendation, recentRecommendations } = app;
  const stateMeta = ACTION_STATE_META[actionableGuidance.state];
  const qualityMeta = QUALITY_LEVEL_META[actionableGuidance.evaluationQuality.level];
  const highRisk = isHighRiskProfile(app.settings.profile);

  const isRunning = app.sessionStatus === 'running';
  const isPaused = app.sessionStatus === 'paused';
  const isOnBreak = app.sessionStatus === 'on_break';
  const isIdle = app.sessionStatus === 'idle';

  const chartData = app.currentSamples.map((s) => ({
    hora: formatTimeShort(s.timestamp),
    fatiga: s.score,
    visual: s.visualScore,
    autoevaluacion: s.selfScore,
  }));

  const sessionStateText = isRunning
    ? 'Sesión activa'
    : isPaused
      ? 'Sesión en pausa'
      : isOnBreak
        ? 'En descanso'
        : 'Sin sesión activa';

  const handlePrimaryAction = () => {
    switch (actionableGuidance.primaryButtonAction) {
      case 'start_break':
        app.startBreak(
          currentRecommendation ?? undefined,
          actionableGuidance.suggestedMinutesMin >= 10
            ? 720
            : actionableGuidance.suggestedMinutesMin >= 5
              ? 420
              : 180
        );
        break;
      case 'open_assessment':
        app.openAssessmentModal();
        break;
      case 'go_monitoring':
        app.setActiveRoute('monitoring');
        break;
      case 'go_evaluation':
        app.setActiveRoute('evaluation');
        break;
      case 'start_session':
      default:
        app.startSession();
        break;
    }
  };

  return (
    <div className="space-y-6">
      {/* Priority 6: Safety Protocol Alert Banner (when active for high-risk or KSS >= 8) */}
      <SafetyAlertBanner
        alert={actionableGuidance.safetyAlert}
        isSimulated={actionableGuidance.isSimulated}
        onStartBreak={() => app.startBreak(currentRecommendation ?? undefined, 720)}
        onOpenProfile={() => app.setActiveRoute('profile')}
      />

      {/* Priority 3: Low-Cognitive-Load Primary Decision Card */}
      <section
        aria-label="Estado actual y acción recomendada"
        className={`rounded-2xl border p-6 sm:p-8 space-y-6 ${stateMeta.surfaceClass} ${stateMeta.borderClass}`}
      >
        {/* Top line: State & Quality metadata (unboxed, clean) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm">
            <span className="inline-flex items-center gap-2 font-bold tracking-wide uppercase">
              <span className={`h-2.5 w-2.5 rounded-full ${stateMeta.dotClass}`} aria-hidden="true" />
              <span className={stateMeta.textColorClass}>{actionableGuidance.stateLabel}</span>
            </span>
            <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className={`font-medium ${qualityMeta.textColorClass}`}>
              {actionableGuidance.evaluationQuality.label}
            </span>
            {actionableGuidance.isSimulated && (
              <>
                <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono font-semibold text-amber-800 dark:text-amber-300 uppercase">
                  SIMULACIÓN
                </span>
              </>
            )}
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            {sessionStateText} · {MONITORING_MODE_LABELS[app.monitoringMode]}
          </p>
        </div>

        {/* 3 Key Questions laid out with high readability & breathing room */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Question 1 & 2: Status + Need rest? */}
          <div className="lg:col-span-7 space-y-3">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 leading-tight">
              {actionableGuidance.headline}
            </h2>
            <p className="text-base sm:text-lg leading-relaxed text-slate-800 dark:text-slate-200 font-medium">
              {actionableGuidance.needRestAnswer}
            </p>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {actionableGuidance.shortReason}
            </p>
          </div>

          {/* Question 3: What should I do now? + ONE Large Primary CTA */}
          <div className="lg:col-span-5 rounded-xl bg-white/90 dark:bg-[#111C2E]/95 border border-slate-200/90 dark:border-slate-800 p-5 space-y-4">
            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Qué hacer ahora
              </span>
              <p className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                {actionableGuidance.actionTitle}
              </p>
              <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {actionableGuidance.actionDescription}
              </p>
            </div>

            <button
              type="button"
              onClick={handlePrimaryAction}
              className={`w-full min-h-[48px] px-5 py-3 rounded-xl text-sm sm:text-base font-semibold transition-colors flex items-center justify-center gap-2 ${stateMeta.buttonClass}`}
            >
              {actionableGuidance.primaryButtonAction === 'start_break' && (
                <Coffee className="h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              {actionableGuidance.primaryButtonAction === 'open_assessment' && (
                <ClipboardCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              {actionableGuidance.primaryButtonAction === 'go_monitoring' && (
                <Camera className="h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              {actionableGuidance.primaryButtonAction === 'start_session' && (
                <Play className="h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              <span>{actionableGuidance.primaryButtonLabel}</span>
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <button
                type="button"
                onClick={app.openAssessmentModal}
                className="font-medium text-[#0F5E73] dark:text-[#2DD4BF] hover:underline"
              >
                Autoevaluarme (20 s)
              </button>
              {actionableGuidance.state === 'rest_recommended' ||
              actionableGuidance.state === 'caution' ? (
                <button
                  type="button"
                  onClick={() => app.snoozeRecommendation(10)}
                  className="font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                >
                  Posponer 10 min
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => app.setActiveRoute('monitoring')}
                  className="font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                >
                  Cámara / simulación
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Concise prudent disclaimer */}
        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 pt-2 border-t border-black/5 dark:border-white/10">
          {actionableGuidance.prudentDisclaimer}
        </p>
      </section>

      {/* Clean Session & Context Action Bar */}
      <section
        aria-label="Resumen rápido de sesión y perfil"
        className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400 block">Tiempo activo</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatDuration(app.activeSeconds)}
            </span>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400 block">
              Desde última pausa
            </span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatDuration(app.secondsSinceLastBreak)}
            </span>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400 block">Mi perfil</span>
            <button
              type="button"
              onClick={() => app.setActiveRoute('profile')}
              className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-100 hover:text-[#0F5E73] dark:hover:text-[#2DD4BF] transition-colors"
            >
              <User className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>{ACTIVITY_TYPE_LABELS[app.settings.profile.activityType]}</span>
              <span
                className={`text-xs ${
                  highRisk
                    ? 'font-semibold text-red-700 dark:text-red-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                ({RISK_LEVEL_LABELS[app.settings.profile.riskLevel]})
              </span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isIdle ? (
            <button
              type="button"
              onClick={() => app.startSession()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] dark:bg-[#167A93] dark:hover:bg-[#1C8CA8] text-xs sm:text-sm font-medium transition-colors whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Iniciar sesión</span>
            </button>
          ) : (
            <>
              {isRunning && (
                <button
                  type="button"
                  onClick={app.pauseSession}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pausar</span>
                </button>
              )}
              {isPaused && (
                <button
                  type="button"
                  onClick={app.resumeSession}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] text-xs sm:text-sm font-medium transition-colors whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reanudar</span>
                </button>
              )}
              <button
                type="button"
                onClick={app.finishSession}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Finalizar</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => app.setActiveRoute('evaluation')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Brain className="h-3.5 w-3.5 text-[#0F5E73] dark:text-[#2DD4BF]" aria-hidden="true" />
            <span>Pruebas cognitivas</span>
          </button>
        </div>
      </section>

      {/* Secondary / Collapsible Technical Details (charts, gauge, KPIs, cognitive summary, history) */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setShowTechnicalDetails((prev) => !prev)}
          aria-expanded={showTechnicalDetails}
          className="w-full rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <div>
            <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 block">
              Detalles técnicos, indicadores y evolución
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Índice orientativo ({fatigueEstimate.score}/100), calidad de medición, rendimiento cognitivo y gráfico de sesión
            </span>
          </div>
          {showTechnicalDetails ? (
            <ChevronUp className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
          )}
        </button>

        {showTechnicalDetails && (
          <div className="space-y-6">
            {/* Gauge + Quality breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <section className="lg:col-span-5 rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Índice estimado de fatiga
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Cámara: {CAMERA_STATUS_LABELS[app.cameraStatus]}
                    </p>
                  </div>
                  <span className={`text-xs font-semibold ${qualityMeta.textColorClass}`}>
                    {actionableGuidance.evaluationQuality.confidenceLabel}
                  </span>
                </div>

                <div className="py-1">
                  <FatigueGauge estimate={fatigueEstimate} />
                </div>

                <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {fatigueEstimate.explanation}
                  </p>
                  <div className="grid grid-cols-3 gap-2 text-xs pt-1">
                    <div className="space-y-0.5">
                      <span className="text-slate-500 dark:text-slate-400 block">Visual</span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                        {fatigueEstimate.breakdown.visualScore !== null
                          ? `${fatigueEstimate.breakdown.visualScore} (${fatigueEstimate.breakdown.visualWeightApplied}%)`
                          : 'No activo'}
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        Autoevaluación
                      </span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                        {fatigueEstimate.breakdown.selfAssessmentScore !== null
                          ? `${fatigueEstimate.breakdown.selfAssessmentScore} (${fatigueEstimate.breakdown.selfAssessmentWeightApplied}%)`
                          : 'Pendiente'}
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-slate-500 dark:text-slate-400 block">Actividad</span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                        {fatigueEstimate.breakdown.activityScore} ({fatigueEstimate.breakdown.activityWeightApplied}%)
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Separated concepts: Face tracking / Signals / Confidence */}
              <section className="lg:col-span-7 rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Desglose de fiabilidad de la evaluación
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        1. Detección facial
                      </span>
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {actionableGuidance.evaluationQuality.faceTrackingLabel}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        2. Calidad global
                      </span>
                      <p className={`font-semibold ${qualityMeta.textColorClass}`}>
                        {actionableGuidance.evaluationQuality.label}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        3. Fuentes activas
                      </span>
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {actionableGuidance.evaluationQuality.activeSources.length > 0
                          ? actionableGuidance.evaluationQuality.activeSources.join(', ')
                          : 'Ninguna fiable'}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <p className="font-medium text-slate-800 dark:text-slate-100">
                      Señales compatibles con fatiga
                    </p>
                    <p className="leading-relaxed">
                      {actionableGuidance.evaluationQuality.signalsDetectedSummary}
                    </p>
                  </div>

                  {actionableGuidance.evaluationQuality.reasons.length > 0 && (
                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                      {actionableGuidance.evaluationQuality.reasons.map((r, idx) => (
                        <li key={idx}>{r}</li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* 4 compact KPI counters */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      Actividad
                    </span>
                    <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatDuration(app.activeSeconds)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                      Sin pausa
                    </span>
                    <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatDuration(app.secondsSinceLastBreak)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Coffee className="h-3.5 w-3.5" aria-hidden="true" />
                      Pausas hoy
                    </span>
                    <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {app.currentBreaks.filter((b) => b.completed).length}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Próx. aviso
                    </span>
                    <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {isIdle
                        ? `${app.settings.selfAssessmentIntervalMinutes} min`
                        : formatDuration(app.nextAssessmentInSeconds)}
                    </span>
                  </div>
                </div>
              </section>
            </div>

            {/* Complementary Cognitive Performance Dimension */}
            <section
              aria-label="Rendimiento cognitivo complementario"
              className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0F5E73]/10 text-[#0F5E73] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF] shrink-0">
                    <Brain className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                    Rendimiento cognitivo
                  </h3>
                  <span
                    className={`text-xs font-semibold ${
                      app.cognitiveDimension.status === 'relevant_change'
                        ? 'text-orange-700 dark:text-orange-400'
                        : app.cognitiveDimension.status === 'mild_variation'
                          ? 'text-amber-700 dark:text-amber-400'
                          : app.cognitiveDimension.status === 'habitual'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {app.cognitiveDimension.status === 'relevant_change'
                      ? 'Cambios relevantes'
                      : app.cognitiveDimension.status === 'mild_variation'
                        ? 'Variaciones leves'
                        : app.cognitiveDimension.status === 'habitual'
                          ? 'Rendimiento habitual'
                          : 'Evaluación insuficiente'}
                  </span>
                  {app.fatigueEstimate.experimentalCognitiveApplied && (
                    <span className="text-[11px] font-mono text-[#0F5E73] dark:text-[#2DD4BF]">
                      · Ajuste experimental activo
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 max-w-3xl">
                  {app.cognitiveDimension.headline}. {app.cognitiveDimension.explanation}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Pruebas recientes: {app.cognitiveDimension.evaluatedTestsCount}
                  {app.cognitiveDimension.latestKssScore !== null
                    ? ` · Somnolencia KSS: ${app.cognitiveDimension.latestKssScore}/9`
                    : ''}
                  {' · '}Recomendación: {app.cognitiveDimension.recommendationTitle}
                </p>
              </div>

              <button
                type="button"
                onClick={() => app.setActiveRoute('evaluation')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start lg:self-center"
              >
                <span>Ir al centro de evaluación</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </section>

            {/* Bottom Row: Fatigue Evolution Chart + Recent Recommendations */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-8 rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Evolución del nivel de fatiga
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {app.monitoringMode === 'demo'
                        ? 'Serie simulada en tiempo real (SIMULACIÓN)'
                        : 'Tendencia suavizada durante la sesión actual'}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {chartData.length} registros
                  </span>
                </div>

                {chartData.length > 0 ? (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                        <defs>
                          <linearGradient id="fatigueAreaFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#0F5E73" stopOpacity={0.28} />
                            <stop offset="95%" stopColor="#0F5E73" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                        <XAxis
                          dataKey="hora"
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
                        <Tooltip
                          contentStyle={{
                            backgroundColor: app.settings.theme === 'dark' ? '#0F172A' : '#FFFFFF',
                            borderColor: app.settings.theme === 'dark' ? '#1E293B' : '#E2E8F0',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                          formatter={(value: unknown) => [`${value} / 100`, 'Fatiga estimada']}
                        />
                        <Area
                          type="monotone"
                          dataKey="fatiga"
                          stroke="#0D9488"
                          strokeWidth={2.2}
                          fill="url(#fatigueAreaFill)"
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="h-64 flex flex-col items-center justify-center text-center px-6 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                      Aún no hay muestras en la sesión actual
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                      Inicia una sesión de monitoreo para registrar la evolución del índice estimado de fatiga cada pocos segundos.
                    </p>
                  </div>
                )}
              </section>

              {/* Recent recommendations list */}
              <section className="lg:col-span-4 rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 flex flex-col space-y-4">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Recomendaciones recientes
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Historial orientativo de esta jornada
                  </p>
                </div>

                {recentRecommendations.length > 0 ? (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800 flex-1">
                    {recentRecommendations.slice(0, 5).map((rec) => {
                      const meta = FATIGUE_CATEGORY_META[rec.category];
                      return (
                        <li key={rec.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className={`font-semibold ${meta.textColorClass}`}>
                              {meta.label} · {rec.fatigueScore}/100
                            </span>
                            <span className="font-mono text-slate-400 tabular-nums">
                              {formatTimeShort(rec.createdAt)}
                            </span>
                          </div>
                          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                            {rec.activity.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                            {rec.reason}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Aquí aparecerán tus sugerencias de pausa a medida que evolucione tu sesión.
                    </p>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
