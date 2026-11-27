import {
  CalibrationProfile,
  EvaluationQualityLevel,
  FacialIndicators,
  LightingQuality,
  RawFacialFrame,
  TimedFacialEvaluationRecord,
  TimedFacialProgress,
} from '../types';
import { toLocalDateISO } from '../utils/formatters';
import { FacialIndicatorAnalyzer, createEmptyFacialIndicators } from './facialIndicatorAnalyzer';

/**
 * 2-minute timed facial evaluation duration (120 seconds).
 * Explicitly a PAUSA product design decision, NOT a clinically validated protocol.
 */
export const TIMED_FACIAL_DURATION_MS = 120_000;

export const TIMED_FACIAL_DESIGN_NOTE =
  'La duración de 2 minutos es una decisión de diseño de PAUSA para equilibrar comodidad y observación visual; no constituye una duración clínicamente validada.';

// Reliability thresholds scaled cleanly to evaluation duration
export const MIN_TIMED_VALID_RATIO = 0.45;
export const GOOD_TIMED_VALID_RATIO = 0.70;
export const MIN_VALID_SAMPLES_PER_MINUTE = 60; // ~1 valid frame/sec minimum (target loop is ~10 FPS = 600/min)
export const GOOD_VALID_SAMPLES_PER_MINUTE = 150;

const MAX_EYE_GAP_MS = 1_200;
const MAX_YAWN_GAP_MS = 2_200;
const EXTREME_YAW_DEG = 32;
const EXTREME_PITCH_DEG = 38;
const MIN_BLINK_DURATION_MS = 65;
const PROLONGED_CLOSURE_MS = 500;
const YAWN_MIN_DURATION_MS = 1_500;
const YAWN_COOLDOWN_MS = 3_500;

interface ValidSampleEntry {
  timestamp: number;
  eyesClosed: boolean;
  headDroopDeg: number;
  headTiltDeg: number;
  headReliable: boolean;
  confidence: number;
}

interface TimedBlink {
  endedAt: number;
  durationMs: number;
  isProlonged: boolean;
}

export interface TimedFacialFinalizeOutput {
  indicators: FacialIndicators;
  qualityLevel: EvaluationQualityLevel;
  qualityReasons: string[];
  isReliable: boolean;
  totalFrames: number;
  validFrames: number;
  discardedFrames: number;
  validRatio: number;
  interruptionCount: number;
  calibrated: boolean;
  durationMs: number;
  plannedDurationMs: number;
}

/**
 * Pure, deterministic accumulator for a timed 2-minute facial evaluation.
 * - Continuously validates each frame (face presence, confidence, lighting, head angle).
 * - Discards invalid frames without letting them pollute metrics.
 * - Resets active ocular closure and yawn timers on interruptions (tab hidden, camera loss, gaps > 1.2s)
 *   so interruptions NEVER count as fatigue signals.
 * - Finalizes strictly from valid samples; if reliable samples are insufficient, marks as unreliable.
 */
export class TimedFacialEvaluator {
  private active = false;
  private startedAt = 0;
  private plannedDurationMs = TIMED_FACIAL_DURATION_MS;

  private totalFrames = 0;
  private discardedFrames = 0;
  private interruptionCount = 0;
  private noFaceFrames = 0;
  private poorLightingFrames = 0;
  private extremeAngleFrames = 0;
  private offCenterFrames = 0;

  private validSamples: ValidSampleEntry[] = [];
  private blinks: TimedBlink[] = [];
  private yawnTimestamps: number[] = [];

  private lastFrameTimestamp: number | null = null;
  private eyeClosedStart: number | null = null;
  private mouthOpenStart: number | null = null;
  private lastYawnRegisteredAt = 0;
  private yawnRegisteredForOpening = false;
  private calibratedAtFinish = false;

  // Also keep a live analyzer reference if needed for instant feedback
  private liveAnalyzer = new FacialIndicatorAnalyzer();

