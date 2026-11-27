import {
  CalibrationProfile,
  EvaluationQualityLevel,
  FacialIndicators,
  LightingQuality,
  RawFacialFrame,
} from '../types';

interface BlinkEvent {
  endedAt: number;
  durationMs: number;
  isProlonged: boolean;
}

interface FrameHistoryEntry {
  timestamp: number;
  faceDetected: boolean;
  ocularReliable: boolean;
  eyesClosed: boolean;
  headDroopDeg: number;
  headTiltDeg: number;
  headReliable: boolean;
  confidence: number;
  lightingQuality: LightingQuality;
  extremeHeadAngle: boolean;
}

const PERCLOS_WINDOW_MS = 60_000;        // 60 seconds sliding window
const BLINK_RATE_WINDOW_MS = 60_000;     // 60 seconds rolling blink rate
const PROLONGED_WINDOW_MS = 120_000;     // 2 minutes rolling prolonged closures
const YAWN_WINDOW_MS = 300_000;          // 5 minutes rolling yawns

const MIN_BLINK_DURATION_MS = 65;        // ignore 1-frame noise spikes
const PROLONGED_CLOSURE_MS = 500;        // >= 500ms distinguishes heavy eyelids from normal blink (100-380ms)
const YAWN_MIN_DURATION_MS = 1_500;      // mouth must remain wide open >= 1.5s to count as likely yawn
const YAWN_COOLDOWN_MS = 3_500;          // avoid counting the same yawn twice
const MAX_EYE_GAP_MS = 1_200;            // gaps > 1.2s reset eye closure timer (prevents tab-throttle artifacts)
const MAX_YAWN_GAP_MS = 2_200;           // gaps > 2.2s reset sustained yawn timer
const EXTREME_YAW_DEG = 32;              // lateral turn beyond +-32 deg degrades eye blendshape accuracy
const EXTREME_PITCH_DEG = 38;            // extreme vertical angle degrades eye landmark visibility

export function createEmptyFacialIndicators(isSimulated = false): FacialIndicators {
  return {
    timestamp: Date.now(),
    faceDetected: false,
    eyesClosedNow: false,
    currentClosureDurationMs: 0,
    blinkRatePerMin: 0,
    avgBlinkDurationMs: 0,
    prolongedClosuresCount: 0,
    perclos: 0,
    yawnCountRecent: 0,
    isYawningNow: false,
    headDroopDegrees: 0,
    headTiltDegrees: 0,
    headStabilityScore: 100,
    visualFatigueScore: 0,
    confidence: 0,
    detectionRatio: 0,
    sampleCount: 0,
    lightingQuality: 'unknown',
    extremeHeadAngle: false,
    qualityLevel: 'unreliable',
    qualityIssues: ['Sin lectura facial activa.'],
    isSimulated,
  };
}

/**
 * Temporal facial signal analyzer.
 * Separates normal physiological blinks from prolonged eye closures,
 * filters brief mouth openings (speech) from sustained yawns, prevents
 * frame-drop / wink / extreme-angle false positives, and computes a 3-level
 * visual evaluation quality indicator.
 */
export class FacialIndicatorAnalyzer {
  private history: FrameHistoryEntry[] = [];
  private blinks: BlinkEvent[] = [];
  private yawnTimestamps: number[] = [];

  private lastFrameTimestamp: number | null = null;
  private eyeClosedStart: number | null = null;
  private mouthOpenStart: number | null = null;
  private lastYawnRegisteredAt = 0;
  private yawnRegisteredForCurrentOpening = false;
  private smoothedVisualScore = 0;
  private hasInitialVisualScore = false;

  reset(): void {
    this.history = [];
    this.blinks = [];
    this.yawnTimestamps = [];
    this.lastFrameTimestamp = null;
    this.eyeClosedStart = null;
    this.mouthOpenStart = null;
    this.lastYawnRegisteredAt = 0;
    this.yawnRegisteredForCurrentOpening = false;
    this.smoothedVisualScore = 0;
    this.hasInitialVisualScore = false;
  }

