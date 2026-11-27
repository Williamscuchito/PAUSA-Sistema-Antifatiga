import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Palette, Pause, Play, X } from 'lucide-react';
import {
  STROOP_COLORS,
  StroopColorId,
  StroopStimulus,
  StroopTrialRecord,
  generateStroopTrials,
  scoreStroop,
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

interface StroopTestProps {
  activeSessionStartedAt: number | null;
  theme: 'light' | 'dark';
  totalTrials?: number;
  batteryId?: string;
  onComplete: (result: CognitiveTestResult) => void;
  onCancel: () => void;
}

type Stage = 'intro' | 'practice' | 'countdown' | 'running' | 'interrupted';

const PRACTICE_TRIALS = 4;
const TRIAL_TIMEOUT_MS = 4_000;

export function StroopTest({
  activeSessionStartedAt,
  theme,
  totalTrials = 24,
  batteryId,
  onComplete,
  onCancel,
}: StroopTestProps) {
  const [stage, setStage] = useState<Stage>('intro');
  const [rested, setRested] = useState<RestedSelfReport>('normal');
  const [showSymbolCue, setShowSymbolCue] = useState<boolean>(true);
  const [stimuli, setStimuli] = useState<StroopStimulus[]>([]);
  const [trialIndex, setTrialIndex] = useState<number>(0);
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const [isPaused, setIsPaused] = useState<boolean>(false);

  const stageRef = useRef<Stage>(stage);
  stageRef.current = stage;
  const isPausedRef = useRef<boolean>(isPaused);
  isPausedRef.current = isPaused;

  const onsetPerfRef = useRef<number>(0);
  const lockedRef = useRef<boolean>(true);
  const recordsRef = useRef<StroopTrialRecord[]>([]);
  const recordedTrialIndicesRef = useRef<Set<number>>(new Set());
  const pendingAdvanceIndexRef = useRef<number | null>(null);
  const startedWallRef = useRef<number>(0);
  const startedPerfRef = useRef<number>(0);
  const pausedAccumulatedMsRef = useRef<number>(0);
  const pauseStartedPerfRef = useRef<number | null>(null);
  const inputMethodRef = useRef<InputMethod>(
    detectDeviceType() === 'mobile' ? 'touch' : 'mouse'
  );
  const timeoutRef = useRef<number | null>(null);
  const nextTimerRef = useRef<number | null>(null);
  const onsetRafRef = useRef<number | null>(null);

  // Shuffle button order once per session mount to avoid favoring a fixed position
  const buttonOrder = useMemo(() => {
    const copy = [...STROOP_COLORS];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }, []);

  const clearTimers = useCallback(() => {
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    if (nextTimerRef.current !== null) window.clearTimeout(nextTimerRef.current);
    if (onsetRafRef.current !== null) cancelAnimationFrame(onsetRafRef.current);
    timeoutRef.current = null;
    nextTimerRef.current = null;
    onsetRafRef.current = null;
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const currentStimulus = stimuli[trialIndex] ?? null;

  const finishRealTest = useCallback(() => {
    clearTimers();
    const now = Date.now();
    const metrics = scoreStroop(recordsRef.current);
    const activeDurationMs = startedPerfRef.current > 0
      ? Math.max(
          1000,
          Math.round(
            performance.now() - startedPerfRef.current - pausedAccumulatedMsRef.current
          )
        )
      : Math.max(1000, now - (startedWallRef.current || now));
    const result: CognitiveTestResult = {
      id: `cog-stroop-${now}`,
      testType: 'stroop',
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

  const advanceOrFinish = useCallback(
    (nextIndex: number, listLength: number) => {
      pendingAdvanceIndexRef.current = null;
      lockedRef.current = true;
      if (nextIndex >= listLength) {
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
      setTrialIndex(nextIndex);
    },
    [clearTimers, finishRealTest]
  );

  // Arm per-trial omission timeout whenever trialIndex changes in active stage
  useEffect(() => {
    if ((stage !== 'practice' && stage !== 'running') || isPaused || !currentStimulus) {
      return;
    }
    if (stage === 'running' && recordedTrialIndicesRef.current.has(trialIndex)) {
      advanceOrFinish(trialIndex + 1, stimuli.length);
      return;
    }

    clearTimers();
    lockedRef.current = true;

    onsetRafRef.current = requestAnimationFrame(() => {
      if (isPausedRef.current) return;
      if (stageRef.current !== 'practice' && stageRef.current !== 'running') return;
      onsetPerfRef.current = performance.now();
      lockedRef.current = false;

      timeoutRef.current = window.setTimeout(() => {
        if (lockedRef.current || isPausedRef.current) return;
        lockedRef.current = true;
        if (stageRef.current === 'running' && !recordedTrialIndicesRef.current.has(trialIndex)) {
          recordedTrialIndicesRef.current.add(trialIndex);
          recordsRef.current.push({
            congruent: currentStimulus.congruent,
            correct: false,
            omitted: true,
            rtMs: null,
          });
        }
        setFeedback({ text: 'Tiempo agotado (omisión)', ok: false });
        pendingAdvanceIndexRef.current = trialIndex + 1;
        nextTimerRef.current = window.setTimeout(() => {
          advanceOrFinish(trialIndex + 1, stimuli.length);
        }, 450);
      }, TRIAL_TIMEOUT_MS);
    });

    return clearTimers;
  }, [advanceOrFinish, clearTimers, currentStimulus, isPaused, stage, stimuli.length, trialIndex]);

  const handleAnswer = useCallback(
    (chosenColorId: StroopColorId, source: InputMethod) => {
      if (isPausedRef.current || lockedRef.current) return;
      if (stageRef.current !== 'practice' && stageRef.current !== 'running') return;
      if (!currentStimulus) return;

      const rtMs = Math.max(1, Math.round(performance.now() - onsetPerfRef.current));
      lockedRef.current = true;
      inputMethodRef.current = source;
      clearTimers();

      const correct = chosenColorId === currentStimulus.inkColorId;
      if (stageRef.current === 'running' && !recordedTrialIndicesRef.current.has(trialIndex)) {
        recordedTrialIndicesRef.current.add(trialIndex);
        recordsRef.current.push({
          congruent: currentStimulus.congruent,
          correct,
          omitted: false,
          rtMs,
        });
      }

      pendingAdvanceIndexRef.current = trialIndex + 1;

      if (stageRef.current === 'practice') {
        const expected = STROOP_COLORS.find((c) => c.id === currentStimulus.inkColorId)?.label;
        setFeedback({
          text: correct ? `Correcto (${rtMs} ms)` : `El color de la tinta era ${expected}`,
          ok: correct,
        });
        nextTimerRef.current = window.setTimeout(() => {
          advanceOrFinish(trialIndex + 1, stimuli.length);
        }, 650);
      } else {
        setFeedback({
          text: correct ? `${rtMs} ms` : 'Error',
          ok: correct,
        });
        nextTimerRef.current = window.setTimeout(() => {
          advanceOrFinish(trialIndex + 1, stimuli.length);
        }, 280);
      }
    },
    [advanceOrFinish, clearTimers, currentStimulus, stimuli.length, trialIndex]
  );

  // Keyboard shortcuts 1..4 matching displayed button order
  useEffect(() => {
    if ((stage !== 'practice' && stage !== 'running') || isPaused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx !== -1 && buttonOrder[idx]) {
        e.preventDefault();
        handleAnswer(buttonOrder[idx].id, 'keyboard');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [buttonOrder, handleAnswer, isPaused, stage]);

  useTabVisibilityGuard(stage === 'running' && !isPaused, () => {
    clearTimers();
    setStage('interrupted');
  });

  const startPractice = () => {
    clearTimers();
    pendingAdvanceIndexRef.current = null;
    setStimuli(generateStroopTrials(PRACTICE_TRIALS));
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
    setStimuli(generateStroopTrials(totalTrials));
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
        advanceOrFinish(nextIdx, stimuli.length);
      }
    }
  }, [advanceOrFinish, clearTimers, stimuli.length]);

  if (stage === 'interrupted') {
    return (
      <InterruptedNotice
        testName="el Test Stroop"
        onRetry={() => setStage('intro')}
        onExit={onCancel}
      />
    );
  }

  if (stage === 'countdown') {
    return (
      <CountdownStage
        title="Comenzando Test Stroop"
        subtitle="Selecciona el COLOR DE LA TINTA (ignora lo que dice la palabra). Puedes usar los botones o teclas 1–4."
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
              <Palette className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                Test Stroop — Atención y control cognitivo
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Mide atención selectiva y control de interferencia al identificar el color de la tinta por encima del texto escrito (duración: 1–2 min · {totalTrials} ensayos).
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">Instrucciones</h3>
            <ul className="list-disc pl-4 space-y-1.5">
              <li>Aparecerá el nombre de un color escrito con una tinta de color igual o distinto.</li>
              <li>Debes elegir el <strong>color de la tinta</strong>, no leer la palabra.</li>
              <li>Responde con rapidez y precisión usando clic, toque o las teclas <strong>1, 2, 3, 4</strong>.</li>
              <li>Cada color incluye un símbolo geométrico distintivo para accesibilidad visual.</li>
            </ul>
          </div>

          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col items-center justify-center text-center gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Ejemplo incongruente</span>
            <div className="flex items-center gap-2 font-display text-3xl font-bold" style={{ color: '#DC2626' }}>
              <span aria-hidden="true">▲</span>
              <span>AZUL</span>
            </div>
            <span className="text-xs text-slate-600 dark:text-slate-300">
              Respuesta correcta: <strong>Rojo (▲)</strong>
            </span>
          </div>
        </div>

        <label className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 dark:border-slate-800 px-4 py-3 cursor-pointer">
          <div>
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 block">
              Ayuda visual accesible (símbolo geométrico por color)
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Acompaña cada tinta con su forma (▲ Rojo, ● Azul, ■ Verde, ◆ Ámbar) para no depender solo de tonalidades.
            </span>
          </div>
          <input
            type="checkbox"
            checked={showSymbolCue}
            onChange={(e) => setShowSymbolCue(e.target.checked)}
            className="h-4 w-4 accent-[#0F5E73]"
          />
        </label>

        <RestedSelector value={rested} onChange={setRested} />

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Incluye {PRACTICE_TRIALS} ensayos de práctica previos sin registro histórico.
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
    stimuli.length > 0 ? Math.round((trialIndex / stimuli.length) * 100) : 0;

  const wordSpec = currentStimulus
    ? STROOP_COLORS.find((c) => c.id === currentStimulus.wordColorId)
    : null;
  const inkSpec = currentStimulus
    ? STROOP_COLORS.find((c) => c.id === currentStimulus.inkColorId)
    : null;

  return (
    <div className="max-w-3xl mx-auto rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#0F5E73] dark:text-[#2DD4BF]">
            {isPractice ? 'Ronda de práctica · Stroop' : 'Test Stroop en curso'}
          </p>
          <p className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            Ensayo {Math.min(trialIndex + 1, stimuli.length)} de {stimuli.length}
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
              Test Stroop en pausa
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
            {/* Stimulus display */}
            <div className="h-44 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center gap-3">
              {wordSpec && inkSpec && (
                <div
                  className="flex items-center gap-3 font-display text-4xl sm:text-5xl font-bold tracking-wide select-none"
                  style={{ color: theme === 'dark' ? inkSpec.darkHex : inkSpec.hex }}
                  data-testid="stroop-stimulus"
                >
                  {showSymbolCue && <span aria-hidden="true">{inkSpec.symbol}</span>}
                  <span>{wordSpec.word}</span>
                </div>
              )}

              <div className="h-5">
                {feedback ? (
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
                    Elige el color de la tinta
                  </p>
                )}
              </div>
            </div>

            {/* 4 Balanced Accessible Answer Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {buttonOrder.map((color, idx) => (
                <button
                  key={color.id}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleAnswer(color.id, e.pointerType === 'touch' ? 'touch' : 'mouse');
                  }}
                  className="flex items-center justify-center gap-2.5 px-4 py-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5E73]"
                >
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold text-white shrink-0"
                    style={{ backgroundColor: color.hex }}
                    aria-hidden="true"
                  >
                    {color.symbol}
                  </span>
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {color.label}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 hidden sm:inline">
                    [{idx + 1}]
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