  start(nowMs: number, durationMs = TIMED_FACIAL_DURATION_MS): TimedFacialProgress {
    this.reset();
    this.active = true;
    this.startedAt = nowMs;
    this.plannedDurationMs = Math.max(5_000, durationMs);
    return this.getProgress(nowMs, false, 'unreliable', []);
  }

  reset(): void {
    this.active = false;
    this.startedAt = 0;
    this.plannedDurationMs = TIMED_FACIAL_DURATION_MS;
    this.totalFrames = 0;
    this.discardedFrames = 0;
    this.interruptionCount = 0;
    this.noFaceFrames = 0;
    this.poorLightingFrames = 0;
    this.extremeAngleFrames = 0;
    this.offCenterFrames = 0;
    this.validSamples = [];
    this.blinks = [];
    this.yawnTimestamps = [];
    this.lastFrameTimestamp = null;
    this.eyeClosedStart = null;
    this.mouthOpenStart = null;
    this.lastYawnRegisteredAt = 0;
    this.yawnRegisteredForOpening = false;
    this.calibratedAtFinish = false;
    this.liveAnalyzer.reset();
  }

  isRunning(): boolean {
    return this.active;
  }

  getStartedAt(): number {
    return this.startedAt;
  }

  getPlannedDurationMs(): number {
    return this.plannedDurationMs;
  }

  /**
   * Called on visibilitychange (tab hidden) or camera signal interruption.
   * Immediately clears active eye-closure/yawn timers so browser pauses NEVER inflate fatigue.
   */
  recordInterruption(): void {
    if (!this.active) return;
    this.interruptionCount += 1;
    this.eyeClosedStart = null;
    this.mouthOpenStart = null;
    this.yawnRegisteredForOpening = false;
    this.lastFrameTimestamp = null;
  }

