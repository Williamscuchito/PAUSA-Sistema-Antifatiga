import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Pause, Play, Timer, X } from 'lucide-react';
import { PVTTrialRecord, scorePVT } from '../../algorithms/cognitiveScoring';
import { getPersonalPVTSlowThreshold } from '../../algorithms/personalBaseline';
import {
  CognitiveTestResult,
  InputMethod,
  RestedSelfReport,
} from '../../types/cognitive';
import { formatDuration, toLocalDateISO } from '../../utils/formatters';
import {
  CountdownStage,
  InterruptedNotice,
  RestedSelector,
  buildSessionBucketId,
  detectDeviceType,
  useTabVisibilityGuard,
} from './cognitiveHelpers';

interface PVTTestProps {
  allResults: CognitiveTestResult[];
  activeSessionStartedAt: number | null;
  durationSeconds?: number; // Default 180s (3 minutes)
  batteryId?: string;
  onComplete: (result: CognitiveTestResult) => void;
  onCancel: () => void;
}

type Stage = 'intro' | 'practice' | 'countdown' | 'running' | 'interrupted';
type StimulusPhase = 'waiting' | 'active' | 'feedback';

const PRACTICE_TRIALS_TARGET = 3;
const MIN_ISI_MS = 2_000;
const MAX_ISI_MS = 6_200;
const OMISSION_TIMEOUT_MS = 3_000;
const MIN_VALID_RT_MS = 100; // Physiological lower bound: < 100 ms after visual onset is a false start (anticipation)

