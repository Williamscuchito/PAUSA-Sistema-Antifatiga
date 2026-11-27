import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { extractHeadPoseFromMatrix } from '../algorithms/facialCalibration';
import { RawFacialFrame } from '../types';

const WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// Eye & mouth landmark indices (MediaPipe 468-point Face Mesh) for geometric backup
const LEFT_EYE_IDX = [33, 160, 158, 133, 153, 144] as const;
const RIGHT_EYE_IDX = [362, 385, 387, 263, 373, 380] as const;

export interface MediaPipeInitResult {
  ok: boolean;
  delegate: 'GPU' | 'CPU' | null;
  errorMessage: string | null;
}

/**
 * Local-only MediaPipe Face Landmarker wrapper.
 * Extracts eyeBlinkLeft, eyeBlinkRight, jawOpen blendshapes, eye/mouth landmarks,
 * and facial transformation matrix for head orientation estimation.
 * Zero video frames or images leave the browser.
 */
export class MediaPipeFaceService {
  private landmarker: FaceLandmarker | null = null;
  private isInitializing = false;
  private activeDelegate: 'GPU' | 'CPU' | null = null;
  private lastTimestampMs = 0;
  private lumaCanvas: HTMLCanvasElement | null = null;
  private lastLumaSampleAt = 0;
  private cachedLighting: { quality: 'good' | 'low' | 'overexposed' | 'unknown'; meanLuminance: number } = {
    quality: 'unknown',
    meanLuminance: 128,
  };

  isReady(): boolean {
    return this.landmarker !== null;
  }

  getDelegate(): 'GPU' | 'CPU' | null {
    return this.activeDelegate;
  }