  processFrame(
    frame: RawFacialFrame,
    calibration: CalibrationProfile
  ): { progress: TimedFacialProgress; liveIndicators: FacialIndicators } {
    const liveIndicators = this.liveAnalyzer.processFrame(frame, calibration);
    const now = frame.timestamp;

    if (!this.active) {
      return {
        progress: this.getProgress(now, frame.faceDetected, liveIndicators.qualityLevel ?? 'unreliable', liveIndicators.qualityIssues ?? []),
        liveIndicators,
      };
    }

    if (calibration.completed) {
      this.calibratedAtFinish = true;
    }

    // Continuity guard: long gaps reset ongoing closure/yawn timers and count as an interruption
    if (this.lastFrameTimestamp !== null) {
      const gapMs = now - this.lastFrameTimestamp;
      if (gapMs > MAX_EYE_GAP_MS) {
        this.eyeClosedStart = null;
        this.interruptionCount += 1;
      }
      if (gapMs > MAX_YAWN_GAP_MS) {
        this.mouthOpenStart = null;
        this.yawnRegisteredForOpening = false;
      }
    }
    this.lastFrameTimestamp = now;
    this.totalFrames += 1;

    const lightingQuality: LightingQuality = frame.lightingQuality ?? 'unknown';
    const poorLighting = lightingQuality === 'low' || lightingQuality === 'overexposed';
    const extremeHeadAngle =
      frame.faceDetected &&
      frame.headPose.reliable &&
      (Math.abs(frame.headPose.yaw) > EXTREME_YAW_DEG ||
        Math.abs(frame.headPose.pitch) > EXTREME_PITCH_DEG);
    const offCenter = frame.faceDetected && frame.faceCentered === false;

    const isValidFrame =
      frame.faceDetected &&
      frame.detectionConfidence >= 0.4 &&
      !poorLighting &&
      !extremeHeadAngle;

    if (!isValidFrame) {
      this.discardedFrames += 1;
      if (!frame.faceDetected) this.noFaceFrames += 1;
      if (poorLighting) this.poorLightingFrames += 1;
      if (extremeHeadAngle) this.extremeAngleFrames += 1;
      if (offCenter) this.offCenterFrames += 1;
      // Never attribute discarded frames to eye closure or yawning
      this.eyeClosedStart = null;
      this.mouthOpenStart = null;
      this.yawnRegisteredForOpening = false;

      return {
        progress: this.getProgress(
          now,
          frame.faceDetected,
          liveIndicators.qualityLevel ?? 'unreliable',
          liveIndicators.qualityIssues ?? []
        ),
        liveIndicators,
      };
    }

    if (offCenter) {
      this.offCenterFrames += 1;
    }

    // Bilateral ocular evaluation strictly on valid frames
    const avgBlink = (frame.eyeBlinkLeft + frame.eyeBlinkRight) / 2;
    const reopenThreshold = Math.max(0.2, calibration.eyeClosureThreshold - 0.08);
    const minEye = Math.min(frame.eyeBlinkLeft, frame.eyeBlinkRight);
    const asymmetry = Math.abs(frame.eyeBlinkLeft - frame.eyeBlinkRight);
    const isBilateral =
      asymmetry <= 0.38 || minEye >= Math.max(0.18, calibration.eyeClosureThreshold - 0.16);

    const isClosed =
      this.eyeClosedStart !== null
        ? avgBlink >= reopenThreshold && isBilateral
        : avgBlink >= calibration.eyeClosureThreshold && isBilateral;

    if (isClosed) {
      if (this.eyeClosedStart === null) {
        this.eyeClosedStart = now;
      }
    } else if (this.eyeClosedStart !== null) {
      const durationMs = Math.max(0, now - this.eyeClosedStart);
      this.eyeClosedStart = null;
      if (durationMs >= MIN_BLINK_DURATION_MS && durationMs <= 8_000) {
        this.blinks.push({
          endedAt: now,
          durationMs,
          isProlonged: durationMs >= PROLONGED_CLOSURE_MS,
        });
      }
    }

    // Sustained yawn evaluation strictly on valid frames
    const mouthWideOpen = frame.jawOpen >= calibration.yawnJawThreshold;
    if (mouthWideOpen) {
      if (this.mouthOpenStart === null) {
        this.mouthOpenStart = now;
        this.yawnRegisteredForOpening = false;
      }
      if (
        now - this.mouthOpenStart >= YAWN_MIN_DURATION_MS &&
        !this.yawnRegisteredForOpening &&
        now - this.lastYawnRegisteredAt >= YAWN_COOLDOWN_MS
      ) {
        this.yawnTimestamps.push(now);
        this.lastYawnRegisteredAt = now;
        this.yawnRegisteredForOpening = true;
      }
    } else {
      this.mouthOpenStart = null;
      this.yawnRegisteredForOpening = false;
    }

    const headDroopDeg =
      frame.headPose.reliable
        ? Math.max(0, round1(frame.headPose.pitch - calibration.baselinePitch))
        : 0;
    const headTiltDeg =
      frame.headPose.reliable
        ? round1(Math.abs(frame.headPose.roll - calibration.baselineRoll))
        : 0;

    this.validSamples.push({
      timestamp: now,
      eyesClosed: isClosed,
      headDroopDeg,
      headTiltDeg,
      headReliable: frame.headPose.reliable,
      confidence: frame.detectionConfidence,
    });

    return {
      progress: this.getProgress(
        now,
        frame.faceDetected,
        liveIndicators.qualityLevel ?? 'partial',
        liveIndicators.qualityIssues ?? []
      ),
      liveIndicators,
    };
  }

