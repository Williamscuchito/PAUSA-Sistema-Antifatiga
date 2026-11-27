import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import { FatigueEstimate } from '../../types';
import { FATIGUE_CATEGORY_META } from '../../utils/formatters';

interface FatigueGaugeProps {
  estimate: FatigueEstimate;
  size?: number;
}

export function FatigueGauge({ estimate, size = 212 }: FatigueGaugeProps) {
  const isInsufficient = estimate.evaluationQuality?.level === 'unreliable';
  const meta = FATIGUE_CATEGORY_META[estimate.category];
  const strokeWidth = 14;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clampedScore = Math.min(100, Math.max(0, estimate.score));
  const strokeDashoffset = isInsufficient
    ? circumference
    : circumference - (clampedScore / 100) * circumference;

  const CategoryIcon = isInsufficient
    ? Info
    : estimate.category === 'low'
      ? CheckCircle2
      : estimate.category === 'moderate'
        ? Info
        : estimate.category === 'elevated'
          ? AlertTriangle
          : ShieldAlert;

  return (
    <div className="flex flex-col items-center">
      <div
        className="relative flex items-center justify-center"
        style={{ width: size, height: size }}
        role="img"
        aria-label={
          isInsufficient
            ? 'Índice de fatiga no disponible por datos insuficientes'
            : `Índice estimado de fatiga: ${clampedScore} de 100, categoría ${meta.label}`
        }
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
        >
          {/* Background track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-slate-200 dark:text-slate-800"
          />
          {/* Animated value arc */}
          {!isInsufficient && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={meta.strokeColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-[stroke-dashoffset,stroke] duration-700 ease-out"
            />
          )}
        </svg>

        {/* Center numeric readout */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {isInsufficient
              ? 'Evaluación pendiente'
              : estimate.isSimulated
                ? 'Índice simulado'
                : 'Índice de fatiga'}
          </span>
          <span className="font-mono text-5xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums leading-none mt-1">
            {isInsufficient ? '—' : clampedScore}
          </span>
          <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums mt-1">
            {isInsufficient ? 'sin datos' : 'de 100'}
          </span>
        </div>
      </div>

      {/* Category label paired with icon (never color-only) */}
      <div className="mt-4 flex flex-col items-center text-center gap-1">
        {isInsufficient ? (
          <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300">
            <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Datos insuficientes</span>
          </div>
        ) : (
          <div className={`inline-flex items-center gap-1.5 text-sm font-semibold ${meta.textColorClass}`}>
            <CategoryIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{meta.label}</span>
            <span className="text-slate-400 dark:text-slate-500 font-normal" aria-hidden="true">
              ·
            </span>
            <span className="text-xs font-mono font-normal text-slate-500 dark:text-slate-400 tabular-nums">
              {meta.rangeText}
            </span>
          </div>
        )}

        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          Confianza estimada: {Math.round(estimate.confidence * 100)} %
          {estimate.breakdown.usedCamera ? ' · Cámara + sensores' : ' · Sin cámara'}
        </p>
      </div>
    </div>
  );
}