  processFrame(frame: RawFacialFrame, calibration: CalibrationProfile): FacialIndicators {
    const now = frame.timestamp;
    const avgBlink = (frame.eyeBlinkLeft + frame.eyeBlinkRight) / 2;
    const lightingQuality: LightingQuality = frame.lightingQuality ?? 'unknown';
    const poorLighting = lightingQuality === 'low' || lightingQuality === 'overexposed';
    const extremeHeadAngle =
      frame.faceDetected &&
      frame.headPose.reliable &&
      (Math.abs(frame.headPose.yaw) > EXTREME_YAW_DEG ||
        Math.abs(frame.headPose.pitch) > EXTREME_PITCH_DEG);

    // Continuity guard: long gaps between frames (e.g. tab throttle or camera stall)
    // must NEVER be counted as continuous eye closure or yawning.
    if (this.lastFrameTimestamp !== null) {
      const gapMs = now - this.lastFrameTimestamp;
      if (gapMs > MAX_EYE_GAP_MS) {
        this.eyeClosedStart = null;
      }
      if (gapMs > MAX_YAWN_GAP_MS) {
        this.mouthOpenStart = null;
        this.yawnRegisteredForCurrentOpening = false;
      }
    }
    this.lastFrameTimestamp = now;

    // 1. Prune old window entries
    this.history = this.history.filter((entry) => now - entry.timestamp <= PERCLOS_WINDOW_MS);
    this.blinks = this.blinks.filter((b) => now - b.endedAt <= PROLONGED_WINDOW_MS);
    this.yawnTimestamps = this.yawnTimestamps.filter((ts) => now - ts <= YAWN_WINDOW_MS);

    const ocularReliable =
      frame.faceDetected &&
      frame.detectionConfidence >= 0.4 &&
      !extremeHeadAngle &&
      !poorLighting;

    // 2. Evaluate bilateral eye closure & blink events
    let eyesClosedNow = false;
    let currentClosureDurationMs = 0;

    if (ocularReliable) {
      // Hysteresis: close at threshold, reopen slightly below threshold to avoid flicker
      const reopenThreshold = Math.max(0.2, calibration.eyeClosureThreshold - 0.08);
      // Bilateral consistency guard: ignore obvious one-eye winks or unilateral shadow occlusion
      const minEye = Math.min(frame.eyeBlinkLeft, frame.eyeBlinkRight);
      const asymmetry = Math.abs(frame.eyeBlinkLeft - frame.eyeBlinkRight);
      const isBilateral =
        asymmetry <= 0.38 || minEye >= Math.max(0.18, calibration.eyeClosureThreshold - 0.16);

      const isClosed =
        this.eyeClosedStart !== null
          ? avgBlink >= reopenThreshold && isBilateral
          : avgBlink >= calibration.eyeClosureThreshold && isBilateral;

      eyesClosedNow = isClosed;

      if (isClosed) {
        if (this.eyeClosedStart === null) {
          this.eyeClosedStart = now;
        }
        currentClosureDurationMs = Math.max(0, now - this.eyeClosedStart);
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
    } else {
      // Face lost or ocular frame unreliable: never attribute to an ongoing eye closure
      this.eyeClosedStart = null;
    }

    // 3. Evaluate sustained yawn (duration-gated + cooldown-gated)
    let isYawningNow = false;
    if (ocularReliable) {
      const mouthWideOpen = frame.jawOpen >= calibration.yawnJawThreshold;
      if (mouthWideOpen) {
        if (this.mouthOpenStart === null) {
          this.mouthOpenStart = now;
          this.yawnRegisteredForCurrentOpening = false;
        }
        const openDuration = now - this.mouthOpenStart;
        if (openDuration >= YAWN_MIN_DURATION_MS) {
          isYawningNow = true;
          if (
            !this.yawnRegisteredForCurrentOpening &&
            now - this.lastYawnRegisteredAt >= YAWN_COOLDOWN_MS
          ) {
            this.yawnTimestamps.push(now);
            this.lastYawnRegisteredAt = now;
            this.yawnRegisteredForCurrentOpening = true;
          }
        }
      } else {
        this.mouthOpenStart = null;
        this.yawnRegisteredForCurrentOpening = false;
      }
    } else {
      this.mouthOpenStart = null;
      this.yawnRegisteredForCurrentOpening = false;
    }

    // 4. Evaluate head pose relative to calibrated neutral posture
    let headDroopDegrees = 0;
    let headTiltDegrees = 0;
    if (frame.faceDetected && frame.headPose.reliable) {
      // Positive pitch delta means chin/head drooping downward relative to baseline
      headDroopDegrees = Math.max(0, round1(frame.headPose.pitch - calibration.baselinePitch));
      headTiltDegrees = round1(Math.abs(frame.headPose.roll - calibration.baselineRoll));
    }

    // Store frame in sliding history
    this.history.push({
      timestamp: now,
      faceDetected: frame.faceDetected,
      ocularReliable,
      eyesClosed: eyesClosedNow,
      headDroopDeg: headDroopDegrees,
      headTiltDeg: headTiltDegrees,
      headReliable: frame.faceDetected && frame.headPose.reliable && !poorLighting,
      confidence: ocularReliable ? frame.detectionConfidence : frame.faceDetected ? Math.min(frame.detectionConfidence, 0.35) : 0,
      lightingQuality,
      extremeHeadAngle,
    });

    // 5. Compute rolling metrics strictly over reliable ocular frames
    const validFrames = this.history.filter((h) => h.ocularReliable);
    const facePresentFrames = this.history.filter((h) => h.faceDetected);
    const detectionRatio =
      this.history.length > 0 ? round2(validFrames.length / this.history.length) : 0;

    // PERCLOS: percentage of reliable ocular frames in last 60s with eyes closed
    const closedFramesCount = validFrames.filter((h) => h.eyesClosed).length;
    const perclos =
      validFrames.length > 0 ? round1((closedFramesCount / validFrames.length) * 100) : 0;

    // Blink rate (per minute) computed over actual observed time span (min 15s floor to avoid startup spikes)
    const recentBlinks = this.blinks.filter((b) => now - b.endedAt <= BLINK_RATE_WINDOW_MS);
    const windowSpanMs =
      this.history.length >= 2
        ? Math.max(15_000, now - this.history[0].timestamp)
        : 60_000;
    const blinkRatePerMin = round1((recentBlinks.length / windowSpanMs) * 60_000);

    // Average blink duration
    const avgBlinkDurationMs =
      recentBlinks.length > 0
        ? Math.round(
            recentBlinks.reduce((acc, b) => acc + b.durationMs, 0) / recentBlinks.length
          )
        : 0;

    // Count prolonged closures (completed in last 2 min + active prolonged closure)
    const completedProlonged = this.blinks.filter((b) => b.isProlonged).length;
    const activeProlongedBonus = currentClosureDurationMs >= PROLONGED_CLOSURE_MS ? 1 : 0;
    const prolongedClosuresCount = completedProlonged + activeProlongedBonus;

    // Head stability score (0..100, lower when drooping persistently or tilting excessively)
    const reliablePoseFrames = facePresentFrames.filter((h) => h.headReliable);
    let headStabilityScore = 100;
    if (reliablePoseFrames.length > 0) {
      const avgDroop =
        reliablePoseFrames.reduce((acc, h) => acc + h.headDroopDeg, 0) /
        reliablePoseFrames.length;
      const avgTilt =
        reliablePoseFrames.reduce((acc, h) => acc + h.headTiltDeg, 0) /
        reliablePoseFrames.length;
      const droopPenalty = Math.min(55, Math.max(0, (avgDroop - 7) * 3.2));
      const tiltPenalty = Math.min(25, Math.max(0, (avgTilt - 10) * 1.8));
      headStabilityScore = Math.round(clamp(100 - droopPenalty - tiltPenalty, 0, 100));
    }

    // 6. Compose visual fatigue sub-score (0..100) — preserves existing orientative weights
    const perclosComponent = clamp(((perclos - 10) / 28) * 42, 0, 42);
    const liveClosureBonus =
      currentClosureDurationMs >= 1_200 ? 12 : currentClosureDurationMs >= PROLONGED_CLOSURE_MS ? 6 : 0;
    const prolongedComponent = clamp(completedProlonged * 7 + liveClosureBonus, 0, 28);

    let blinkComponent = 0;
    if (avgBlinkDurationMs > 280) {
      blinkComponent += clamp(((avgBlinkDurationMs - 280) / 220) * 7, 0, 7);
    }
    if (windowSpanMs >= 20_000 && validFrames.length >= 20) {
      if (blinkRatePerMin < 6) {
        blinkComponent += 5;
      } else if (blinkRatePerMin > 28) {
        blinkComponent += clamp(((blinkRatePerMin - 28) / 14) * 5, 0, 5);
      }
    }

    const yawnComponent = clamp(this.yawnTimestamps.length * 5.5 + (isYawningNow ? 3 : 0), 0, 16);
    const headComponent = clamp(((100 - headStabilityScore) / 100) * 12, 0, 12);

    const rawVisualScore = clamp(
      perclosComponent + prolongedComponent + blinkComponent + yawnComponent + headComponent,
      0,
      100
    );

    // Smooth visual fatigue score to eliminate frame-by-frame jitter
    if (!this.hasInitialVisualScore && validFrames.length >= 5) {
      this.smoothedVisualScore = rawVisualScore;
      this.hasInitialVisualScore = true;
    } else if (validFrames.length >= 5 && ocularReliable) {
      const alpha = 0.18;
      this.smoothedVisualScore =
        this.smoothedVisualScore * (1 - alpha) + rawVisualScore * alpha;
    }

    // 7. Compute confidence (0..1) and explicit 3-tier quality diagnostics
    const avgFrameConf =
      validFrames.length > 0
        ? validFrames.reduce((acc, h) => acc + h.confidence, 0) / validFrames.length
        : 0;
    const sampleMaturity = clamp(validFrames.length / 25, 0, 1);
    const calibrationFactor = calibration.completed ? 1 : 0.45;
    const lightingFactor = poorLighting ? 0.4 : 1;
    const angleFactor = extremeHeadAngle ? 0.45 : 1;

    const confidence = ocularReliable
      ? round2(
          clamp(
            detectionRatio * avgFrameConf * sampleMaturity * calibrationFactor * lightingFactor * angleFactor,
            0,
            1
          )
        )
      : round2(clamp(detectionRatio * 0.35, 0, 0.35));

    const qualityIssues: string[] = [];
    if (!frame.faceDetected) {
      qualityIssues.push('No se detecta el rostro en este momento.');
    }
    if (lightingQuality === 'low') {
      qualityIssues.push('Iluminación insuficiente frente a la cámara.');
    } else if (lightingQuality === 'overexposed') {
      qualityIssues.push('Contraluz intenso o exceso de brillo sobre el rostro.');
    }
    if (extremeHeadAngle) {
      qualityIssues.push('Ángulo de cabeza demasiado girado para medir parpadeos con fiabilidad.');
    }
    if (frame.faceCentered === false && frame.faceDetected) {
      qualityIssues.push('El rostro está demasiado cerca del borde del encuadre.');
    }
    if (!calibration.completed) {
      qualityIssues.push('Calibración individual aún en curso.');
    }
    if (this.history.length >= 10 && detectionRatio < 0.7) {
      qualityIssues.push(
        `Continuidad baja de muestras faciales (${Math.round(detectionRatio * 100)} % válidas).`
      );
    }
    if (validFrames.length < 15) {
      qualityIssues.push('Muestras todavía insuficientes para estabilizar los indicadores visuales.');
    }

    let qualityLevel: EvaluationQualityLevel;
    if (
      !frame.faceDetected ||
      poorLighting ||
      confidence < 0.45 ||
      validFrames.length < 10 ||
      (this.history.length >= 10 && detectionRatio < 0.5)
    ) {
      qualityLevel = 'unreliable';
    } else if (
      !calibration.completed ||
      extremeHeadAngle ||
      confidence < 0.72 ||
      validFrames.length < 20 ||
      detectionRatio < 0.75
    ) {
      qualityLevel = 'partial';
    } else {
      qualityLevel = 'valid';
    }

    return {
      timestamp: now,
      faceDetected: frame.faceDetected,
      eyesClosedNow,
      currentClosureDurationMs,
      blinkRatePerMin,
      avgBlinkDurationMs,
      prolongedClosuresCount,
      perclos,
      yawnCountRecent: this.yawnTimestamps.length,
      isYawningNow,
      headDroopDegrees,
      headTiltDegrees,
      headStabilityScore,
      visualFatigueScore: Math.round(clamp(this.smoothedVisualScore, 0, 100)),
      confidence,
      detectionRatio,
      sampleCount: validFrames.length,
      lightingQuality,
      extremeHeadAngle,
      qualityLevel,
      qualityIssues,
      isSimulated: false,
    };
  }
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