  getProgress(
    nowMs: number,
    faceDetected: boolean,
    currentQualityLevel: EvaluationQualityLevel,
    currentIssues: string[]
  ): TimedFacialProgress {
    const elapsedMs = this.active ? Math.max(0, nowMs - this.startedAt) : 0;
    const remainingMs = this.active
      ? Math.max(0, this.plannedDurationMs - elapsedMs)
      : this.plannedDurationMs;
    const remainingSeconds = Math.ceil(remainingMs / 1000);
    const progressPct = this.active
      ? Math.min(100, Math.round((elapsedMs / this.plannedDurationMs) * 100))
      : 0;
    const validFrames = this.validSamples.length;
    const validRatio =
      this.totalFrames > 0 ? round2(validFrames / this.totalFrames) : 0;

    let positioningHint = 'Mantén tu rostro centrado frente a la cámara con buena iluminación frontal.';
    if (!faceDetected) {
      positioningHint =
        'No se detecta tu rostro. Colócate frente a la cámara (los fotogramas sin rostro se descartan).';
    } else if (currentIssues.some((i) => i.toLowerCase().includes('iluminación') || i.toLowerCase().includes('contraluz'))) {
      positioningHint = 'Mejora la iluminación frontal o evita contraluz intenso detrás de ti.';
    } else if (currentIssues.some((i) => i.toLowerCase().includes('ángulo'))) {
      positioningHint = 'Mira de frente a la pantalla para medir parpadeos con fiabilidad.';
    } else if (currentQualityLevel === 'valid') {
      positioningHint = 'Posición y luz adecuadas. Sigue mirando con naturalidad hasta finalizar el temporizador.';
    }

    return {
      status: this.active ? 'running' : 'idle',
      durationMs: this.plannedDurationMs,
      elapsedMs,
      remainingMs,
      remainingSeconds,
      progressPct,
      totalFrames: this.totalFrames,
      validFrames,
      discardedFrames: this.discardedFrames,
      validRatio,
      interruptionCount: this.interruptionCount,
      currentFaceDetected: faceDetected,
      currentQualityLevel,
      positioningHint,
      currentIssues,
      readyToFinish: this.active && remainingMs <= 0,
    };
  }

