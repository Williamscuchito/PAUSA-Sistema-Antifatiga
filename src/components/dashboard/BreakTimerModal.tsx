import { CheckCircle2, Coffee, Pause, Play, X } from 'lucide-react';
import { ActiveBreakState } from '../../hooks/usePausaApp';
import { formatDuration } from '../../utils/formatters';

interface BreakTimerModalProps {
  activeBreak: ActiveBreakState | null;
  onTogglePause: () => void;
  onComplete: () => void;
  onCancel: () => void;
}

export function BreakTimerModal({
  activeBreak,
  onTogglePause,
  onComplete,
  onCancel,
}: BreakTimerModalProps) {
  if (!activeBreak) return null;

  const progress =
    activeBreak.totalSeconds > 0
      ? ((activeBreak.totalSeconds - activeBreak.remainingSeconds) / activeBreak.totalSeconds) * 100
      : 0;
  const size = 196;
  const strokeWidth = 12;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (progress / 100) * circumference;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="break-timer-title"
    >
      <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 shadow-xl p-6 space-y-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
              <Coffee className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="break-timer-title"
                className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                Descanso en curso
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeBreak.isPaused ? 'Temporizador en pausa' : 'Tómate este momento lejos de la pantalla'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancelar descanso"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Countdown Ring */}
        <div className="flex justify-center">
          <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth={strokeWidth}
                className="text-slate-200 dark:text-slate-800"
              />
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="#0D9488"
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={offset}
                className="transition-[stroke-dashoffset] duration-500 ease-linear"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-4xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatDuration(activeBreak.remainingSeconds)}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                restantes
              </span>
            </div>
          </div>
        </div>

        {/* Recommended Activity */}
        <div className="rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {activeBreak.recommendation.activity.title}
          </h3>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {activeBreak.recommendation.activity.description}
          </p>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-between gap-2.5 pt-1">
          <button
            type="button"
            onClick={onTogglePause}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {activeBreak.isPaused ? (
              <>
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Reanudar</span>
              </>
            ) : (
              <>
                <Pause className="h-4 w-4" aria-hidden="true" />
                <span>Pausar</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onComplete}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] dark:bg-[#167A93] dark:hover:bg-[#1C8CA8] text-sm font-medium transition-colors whitespace-nowrap"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Finalizar descanso</span>
          </button>
        </div>
      </div>
    </div>
  );
}