export function PVTTest({
  allResults,
  activeSessionStartedAt,
  durationSeconds = 180,
  batteryId,
  onComplete,
  onCancel,
}: PVTTestProps) {
  const [stage, setStage] = useState<Stage>('intro');
  const [rested, setRested] = useState<RestedSelfReport>('normal');
  const [phase, setPhase] = useState<StimulusPhase>('waiting');
  const [feedbackText, setFeedbackText] = useState<string>('');
  const [feedbackTone, setFeedbackTone] = useState<'neutral' | 'warn' | 'good'>('neutral');
  const [liveMsDisplay, setLiveMsDisplay] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [practiceCompleted, setPracticeCompleted] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [trialCountDisplay, setTrialCountDisplay] = useState<number>(0);

  // High-precision timing & concurrency guards (independent of React render timing)
  const stageRef = useRef<Stage>(stage);
  stageRef.current = stage;
  const isPausedRef = useRef<boolean>(isPaused);
  isPausedRef.current = isPaused;

  const phaseRef = useRef<StimulusPhase>('waiting');
  const stimulusOnsetPerfRef = useRef<number>(0);
  const respondedLockRef = useRef<boolean>(false);
  const trialsRef = useRef<PVTTrialRecord[]>([]);
  const testStartWallRef = useRef<number>(0);
  const testStartPerfRef = useRef<number>(0);
  const pausedAccumulatedMsRef = useRef<number>(0);
  const pauseStartedPerfRef = useRef<number | null>(null);
  const detectedInputMethodRef = useRef<InputMethod>(
    detectDeviceType() === 'mobile' ? 'touch' : 'keyboard'
  );
  const practiceDoneRef = useRef<number>(0);

  const waitTimerRef = useRef<number | null>(null);
  const omissionTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const onsetRafRef = useRef<number | null>(null);
  const rafCounterRef = useRef<number | null>(null);
  const elapsedIntervalRef = useRef<number | null>(null);

  const clearAllTimers = useCallback(() => {
    if (waitTimerRef.current !== null) window.clearTimeout(waitTimerRef.current);
    if (omissionTimerRef.current !== null) window.clearTimeout(omissionTimerRef.current);
    if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
    if (onsetRafRef.current !== null) cancelAnimationFrame(onsetRafRef.current);
    if (rafCounterRef.current !== null) cancelAnimationFrame(rafCounterRef.current);
    if (elapsedIntervalRef.current !== null) window.clearInterval(elapsedIntervalRef.current);
    waitTimerRef.current = null;
    omissionTimerRef.current = null;
    feedbackTimerRef.current = null;
    onsetRafRef.current = null;
    rafCounterRef.current = null;
    elapsedIntervalRef.current = null;
  }, []);

  useEffect(() => clearAllTimers, [clearAllTimers]);

  const finishRealTest = useCallback(() => {
    clearAllTimers();
    const now = Date.now();
    const deviceType = detectDeviceType();
    const inputMethod = detectedInputMethodRef.current;
    const personalSlowThreshold = getPersonalPVTSlowThreshold(
      allResults,
      deviceType,
      inputMethod
    );
    const metrics = scorePVT(trialsRef.current, personalSlowThreshold);

    if (metrics.totalTrials === 0) {
      // Never persist a 0-stimulus empty execution as a valid test
      setStage('interrupted');
      return;
    }

    const activeDurationMs = testStartPerfRef.current > 0
      ? Math.max(
          1000,
          Math.round(
            performance.now() - testStartPerfRef.current - pausedAccumulatedMsRef.current
          )
        )
      : Math.max(1000, now - (testStartWallRef.current || now));

    const result: CognitiveTestResult = {
      id: `cog-pvt-${now}`,
      testType: 'pvt',
      startedAt: testStartWallRef.current || now - durationSeconds * 1000,
      completedAt: now,
      durationMs: activeDurationMs,
      dateISO: toLocalDateISO(new Date(now)),
      valid: true,
      restedSelfReport: rested,
      sessionBucketId: buildSessionBucketId(activeSessionStartedAt),
      deviceType,
      inputMethod,
      isSimulated: false,
      batteryId,
      metrics,
    };

    onComplete(result);
  }, [
    activeSessionStartedAt,
    allResults,
    batteryId,
    clearAllTimers,
    durationSeconds,
    onComplete,
    rested,
  ]);

  const scheduleNextStimulus = useCallback(() => {
    if (isPausedRef.current) return;
    if (stageRef.current !== 'practice' && stageRef.current !== 'running') return;

    // Check if real test duration has elapsed before scheduling another wait
    if (stageRef.current === 'running') {
      const effectiveElapsedMs =
        performance.now() - testStartPerfRef.current - pausedAccumulatedMsRef.current;
      if (effectiveElapsedMs >= durationSeconds * 1000) {
        finishRealTest();
        return;
      }
    }

    clearAllTimers();
    phaseRef.current = 'waiting';
    respondedLockRef.current = false;
    setPhase('waiting');
    setLiveMsDisplay(0);

    // Random non-predictable ISI (shorter during practice so user completes practice quickly)
    const minWait = stageRef.current === 'practice' ? 1_200 : MIN_ISI_MS;
    const maxWait = stageRef.current === 'practice' ? 2_600 : MAX_ISI_MS;
    const delayMs = Math.round(minWait + Math.random() * (maxWait - minWait));

    waitTimerRef.current = window.setTimeout(() => {
      if (isPausedRef.current) return;
      if (stageRef.current !== 'practice' && stageRef.current !== 'running') return;

      // Schedule visual presentation first, then capture exact onset timestamp on frame paint
      setPhase('active');
      onsetRafRef.current = requestAnimationFrame(() => {
        if (isPausedRef.current) return;
        if (stageRef.current !== 'practice' && stageRef.current !== 'running') return;

        const onset = performance.now();
        stimulusOnsetPerfRef.current = onset;
        phaseRef.current = 'active';
        respondedLockRef.current = false;

        // Smooth visual counter only for display (actual RT uses performance.now() directly on input event)
        const updateDisplay = () => {
          if (phaseRef.current !== 'active') return;
          setLiveMsDisplay(Math.round(performance.now() - onset));
          rafCounterRef.current = requestAnimationFrame(updateDisplay);
        };
        rafCounterRef.current = requestAnimationFrame(updateDisplay);

        omissionTimerRef.current = window.setTimeout(() => {
          if (phaseRef.current !== 'active' || respondedLockRef.current) return;
          respondedLockRef.current = true;
          phaseRef.current = 'feedback';
          if (rafCounterRef.current !== null) cancelAnimationFrame(rafCounterRef.current);

          if (stageRef.current === 'running') {
            trialsRef.current.push({ status: 'omission', rtMs: null });
            setTrialCountDisplay(trialsRef.current.length);
          }

          setPhase('feedback');
          setFeedbackTone('warn');
          setFeedbackText('Omisión: sin respuesta a tiempo');

          feedbackTimerRef.current = window.setTimeout(() => {
            scheduleNextStimulus();
          }, 700);
        }, OMISSION_TIMEOUT_MS);
      });
    }, delayMs);

    // Keep elapsed clock ticking during running stage
    if (stageRef.current === 'running') {
      elapsedIntervalRef.current = window.setInterval(() => {
        if (isPausedRef.current || stageRef.current !== 'running') return;
        const sec = Math.floor(
          (performance.now() - testStartPerfRef.current - pausedAccumulatedMsRef.current) / 1000
        );
        setElapsedSec(Math.min(durationSeconds, Math.max(0, sec)));
        if (sec >= durationSeconds && phaseRef.current !== 'active') {
          finishRealTest();
        }
      }, 250);
    }
  }, [clearAllTimers, durationSeconds, finishRealTest]);

  // Direct event response capture using performance.now()
  const handleReactionTrigger = useCallback(
    (source: InputMethod) => {
      if (isPausedRef.current) return;
      if (stageRef.current !== 'practice' && stageRef.current !== 'running') return;

      const inputPerfNow = performance.now();
      detectedInputMethodRef.current = source;

      if (phaseRef.current === 'waiting') {
        // Anticipation! Never count as valid reaction time
        if (waitTimerRef.current !== null) window.clearTimeout(waitTimerRef.current);
        phaseRef.current = 'feedback';
        respondedLockRef.current = true;

        if (stageRef.current === 'running') {
          trialsRef.current.push({ status: 'anticipation', rtMs: null });
        }

        setPhase('feedback');
        setFeedbackTone('warn');
        setFeedbackText('Respuesta anticipada — espera a que aparezca el estímulo');
        feedbackTimerRef.current = window.setTimeout(() => {
          scheduleNextStimulus();
        }, 850);
        return;
      }

      if (phaseRef.current === 'active') {
        if (respondedLockRef.current) return; // Strict single-response lock per stimulus
        respondedLockRef.current = true;
        const rtMs = Math.max(1, Math.round(inputPerfNow - stimulusOnsetPerfRef.current));

        if (omissionTimerRef.current !== null) window.clearTimeout(omissionTimerRef.current);
        if (rafCounterRef.current !== null) cancelAnimationFrame(rafCounterRef.current);
        phaseRef.current = 'feedback';
        setPhase('feedback');

        if (rtMs < MIN_VALID_RT_MS) {
          // Physiological false start (< 100 ms): classify as anticipation, never as valid RT
          if (stageRef.current === 'running') {
            trialsRef.current.push({ status: 'anticipation', rtMs: null });
          }
          setFeedbackTone('warn');
          setFeedbackText('Respuesta anticipada (< 100 ms) — espera a ver el estímulo');
          feedbackTimerRef.current = window.setTimeout(() => {
            scheduleNextStimulus();
          }, 850);
          return;
        }

        setFeedbackTone('good');
        setFeedbackText(`${rtMs} ms`);

        if (stageRef.current === 'practice') {
          practiceDoneRef.current += 1;
          setPracticeCompleted(practiceDoneRef.current);
          feedbackTimerRef.current = window.setTimeout(() => {
            if (practiceDoneRef.current >= PRACTICE_TRIALS_TARGET) {
              clearAllTimers();
              setStage('countdown');
            } else {
              scheduleNextStimulus();
            }
          }, 700);
        } else {
          trialsRef.current.push({ status: 'valid', rtMs });
          setTrialCountDisplay(trialsRef.current.length);
          feedbackTimerRef.current = window.setTimeout(() => {
            scheduleNextStimulus();
          }, 650);
        }
      }
    },
    [clearAllTimers, scheduleNextStimulus]
  );

  // Keyboard listener (Spacebar, ignores repeat events!)
  useEffect(() => {
    if (stage !== 'practice' && stage !== 'running') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (e.repeat) return;
        handleReactionTrigger('keyboard');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleReactionTrigger, stage]);

  // Tab interruption protection during real execution
  useTabVisibilityGuard(stage === 'running' && !isPaused, () => {
    clearAllTimers();
    setStage('interrupted');
  });

  const startPractice = () => {
    clearAllTimers();
    practiceDoneRef.current = 0;
    setPracticeCompleted(0);
    setIsPaused(false);
    setStage('practice');
    stageRef.current = 'practice';
    scheduleNextStimulus();
  };

  const startRealExecution = useCallback(() => {
    clearAllTimers();
    trialsRef.current = [];
    setTrialCountDisplay(0);
    setElapsedSec(0);
    setIsPaused(false);
    pausedAccumulatedMsRef.current = 0;
    pauseStartedPerfRef.current = null;
    testStartWallRef.current = Date.now();
    testStartPerfRef.current = performance.now();
    setStage('running');
    stageRef.current = 'running';
    scheduleNextStimulus();
  }, [clearAllTimers, scheduleNextStimulus]);

  const togglePause = () => {
    if (stage !== 'running') return;
    if (!isPaused) {
      pauseStartedPerfRef.current = performance.now();
      setIsPaused(true);
      isPausedRef.current = true;
      clearAllTimers();
      phaseRef.current = 'waiting';
      setPhase('waiting');
    } else {
      if (pauseStartedPerfRef.current !== null) {
        pausedAccumulatedMsRef.current += performance.now() - pauseStartedPerfRef.current;
        pauseStartedPerfRef.current = null;
      }
      setIsPaused(false);
      isPausedRef.current = false;
      scheduleNextStimulus();
    }
  };

  if (stage === 'interrupted') {
    return (
      <InterruptedNotice
        testName="el Test de tiempo de reacción (PVT)"
        onRetry={() => setStage('intro')}
        onExit={onCancel}
      />
    );
  }

  if (stage === 'countdown') {
    return (
      <CountdownStage
        title="Comenzando Test PVT breve (3 minutos)"
        subtitle="Pulsa la barra espaciadora o toca el recuadro tan pronto aparezca el cronómetro turquesa."
        onComplete={startRealExecution}
        onCancel={() => {
          clearAllTimers();
          onCancel();
        }}
      />
    );
  }

  if (stage === 'intro') {
    return (
      <div className="max-w-3xl mx-auto rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0F5E73]/10 text-[#0F5E73] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]">
              <Timer className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                Test de tiempo de reacción (PVT breve)
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Evalúa vigilancia sostenida y velocidad de respuesta mediante estímulos visuales en intervalos impredecibles (duración: {Math.round(durationSeconds / 60)} min). Versión breve orientada a uso cotidiano: no equivale al protocolo estándar de laboratorio de 10 minutos.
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

        {/* Instructions + Visual Example */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">Instrucciones</h3>
            <ul className="list-disc pl-4 space-y-1.5">
              <li>Mantén la mirada en el recuadro central mientras esperas.</li>
              <li>En cuanto aparezca el estímulo luminoso con el cronómetro, pulsa <strong>Espacio</strong> o haz clic/toca el recuadro lo más rápido posible.</li>
              <li>Evita pulsar antes de que aparezca el estímulo (se registrará como respuesta anticipada).</li>
              <li>No cambies de pestaña durante la prueba.</li>
            </ul>
          </div>

          <div className="rounded-lg bg-slate-950 border border-slate-800 p-4 flex flex-col items-center justify-center text-center gap-2">
            <span className="text-[11px] text-slate-400">Ejemplo de estímulo objetivo</span>
            <div className="px-5 py-3 rounded-lg bg-[#0D9488] text-white font-mono text-2xl font-bold tabular-nums">
              248 ms
            </div>
            <span className="text-[11px] text-slate-400">
              Reacciona al instante al verlo aparecer
            </span>
          </div>
        </div>

        <RestedSelector value={rested} onChange={setRested} />

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Primero harás {PRACTICE_TRIALS_TARGET} ensayos breves de práctica (excluidos de tus estadísticas).
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setStage('countdown')}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Omitir práctica e iniciar
            </button>
            <button
              type="button"
              onClick={startPractice}
              className="px-5 py-2.5 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] text-sm font-medium transition-colors whitespace-nowrap"
            >
              Comenzar práctica
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Practice or Running Arena
  const isPractice = stage === 'practice';
  const progressPct = isPractice
    ? Math.round((practiceCompleted / PRACTICE_TRIALS_TARGET) * 100)
    : Math.min(100, Math.round((elapsedSec / durationSeconds) * 100));

  return (
    <div className="max-w-3xl mx-auto rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 overflow-hidden">
      {/* Top status bar */}
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#0F5E73] dark:text-[#2DD4BF]">
            {isPractice
              ? `Ronda de práctica (${practiceCompleted}/${PRACTICE_TRIALS_TARGET})`
              : `PVT breve en curso · ${trialCountDisplay} respuestas`}
          </p>
          <p className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {isPractice
              ? 'No se guarda en tu historial'
              : `${formatDuration(elapsedSec)} / ${formatDuration(durationSeconds)}`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isPractice && (
            <button
              type="button"
              onClick={togglePause}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              <span>{isPaused ? 'Reanudar' : 'Pausar'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              clearAllTimers();
              onCancel();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400"
          >
            <X className="h-3.5 w-3.5" />
            <span>Cancelar</span>
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-1 w-full bg-slate-100 dark:bg-slate-800">
        <div
          className="h-full bg-[#0F5E73] dark:bg-[#2DD4BF] transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Stimulus Interaction Surface */}
      <div className="p-6 sm:p-10">
        {isPaused ? (
          <div className="h-72 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center gap-4 p-6">
            <p className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Prueba en pausa
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
              Cuando estés listo para continuar concentrado, reanuda la prueba.
            </p>
            <button
              type="button"
              onClick={togglePause}
              className="px-5 py-2.5 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] text-sm font-medium"
            >
              Reanudar PVT
            </button>
          </div>
        ) : (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              handleReactionTrigger(e.pointerType === 'touch' ? 'touch' : 'mouse');
            }}
            aria-label="Área de reacción PVT"
            className={`w-full h-72 rounded-xl border-2 flex flex-col items-center justify-center text-center select-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5E73] ${
              phase === 'active'
                ? 'bg-[#0D9488] border-[#0F5E73] text-white cursor-pointer'
                : phase === 'feedback' && feedbackTone === 'warn'
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                  : 'bg-slate-950 border-slate-800 text-slate-200 cursor-pointer'
            }`}
          >
            {phase === 'waiting' && (
              <div className="space-y-2 pointer-events-none">
                <span className="inline-block h-3 w-3 rounded-full bg-slate-600" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-300">Espera el estímulo…</p>
                <p className="text-xs text-slate-500">Pulsa Espacio o toca aquí en cuanto aparezca</p>
              </div>
            )}

            {phase === 'active' && (
              <div className="space-y-1 pointer-events-none">
                <p className="text-xs font-semibold tracking-wide text-teal-100">¡REACCIONA AHORA!</p>
                <p className="font-mono text-5xl sm:text-6xl font-bold tabular-nums">
                  {liveMsDisplay} ms
                </p>
              </div>
            )}

            {phase === 'feedback' && (
              <div className="space-y-1 px-4 pointer-events-none">
                <p
                  className={`font-mono text-2xl sm:text-3xl font-bold tabular-nums ${
                    feedbackTone === 'good'
                      ? 'text-[#2DD4BF]'
                      : feedbackTone === 'warn'
                        ? 'text-amber-700 dark:text-amber-300 text-base sm:text-lg font-sans'
                        : 'text-slate-200'
                  }`}
                >
                  {feedbackText}
                </p>
                <p className="text-xs text-slate-400">Prepárate para el siguiente estímulo…</p>
              </div>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
