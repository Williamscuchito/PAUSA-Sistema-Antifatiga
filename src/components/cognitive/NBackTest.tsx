import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Layers, Pause, Play, X } from 'lucide-react';
import {
  NBackStimulusItem,
  NBackTrialRecord,
  generateNBackSequence,
  scoreNBack,
} from '../../algorithms/cognitiveScoring';
import {
  CognitiveTestResult,
  InputMethod,
  NBackDifficulty,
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

interface NBackTestProps {
  activeSessionStartedAt: number | null;
  defaultDifficulty?: NBackDifficulty;
  scoredTrials?: number;
  batteryId?: string;
  onComplete: (result: CognitiveTestResult) => void;
  onCancel: () => void;
}

type Stage = 'intro' | 'practice' | 'countdown' | 'running' | 'interrupted';

const PRACTICE_SCORED_TRIALS = 6;
const WARMUP_DISPLAY_MS = 1_650;
const SCORED_WINDOW_MS = 2_800;

export function NBackTest({
  activeSessionStartedAt,
  defaultDifficulty = 2,
  scoredTrials = 20,
  batteryId,
  onComplete,
  onCancel,
}: NBackTestProps) {
  const [stage, setStage] = useState<Stage>('intro');
  const [difficulty, setDifficulty] = useState<NBackDifficulty>(defaultDifficulty);
  const [rested, setRested] = useState<RestedSelfReport>('normal');
  const [sequence, setSequence] = useState<NBackStimulusItem[]>([]);
  const [itemIndex, setItemIndex] = useState<number>(0);
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const [isPaused, setIsPaused] = useState<boolean>(false);

  const stageRef = useRef<Stage>(stage);
  stageRef.current = stage;
  const isPausedRef = useRef<boolean>(isPaused);
  isPausedRef.current = isPaused;

  const onsetPerfRef = useRef<number>(0);
  const lockedRef = useRef<boolean>(true);
  const recordsRef = useRef<NBackTrialRecord[]>([]);
  const recordedItemIndicesRef = useRef<Set<number>>(new Set());
  const pendingAdvanceIndexRef = useRef<number | null>(null);
  const startedWallRef = useRef<number>(0);
  const startedPerfRef = useRef<number>(0);
  const pausedAccumulatedMsRef = useRef<number>(0);
  const pauseStartedPerfRef = useRef<number | null>(null);
  const inputMethodRef = useRef<InputMethod>(
    detectDeviceType() === 'mobile' ? 'touch' : 'mouse'
  );
  const timerRef = useRef<number | null>(null);
  const nextTimerRef = useRef<number | null>(null);
  const onsetRafRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    if (nextTimerRef.current !== null) window.clearTimeout(nextTimerRef.current);
    if (onsetRafRef.current !== null) cancelAnimationFrame(onsetRafRef.current);
    timerRef.current = null;
    nextTimerRef.current = null;
    onsetRafRef.current = null;
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const currentItem = sequence[itemIndex] ?? null;

  const finishRealTest = useCallback(() => {
    clearTimers();
    const now = Date.now();
    const metrics = scoreNBack(difficulty, recordsRef.current);
    const activeDurationMs = startedPerfRef.current > 0
      ? Math.max(
          1000,
          Math.round(
            performance.now() - startedPerfRef.current - pausedAccumulatedMsRef.current
          )
        )
      : Math.max(1000, now - (startedWallRef.current || now));
    const result: CognitiveTestResult = {
      id: `cog-nback-${now}`,
      testType: 'nback',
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
  }, [activeSessionStartedAt, batteryId, clearTimers, difficulty, onComplete, rested]);

  const advance = useCallback(
    (nextIdx: number, len: number) => {
      pendingAdvanceIndexRef.current = null;
      lockedRef.current = true;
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
      setItemIndex(nextIdx);
    },
    [clearTimers, finishRealTest]
  );

  // Schedule each letter presentation (warmup auto-advances; scored waits for response or omission timeout)
  useEffect(() => {
    if ((stage !== 'practice' && stage !== 'running') || isPaused || !currentItem) {
      return;
    }
    if (stage === 'running' && currentItem.isScored && recordedItemIndicesRef.current.has(itemIndex)) {
      advance(itemIndex + 1, sequence.length);
      return;
    }

    clearTimers();
    lockedRef.current = true;

    onsetRafRef.current = requestAnimationFrame(() => {
      if (isPausedRef.current) return;
      if (stageRef.current !== 'practice' && stageRef.current !== 'running') return;
      onsetPerfRef.current = performance.now();
      lockedRef.current = !currentItem.isScored;

      if (!currentItem.isScored) {
        timerRef.current = window.setTimeout(() => {
          if (isPausedRef.current) return;
          advance(itemIndex + 1, sequence.length);
        }, WARMUP_DISPLAY_MS);
      } else {
        timerRef.current = window.setTimeout(() => {
          if (lockedRef.current || isPausedRef.current) return;
          lockedRef.current = true;
          if (stageRef.current === 'running' && !recordedItemIndicesRef.current.has(itemIndex)) {
            recordedItemIndicesRef.current.add(itemIndex);
            recordsRef.current.push({
              isMatch: currentItem.isMatch,
              response: 'omission',
              rtMs: null,
            });
          }
          setFeedback({ text: 'Omisión (sin respuesta a tiempo)', ok: false });
          pendingAdvanceIndexRef.current = itemIndex + 1;
          nextTimerRef.current = window.setTimeout(() => {
            advance(itemIndex + 1, sequence.length);
          }, 450);
        }, SCORED_WINDOW_MS);
      }
    });

    return clearTimers;
  }, [advance, clearTimers, currentItem, isPaused, itemIndex, sequence.length, stage]);

  const handleDecision = useCallback(
    (choice: 'match' | 'nomatch', source: InputMethod) => {
      if (isPausedRef.current || lockedRef.current || !currentItem || !currentItem.isScored) {
        return;
      }
      const rtMs = Math.max(1, Math.round(performance.now() - onsetPerfRef.current));
      lockedRef.current = true;
      inputMethodRef.current = source;
      clearTimers();

      if (stageRef.current === 'running' && !recordedItemIndicesRef.current.has(itemIndex)) {
        recordedItemIndicesRef.current.add(itemIndex);
        recordsRef.current.push({
          isMatch: currentItem.isMatch,
          response: choice,
          rtMs,
        });
      }

      const correct =
        (choice === 'match' && currentItem.isMatch) ||
        (choice === 'nomatch' && !currentItem.isMatch);

      pendingAdvanceIndexRef.current = itemIndex + 1;

      if (stageRef.current === 'practice') {
        const refLetter = sequence[itemIndex - difficulty]?.letter ?? '';
        setFeedback({
          text: correct
            ? `Correcto (${rtMs} ms)`
            : currentItem.isMatch
              ? `Sí coincidía con la letra "${refLetter}" (${difficulty} pasos atrás)`
              : `No coincidía: ${difficulty} pasos atrás fue "${refLetter}"`,
          ok: correct,
        });
        nextTimerRef.current = window.setTimeout(() => {
          advance(itemIndex + 1, sequence.length);
        }, 800);
      } else {
        setFeedback({
          text: correct ? `Registrado (${rtMs} ms)` : 'Respuesta incorrecta',
          ok: correct,
        });
        nextTimerRef.current = window.setTimeout(() => {
          advance(itemIndex + 1, sequence.length);
        }, 320);
      }
    },
    [advance, clearTimers, currentItem, difficulty, itemIndex, sequence]
  );

  // Keyboard shortcuts: A / ArrowLeft = COINCIDE, L / ArrowRight = NO COINCIDE
  useEffect(() => {
    if ((stage !== 'practice' && stage !== 'running') || isPaused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') {
        e.preventDefault();
        handleDecision('match', 'keyboard');
      } else if (e.key === 'l' || e.key === 'L' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleDecision('nomatch', 'keyboard');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDecision, isPaused, stage]);

  useTabVisibilityGuard(stage === 'running' && !isPaused, () => {
    clearTimers();
    setStage('interrupted');
  });

  const startPractice = () => {
    clearTimers();
    pendingAdvanceIndexRef.current = null;
    setSequence(generateNBackSequence(difficulty, PRACTICE_SCORED_TRIALS));
    setItemIndex(0);
    setFeedback(null);
    setIsPaused(false);
    setStage('practice');
  };

  const startReal = useCallback(() => {
    clearTimers();
    recordsRef.current = [];
    recordedItemIndicesRef.current = new Set();
    pendingAdvanceIndexRef.current = null;
    startedWallRef.current = Date.now();
    startedPerfRef.current = performance.now();
    pausedAccumulatedMsRef.current = 0;
    pauseStartedPerfRef.current = null;
    setSequence(generateNBackSequence(difficulty, scoredTrials));
    setItemIndex(0);
    setFeedback(null);
    setIsPaused(false);
    setStage('running');
  }, [clearTimers, difficulty, scoredTrials]);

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
        advance(nextIdx, sequence.length);
      }
    }
  }, [advance, clearTimers, sequence.length]);

  if (stage === 'interrupted') {
    return (
      <InterruptedNotice
        testName={`el Test ${difficulty}-Back`}
        onRetry={() => setStage('intro')}
        onExit={onCancel}
      />
    );
  }

  if (stage === 'countdown') {
    return (
      <CountdownStage
        title={`Comenzando Test ${difficulty}-Back`}
        subtitle={`Memoriza las primeras ${difficulty} ${difficulty === 1 ? 'letra' : 'letras'} y después indica si cada nueva letra coincide con la de hace ${difficulty} ${difficulty === 1 ? 'posición' : 'posiciones'}.`}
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
              <Layers className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                Test N-Back — Memoria de trabajo
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Evalúa actualización de memoria de trabajo comparando cada letra actual con la que apareció {difficulty} {difficulty === 1 ? 'posición' : 'posiciones'} atrás (duración: 1–2 min · {scoredTrials} ítems evaluados).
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

        {/* Difficulty selector (stored with result so comparisons stay separated) */}
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Nivel de dificultad (las comparaciones históricas mantienen cada nivel por separado)
          </legend>
          <div className="grid grid-cols-3 gap-2.5 max-w-md">
            {([1, 2, 3] as NBackDifficulty[]).map((lvl) => {
              const active = difficulty === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDifficulty(lvl)}
                  aria-pressed={active}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#0F5E73] text-white border-[#0F5E73] dark:bg-[#167A93] dark:border-[#2DD4BF]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                  }`}
                >
                  {lvl}-Back {lvl === 2 ? '(Predeterminado)' : ''}
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Instructions + Visual Example */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">Instrucciones</h3>
            <ul className="list-disc pl-4 space-y-1.5">
              <li>Verás una secuencia de letras una a una.</li>
              <li>Las primeras {difficulty} sirven solo para memorizar.</li>
              <li>A partir de la siguiente, pulsa <strong>COINCIDE</strong> (tecla A / ←) si es igual a la de hace {difficulty} posiciones, o <strong>NO COINCIDE</strong> (tecla L / →) en caso contrario.</li>
            </ul>
          </div>

          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col items-center justify-center text-center gap-2.5">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Ejemplo 2-Back</span>
            <div className="flex items-center gap-2 font-mono text-lg font-bold">
              <span className="px-2.5 py-1 rounded bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300">K</span>
              <span className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">M</span>
              <span className="px-2.5 py-1 rounded bg-[#0F5E73] text-white">K</span>
            </div>
            <span className="text-xs text-slate-600 dark:text-slate-300">
              La tercera letra es <strong>K</strong>, igual que 2 posiciones antes → <strong>COINCIDE</strong>
            </span>
          </div>
        </div>

        <RestedSelector value={rested} onChange={setRested} />

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Práctica inicial de {PRACTICE_SCORED_TRIALS} comparaciones antes de iniciar.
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
    sequence.length > 0 ? Math.round((itemIndex / sequence.length) * 100) : 0;

  return (
    <div className="max-w-3xl mx-auto rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#0F5E73] dark:text-[#2DD4BF]">
            {isPractice
              ? `Ronda de práctica · ${difficulty}-Back`
              : `Test ${difficulty}-Back en curso`}
          </p>
          <p className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            Elemento {Math.min(itemIndex + 1, sequence.length)} de {sequence.length}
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

      <div className="p-6 sm:p-10 space-y-8">
        {isPaused ? (
          <div className="h-56 flex flex-col items-center justify-center text-center gap-4">
            <p className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Test {difficulty}-Back en pausa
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
          <>
            <div className="h-44 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center gap-3">
              <span className="font-mono text-6xl font-bold text-slate-900 dark:text-slate-50 select-none">
                {currentItem?.letter ?? ''}
              </span>

              <div className="h-5 px-4">
                {!currentItem?.isScored ? (
                  <p className="text-xs font-medium text-[#0F5E73] dark:text-[#2DD4BF]">
                    Memoriza esta letra (preparación inicial)
                  </p>
                ) : feedback ? (
                  <p
                    className={`text-xs font-semibold ${
                      feedback.ok
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {feedback.text}
                  </p>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    ¿Coincide con la letra de hace {difficulty}{' '}
                    {difficulty === 1 ? 'posición' : 'posiciones'}?
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <button
                type="button"
                disabled={!currentItem?.isScored}
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleDecision('match', e.pointerType === 'touch' ? 'touch' : 'mouse');
                }}
                className="py-4 px-5 rounded-xl bg-[#0F5E73] text-white hover:bg-[#0C4B5D] disabled:opacity-40 disabled:cursor-not-allowed text-sm sm:text-base font-semibold transition-colors"
              >
                COINCIDE <span className="font-mono text-xs opacity-75 ml-1">[A]</span>
              </button>
              <button
                type="button"
                disabled={!currentItem?.isScored}
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleDecision('nomatch', e.pointerType === 'touch' ? 'touch' : 'mouse');
                }}
                className="py-4 px-5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-sm sm:text-base font-semibold transition-colors"
              >
                NO COINCIDE <span className="font-mono text-xs text-slate-400 ml-1">[L]</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
