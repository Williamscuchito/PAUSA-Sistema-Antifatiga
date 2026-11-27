import { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Car,
  CheckCircle2,
  Clock,
  Info,
  RotateCcw,
  ShieldAlert,
  User,
} from 'lucide-react';
import { PRUDENT_APTITUDE_DISCLAIMER, isHighRiskProfile } from '../algorithms/recommendationEngine';
import { PausaAppController } from '../hooks/usePausaApp';
import { ActivityType, RiskLevel } from '../types';
import { ACTIVITY_TYPE_LABELS, RISK_LEVEL_LABELS } from '../utils/formatters';

interface ProfilePageProps {
  app: PausaAppController;
}

const ACTIVITY_OPTIONS: Array<{
  id: ActivityType;
  label: string;
  suggestedRisk: RiskLevel;
  hint: string;
}> = [
  {
    id: 'study',
    label: ACTIVITY_TYPE_LABELS.study,
    suggestedRisk: 'low',
    hint: 'Lectura, clases, preparación de exámenes o estudio prolongado.',
  },
  {
    id: 'office',
    label: ACTIVITY_TYPE_LABELS.office,
    suggestedRisk: 'low',
    hint: 'Trabajo con ordenador, gestión administrativa o programación.',
  },
  {
    id: 'customer_service',
    label: ACTIVITY_TYPE_LABELS.customer_service,
    suggestedRisk: 'moderate',
    hint: 'Turnos continuos con alta exigencia atencional o trato al público.',
  },
  {
    id: 'driving',
    label: ACTIVITY_TYPE_LABELS.driving,
    suggestedRisk: 'high',
    hint: 'Transporte, reparto o conducción profesional/particular prolongada.',
  },
  {
    id: 'machinery',
    label: ACTIVITY_TYPE_LABELS.machinery,
    suggestedRisk: 'high',
    hint: 'Operación de maquinaria industrial, grúas, herramientas de precisión o riesgo.',
  },
  {
    id: 'other',
    label: ACTIVITY_TYPE_LABELS.other,
    suggestedRisk: 'moderate',
    hint: 'Otra actividad laboral o personal.',
  },
];

