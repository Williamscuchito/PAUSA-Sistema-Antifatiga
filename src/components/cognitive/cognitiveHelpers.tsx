import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { InputDeviceType, RestedSelfReport } from '../../types/cognitive';
import { toLocalDateISO } from '../../utils/formatters';

export function detectDeviceType(): InputDeviceType {
  if (typeof window === 'undefined') return 'desktop';
  const narrow = window.innerWidth < 768;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return narrow || coarse ? 'mobile' : 'desktop';
}

/**
 * Produces a stable session bucket ID so multiple evaluations during distinct independent sessions
 * count toward the >= 3 sessions personal baseline requirement, while repeated runs inside the
 * same monitoring session or the same sitting (< 1 hour apart) collapse into a single session.
 */
export function buildSessionBucketId(activeSessionStartedAt: number | null): string {
  if (activeSessionStartedAt !== null) {
    return `ses-${activeSessionStartedAt}`;
  }
  const now = new Date();
  const hourBucket = String(now.getHours()).padStart(2, '0');
  return `standalone-${toLocalDateISO(now)}-h${hourBucket}`;
}

/**
 * Detects tab switches / backgrounding during a timed cognitive test
 * so corrupted timing windows are never stored as valid performance data.
 */
export function useTabVisibilityGuard(active: boolean, onInterrupted: () => void): void {
  useEffect(() => {
    if (!active) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        onInterrupted();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [active, onInterrupted]);
}

interface RestedSelectorProps {
  value: RestedSelfReport;
  onChange: (value: RestedSelfReport) => void;
}

export function RestedSelector({ value, onChange }: RestedSelectorProps) {
  const options: Array<{ id: RestedSelfReport; label: string; hint: string }> = [
    {
      id: 'rested',
      label: 'Relativamente descansado',
      hint: 'Ideal para construir tu referencia personal',
    },
    {
      id: 'normal',
      label: 'Estado habitual',
      hint: 'Jornada ordinaria sin cansancio marcado',
    },
    {
      id: 'tired',
      label: 'Algo cansado o somnoliento',
      hint: 'Se registra sin sesgar tu línea base descansada',
    },
  ];

  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-semibold text-slate-700 dark:text-slate-200">
        ¿Cómo te percibes antes de comenzar esta prueba?
      </legend>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {options.map((opt) => {
          const selected = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              aria-pressed={selected}
              className={`rounded-lg border p-3 text-left transition-colors ${
                selected
                  ? 'bg-[#0F5E73]/10 border-[#0F5E73] text-slate-900 dark:bg-[#2DD4BF]/15 dark:border-[#2DD4BF] dark:text-slate-100'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-slate-900/60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <span className="block text-xs font-semibold">{opt.label}</span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {opt.hint}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

interface CountdownStageProps {
  title: string;
  subtitle: string;
  seconds?: number;
  onComplete: () => void;
  onCancel: () => void;
}

export function CountdownStage({
  title,
  subtitle,
  seconds = 3,
  onComplete,
  onCancel,
}: CountdownStageProps) {
  const [remaining, setRemaining] = useState(seconds);

  useEffect(() => {
    if (remaining <= 0) {
      onComplete();
      return;
    }
    const timer = window.setTimeout(() => {
      setRemaining((r) => r - 1);
    }, 850);
    return () => window.clearTimeout(timer);
  }, [remaining, onComplete]);

  return (
    <div className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-10 text-center space-y-5">
      <p className="text-xs font-medium text-[#0F5E73] dark:text-[#2DD4BF]">{title}</p>
      <div className="font-mono text-6xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
        {Math.max(1, remaining)}
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">{subtitle}</p>
      <button
        type="button"
        onClick={onCancel}
        className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 underline underline-offset-2"
      >
        Cancelar
      </button>
    </div>
  );
}

interface InterruptedNoticeProps {
  testName: string;
  onRetry: () => void;
  onExit: () => void;
}

export function InterruptedNotice({ testName, onRetry, onExit }: InterruptedNoticeProps) {
  return (
    <div className="rounded-xl bg-white dark:bg-[#111C2E] border border-amber-200 dark:border-amber-800/70 p-8 max-w-xl mx-auto text-center space-y-4">
      <AlertTriangle className="h-9 w-9 mx-auto text-amber-600 dark:text-amber-400" aria-hidden="true" />
      <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
        Prueba interrumpida — resultado no guardado
      </h2>
      <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        Se detectó un cambio de pestaña o pérdida de visibilidad durante {testName}. Para proteger la fiabilidad de tus tiempos de reacción y tu referencia personal, esta ejecución no se ha registrado como válida.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] text-sm font-medium transition-colors"
        >
          Repetir prueba
        </button>
        <button
          type="button"
          onClick={onExit}
          className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          Volver al centro de evaluación
        </button>
      </div>
    </div>
  );
}
