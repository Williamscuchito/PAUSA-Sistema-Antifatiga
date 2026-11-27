import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Pause, Play, ShieldCheck, X } from 'lucide-react';
import {
  GoNoGoStimulusType,
  GoNoGoTrialRecord,
  generateGoNoGoTrials,
  scoreGoNoGo,
} from '../../algorithms/cognitiveScoring';
import {
  CognitiveTestResult,
  InputMethod,
  RestedSelfReport,
} from '../../types/cognitive';
import { toLocalDateISO } from '../../utils/formatters';
import {
  CountdownStage,
  InterruptedNotice,
  RestedSelector,
  buildSessionBucketId,
  detectDeviceType,
  useTabVisibilityGuard,
} from './cognitiveHelpers';

interface GoNoGoTestProps {
  activeSessionStartedAt: number | null;
  totalTrials?: number;
  batteryId?: string;
  onComplete: (result: CognitiveTestResult) => void;
  onCancel: () => void;
}

type Stage = 'intro' | 'practice' | 'countdown' | 'running' | 'interrupted';
type TrialPhase = 'isi' | 'stimulus' | 'feedback';

const PRACTICE_TRIALS = 6;
const STIMULUS_WINDOW_MS = 1_100;
const ISI_MIN_MS = 650;
const ISI_MAX_MS = 1_150;

