import { CalibrationProfile, HeadPose, RawFacialFrame } from '../types';

export const DEFAULT_TARGET_CALIBRATION_SAMPLES = 30;

export function createInitialCalibrationProfile(
  targetSamples = DEFAULT_TARGET_CALIBRATION_SAMPLES
): CalibrationProfile {
  return {
    completed: false,
    progress: 0,
    sampleCount: 0,
    targetSamples,
    baselineBlinkScore: 0.12,
    eyeClosureThreshold: 0.48,
    baselineJawOpen: 0.05,
    yawnJawThreshold: 0.42,
    baselinePitch: 0,
    baselineRoll: 0,
    calibratedAt: null,
  };
}

/**
 * Extracts approximate Euler head orientation angles (pitch, yaw, roll in degrees)
 * from MediaPipe's 4x4 facial transformation matrix (column-major).
 */
export function extractHeadPoseFromMatrix(matrix: ArrayLike<number> | undefined | null): HeadPose {
  if (!matrix || matrix.length < 16) {
    return { pitch: 0, yaw: 0, roll: 0, reliable: false };
  }

  // MediaPipe returns a column-major 4x4 matrix:
  // [ r00, r10, r20, 0,  r01, r11, r21, 0,  r02, r12, r22, 0,  tx, ty, tz, 1 ]
  const r00 = matrix[0];
  const r10 = matrix[1];
  const r20 = matrix[2];
  const r11 = matrix[5];
  const r21 = matrix[6];
  const r22 = matrix[10];

  if (
    !Number.isFinite(r00) ||
    !Number.isFinite(r10) ||
    !Number.isFinite(r20) ||
    !Number.isFinite(r11) ||
    !Number.isFinite(r21) ||
    !Number.isFinite(r22)
  ) {
    return { pitch: 0, yaw: 0, roll: 0, reliable: false };
  }

  const sy = Math.sqrt(r00 * r00 + r10 * r10);
  const singular = sy < 1e-6;

  let pitchRad: number;
  let yawRad: number;
  let rollRad: number;

  if (!singular) {
    pitchRad = Math.atan2(r21, r22);
    yawRad = Math.atan2(-r20, sy);
    rollRad = Math.atan2(r10, r00);
  } else {
    pitchRad = Math.atan2(-matrix[9], r11);
    yawRad = Math.atan2(-r20, sy);
    rollRad = 0;
  }

  const radToDeg = 180 / Math.PI;
  const pitch = clamp(pitchRad * radToDeg, -60, 60);
  const yaw = clamp(yawRad * radToDeg, -75, 75);
  const roll = clamp(rollRad * radToDeg, -60, 60);

  return {
    pitch: round1(pitch),
    yaw: round1(yaw),
    roll: round1(roll),
    reliable: true,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

/**
 * Collects normal resting facial readings during the calibration stage
 * and computes individualized thresholds resistant to stray blinks.
 */
export class FacialCalibrator {
  private readonly targetSamples: number;
  private blinkSamples: number[] = [];
  private jawSamples: number[] = [];
  private pitchSamples: number[] = [];
  private rollSamples: number[] = [];
  private profile: CalibrationProfile;

  constructor(targetSamples = DEFAULT_TARGET_CALIBRATION_SAMPLES) {
    this.targetSamples = Math.max(10, targetSamples);
    this.profile = createInitialCalibrationProfile(this.targetSamples);
  }

  reset(): CalibrationProfile {
    this.blinkSamples = [];
    this.jawSamples = [];
    this.pitchSamples = [];
    this.rollSamples = [];
    this.profile = createInitialCalibrationProfile(this.targetSamples);
    return this.getProfile();
  }

  getProfile(): CalibrationProfile {
    return { ...this.profile };
  }

  /**
   * Feeds a frame during calibration. Ignores frames without a reliable face
   * or extreme mid-yawn frames so the resting baseline stays clean.
   */
  addSample(frame: RawFacialFrame): CalibrationProfile {
    if (this.profile.completed) {
      return this.getProfile();
    }

    if (!frame.faceDetected || frame.detectionConfidence < 0.45) {
      return this.getProfile();
    }

    // Reject frames with poor lighting, clipped framing, or strong lateral head turn
    // so resting baseline reflects clear, frontal observation.
    if (frame.lightingQuality === 'low' || frame.lightingQuality === 'overexposed') {
      return this.getProfile();
    }
    if (frame.faceCentered === false) {
      return this.getProfile();
    }
    if (frame.headPose.reliable && Math.abs(frame.headPose.yaw) > 24) {
      return this.getProfile();
    }

    const avgBlink = (frame.eyeBlinkLeft + frame.eyeBlinkRight) / 2;
    // Filter out obvious mid-blink closures (> 0.65) or wide mouth openings (> 0.5)
    // unless we have very few samples and need to accept whatever is consistent.
    if (avgBlink > 0.68 || frame.jawOpen > 0.55) {
      return this.getProfile();
    }

    this.blinkSamples.push(clamp(avgBlink, 0, 1));
    this.jawSamples.push(clamp(frame.jawOpen, 0, 1));

    if (frame.headPose.reliable) {
      this.pitchSamples.push(frame.headPose.pitch);
      this.rollSamples.push(frame.headPose.roll);
    }

    const sampleCount = this.blinkSamples.length;
    const progress = Math.min(100, Math.round((sampleCount / this.targetSamples) * 100));

    if (sampleCount >= this.targetSamples) {
      // Use 35th percentile for open-eye baseline so occasional slow blinks don't inflate it
      const baselineBlinkScore = round3(percentile(this.blinkSamples, 0.35));
      const baselineJawOpen = round3(percentile(this.jawSamples, 0.5));
      const baselinePitch =
        this.pitchSamples.length > 0 ? round1(percentile(this.pitchSamples, 0.5)) : 0;
      const baselineRoll =
        this.rollSamples.length > 0 ? round1(percentile(this.rollSamples, 0.5)) : 0;

      // Individualized thresholds bounded to safe ergonomic ranges
      const eyeClosureThreshold = round3(clamp(baselineBlinkScore + 0.34, 0.38, 0.64));
      const yawnJawThreshold = round3(clamp(baselineJawOpen + 0.32, 0.36, 0.65));

      this.profile = {
        completed: true,
        progress: 100,
        sampleCount,
        targetSamples: this.targetSamples,
        baselineBlinkScore,
        eyeClosureThreshold,
        baselineJawOpen,
        yawnJawThreshold,
        baselinePitch,
        baselineRoll,
        calibratedAt: frame.timestamp,
      };
    } else {
      this.profile = {
        ...this.profile,
        sampleCount,
        progress,
      };
    }

    return this.getProfile();
  }
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
