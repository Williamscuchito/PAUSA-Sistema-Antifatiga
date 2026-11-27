import { useState } from 'react';
import { ArrowRight, Bell, RotateCcw, Trash2, User } from 'lucide-react';
import { PausaAppController } from '../hooks/usePausaApp';
import { AlertSensitivity, MonitoringMode } from '../types';
import { ACTIVITY_TYPE_LABELS, RISK_LEVEL_LABELS } from '../utils/formatters';

interface SettingsPageProps {
  app: PausaAppController;
}

export function SettingsPage({ app }: SettingsPageProps) {
  const { settings } = app;
  const [confirmWipeOpen, setConfirmWipeOpen] = useState(false);

  const totalWeightPct = Math.round(
    (settings.weights.visual +
      settings.weights.selfAssessment +
      settings.weights.activityTime) *
      100
  );

  return (
    <div className="max-w-4xl space-y-6">
      {/* Quick link to Mi perfil */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0F5E73]/10 text-[#0F5E73] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]">
            <User className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
              Perfil de actividad y nivel de riesgo
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Actual: {ACTIVITY_TYPE_LABELS[settings.profile.activityType]} ·{' '}
              {RISK_LEVEL_LABELS[settings.profile.riskLevel]}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => app.setActiveRoute('profile')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <span>Editar en Mi perfil</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </section>

      {/* Profile & General Preferences */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Apariencia y alias
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Todas las preferencias se guardan únicamente en el almacenamiento local de tu navegador.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label
              htmlFor="settings-alias"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Nombre o alias
            </label>
            <input
              id="settings-alias"
              type="text"
              maxLength={40}
              value={settings.alias}
              onChange={(e) => app.updateSettings({ alias: e.target.value })}
              placeholder="Ej. Andrea"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F5E73]"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Tema visual
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(['light', 'dark'] as const).map((themeOpt) => {
                const active = settings.theme === themeOpt;
                return (
                  <button
                    key={themeOpt}
                    type="button"
                    onClick={() => app.updateSettings({ theme: themeOpt })}
                    aria-pressed={active}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#0F5E73] text-white border-[#0F5E73] dark:bg-[#167A93] dark:border-[#2DD4BF]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {themeOpt === 'light' ? 'Tema claro' : 'Tema oscuro'}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Intervals & Alert Sensitivity */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Ritmo de autoevaluaciones y descansos
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ajusta los recordatorios según tu jornada de estudio o trabajo.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label
              htmlFor="settings-sa-interval"
              className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <span>Intervalo de autoevaluación</span>
              <span className="font-mono tabular-nums text-[#0F5E73] dark:text-[#2DD4BF]">
                Cada {settings.selfAssessmentIntervalMinutes} min
              </span>
            </label>
            <input
              id="settings-sa-interval"
              type="range"
              min={10}
              max={60}
              step={5}
              value={settings.selfAssessmentIntervalMinutes}
              onChange={(e) =>
                app.updateSettings({
                  selfAssessmentIntervalMinutes: Number(e.target.value),
                })
              }
              className="w-full accent-[#0F5E73]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="settings-break-freq"
              className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <span>Frecuencia orientativa de descansos</span>
              <span className="font-mono tabular-nums text-[#0F5E73] dark:text-[#2DD4BF]">
                Cada {settings.breakFrequencyMinutes} min
              </span>
            </label>
            <input
              id="settings-break-freq"
              type="range"
              min={20}
              max={90}
              step={5}
              value={settings.breakFrequencyMinutes}
              onChange={(e) =>
                app.updateSettings({
                  breakFrequencyMinutes: Number(e.target.value),
                })
              }
              className="w-full accent-[#0F5E73]"
            />
          </div>
        </div>

        <div className="space-y-2 pt-2">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Sensibilidad de alertas de fatiga
          </span>
          <div className="grid grid-cols-3 gap-2 max-w-md">
            {(
              [
                { id: 'low', label: 'Baja' },
                { id: 'medium', label: 'Media' },
                { id: 'high', label: 'Alta' },
              ] as Array<{ id: AlertSensitivity; label: string }>
            ).map((opt) => {
              const active = settings.alertSensitivity === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => app.updateSettings({ alertSensitivity: opt.id })}
                  aria-pressed={active}
                  className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#0F5E73] text-white border-[#0F5E73] dark:bg-[#167A93] dark:border-[#2DD4BF]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Notifications & Sound */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Notificaciones y sonidos
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Nunca solicitamos permisos del navegador sin tu acción explícita.
          </p>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100 block">
                Notificaciones internas y alertas visuales
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Avisos discretos en pantalla para descansos y autoevaluaciones
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.internalNotificationsEnabled}
              onChange={(e) =>
                app.updateSettings({ internalNotificationsEnabled: e.target.checked })
              }
              className="h-4 w-4 accent-[#0F5E73]"
            />
          </label>

          <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100 block">
                Sonido suave de aviso
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Tono breve generado localmente al recomendar pausa o finalizar descanso
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.soundEnabled}
              onChange={(e) => app.updateSettings({ soundEnabled: e.target.checked })}
              className="h-4 w-4 accent-[#0F5E73]"
            />
          </label>

          <div className="py-3 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100 block">
                Notificaciones del navegador
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Estado actual:{' '}
                {app.browserPermission === 'granted'
                  ? 'Autorizadas'
                  : app.browserPermission === 'denied'
                    ? 'Bloqueadas en el navegador'
                    : app.browserPermission === 'unsupported'
                      ? 'No disponibles en este navegador'
                      : 'Sin solicitar'}
              </span>
            </div>

            {app.browserPermission === 'granted' ? (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.browserNotificationsEnabled}
                  onChange={(e) =>
                    app.updateSettings({ browserNotificationsEnabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0F5E73]"
                />
                <span>Activas</span>
              </label>
            ) : (
              <button
                type="button"
                disabled={app.browserPermission === 'unsupported'}
                onClick={app.requestBrowserNotifications}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Autorizar notificaciones</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Monitoring & Engine Weights */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Preferencias de monitoreo y pesos del motor
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Los porcentajes son parámetros orientativos configurables (no coeficientes científicos validados). Si la cámara no está activa, se redistribuyen automáticamente.
            </p>
          </div>
          <button
            type="button"
            onClick={app.resetWeights}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Restaurar 40/40/20</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="settings-pref-mode"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Modo preferido al iniciar
            </label>
            <select
              id="settings-pref-mode"
              value={settings.preferredMode}
              onChange={(e) =>
                app.updateSettings({ preferredMode: e.target.value as MonitoringMode })
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="no-camera">Sin cámara</option>
              <option value="camera">Con cámara local (autorización manual)</option>
              <option value="demo">Modo demostración</option>
            </select>
          </div>

          <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 cursor-pointer">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Mostrar puntos de referencia facial sobre el vídeo
            </span>
            <input
              type="checkbox"
              checked={settings.showLandmarkOverlay}
              onChange={(e) =>
                app.updateSettings({ showLandmarkOverlay: e.target.checked })
              }
              className="h-4 w-4 accent-[#0F5E73]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div className="space-y-1">
            <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>Indicadores visuales</span>
              <span className="font-mono tabular-nums">
                {Math.round(settings.weights.visual * 100)} %
              </span>
            </label>
            <input
              type="range"
              min={10}
              max={60}
              step={5}
              value={Math.round(settings.weights.visual * 100)}
              onChange={(e) =>
                app.updateSettings({
                  weights: {
                    ...settings.weights,
                    visual: Number(e.target.value) / 100,
                  },
                })
              }
              className="w-full accent-[#0F5E73]"
            />
          </div>

          <div className="space-y-1">
            <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>Autoevaluación</span>
              <span className="font-mono tabular-nums">
                {Math.round(settings.weights.selfAssessment * 100)} %
              </span>
            </label>
            <input
              type="range"
              min={10}
              max={60}
              step={5}
              value={Math.round(settings.weights.selfAssessment * 100)}
              onChange={(e) =>
                app.updateSettings({
                  weights: {
                    ...settings.weights,
                    selfAssessment: Number(e.target.value) / 100,
                  },
                })
              }
              className="w-full accent-[#0F5E73]"
            />
          </div>

          <div className="space-y-1">
            <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>Tiempo de actividad</span>
              <span className="font-mono tabular-nums">
                {Math.round(settings.weights.activityTime * 100)} %
              </span>
            </label>
            <input
              type="range"
              min={5}
              max={40}
              step={5}
              value={Math.round(settings.weights.activityTime * 100)}
              onChange={(e) =>
                app.updateSettings({
                  weights: {
                    ...settings.weights,
                    activityTime: Number(e.target.value) / 100,
                  },
                })
              }
              className="w-full accent-[#0F5E73]"
            />
          </div>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          Suma actual configurada: {totalWeightPct} % (el motor normaliza automáticamente los pesos activos al 100 %).
        </p>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div className="space-y-1">
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100 block">
                Integración experimental del rendimiento cognitivo en el índice general
              </span>
              <span className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 block">
                Opción experimental y voluntaria. Por defecto el Centro de evaluación funciona como dimensión complementaria separada; si la activas, cambios relevantes frente a tu referencia personal o somnolencia KSS elevada aplican un ajuste orientativo al índice 0–100 (no es una fórmula científica validada).
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.experimentalCognitiveIntegration}
              onChange={(e) =>
                app.updateSettings({
                  experimentalCognitiveIntegration: e.target.checked,
                })
              }
              className="h-4 w-4 mt-1 shrink-0 accent-[#0F5E73]"
            />
          </label>
        </div>
      </section>

      {/* Danger Zone: Clear Local Data */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-red-200 dark:border-red-900/60 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
            Eliminar todos los datos locales
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-xl">
            Borra permanentemente todas las sesiones guardadas, estadísticas y preferencias almacenadas en este navegador.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setConfirmWipeOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 text-xs font-medium transition-colors whitespace-nowrap"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Borrar todos los datos</span>
        </button>
      </section>

      {/* In-app Confirmation Modal (never window.confirm) */}
      {confirmWipeOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wipe-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
        >
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xl">
            <h3
              id="wipe-dialog-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              ¿Borrar todos los registros locales?
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Esta acción eliminará todas tus sesiones guardadas ({app.savedSessions.length}), tus evaluaciones cognitivas ({app.cognitiveResults.length}) y restablecerá tu configuración inicial. No se puede deshacer.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmWipeOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  app.clearAllData();
                  setConfirmWipeOpen(false);
                }}
                className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 text-xs font-medium"
              >
                Sí, eliminar todo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
