import {
  ClipboardCheck,
  Clock,
  Coffee,
  Pause,
  Play,
  Square,
} from 'lucide-react';
import { PausaAppController } from '../hooks/usePausaApp';
import {
  FATIGUE_CATEGORY_META,
  MONITORING_MODE_LABELS,
  formatDateSpanish,
  formatDuration,
  formatMinutesLabel,
  formatTimeShort,
} from '../utils/formatters';

interface SessionsPageProps {
  app: PausaAppController;
}

export function SessionsPage({ app }: SessionsPageProps) {
  const isIdle = app.sessionStatus === 'idle';
  const isRunning = app.sessionStatus === 'running';
  const isPaused = app.sessionStatus === 'paused';
  const isOnBreak = app.sessionStatus === 'on_break';

  return (
    <div className="space-y-6">
      {/* Active Session Controller */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Sesión actual
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isIdle
                ? 'Inicia una nueva sesión para registrar duración, descansos, autoevaluaciones y evolución de fatiga.'
                : `Iniciada a las ${app.sessionStartedAt ? formatTimeShort(app.sessionStartedAt) : '—'} · ${MONITORING_MODE_LABELS[app.monitoringMode]}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isIdle ? (
              <>
                <button
                  type="button"
                  onClick={() => app.startSession('no-camera')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] dark:bg-[#167A93] dark:hover:bg-[#1C8CA8] text-sm font-medium transition-colors whitespace-nowrap"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Iniciar sesión (sin cámara)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    app.setMonitoringMode('camera');
                    app.setActiveRoute('monitoring');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <span>Iniciar con cámara</span>
                </button>
              </>
            ) : (
              <>
                {isRunning && (
                  <button
                    type="button"
                    onClick={app.pauseSession}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    <span>Pausar sesión</span>
                  </button>
                )}
                {isPaused && (
                  <button
                    type="button"
                    onClick={app.resumeSession}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] text-sm font-medium transition-colors whitespace-nowrap"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>Reanudar sesión</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={app.openAssessmentModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Registrar evaluación</span>
                </button>
                <button
                  type="button"
                  onClick={() => app.startBreak()}
                  disabled={isOnBreak}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Coffee className="h-4 w-4" aria-hidden="true" />
                  <span>Registrar descanso</span>
                </button>
                <button
                  type="button"
                  onClick={app.finishSession}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white text-sm font-medium transition-colors whitespace-nowrap"
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Finalizar y guardar</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Live Session Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Duración activa</span>
            <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              {formatDuration(app.activeSeconds)}
            </p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Tiempo en pausa</span>
            <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              {formatDuration(app.pausedSeconds)}
            </p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Descansos en sesión</span>
            <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              {app.currentBreaks.length}
            </p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Autoevaluaciones</span>
            <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              {app.currentAssessments.length}
            </p>
          </div>
        </div>

        {/* Current Session Logs (Breaks + Assessments) */}
        {!isIdle && (app.currentBreaks.length > 0 || app.currentAssessments.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Descansos de esta sesión
              </h3>
              {app.currentBreaks.length > 0 ? (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {app.currentBreaks.map((b) => (
                    <li key={b.id} className="py-2 flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {b.activityTitle}
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums shrink-0">
                        {formatDuration(b.actualDurationSeconds)} · {formatTimeShort(b.startedAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">Sin descansos aún.</p>
              )}
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Autoevaluaciones de esta sesión
              </h3>
              {app.currentAssessments.length > 0 ? (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {app.currentAssessments.map((a) => (
                    <li key={a.id} className="py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-700 dark:text-slate-200">
                        Índice percibido:{' '}
                        <strong className="font-mono tabular-nums">{a.computedScore}/100</strong>
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {formatTimeShort(a.timestamp)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sin autoevaluaciones registradas aún.
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Saved Real Sessions List */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Sesiones guardadas recientemente
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Solo se muestran sesiones reales almacenadas localmente en este navegador
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {app.savedSessions.length} sesiones
          </span>
        </div>

        {app.savedSessions.length > 0 ? (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {app.savedSessions.slice(0, 10).map((s) => {
              const cat = FATIGUE_CATEGORY_META[s.finalCategory];
              return (
                <li
                  key={s.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatDateSpanish(s.dateISO)}
                      </span>
                      <span className="text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        {formatTimeShort(s.startedAt)} –{' '}
                        {s.endedAt ? formatTimeShort(s.endedAt) : 'En curso'}
                      </span>
                      <span className="text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {MONITORING_MODE_LABELS[s.mode]}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Duración: {formatMinutesLabel(s.activeSeconds)} · Descansos: {s.breaks.length} · Autoevaluaciones: {s.selfAssessments.length}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 text-right shrink-0">
                    <div>
                      <p className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {s.avgFatigue} / 100
                      </p>
                      <p className={`text-xs font-medium ${cat.textColorClass}`}>{cat.label}</p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="px-6 py-12 text-center space-y-2">
            <Clock className="h-7 w-7 mx-auto text-slate-300 dark:text-slate-600" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Todavía no tienes sesiones guardadas
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Cuando finalices una sesión real (con o sin cámara), se almacenará aquí junto con sus métricas y descansos.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