export function ProfilePage({ app }: ProfilePageProps) {
  const { settings } = app;
  const profile = settings.profile;
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const highRisk = isHighRiskProfile(profile);

  const handleActivityChange = (activityType: ActivityType) => {
    const option = ACTIVITY_OPTIONS.find((o) => o.id === activityType);
    const nextRisk =
      activityType === 'driving' || activityType === 'machinery'
        ? 'high'
        : option?.suggestedRisk ?? profile.riskLevel;

    app.updateProfile({
      activityType,
      riskLevel: nextRisk,
      isCurrentlyDriving: activityType === 'driving' ? profile.isCurrentlyDriving : false,
    });
  };

  const handleSaveMark = () => {
    app.updateProfile({ configuredAt: Date.now() });
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 3000);
  };

  return (
    <div className="max-w-4xl space-y-6">
      {/* Intro & Transparent Boundary */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0F5E73]/10 text-[#0F5E73] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]">
            <User className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Mi perfil y contexto de actividad
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Define tu actividad habitual y nivel de riesgo para que PAUSA adapte el lenguaje, la prioridad de las recomendaciones y el protocolo de seguridad.
            </p>
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
          <Info className="h-4 w-4 shrink-0 text-[#0F5E73] dark:text-[#2DD4BF] mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="font-semibold text-slate-800 dark:text-slate-100">
              Separación estricta de mediciones:
            </strong>{' '}
            tu perfil <strong>nunca altera</strong> los indicadores fisiológicos, la puntuación de fatiga ni tus resultados cognitivos. Solo personaliza las recomendaciones y activa alertas preventivas reforzadas cuando realizas actividades de riesgo. Toda la información se guarda únicamente en tu navegador.
          </p>
        </div>
      </section>

      {/* Activity & Occupation Form */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Actividad habitual y ocupación
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Todos los campos son editables en cualquier momento.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label
              htmlFor="profile-alias"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Nombre o alias
            </label>
            <input
              id="profile-alias"
              type="text"
              maxLength={40}
              value={settings.alias}
              onChange={(e) => app.updateSettings({ alias: e.target.value })}
              placeholder="Ej. Carlos"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F5E73]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-occupation"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Ocupación o profesión
            </label>
            <input
              id="profile-occupation"
              type="text"
              maxLength={60}
              value={profile.occupation}
              onChange={(e) => app.updateProfile({ occupation: e.target.value })}
              placeholder="Ej. Conductor de reparto, estudiante, desarrollador…"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F5E73]"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="profile-habitual-activity"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Actividad habitual principal
            </label>
            <input
              id="profile-habitual-activity"
              type="text"
              maxLength={80}
              value={profile.habitualActivity}
              onChange={(e) => app.updateProfile({ habitualActivity: e.target.value })}
              placeholder="Ej. Turno nocturno en almacén, estudio de oposiciones, rutas interurbanas…"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F5E73]"
            />
          </div>
        </div>

        {/* Activity Type */}
        <div className="space-y-2.5 pt-2">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Tipo de actividad
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {ACTIVITY_OPTIONS.map((opt) => {
              const active = profile.activityType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleActivityChange(opt.id)}
                  aria-pressed={active}
                  className={`rounded-lg border p-3.5 text-left transition-colors space-y-1 ${
                    active
                      ? 'bg-[#0F5E73]/10 border-[#0F5E73] text-slate-900 dark:bg-[#2DD4BF]/12 dark:border-[#2DD4BF] dark:text-slate-100'
                      : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-slate-900/50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-semibold">{opt.label}</span>
                    {(opt.id === 'driving' || opt.id === 'machinery') && (
                      <ShieldAlert
                        className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {opt.hint}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Risk Level */}
        <div className="space-y-2.5 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Nivel de riesgo asociado a la actividad
            </span>
            {(profile.activityType === 'driving' || profile.activityType === 'machinery') && (
              <span className="text-[11px] font-medium text-red-700 dark:text-red-400">
                Conducción y maquinaria activan protocolo de alto riesgo
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(['low', 'moderate', 'high'] as RiskLevel[]).map((lvl) => {
              const active = profile.riskLevel === lvl;
              const desc =
                lvl === 'low'
                  ? 'Sin riesgo físico directo si aparece cansancio.'
                  : lvl === 'moderate'
                    ? 'Errores por fatiga afectan calidad o atención.'
                    : 'Protocolo de seguridad prioritario (conducción, maquinaria, guardias críticas).';
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => app.updateProfile({ riskLevel: lvl })}
                  aria-pressed={active}
                  className={`rounded-lg border p-3.5 text-left transition-colors space-y-1 ${
                    active
                      ? lvl === 'high'
                        ? 'bg-red-50 border-red-400 text-red-950 dark:bg-red-950/40 dark:border-red-600 dark:text-red-100'
                        : 'bg-[#0F5E73]/10 border-[#0F5E73] text-slate-900 dark:bg-[#2DD4BF]/12 dark:border-[#2DD4BF] dark:text-slate-100'
                      : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-slate-900/50 dark:border-slate-800 dark:text-slate-300'
                  }`}
                >
                  <span className="text-xs sm:text-sm font-semibold block">
                    {RISK_LEVEL_LABELS[lvl]}
                  </span>
                  <span className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 block">
                    {desc}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Driving-specific safety checkbox */}
        {profile.activityType === 'driving' && (
          <div className="rounded-lg bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-800/70 p-4 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <Car className="h-4.5 w-4.5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-xs sm:text-sm font-semibold text-red-950 dark:text-red-100">
                  Protocolo específico para conducción
                </p>
                <p className="text-xs text-red-900/90 dark:text-red-200/90 leading-relaxed">
                  Nunca interactúes con PAUSA ni realices pruebas cognitivas mientras el vehículo está en movimiento. Utiliza la aplicación únicamente antes de iniciar el trayecto o durante paradas seguras.
                </p>
              </div>
            </div>
            <label className="flex items-center gap-2.5 text-xs sm:text-sm font-medium text-red-950 dark:text-red-100 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={profile.isCurrentlyDriving}
                onChange={(e) => app.updateProfile({ isCurrentlyDriving: e.target.checked })}
                className="h-4 w-4 rounded border-red-400 accent-red-600"
              />
              <span>Indicar que estoy en jornada de ruta / conducción ahora (refuerza avisos de no interacción al volante)</span>
            </label>
          </div>
        )}

        {/* Schedule & Shift duration */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2">
          <div className="space-y-1.5">
            <label
              htmlFor="profile-schedule"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Horario habitual
            </label>
            <input
              id="profile-schedule"
              type="text"
              maxLength={60}
              value={profile.typicalSchedule}
              onChange={(e) => app.updateProfile({ typicalSchedule: e.target.value })}
              placeholder="Ej. Lunes a viernes, 08:00 – 16:00 o turno nocturno"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F5E73]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-shift-hours"
              className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <span>Duración habitual de jornada</span>
              <span className="font-mono tabular-nums text-[#0F5E73] dark:text-[#2DD4BF]">
                {profile.typicalShiftHours} h
              </span>
            </label>
            <input
              id="profile-shift-hours"
              type="range"
              min={2}
              max={14}
              step={1}
              value={profile.typicalShiftHours}
              onChange={(e) =>
                app.updateProfile({ typicalShiftHours: Number(e.target.value) })
              }
              className="w-full accent-[#0F5E73]"
            />
          </div>
        </div>
      </section>

      {/* Quick Break & Notification Preferences (synced with Settings) */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Clock className="h-4.5 w-4.5 text-[#0F5E73] dark:text-[#2DD4BF]" aria-hidden="true" />
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Preferencias de descansos y notificaciones
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sincronizado automáticamente con Configuración.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label
              htmlFor="profile-break-freq"
              className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <span>Frecuencia recomendada de pausa</span>
              <span className="font-mono tabular-nums text-[#0F5E73] dark:text-[#2DD4BF]">
                Cada {settings.breakFrequencyMinutes} min
              </span>
            </label>
            <input
              id="profile-break-freq"
              type="range"
              min={20}
              max={90}
              step={5}
              value={settings.breakFrequencyMinutes}
              onChange={(e) =>
                app.updateSettings({ breakFrequencyMinutes: Number(e.target.value) })
              }
              className="w-full accent-[#0F5E73]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-sa-freq"
              className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <span>Recordatorio de autoevaluación</span>
              <span className="font-mono tabular-nums text-[#0F5E73] dark:text-[#2DD4BF]">
                Cada {settings.selfAssessmentIntervalMinutes} min
              </span>
            </label>
            <input
              id="profile-sa-freq"
              type="range"
              min={10}
              max={60}
              step={5}
              value={settings.selfAssessmentIntervalMinutes}
              onChange={(e) =>
                app.updateSettings({ selfAssessmentIntervalMinutes: Number(e.target.value) })
              }
              className="w-full accent-[#0F5E73]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-1">
          <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.internalNotificationsEnabled}
              onChange={(e) =>
                app.updateSettings({ internalNotificationsEnabled: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-300 accent-[#0F5E73]"
            />
            <Bell className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>Avisos internos en pantalla</span>
          </label>

          <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.soundEnabled}
              onChange={(e) => app.updateSettings({ soundEnabled: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 accent-[#0F5E73]"
            />
            <span>Sonido suave en alertas</span>
          </label>
        </div>
      </section>

      {/* High-risk safety protocol explanation */}
      {highRisk && (
        <section className="rounded-xl bg-amber-50/75 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 p-5 flex items-start gap-3.5">
          <AlertTriangle
            className="h-5 w-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1 text-xs sm:text-sm text-amber-950 dark:text-amber-100">
            <p className="font-semibold">
              Protocolo especial para actividades de alto riesgo activo
            </p>
            <p className="leading-relaxed opacity-90">{PRUDENT_APTITUDE_DISCLAIMER}</p>
          </div>
        </section>
      )}

      {/* Actions: Confirm Save + Reset Profile */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleSaveMark}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] dark:bg-[#167A93] dark:hover:bg-[#1B8FA9] text-sm font-semibold transition-colors"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Guardar perfil local</span>
          </button>
          {savedFeedback && (
            <span
              role="status"
              className="text-xs sm:text-sm font-medium text-emerald-700 dark:text-emerald-400"
            >
              Perfil guardado en este dispositivo.
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setConfirmResetOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Borrar datos de mi perfil</span>
        </button>
      </div>

      {/* In-app Reset Profile Confirmation Modal */}
      {confirmResetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-profile-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3
              id="reset-profile-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              ¿Borrar los datos de tu perfil?
            </h3>
            <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Se restablecerán tu ocupación, actividad habitual, horario y nivel de riesgo a los valores predeterminados. Tus sesiones e historial cognitivo no se borrarán.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  app.resetProfile();
                  setConfirmResetOpen(false);
                }}
                className="px-3.5 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 text-xs font-medium"
              >
                Sí, borrar perfil
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