  async initialize(): Promise<MediaPipeInitResult> {
    if (this.landmarker) {
      return { ok: true, delegate: this.activeDelegate, errorMessage: null };
    }
    if (this.isInitializing) {
      return { ok: false, delegate: null, errorMessage: 'Inicialización en curso.' };
    }

    this.isInitializing = true;
    try {
      const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);

      // Prefer GPU delegate, automatically fall back to CPU if WebGL is unavailable
      try {
        this.landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: FACE_LANDMARKER_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
        });
        this.activeDelegate = 'GPU';
      } catch {
        this.landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: FACE_LANDMARKER_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
        });
        this.activeDelegate = 'CPU';
      }

      return { ok: true, delegate: this.activeDelegate, errorMessage: null };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        delegate: null,
        errorMessage: `No se pudo cargar el modelo de análisis facial MediaPipe (${detail}). Puedes continuar el monitoreo sin cámara.`,
      };
    } finally {
      this.isInitializing = false;
    }
  }

  private sampleLighting(video: HTMLVideoElement, nowMs: number) {
    if (nowMs - this.lastLumaSampleAt < 1_000) {
      return this.cachedLighting;
    }
    this.lastLumaSampleAt = nowMs;
    try {
      if (typeof document === 'undefined') return this.cachedLighting;
      if (!this.lumaCanvas) {
        this.lumaCanvas = document.createElement('canvas');
        this.lumaCanvas.width = 32;
        this.lumaCanvas.height = 24;
      }
      const ctx = this.lumaCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return this.cachedLighting;
      ctx.drawImage(video, 0, 0, 32, 24);
      const pixels = ctx.getImageData(0, 0, 32, 24).data;
      let sum = 0;
      const total = pixels.length / 4;
      for (let i = 0; i < pixels.length; i += 4) {
        sum += 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
      }
      const meanLuminance = total > 0 ? Math.round(sum / total) : 128;
      const quality =
        meanLuminance < 42 ? 'low' : meanLuminance > 228 ? 'overexposed' : 'good';
      this.cachedLighting = { quality, meanLuminance };
    } catch {
      // Keep last cached lighting if canvas read is unavailable
    }
    return this.cachedLighting;
  }

  processVideoFrame(video: HTMLVideoElement, nowMs: number): RawFacialFrame | null {
    if (!this.landmarker) return null;
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }

    // MediaPipe VIDEO mode strictly requires monotonically increasing timestamps
    const timestamp = nowMs > this.lastTimestampMs ? nowMs : this.lastTimestampMs + 1;
    this.lastTimestampMs = timestamp;
    const lighting = this.sampleLighting(video, nowMs);

    try {
      const result = this.landmarker.detectForVideo(video, timestamp);
      const landmarks = result.faceLandmarks?.[0];

      if (!landmarks || landmarks.length === 0) {
        return {
          timestamp: Date.now(),
          faceDetected: false,
          eyeBlinkLeft: 0,
          eyeBlinkRight: 0,
          jawOpen: 0,
          headPose: { pitch: 0, yaw: 0, roll: 0, reliable: false },
          detectionConfidence: 0,
          lightingQuality: lighting.quality,
          meanLuminance: lighting.meanLuminance,
          faceCentered: false,
        };
      }

      const categories = result.faceBlendshapes?.[0]?.categories ?? [];
      const blendMap = new Map<string, number>();
      for (const c of categories) {
        blendMap.set(c.categoryName, c.score);
      }

      // Read MediaPipe blendshapes with geometric EAR/MAR fallback if unavailable
      let eyeBlinkLeft = blendMap.get('eyeBlinkLeft') ?? -1;
      let eyeBlinkRight = blendMap.get('eyeBlinkRight') ?? -1;
      let jawOpen = blendMap.get('jawOpen') ?? -1;

      if (eyeBlinkLeft < 0 || eyeBlinkRight < 0) {
        const earLeft = computeEAR(landmarks, LEFT_EYE_IDX);
        const earRight = computeEAR(landmarks, RIGHT_EYE_IDX);
        eyeBlinkLeft = clamp01(1 - (earLeft - 0.14) / 0.18);
        eyeBlinkRight = clamp01(1 - (earRight - 0.14) / 0.18);
      }

      if (jawOpen < 0) {
        const mar = computeMAR(landmarks);
        jawOpen = clamp01((mar - 0.08) / 0.45);
      }

      const matrixData = result.facialTransformationMatrixes?.[0]?.data;
      const headPose = extractHeadPoseFromMatrix(matrixData);

      // Estimate detection quality from landmark bounding box visibility, framing, and lighting
      const leftEdge = landmarks[234]?.x ?? 0.3;
      const rightEdge = landmarks[454]?.x ?? 0.7;
      const topEdge = landmarks[10]?.y ?? 0.2;
      const bottomEdge = landmarks[152]?.y ?? 0.8;
      const faceWidth = Math.abs(rightEdge - leftEdge);
      const faceCentered =
        Math.min(leftEdge, rightEdge) > 0.03 &&
        Math.max(leftEdge, rightEdge) < 0.97 &&
        Math.min(topEdge, bottomEdge) > 0.03 &&
        Math.max(topEdge, bottomEdge) < 0.97;

      let detectionConfidence =
        faceWidth < 0.08 ? 0.35 : faceWidth > 0.14 ? 0.92 : 0.72;
      if (!faceCentered) {
        detectionConfidence = Math.min(detectionConfidence, 0.55);
      }
      if (lighting.quality === 'low' || lighting.quality === 'overexposed') {
        detectionConfidence = Math.min(detectionConfidence, 0.38);
      }

      return {
        timestamp: Date.now(),
        faceDetected: true,
        eyeBlinkLeft: clamp01(eyeBlinkLeft),
        eyeBlinkRight: clamp01(eyeBlinkRight),
        jawOpen: clamp01(jawOpen),
        headPose,
        detectionConfidence,
        lightingQuality: lighting.quality,
        meanLuminance: lighting.meanLuminance,
        faceCentered,
        landmarks,
      };
    } catch {
      return null;
    }
  }

  dispose(): void {
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // Ignore close errors
      }
      this.landmarker = null;
      this.activeDelegate = null;
    }
  }
}

function dist2D(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function computeEAR(
  landmarks: Array<{ x: number; y: number; z: number }>,
  idx: readonly [number, number, number, number, number, number]
): number {
  const [p1, p2, p3, p4, p5, p6] = idx.map((i) => landmarks[i]);
  if (!p1 || !p2 || !p3 || !p4 || !p5 || !p6) return 0.28;
  const vertical = dist2D(p2, p6) + dist2D(p3, p5);
  const horizontal = dist2D(p1, p4);
  return horizontal > 1e-5 ? vertical / (2 * horizontal) : 0.28;
}

function computeMAR(landmarks: Array<{ x: number; y: number; z: number }>): number {
  const top = landmarks[13];
  const bottom = landmarks[14];
  const left = landmarks[78];
  const right = landmarks[308];
  if (!top || !bottom || !left || !right) return 0.05;
  const vertical = dist2D(top, bottom);
  const horizontal = dist2D(left, right);
  return horizontal > 1e-5 ? vertical / horizontal : 0.05;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export const mediapipeService = new MediaPipeFaceService();
