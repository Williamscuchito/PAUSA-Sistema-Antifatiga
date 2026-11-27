import { AlertOctagon, AlertTriangle, Car, ShieldAlert } from 'lucide-react';
import { SafetyProtocolAlert } from '../../types';

interface SafetyAlertBannerProps {
  alert: SafetyProtocolAlert | null;
  isSimulated?: boolean;
  onStartBreak?: () => void;
  onOpenProfile?: () => void;
}

export function SafetyAlertBanner({
  alert,
  isSimulated = false,
  onStartBreak,
  onOpenProfile,
}: SafetyAlertBannerProps) {
  if (!alert || !alert.active) return null;

  const isCritical = alert.severity === 'critical';

  return (
    <section
      role="alert"
      aria-live={isCritical ? 'assertive' : 'polite'}
      className={`rounded-xl border-2 p-5 sm:p-6 space-y-3.5 ${
        isCritical
          ? 'bg-red-50 dark:bg-red-950/45 border-red-400 dark:border-red-700 text-red-950 dark:text-red-50'
          : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-50'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
              isCritical
                ? 'bg-red-600 text-white dark:bg-red-500'
                : 'bg-amber-500 text-white dark:bg-amber-400 dark:text-slate-950'
            }`}
          >
            {isCritical ? (
              <AlertOctagon className="h-5 w-5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold tracking-tight">
                {alert.title}
              </h2>
              {isSimulated && (
                <span className="text-xs font-mono font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-200">
                  · SIMULACIÓN
                </span>
              )}
            </div>
            <p className="text-sm sm:text-base font-medium leading-relaxed">
              {alert.message}
            </p>
          </div>
        </div>
      </div>

      {alert.drivingGuidance && (
        <div
          className={`rounded-lg border p-3.5 flex items-start gap-2.5 text-xs sm:text-sm leading-relaxed ${
            isCritical
              ? 'bg-white/80 dark:bg-red-950/70 border-red-200 dark:border-red-800/80 text-red-950 dark:text-red-100'
              : 'bg-white/80 dark:bg-amber-950/70 border-amber-200 dark:border-amber-800/80 text-amber-950 dark:text-amber-100'
          }`}
        >
          <Car className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="font-medium">{alert.drivingGuidance}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-start gap-2 text-xs leading-relaxed opacity-90 max-w-3xl">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <p>{alert.disclaimer}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onStartBreak && (
            <button
              type="button"
              onClick={onStartBreak}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                isCritical
                  ? 'bg-red-600 text-white hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-400'
                  : 'bg-amber-600 text-white hover:bg-amber-700 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400'
              }`}
            >
              Iniciar pausa ahora
            </button>
          )}
          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="px-3 py-2 rounded-lg border border-current/25 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
            >
              Revisar mi perfil
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
