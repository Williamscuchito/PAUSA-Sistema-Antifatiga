import {
  Activity,
  AlertTriangle,
  ClipboardCheck,
  Eye,
  FlaskConical,
  MoveVertical,
  Smile,
  Timer,
} from 'lucide-react';
import { SafetyAlertBanner } from '../components/common/SafetyAlertBanner';
import { FatigueGauge } from '../components/dashboard/FatigueGauge';
import { CameraFeedCard } from '../components/monitoring/CameraFeedCard';
import { PausaAppController } from '../hooks/usePausaApp';
import { DemoScenario } from '../types';
import {
  ACTION_STATE_META,
  DEMO_SCENARIO_LABELS,
  QUALITY_LEVEL_META,
} from '../utils/formatters';

interface MonitoringPageProps {
  app: PausaAppController;
}

const FATIGUE_SCENARIOS: DemoScenario[] = ['low', 'moderate', 'elevated', 'very_high'];
const DIAGNOSTIC_SCENARIOS: DemoScenario[] = [
  'insufficient_data',
  'unreliable_camera',
  'high_sleepiness_kss',
];

const LIGHTING_LABELS = {
  good: 'Adecuada',
  low: 'Baja / oscura',
  overexposed: 'Excesiva / contraluz',
  unknown: 'No evaluada',
} as const;

