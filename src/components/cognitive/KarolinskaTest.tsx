import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Moon } from 'lucide-react';
import { KSS_LEVELS } from '../../algorithms/cognitiveScoring';
import { CognitiveTestResult, KSSMetrics, RestedSelfReport } from '../../types/cognitive';
import { toLocalDateISO } from '../../utils/formatters';
import { buildSessionBucketId, detectDeviceType } from './cognitiveHelpers';

interface KarolinskaTestProps {
  activeSessionStartedAt: number | null;
  context?: KSSMetrics['context'];
  batteryId?: string;
  onComplete: (result: CognitiveTestResult) => void;
  onCancel: () => void;
}

export function KarolinskaTest({
  activeSessionStartedAt,
  context = 'standalone',
  batteryId,
  onComplete,
  onCancel,
}: KarolinskaTestProps) {
  const [selected, setSelected] = useState<KSSMetrics['score'] | null>(null);
  const [startedAt] = useState<number>(() => Date.now());

  const handleConfirm = () => {
    if (selected === null) return;
    const now = Date.now();
    const spec = KSS_LEVELS.find((l) => l.score === selected)!;
    const rested: RestedSelfReport =
      selected <= 3 ? 'rested' : selected <= 5 ? 'normal' : 'tired';

    const result: CognitiveTestResult = {
      id: `cog-kss-${now}`,
      testType: 'kss',
      startedAt,
      completedAt: now,
      durationMs: Math.max(1000, now - startedAt),
      dateISO: toLocalDateISO(new Date(now)),
      valid: true,
      restedSelfReport: rested,
      sessionBucketId: buildSessionBucketId(activeSessionStartedAt),
      deviceType: detectDeviceType(),
      inputMethod: detectDeviceType() === 'mobile' ? 'touch' : 'mouse',
      isSimulated: false,
      batteryId,
      metrics: {
        score: selected,
        label: spec.label,
        context,
      },
    };

    onComplete(result);
  };

  return (
    <div className="max-w-3xl mx-auto rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0F5E73]/10 text-[#0F5E73] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]">
            <Moon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              Escala de somnolencia Karolinska (KSS)
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              {context === 'battery_pre'
                ? 'Paso inicial de la evaluación completa: selecciona el nivel que mejor describe tu somnolencia ahora.'
                : context === 'battery_post'
                  ? 'Paso final de la evaluación completa: indica cómo percibes tu somnolencia tras completar las pruebas.'
                  : 'Selecciona el nivel del 1 al 9 que mejor refleja tu estado de alerta o somnolencia en este momento (duración aproximada: 10–20 segundos).'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 whitespace-nowrap"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Volver</span>
        </button>
      </div>

      <fieldset className="space-y-2">
        <legend className="sr-only">Nivel de somnolencia Karolinska del 1 al 9</legend>
        {KSS_LEVELS.map((level) => {
          const isSelected = selected === level.score;
          const levelTone =
            level.score <= 3
              ? 'text-emerald-700 dark:text-emerald-400'
              : level.score <= 5
                ? 'text-slate-700 dark:text-slate-300'
                : level.score <= 7
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-red-700 dark:text-red-400';

          return (
            <button
              key={level.score}
              type="button"
              onClick={() => setSelected(level.score)}
              aria-pressed={isSelected}
              className={`w-full flex items-center gap-4 px-4 py-3 rounded-lg border text-left transition-colors ${
                isSelected
                  ? 'bg-[#0F5E73] text-white border-[#0F5E73] dark:bg-[#167A93] dark:border-[#2DD4BF]'
                  : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100 dark:bg-slate-900/50 dark:border-slate-800 dark:hover:bg-slate-800/80'
              }`}
            >
              <span
                className={`font-mono text-base font-bold tabular-nums w-6 text-center shrink-0 ${
                  isSelected ? 'text-white' : levelTone
                }`}
              >
                {level.score}
              </span>
              <span
                className={`text-sm flex-1 ${
                  isSelected ? 'text-white font-medium' : 'text-slate-800 dark:text-slate-100'
                }`}
              >
                {level.label}
              </span>
              {isSelected && <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-white" aria-hidden="true" />}
            </button>
          );
        })}
      </fieldset>

      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
          Autoevaluación subjetiva orientativa. No constituye una medición médica objetiva ni un diagnóstico.
        </p>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={selected === null}
            onClick={handleConfirm}
            className="px-5 py-2.5 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] disabled:opacity-45 disabled:cursor-not-allowed text-sm font-medium transition-colors whitespace-nowrap"
          >
            Registrar nivel {selected !== null ? `(${selected}/9)` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}