export function GoNoGoTest({
  activeSessionStartedAt,
  totalTrials = 32,
  batteryId,
  onComplete,
  onCancel,
}: GoNoGoTestProps) {
  const [stage, setStage] = useState<Stage>('intro');
  const [rested, setRested] = useState<RestedSelfReport>('normal');
  const [sequence, setSequence] = useState<GoNoGoStimulusType[]>([]);
  const [trialIndex, setTrialIndex] = useState<number>(0);
  const [trialPhase, setTrialPhase] = useState<TrialPhase>('isi');
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const [isPaused, setIsPaused] = useState<boolean>(false);

  const stageRef = useRef<Stage>(stage);
  stageRef.current = stage;
  const isPausedRef = useRef<boolean>(isPaused);
  isPausedRef.current = isPaused;
  const trialPhaseRef = useRef<TrialPhase>('isi');
  trialPhaseRef.current = trialPhase;

  const onsetPerfRef = useRef<number>(0);
  const respondedLockRef = useRef<boolean>(false);
  const recordsRef = useRef<GoNoGoTrialRecord[]>([]);
  const recordedTrialIndicesRef = useRef<Set<number>>(new Set());
  const pendingAdvanceIndexRef = useRef<number | null>(null);
  const startedWallRef = useRef<number>(0);
  const startedPerfRef = useRef<number>(0);
  const pausedAccumulatedMsRef = useRef<number>(0);
  const pauseStartedPerfRef = useRef<number | null>(null);
  const inputMethodRef = useRef<InputMethod>(
    detectDeviceType() === 'mobile' ? 'touch' : 'keyboard'
  );

  const isiTimerRef = useRef<number | null>(null);
  const stimTimerRef = useRef<number | null>(null);
  const fbTimerRef = useRef<number | null>(null);
  const onsetRafRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (isiTimerRef.current !== null) window.clearTimeout(isiTimerRef.current);
    if (stimTimerRef.current !== null) window.clearTimeout(stimTimerRef.current);
    if (fbTimerRef.current !== null) window.clearTimeout(fbTimerRef.current);
    if (onsetRafRef.current !== null) cancelAnimationFrame(onsetRafRef.current);
    isiTimerRef.current = null;
    stimTimerRef.current = null;
    fbTimerRef.current = null;
    onsetRafRef.current = null;
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const currentStimulus = sequence[trialIndex] ?? null;

  const finishRealTest = useCallback(() => {
    clearTimers();
    const now = Date.now();
    const metrics = scoreGoNoGo(recordsRef.current);
    const activeDurationMs = startedPerfRef.current > 0
      ? Math.max(
          1000,
          Math.round(
            performance.now() - startedPerfRef.current - pausedAccumulatedMsRef.current
          )
        )
      : Math.max(1000, now - (startedWallRef.current || now));
    const result: CognitiveTestResult = {
      id: `cog-gonogo-${now}`,
      testType: 'gonogo',
      startedAt: startedWallRef.current || now - 60_000,
      completedAt: now,
      durationMs: activeDurationMs,
      dateISO: toLocalDateISO(new Date(now)),
      valid: true,
      restedSelfReport: rested,
      sessionBucketId: buildSessionBucketId(activeSessionStartedAt),
      deviceType: detectDeviceType(),
      inputMethod: inputMethodRef.current,
      isSimulated: false,
      batteryId,
      metrics,
    };
    onComplete(result);
  }, [activeSessionStartedAt, batteryId, clearTimers, onComplete, rested]);

  const moveNext = useCallback(
    (nextIdx: number, len: number) => {
      pendingAdvanceIndexRef.current = null;
      if (nextIdx >= len) {
        if (stageRef.current === 'practice') {
          clearTimers();
          setFeedback(null);
          setStage('countdown');
        } else {
          finishRealTest();
        }
        return;
      }
      setFeedback(null);
      setTrialPhase('isi');
      trialPhaseRef.current = 'isi';
      setTrialIndex(nextIdx);
    },
    [clearTimers, finishRealTest]
  );

  // Run ISI -> Stimulus -> Window Expiry cycle for each trial
  useEffect(() => {
    if ((stage !== 'practice' && stage !== 'running') || isPaused || !currentStimulus) {
      return;
    }
    if (stage === 'running' && recordedTrialIndicesRef.current.has(trialIndex)) {
      moveNext(trialIndex + 1, sequence.length);
      return;
    }

    clearTimers();
    respondedLockRef.current = true;
    setTrialPhase('isi');
    trialPhaseRef.current = 'isi';

    const isiDelay = Math.round(ISI_MIN_MS + Math.random() * (ISI_MAX_MS - ISI_MIN_MS));
    isiTimerRef.current = window.setTimeout(() => {
      if (isPausedRef.current) return;
      setTrialPhase('stimulus');
      onsetRafRef.current = requestAnimationFrame(() => {
        if (isPausedRef.current) return;
        if (stageRef.current !== 'practice' && stageRef.current !== 'running') return;
        onsetPerfRef.current = performance.now();
        respondedLockRef.current = false;
        trialPhaseRef.current = 'stimulus';

        stimTimerRef.current = window.setTimeout(() => {
          if (respondedLockRef.current || isPausedRef.current) return;
          respondedLockRef.current = true;
          setTrialPhase('feedback');
          trialPhaseRef.current = 'feedback';

          const isGo = currentStimulus === 'go';
          if (stageRef.current === 'running' && !recordedTrialIndicesRef.current.has(trialIndex)) {
            recordedTrialIndicesRef.current.add(trialIndex);
            recordsRef.current.push({
              stimulus: currentStimulus,
              responded: false,
              rtMs: null,
            });
          }

          if (isGo) {
            setFeedback({ text: 'Omisión (debías pulsar en círculo verde)', ok: false });
          } else {
            setFeedback({
              text: stageRef.current === 'practice' ? '¡Inhibición correcta!' : 'Correcto',
              ok: true,
            });
          }

          pendingAdvanceIndexRef.current = trialIndex + 1;
          fbTimerRef.current = window.setTimeout(() => {
            moveNext(trialIndex + 1, sequence.length);
          }, stageRef.current === 'practice' ? 600 : 280);
        }, STIMULUS_WINDOW_MS);
      });
    }, isiDelay);

    return clearTimers;
  }, [clearTimers, currentStimulus, isPaused, moveNext, sequence.length, stage, trialIndex]);

  const handlePress = useCallback(
    (source: InputMethod) => {
      if (isPausedRef.current || trialPhaseRef.current !== 'stimulus' || respondedLockRef.current) {
        return;
      }
      if (!currentStimulus) return;

      const rtMs = Math.max(1, Math.round(performance.now() - onsetPerfRef.current));
      respondedLockRef.current = true;
      inputMethodRef.current = source;
      clearTimers();
      setTrialPhase('feedback');
      trialPhaseRef.current = 'feedback';

      const isGo = currentStimulus === 'go';
      if (stageRef.current === 'running' && !recordedTrialIndicesRef.current.has(trialIndex)) {
        recordedTrialIndicesRef.current.add(trialIndex);
        recordsRef.current.push({
          stimulus: currentStimulus,
          responded: true,
          rtMs,
        });
      }

      if (isGo) {
        setFeedback({ text: `${rtMs} ms`, ok: true });
      } else {
        setFeedback({
          text: 'Error impulsivo — no pulses en cuadrado rojo',
          ok: false,
        });
      }

      pendingAdvanceIndexRef.current = trialIndex + 1;
      fbTimerRef.current = window.setTimeout(() => {
        moveNext(trialIndex + 1, sequence.length);
      }, stageRef.current === 'practice' ? 650 : 320);
    },
    [clearTimers, currentStimulus, moveNext, sequence.length, trialIndex]
  );

  useEffect(() => {
    if ((stage !== 'practice' && stage !== 'running') || isPaused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (e.repeat) return;
        handlePress('keyboard');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePress, isPaused, stage]);

  useTabVisibilityGuard(stage === 'running' && !isPaused, () => {
    clearTimers();
    setStage('interrupted');
  });

  const startPractice = () => {
    clearTimers();
    pendingAdvanceIndexRef.current = null;
    setSequence(generateGoNoGoTrials(PRACTICE_TRIALS, 0.67));
    setTrialIndex(0);
    setFeedback(null);
    setIsPaused(false);
    setStage('practice');
  };

  const startReal = useCallback(() => {
    clearTimers();
    recordsRef.current = [];
    recordedTrialIndicesRef.current = new Set();
    pendingAdvanceIndexRef.current = null;
    startedWallRef.current = Date.now();
    startedPerfRef.current = performance.now();
    pausedAccumulatedMsRef.current = 0;
    pauseStartedPerfRef.current = null;
    setSequence(generateGoNoGoTrials(totalTrials, 0.75));
    setTrialIndex(0);
    setFeedback(null);
    setIsPaused(false);
    setStage('running');
  }, [clearTimers, totalTrials]);

  const togglePause = useCallback(() => {
    if (stageRef.current !== 'running') return;
    if (!isPausedRef.current) {
      pauseStartedPerfRef.current = performance.now();
      clearTimers();
      setIsPaused(true);
      isPausedRef.current = true;
    } else {
      if (pauseStartedPerfRef.current !== null) {
        pausedAccumulatedMsRef.current += performance.now() - pauseStartedPerfRef.current;
        pauseStartedPerfRef.current = null;
      }
      setIsPaused(false);
      isPausedRef.current = false;
      if (pendingAdvanceIndexRef.current !== null) {
        const nextIdx = pendingAdvanceIndexRef.current;
        moveNext(nextIdx, sequence.length);
      }
    }
  }, [clearTimers, moveNext, sequence.length]);

  if (stage === 'interrupted') {
    return (
      <InterruptedNotice
        testName="el Test Go / No-Go"
        onRetry={() => setStage('intro')}
        onExit={onCancel}
      />
    );
  }

  if (stage === 'countdown') {
    return (
      <CountdownStage
        title="Comenzando Test Go / No-Go"
        subtitle="Pulsa Espacio o el área indicada SOLO cuando aparezca el círculo verde (✓). Inhibe la respuesta en el cuadrado rojo (✕)."
        onComplete={startReal}
        onCancel={() => {
          clearTimers();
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
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                Test Go / No-Go — Control inhibitorio
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Evalúa tu capacidad para responder con rapidez ante estímulos frecuentes y frenar respuestas impulsivas cuando corresponde inhibir (duración: 1–2 min · {totalTrials} estímulos).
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

        {/* Rule + Visual Examples */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-4 flex items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
              <Check className="h-7 w-7" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-emerald-950 dark:text-emerald-200">
                Estímulo GO — PULSAR
              </h3>
              <p className="text-xs text-emerald-900/80 dark:text-emerald-300/90 mt-0.5">
                Círculo verde con ✓ (75 % de los casos). Pulsa Espacio o toca la zona central rápido.
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 p-4 flex items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white">
              <X className="h-7 w-7" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-red-950 dark:text-red-200">
                Estímulo NO-GO — NO PULSAR
              </h3>
              <p className="text-xs text-red-900/80 dark:text-red-300/90 mt-0.5">
                Cuadrado rojo con ✕ (25 % de los casos). Mantén las manos quietas hasta que desaparezca.
              </p>
            </div>
          </div>
        </div>

        <RestedSelector value={rested} onChange={setRested} />

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ronda de práctica de {PRACTICE_TRIALS} estímulos (excluida de tu referencia personal).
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

  const isPractice = stage === 'practice';
  const progressPct =
    sequence.length > 0 ? Math.round((trialIndex / sequence.length) * 100) : 0;

  return (
    <div className="max-w-3xl mx-auto rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#0F5E73] dark:text-[#2DD4BF]">
            {isPractice ? 'Ronda de práctica · Go / No-Go' : 'Test Go / No-Go en curso'}
          </p>
          <p className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            Estímulo {Math.min(trialIndex + 1, sequence.length)} de {sequence.length}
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
              clearTimers();
              onCancel();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400"
          >
            <X className="h-3.5 w-3.5" />
            <span>Cancelar</span>
          </button>
        </div>
      </div>

      <div className="h-1 w-full bg-slate-100 dark:bg-slate-800">
        <div
          className="h-full bg-[#0F5E73] dark:bg-[#2DD4BF] transition-all duration-200"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="p-6 sm:p-10">
        {isPaused ? (
          <div className="h-72 flex flex-col items-center justify-center text-center gap-4">
            <p className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Test Go / No-Go en pausa
            </p>
            <button
              type="button"
              onClick={togglePause}
              className="px-5 py-2.5 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] text-sm font-medium"
            >
              Reanudar
            </button>
          </div>
        ) : (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              handlePress(e.pointerType === 'touch' ? 'touch' : 'mouse');
            }}
            aria-label="Área de respuesta Go / No-Go"
            className="w-full h-72 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center gap-4 select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5E73]"
          >
            {trialPhase === 'isi' && (
              <div className="text-center space-y-2 pointer-events-none">
                <span className="inline-block text-2xl text-slate-400 font-mono">+</span>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Círculo verde (✓) = Pulsar · Cuadrado rojo (✕) = No pulsar
                </p>
              </div>
            )}

            {trialPhase === 'stimulus' && currentStimulus === 'go' && (
              <div className="flex flex-col items-center gap-2 pointer-events-none">
                <span className="flex h-28 w-28 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm">
                  <Check className="h-14 w-14" aria-hidden="true" />
                </span>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  GO — PULSA AHORA
                </span>
              </div>
            )}

            {trialPhase === 'stimulus' && currentStimulus === 'nogo' && (
              <div className="flex flex-col items-center gap-2 pointer-events-none">
                <span className="flex h-28 w-28 items-center justify-center rounded-2xl bg-red-600 text-white shadow-sm">
                  <X className="h-14 w-14" aria-hidden="true" />
                </span>
                <span className="text-xs font-semibold text-red-700 dark:text-red-400">
                  NO-GO — NO PULSES
                </span>
              </div>
            )}

            {trialPhase === 'feedback' && feedback && (
              <p
                className={`text-sm font-semibold pointer-events-none ${
                  feedback.ok
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {feedback.text}
              </p>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