export function MonitoringPage({ app }: MonitoringPageProps) {
  const { facialIndicators, monitoringMode, actionableGuidance } = app;
  const isDemo = monitoringMode === 'demo';
  const quality = actionableGuidance.evaluationQuality;
  const qualityMeta = QUALITY_LEVEL_META[quality.level];
  const stateMeta = ACTION_STATE_META[actionableGuidance.state];

  const hasReliableVisual =
    (isDemo && facialIndicators.qualityLevel !== 'unreliable' && facialIndicators.faceDetected) ||
    (app.cameraStatus === 'active' &&
      facialIndicators.faceDetected &&
      facialIndicators.qualityLevel !== 'unreliable');

  const visualQualityLevel =
    facialIndicators.qualityLevel ??
    (hasReliableVisual ? 'valid' : 'unreliable');
  const visualQualityMeta = QUALITY_LEVEL_META[visualQualityLevel];

  return (
    <div className="space-y-6">
      <SafetyAlertBanner
        alert={actionableGuidance.safetyAlert}
        isSimulated={actionableGuidance.isSimulated}
        onStartBreak={() => app.startBreak(app.currentRecommendation ?? undefined, 720)}
        onOpenProfile={() => app.setActiveRoute('profile')}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Camera Feed + Separated Quality & Facial Indicators */}
        <div className="lg:col-span-8 space-y-6">
          <CameraFeedCard
            cameraStatus={app.cameraStatus}
            cameraError={app.cameraError}
            cameraStream={app.cameraStream}
            calibration={app.calibration}
            showLandmarkOverlay={app.settings.showLandmarkOverlay}
            landmarks={app.latestLandmarks}
            isDemoMode={isDemo}
            timedProgress={app.timedFacialProgress}
            onStartCamera={async () => {
              if (isDemo) {
                app.exitDemoMode();
              }
              const ok = await app.startCameraMonitoring();
              if (ok && app.sessionStatus === 'idle') {
                app.startSession('camera');
              }
            }}
            onStopCamera={app.stopCameraMonitoring}
            onRecalibrate={app.recalibrateCamera}
            onSwitchNoCamera={() => {
              app.stopCameraMonitoring();
              app.setMonitoringMode('no-camera');
              if (app.sessionStatus === 'idle') {
                app.startSession('no-camera');
              }
            }}
            onStartTimedEvaluation={async () => {
              if (isDemo) {
                app.exitDemoMode();
              }
              await app.startTimedFacialEvaluation();
            }}
            onCancelTimedEvaluation={app.cancelTimedFacialEvaluation}
          />

          {/* Separated 3-Concept Diagnostic Panel: Face Tracking / Fatigue Signals / Confidence */}
          <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Calidad de la medición visual
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Reconocer un rostro no significa que la estimación de fatiga sea fiable. PAUSA separa estos tres planos:
                </p>
              </div>
              <span className={`text-xs font-semibold ${visualQualityMeta.textColorClass}`}>
                {visualQualityMeta.label}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
                <span className="text-slate-500 dark:text-slate-400 block">
                  1. Detección facial
                </span>
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {quality.faceTrackingLabel}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Iluminación:{' '}
                  {LIGHTING_LABELS[facialIndicators.lightingQuality ?? 'unknown']}
                  {typeof facialIndicators.detectionRatio === 'number'
                    ? ` · Continuidad ${Math.round(facialIndicators.detectionRatio * 100)} %`
                    : ''}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
                <span className="text-slate-500 dark:text-slate-400 block">
                  2. Señales compatibles con fatiga
                </span>
                <p className="font-medium text-slate-900 dark:text-slate-100 leading-snug">
                  {quality.signalsDetectedSummary}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
                <span className="text-slate-500 dark:text-slate-400 block">
                  3. Nivel de confianza
                </span>
                <p className={`font-semibold ${qualityMeta.textColorClass}`}>
                  {quality.label} ({quality.confidenceLabel})
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Confianza visual: {Math.round(facialIndicators.confidence * 100)} %
                  {typeof facialIndicators.sampleCount === 'number'
                    ? ` · ${facialIndicators.sampleCount} muestras`
                    : ''}
                </p>
              </div>
            </div>

            {facialIndicators.qualityIssues && facialIndicators.qualityIssues.length > 0 && (
              <div className="rounded-lg bg-amber-50/75 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 p-3.5 flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-100">
                <AlertTriangle
                  className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="font-semibold">
                    Condiciones que limitan la medición visual ahora:
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {facialIndicators.qualityIssues.map((issue, idx) => (
                      <li key={idx}>{issue}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </section>

          {/* Live Facial Indicators Table/Grid */}
          <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Indicadores faciales observados
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isDemo
                    ? 'SIMULACIÓN: valores ficticios del escenario seleccionado (no se guardan)'
                    : hasReliableVisual
                      ? 'Métricas temporales suavizadas con control de continuidad y simetría ocular'
                      : 'Sin lectura visual fiable activa. La ausencia de señales no equivale a ausencia de fatiga.'}
                </p>
              </div>
              {isDemo && (
                <span className="text-xs font-mono font-semibold text-amber-800 dark:text-amber-300 uppercase">
                  SIMULACIÓN
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Cierre ocular (PERCLOS)</span>
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
                <p className="font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {hasReliableVisual ? `${facialIndicators.perclos.toFixed(1)} %` : '—'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {hasReliableVisual
                    ? facialIndicators.eyesClosedNow
                      ? `Ojos cerrados (${facialIndicators.currentClosureDurationMs} ms)`
                      : 'Ojos abiertos'
                    : 'Sin lectura visual fiable'}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Frecuencia de parpadeo</span>
                  <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
                <p className="font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {hasReliableVisual ? `${facialIndicators.blinkRatePerMin.toFixed(1)} / min` : '—'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {hasReliableVisual
                    ? `Duración media: ${facialIndicators.avgBlinkDurationMs} ms`
                    : 'Referencia orientativa: 12–20/min'}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Cierres prolongados</span>
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
                <p className="font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {hasReliableVisual ? facialIndicators.prolongedClosuresCount : '—'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Cierres bilaterales ≥ 500 ms (2 min)
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Posibles bostezos</span>
                  <Smile className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
                <p className="font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {hasReliableVisual ? facialIndicators.yawnCountRecent : '—'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {hasReliableVisual && facialIndicators.isYawningNow
                    ? 'Apertura sostenida detectada ahora'
                    : 'Aperturas sostenidas ≥ 1,5 s (5 min)'}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Orientación de cabeza</span>
                  <MoveVertical className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
                <p className="font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {hasReliableVisual ? `${facialIndicators.headDroopDegrees.toFixed(1)}°` : '—'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {hasReliableVisual
                    ? `Estabilidad postural: ${facialIndicators.headStabilityScore}/100`
                    : facialIndicators.extremeHeadAngle
                      ? 'Ángulo de cabeza demasiado pronunciado'
                      : 'Desviación respecto a referencia'}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Subíndice visual</span>
                  <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
                <p className="font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {hasReliableVisual ? `${facialIndicators.visualFatigueScore} / 100` : '—'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Orientativo · peso base {Math.round(app.settings.weights.visual * 100)} %
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Right: Current Actionable State + Fatigue Gauge + Expanded Simulation Mode */}
        <div className="lg:col-span-4 space-y-6">
          <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Estado y estimación actual
              </h2>
              <span className={`text-xs font-bold uppercase ${stateMeta.textColorClass}`}>
                {actionableGuidance.stateLabel}
              </span>
            </div>
            <FatigueGauge estimate={app.fatigueEstimate} size={196} />
            <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200 font-medium">
              {actionableGuidance.needRestAnswer}
            </p>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
              {app.fatigueEstimate.explanation}
            </p>
            <button
              type="button"
              onClick={app.openAssessmentModal}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              <span>Realizar autoevaluación ahora</span>
            </button>
          </section>

          {/* Simulation Mode Panel (Priority 2) */}
          <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                <FlaskConical className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Modo de simulación
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  Comprueba cómo responde PAUSA ante distintos niveles de fatiga, cámara no fiable o somnolencia alta sin provocar fatiga real. Los datos simulados nunca se guardan en el historial ni alteran tus estadísticas.
                </p>
              </div>
            </div>

            {!isDemo ? (
              <button
                type="button"
                onClick={() => app.enableDemoMode('moderate')}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-600 text-white hover:bg-amber-700 text-sm font-medium transition-colors"
              >
                <FlaskConical className="h-4 w-4" aria-hidden="true" />
                <span>Activar modo de simulación</span>
              </button>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Niveles de fatiga simulados
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {FATIGUE_SCENARIOS.map((sc) => {
                      const active = app.demoScenario === sc;
                      return (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => app.setDemoScenario(sc)}
                          aria-pressed={active}
                          className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors text-left ${
                            active
                              ? 'bg-[#0F5E73] text-white border-[#0F5E73] dark:bg-[#167A93] dark:border-[#2DD4BF]'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-900/70 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-800'
                          }`}
                        >
                          {DEMO_SCENARIO_LABELS[sc]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Calidad de datos y seguridad
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {DIAGNOSTIC_SCENARIOS.map((sc) => {
                      const active = app.demoScenario === sc;
                      return (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => app.setDemoScenario(sc)}
                          aria-pressed={active}
                          className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors text-left ${
                            active
                              ? 'bg-amber-600 text-white border-amber-600 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-400'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-900/70 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-800'
                          }`}
                        >
                          {DEMO_SCENARIO_LABELS[sc]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <button
                    type="button"
                    onClick={() => app.runSimulatedTimedFacialEvaluation(app.demoScenario, 2)}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] dark:bg-[#167A93] dark:hover:bg-[#1C8CA8] text-xs font-semibold transition-colors"
                  >
                    <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Simular evaluación facial de 2 min y ventana de resultado</span>
                  </button>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Simula la cuenta regresiva y abre automáticamente la ventana emergente de resultado del escenario activo (sin guardar en el historial).
                  </p>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Consejo: cambia el nivel de riesgo en{' '}
                  <button
                    type="button"
                    onClick={() => app.setActiveRoute('profile')}
                    className="font-medium text-[#0F5E73] dark:text-[#2DD4BF] hover:underline"
                  >
                    Mi perfil
                  </button>{' '}
                  (p. ej. Conducción) mientras pruebas estos escenarios para verificar la alerta de seguridad.
                </p>

                <button
                  type="button"
                  onClick={app.exitDemoMode}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Salir del modo de simulación
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