  /**
   * Computes the final facial evaluation summary strictly from valid samples collected
   * during the timed window. If insufficient reliable samples exist, forces qualityLevel = 'unreliable'
   * and NEVER produces a normal/rested conclusion.
   */
  finalize(nowMs: number, calibration: CalibrationProfile): TimedFacialFinalizeOutput {
    const durationMs = this.startedAt > 0 ? Math.max(1_000, nowMs - this.startedAt) : this.plannedDurationMs;
    const calibrated = this.calibratedAtFinish || calibration.completed;
    const validFrames = this.validSamples.length;
    const totalFrames = this.totalFrames;
    const discardedFrames = this.discardedFrames;
    const validRatio = totalFrames > 0 ? round2(validFrames / totalFrames) : 0;

    // Scale minimum sample count cleanly with planned duration (e.g. 2 min -> min 120 valid frames)
    const durationMinutes = Math.max(0.25, this.plannedDurationMs / 60_000);
    const minRequiredValidFrames = Math.max(20, Math.round(MIN_VALID_SAMPLES_PER_MINUTE * durationMinutes));
    const goodValidFrames = Math.max(40, Math.round(GOOD_VALID_SAMPLES_PER_MINUTE * durationMinutes));

    const qualityReasons: string[] = [];
    if (totalFrames === 0 || validFrames === 0) {
      qualityReasons.push('No se obtuvieron muestras faciales válidas durante la evaluación.');
    } else {
      if (validFrames < minRequiredValidFrames) {
        qualityReasons.push(
          `Muestras válidas insuficientes (${validFrames} de al menos ${minRequiredValidFrames} requeridas en ${Math.round(this.plannedDurationMs / 1000)} s).`
        );
      }
      if (validRatio < MIN_TIMED_VALID_RATIO) {
        qualityReasons.push(
          `Demasiados fotogramas descartados (solo ${Math.round(validRatio * 100)} % de muestras válidas).`
        );
      }
      if (this.noFaceFrames > totalFrames * 0.25) {
        qualityReasons.push('El rostro se perdió de encuadre durante una parte importante de la evaluación.');
      }
      if (this.poorLightingFrames > totalFrames * 0.2) {
        qualityReasons.push('La iluminación fue insuficiente o hubo contraluz excesivo en varios tramos.');
      }
      if (this.extremeAngleFrames > totalFrames * 0.2) {
        qualityReasons.push('El ángulo lateral o vertical de la cabeza dificultó el seguimiento ocular.');
      }
      if (this.interruptionCount >= 3) {
        qualityReasons.push(
          `Se produjeron ${this.interruptionCount} interrupciones o pausas del navegador (descartadas para no falsear resultados).`
        );
      }
      if (!calibrated) {
        qualityReasons.push('La calibración facial individual no llegó a completarse.');
      }
    }

    const isReliable =
      validFrames >= minRequiredValidFrames && validRatio >= MIN_TIMED_VALID_RATIO;

    let qualityLevel: EvaluationQualityLevel;
    if (!isReliable) {
      qualityLevel = 'unreliable';
    } else if (
      !calibrated ||
      validRatio < GOOD_TIMED_VALID_RATIO ||
      validFrames < goodValidFrames
    ) {
      qualityLevel = 'partial';
    } else {
      qualityLevel = 'valid';
    }

    // If unreliable, emit an explicit unreliable FacialIndicators snapshot (confidence <= 0.30, never normal)
    if (!isReliable) {
      const empty = createEmptyFacialIndicators(false);
      this.active = false;
      return {
        indicators: {
          ...empty,
          timestamp: nowMs,
          faceDetected: validFrames > 0,
          confidence: round2(clamp(validRatio * 0.3, 0, 0.3)),
          detectionRatio: validRatio,
          sampleCount: validFrames,
          qualityLevel: 'unreliable',
          qualityIssues:
            qualityReasons.length > 0
              ? qualityReasons
              : ['No se alcanzó una cantidad suficiente de muestras fiables.'],
          isSimulated: false,
        },
        qualityLevel: 'unreliable',
        qualityReasons:
          qualityReasons.length > 0
            ? qualityReasons
            : ['No se alcanzó una cantidad suficiente de muestras fiables.'],
        isReliable: false,
        totalFrames,
        validFrames,
        discardedFrames,
        validRatio,
        interruptionCount: this.interruptionCount,
        calibrated,
        durationMs,
        plannedDurationMs: this.plannedDurationMs,
      };
    }

    // Compute aggregated indicators strictly over validSamples
    const closedCount = this.validSamples.filter((s) => s.eyesClosed).length;
    const perclos = round1((closedCount / validFrames) * 100);

    // Effective valid observation minutes (proportional to validRatio * actual duration)
    const effectiveObservationMinutes = Math.max(
      0.25,
      (durationMs / 60_000) * clamp(validRatio, 0.35, 1)
    );
    const blinkRatePerMin = round1(this.blinks.length / effectiveObservationMinutes);
    const avgBlinkDurationMs =
      this.blinks.length > 0
        ? Math.round(
            this.blinks.reduce((acc, b) => acc + b.durationMs, 0) / this.blinks.length
          )
        : 0;
    const prolongedClosuresCount = this.blinks.filter((b) => b.isProlonged).length;
    const yawnCountRecent = this.yawnTimestamps.length;

    const reliablePose = this.validSamples.filter((s) => s.headReliable);
    let headDroopDegrees = 0;
    let headTiltDegrees = 0;
    let headStabilityScore = 100;
    if (reliablePose.length > 0) {
      headDroopDegrees = round1(
        reliablePose.reduce((acc, s) => acc + s.headDroopDeg, 0) / reliablePose.length
      );
      headTiltDegrees = round1(
        reliablePose.reduce((acc, s) => acc + s.headTiltDeg, 0) / reliablePose.length
      );
      const droopPenalty = Math.min(55, Math.max(0, (headDroopDegrees - 7) * 3.2));
      const tiltPenalty = Math.min(25, Math.max(0, (headTiltDegrees - 10) * 1.8));
      headStabilityScore = Math.round(clamp(100 - droopPenalty - tiltPenalty, 0, 100));
    }

    // Same visual fatigue sub-score formula as FacialIndicatorAnalyzer (transparent & consistent)
    const perclosComponent = clamp(((perclos - 10) / 28) * 42, 0, 42);
    const prolongedComponent = clamp(prolongedClosuresCount * 7, 0, 28);
    let blinkComponent = 0;
    if (avgBlinkDurationMs > 280) {
      blinkComponent += clamp(((avgBlinkDurationMs - 280) / 220) * 7, 0, 7);
    }
    if (blinkRatePerMin < 6) {
      blinkComponent += 5;
    } else if (blinkRatePerMin > 28) {
      blinkComponent += clamp(((blinkRatePerMin - 28) / 14) * 5, 0, 5);
    }
    const yawnComponent = clamp(yawnCountRecent * 5.5, 0, 16);
    const headComponent = clamp(((100 - headStabilityScore) / 100) * 12, 0, 12);

    const visualFatigueScore = Math.round(
      clamp(
        perclosComponent + prolongedComponent + blinkComponent + yawnComponent + headComponent,
        0,
        100
      )
    );

    const avgFrameConf =
      this.validSamples.reduce((acc, s) => acc + s.confidence, 0) / validFrames;
    const calFactor = calibrated ? 1 : 0.7;
    const confidence = round2(clamp(validRatio * avgFrameConf * calFactor, 0.48, 0.96));

    const indicators: FacialIndicators = {
      timestamp: nowMs,
      faceDetected: true,
      eyesClosedNow: false,
      currentClosureDurationMs: 0,
      blinkRatePerMin,
      avgBlinkDurationMs,
      prolongedClosuresCount,
      perclos,
      yawnCountRecent,
      isYawningNow: false,
      headDroopDegrees,
      headTiltDegrees,
      headStabilityScore,
      visualFatigueScore,
      confidence,
      detectionRatio: validRatio,
      sampleCount: validFrames,
      lightingQuality: 'good',
      extremeHeadAngle: false,
      qualityLevel,
      qualityIssues: qualityReasons,
      isSimulated: false,
    };

    this.active = false;

    return {
      indicators,
      qualityLevel,
      qualityReasons,
      isReliable: true,
      totalFrames,
      validFrames,
      discardedFrames,
      validRatio,
      interruptionCount: this.interruptionCount,
      calibrated,
      durationMs,
      plannedDurationMs: this.plannedDurationMs,
    };
  }
}

