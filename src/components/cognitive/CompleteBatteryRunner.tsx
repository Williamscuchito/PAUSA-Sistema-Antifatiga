import { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, SkipForward, X } from 'lucide-react';
import {
  COGNITIVE_TEST_LABELS,
  summarizeCognitivePrimaryMetric,
} from '../../algorithms/cognitiveStatistics';
import { CognitiveTestResult, CompleteBatteryStep } from '../../types/cognitive';
import { GoNoGoTest } from './GoNoGoTest';
import { KarolinskaTest } from './KarolinskaTest';
import { NBackTest } from './NBackTest';
import { PVTTest } from './PVTTest';
import { StroopTest } from './StroopTest';
import { TestResultView } from './TestResultView';

interface CompleteBatteryRunnerProps {
  allResults: CognitiveTestResult[];
  activeSessionStartedAt: number | null;
  theme: 'light' | 'dark';
  onSaveResult: (result: CognitiveTestResult) => void;
  onBatteryFinished?: (completedResults: CognitiveTestResult[], totalSteps: number) => void;
  onExit: () => void;
  onViewHistory: () => void;
}

const INITIAL_STEPS: CompleteBatteryStep[] = [
  {
    id: 'step-kss-pre',
    testType: 'kss',
    label: '1. Escala Karolinska (inicial)',
    kssContext: 'battery_pre',
    status: 'active',
  },
  { id: 'step-pvt', testType: 'pvt', label: '2. PVT breve (3 min)', status: 'pending' },
  { id: 'step-stroop', testType: 'stroop', label: '3. Test Stroop', status: 'pending' },
  { id: 'step-gonogo', testType: 'gonogo', label: '4. Test Go / No-Go', status: 'pending' },
  { id: 'step-nback', testType: 'nback', label: '5. Test N-Back', status: 'pending' },
  {
    id: 'step-kss-post',
    testType: 'kss',
    label: '6. Escala Karolinska (final)',
    kssContext: 'battery_post',
    status: 'pending',
  },
];

export function CompleteBatteryRunner({
  allResults,
  activeSessionStartedAt,
  theme,
  onSaveResult,
  onBatteryFinished,
  onExit,
  onViewHistory,
}: CompleteBatteryRunnerProps) {
  const [batteryId] = useState<string>(() => `bat-${Date.now()}`);
  const [steps, setSteps] = useState<CompleteBatteryStep[]>(INITIAL_STEPS);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [completedResults, setCompletedResults] = useState<CognitiveTestResult[]>([]);
  const [inspectingResult, setInspectingResult] = useState<CognitiveTestResult | null>(null);
  const [finished, setFinished] = useState<boolean>(false);

  const currentStep = steps[stepIdx] ?? null;

  const progressPct = useMemo(() => {
    const done = steps.filter((s) => s.status === 'completed' || s.status === 'skipped').length;
    return Math.round((done / steps.length) * 100);
  }, [steps]);

  const advanceStep = (
    outcome: 'completed' | 'skipped',
    savedResult?: CognitiveTestResult
  ) => {
    const updatedCompleted = savedResult
      ? [...completedResults, savedResult]
      : completedResults;

    setSteps((prev) =>
      prev.map((s, idx) => {
        if (idx === stepIdx) {
          return { ...s, status: outcome, resultId: savedResult?.id };
        }
        if (idx === stepIdx + 1) {
          return { ...s, status: 'active' };
        }
        return s;
      })
    );

    if (stepIdx + 1 >= steps.length) {
      setFinished(true);
      onBatteryFinished?.(updatedCompleted, steps.length);
    } else {
      setStepIdx((i) => i + 1);
    }
  };

  const handleStepComplete = (result: CognitiveTestResult) => {
    onSaveResult(result);
    setCompletedResults((prev) => [...prev, result]);
    advanceStep('completed', result);
  };

  const handleSkipStep = () => {
    // Skipped tests are NEVER stored as valid results
    advanceStep('skipped');
  };

  if (inspectingResult) {
    return (
      <TestResultView
        result={inspectingResult}
        allResults={allResults}
        theme={theme}
        onRepeat={() => setInspectingResult(null)}
        onBackToCenter={() => setInspectingResult(null)}
        onViewHistory={onViewHistory}
        batteryNextLabel="Volver al resumen de la evaluación"
        onBatteryNext={() => setInspectingResult(null)}
      />
    );
  }

  if (finished) {
    return (
      <div className="max-w-3xl mx-auto rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                Evaluación completa finalizada
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {completedResults.length} de {steps.length} pruebas completadas y registradas localmente
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] text-xs font-medium whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Volver al centro</span>
          </button>
        </div>

        {completedResults.length > 0 ? (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {completedResults.map((res) => (
              <li
                key={res.id}
                className="py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {COGNITIVE_TEST_LABELS[res.testType]}
                    {res.testType === 'kss' && res.metrics.context === 'battery_pre'
                      ? ' (Inicial)'
                      : res.testType === 'kss' && res.metrics.context === 'battery_post'
                        ? ' (Final)'
                        : ''}
                  </p>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {summarizeCognitivePrimaryMetric(res)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectingResult(res)}
                  className="text-xs font-semibold text-[#0F5E73] dark:text-[#2DD4BF] hover:underline whitespace-nowrap"
                >
                  Ver detalle individual
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-600 dark:text-slate-300">
            No se completó ninguna prueba válida durante esta batería (las pruebas saltadas o canceladas no se registran).
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Battery Progress Header */}
      <section className="max-w-3xl mx-auto rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#0F5E73] dark:text-[#2DD4BF]">
              Evaluación cognitiva completa · Paso {stepIdx + 1} de {steps.length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Actual: <strong className="text-slate-800 dark:text-slate-200">{currentStep?.label}</strong> · Duración total estimada 6–8 min (opcional, puedes saltar cualquier prueba)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSkipStep}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Saltar prueba</span>
            </button>
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cancelar evaluación</span>
            </button>
          </div>
        </div>

        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-[#0F5E73] dark:bg-[#2DD4BF] transition-all duration-300"
            style={{ width: `${Math.max(8, progressPct)}%` }}
          />
        </div>
      </section>

      {/* Active Step Runner */}
      {currentStep?.testType === 'kss' && (
        <KarolinskaTest
          key={currentStep.id}
          activeSessionStartedAt={activeSessionStartedAt}
          context={currentStep.kssContext ?? 'battery_pre'}
          batteryId={batteryId}
          onComplete={handleStepComplete}
          onCancel={onExit}
        />
      )}
      {currentStep?.testType === 'pvt' && (
        <PVTTest
          key={currentStep.id}
          allResults={allResults}
          activeSessionStartedAt={activeSessionStartedAt}
          batteryId={batteryId}
          onComplete={handleStepComplete}
          onCancel={onExit}
        />
      )}
      {currentStep?.testType === 'stroop' && (
        <StroopTest
          key={currentStep.id}
          activeSessionStartedAt={activeSessionStartedAt}
          theme={theme}
          batteryId={batteryId}
          onComplete={handleStepComplete}
          onCancel={onExit}
        />
      )}
      {currentStep?.testType === 'gonogo' && (
        <GoNoGoTest
          key={currentStep.id}
          activeSessionStartedAt={activeSessionStartedAt}
          batteryId={batteryId}
          onComplete={handleStepComplete}
          onCancel={onExit}
        />
      )}
      {currentStep?.testType === 'nback' && (
        <NBackTest
          key={currentStep.id}
          activeSessionStartedAt={activeSessionStartedAt}
          batteryId={batteryId}
          onComplete={handleStepComplete}
          onCancel={onExit}
        />
      )}
    </div>
  );
}