export function buildTimedFacialRecord(params: {
  id?: string;
  startedAt: number;
  completedAt: number;
  finalized: TimedFacialFinalizeOutput;
  actionState: TimedFacialEvaluationRecord['actionState'];
  stateLabel: string;
  fatigueScore: number | null;
  isSimulated: boolean;
  linkedSessionId?: string;
}): TimedFacialEvaluationRecord {
  const { startedAt, completedAt, finalized } = params;
  return {
    id: params.id ?? `fac-${completedAt}-${Math.random().toString(36).slice(2, 6)}`,
    dateISO: toLocalDateISO(new Date(completedAt)),
    startedAt,
    completedAt,
    durationMs: finalized.durationMs,
    plannedDurationMs: finalized.plannedDurationMs,
    completed: true,
    cancelled: false,
    isSimulated: params.isSimulated,
    totalFrames: finalized.totalFrames,
    validFrames: finalized.validFrames,
    discardedFrames: finalized.discardedFrames,
    validRatio: finalized.validRatio,
    interruptionCount: finalized.interruptionCount,
    calibrated: finalized.calibrated,
    qualityLevel: finalized.qualityLevel,
    qualityReasons: finalized.qualityReasons,
    isReliable: finalized.isReliable,
    indicators: {
      ...finalized.indicators,
      isSimulated: params.isSimulated,
    },
    actionState: params.actionState,
    stateLabel: params.stateLabel,
    fatigueScore: params.fatigueScore,
    linkedSessionId: params.linkedSessionId,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
