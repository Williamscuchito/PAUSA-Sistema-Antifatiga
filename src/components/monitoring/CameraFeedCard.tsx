import { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Timer,
  X,
} from 'lucide-react';
import { TIMED_FACIAL_DESIGN_NOTE } from '../../algorithms/timedFacialEvaluation';
import {
  CalibrationProfile,
  CameraStatus,
  TimedFacialProgress,
} from '../../types';
import {
  CAMERA_STATUS_LABELS,
  QUALITY_LEVEL_META,
  formatDuration,
} from '../../utils/formatters';

interface CameraFeedCardProps {
  cameraStatus: CameraStatus;
  cameraError: string | null;
  cameraStream: MediaStream | null;
  calibration: CalibrationProfile;
  showLandmarkOverlay: boolean;
  landmarks?: Array<{ x: number; y: number; z: number }>;
  isDemoMode: boolean;
  timedProgress: TimedFacialProgress | null;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onRecalibrate: () => void;
  onSwitchNoCamera: () => void;
  onStartTimedEvaluation: () => void;
  onCancelTimedEvaluation: () => void;
}

// Key facial contours (eyes + mouth) for lightweight non-intrusive visual feedback
const EYE_AND_MOUTH_POINTS = [
  33, 160, 158, 133, 153, 144, // Left eye
  362, 385, 387, 263, 373, 380, // Right eye
  13, 14, 78, 308, 82, 87, 312, 317, // Mouth
];

export function CameraFeedCard({
  cameraStatus,
  cameraError,
  cameraStream,
  calibration,
  showLandmarkOverlay,
  landmarks,
  isDemoMode,
  timedProgress,
  onStartCamera,
  onStopCamera,
  onRecalibrate,
  onSwitchNoCamera,
  onStartTimedEvaluation,
  onCancelTimedEvaluation,
}: CameraFeedCardProps) {
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Attach live stream to preview element whenever stream changes or component remounts
  useEffect(() => {
    const videoEl = previewVideoRef.current;
    if (!videoEl) return;
    if (cameraStream) {
      videoEl.srcObject = cameraStream;
      videoEl.play().catch(() => {});
    } else {
      videoEl.srcObject = null;
    }
  }, [cameraStream]);

  // Draw lightweight eye/mouth landmark indicators locally on overlay canvas
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!showLandmarkOverlay || !landmarks || landmarks.length < 400 || !cameraStream) {
      return;
    }

    ctx.fillStyle = '#2DD4BF';
    for (const idx of EYE_AND_MOUTH_POINTS) {
      const pt = landmarks[idx];
      if (!pt) continue;
      // Mirror horizontally to match mirrored webcam preview
      const x = (1 - pt.x) * canvas.width;
      const y = pt.y * canvas.height;
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [landmarks, showLandmarkOverlay, cameraStream]);

  const isRunning =
    cameraStatus === 'active' ||
    cameraStatus === 'calibrating' ||
    cameraStatus === 'no_face' ||
    cameraStatus === 'loading_model';

  const isTimedRunning = timedProgress?.status === 'running';
  const countdownText = isTimedRunning
    ? formatDuration(timedProgress.remainingSeconds)
    : '02:00';
  const liveQualityMeta = timedProgress
    ? QUALITY_LEVEL_META[timedProgress.currentQualityLevel]
    : null;

  return (
    <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Evaluación facial temporizada por cámara web (02:00)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Estado:{' '}
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {CAMERA_STATUS_LABELS[cameraStatus]}
            </span>
            {' · '}Procesamiento local en el navegador
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isTimedRunning ? (
            <button
              type="button"
              onClick={onCancelTimedEvaluation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/80 transition-colors whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cancelar evaluación</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartTimedEvaluation}
              disabled={cameraStatus === 'requesting'}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0F5E73] text-white hover:bg-[#0C4B5D] dark:bg-[#167A93] dark:hover:bg-[#1C8CA8] disabled:opacity-60 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Timer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Iniciar evaluación (2 min)</span>
            </button>
          )}

          {isRunning && (
            <>
              <button
                type="button"
                onClick={onRecalibrate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Recalibrar</span>
              </button>
              <button
                type="button"
                onClick={onStopCamera}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white hover:bg-red-700 text-xs font-medium transition-colors whitespace-nowrap"
              >
                <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Detener cámara</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Active 02:00 Countdown & Live Sample Quality Bar */}
      <div
        data-testid="timed-facial-bar"
        className={`px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isTimedRunning
            ? 'bg-[#0F5E73]/5 dark:bg-[#2DD4BF]/10'
            : 'bg-slate-50/70 dark:bg-slate-900/40'
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="flex flex-col items-center justify-center rounded-lg bg-slate-950 text-white px-3.5 py-2 shrink-0 border border-slate-800">
            <span className="text-[10px] uppercase tracking-wider text-slate-400">
              {isTimedRunning ? 'Restante' : 'Duración'}
            </span>
            <span
              data-testid="timed-facial-countdown"
              className="font-mono text-xl font-bold tabular-nums text-[#2DD4BF] leading-tight"
            >
              {countdownText}
            </span>
          </div>

          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {isTimedRunning
                  ? 'Evaluación facial de 2 minutos en curso'
                  : 'Evaluación facial guiada de 2 minutos'}
              </span>
              {isTimedRunning && liveQualityMeta && (
                <>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className={`font-semibold ${liveQualityMeta.textColorClass}`}>
                    {liveQualityMeta.label}
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
              {isTimedRunning && timedProgress
                ? timedProgress.positioningHint
                : 'Coloca tu rostro centrado con iluminación frontal. Se analizan únicamente muestras válidas y al llegar a 00:00 se muestra el resultado automáticamente.'}
            </p>
            {isTimedRunning && timedProgress && (
              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                Válidas: {timedProgress.validFrames} · Descartadas: {timedProgress.discardedFrames}
                {timedProgress.totalFrames > 0
                  ? ` (${Math.round(timedProgress.validRatio * 100)} % válidas)`
                  : ''}
                {timedProgress.interruptionCount > 0
                  ? ` · ${timedProgress.interruptionCount} interrupciones descartadas`
                  : ''}
              </p>
            )}
          </div>
        </div>

        {isTimedRunning && timedProgress && (
          <div className="sm:w-36 shrink-0 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
              <span>Progreso</span>
              <span>{timedProgress.progressPct} %</span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-[#0F5E73] dark:bg-[#2DD4BF] transition-all duration-300"
                style={{ width: `${Math.max(2, timedProgress.progressPct)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Preview viewport */}
      <div className="p-5">
        <div className="relative aspect-video w-full rounded-lg bg-slate-950 overflow-hidden flex items-center justify-center border border-slate-200 dark:border-slate-800">
          {cameraStream ? (
            <>
              <video
                ref={previewVideoRef}
                muted
                playsInline
                className="h-full w-full object-cover -scale-x-100"
              />
              <canvas
                ref={overlayCanvasRef}
                width={640}
                height={360}
                className="pointer-events-none absolute inset-0 h-full w-full"
              />

              {/* Live countdown overlay inside video while timed evaluation runs */}
              {isTimedRunning && timedProgress && (
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                  <div className="rounded-lg bg-slate-950/80 border border-slate-700/80 px-3 py-1.5 text-white flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#2DD4BF] animate-pulse" aria-hidden="true" />
                    <span className="font-mono text-sm font-bold tabular-nums">
                      {countdownText}
                    </span>
                    <span className="text-[11px] text-slate-300">
                      Evaluación en curso
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-950/80 border border-slate-700/80 px-2.5 py-1.5 text-[11px] font-mono text-slate-200 tabular-nums">
                    {timedProgress.validFrames} válidas
                  </div>
                </div>
              )}

              {/* Model loading overlay */}
              {cameraStatus === 'loading_model' && (
                <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center text-white p-6 text-center gap-3">
                  <Loader2 className="h-7 w-7 animate-spin text-[#2DD4BF]" />
                  <p className="text-sm font-medium">Cargando modelo facial local MediaPipe…</p>
                  <p className="text-xs text-slate-300 max-w-sm">
                    Solo se descarga el modelo de detección de puntos faciales; tu vídeo nunca sale de este dispositivo.
                  </p>
                </div>
              )}

              {/* Calibration progress overlay */}
              {cameraStatus === 'calibrating' && (
                <div className="absolute inset-x-4 bottom-4 rounded-lg bg-slate-950/85 border border-slate-700/80 p-4 text-white space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">
                      Calibrando tu referencia facial individual…
                    </span>
                    <span className="font-mono tabular-nums text-[#2DD4BF]">
                      {calibration.progress} %
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#2DD4BF] transition-all duration-200"
                      style={{ width: `${calibration.progress}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Mira con naturalidad hacia la pantalla manteniendo los ojos abiertos y postura habitual.
                  </p>
                </div>
              )}

              {/* Face not detected warning */}
              {cameraStatus === 'no_face' && (
                <div className="absolute inset-x-4 bottom-4 rounded-lg bg-amber-950/90 border border-amber-700/80 p-3.5 text-amber-100 flex items-center gap-3">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
                  <p className="text-xs leading-relaxed">
                    No se detecta tu rostro con suficiente claridad. Estos fotogramas se descartan y nunca se contabilizan como señales de fatiga.
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center justify-center text-center px-6 py-8 max-w-md space-y-4">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 border border-slate-800 text-slate-300">
                {cameraStatus === 'requesting' ? (
                  <Loader2 className="h-6 w-6 animate-spin text-[#2DD4BF]" />
                ) : (
                  <Camera className="h-6 w-6" aria-hidden="true" />
                )}
              </span>

              <div className="space-y-1.5">
                <h3 className="font-display text-base font-semibold text-white">
                  {isDemoMode
                    ? 'Cámara desactivada durante el modo simulación'
                    : 'Autorización explícita de cámara'}
                </h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  {isDemoMode
                    ? 'Los indicadores faciales están siendo simulados para pruebas. Si activas la cámara real o inicias la evaluación de 2 minutos, se saldrá del modo simulación.'
                    : 'PAUSA nunca activa tu cámara automáticamente. Puedes iniciar directamente una evaluación facial temporizada de 2 minutos o activar la vista previa local sin grabar imágenes.'}
                </p>
              </div>

              {cameraError && (
                <div
                  role="alert"
                  className="w-full rounded-lg bg-red-950/80 border border-red-800/80 px-3.5 py-2.5 text-left text-xs text-red-100 space-y-2"
                >
                  <p>{cameraError}</p>
                  <button
                    type="button"
                    onClick={onSwitchNoCamera}
                    className="font-medium text-red-200 underline underline-offset-2 hover:text-white"
                  >
                    Continuar monitoreo sin cámara
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onStartTimedEvaluation}
                  disabled={cameraStatus === 'requesting'}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F5E73] text-white hover:bg-[#167A93] disabled:opacity-60 text-sm font-medium transition-colors whitespace-nowrap"
                >
                  <Timer className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {cameraStatus === 'requesting'
                      ? 'Solicitando permiso…'
                      : 'Evaluación facial (2 min)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onStartCamera}
                  disabled={cameraStatus === 'requesting'}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-900 disabled:opacity-60 text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Solo activar cámara</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Calibration completion notice + Privacy & 2-min design note */}
        <div className="mt-3.5 space-y-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-teal-600 dark:text-teal-400 shrink-0" aria-hidden="true" />
              <span>Sin grabación ni almacenamiento de vídeo o fotografías.</span>
            </div>
            {calibration.completed && cameraStream && (
              <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-nums">
                  Calibrado (umbral ocular {calibration.eyeClosureThreshold.toFixed(2)})
                </span>
              </div>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {TIMED_FACIAL_DESIGN_NOTE}
          </p>
        </div>
      </div>
    </section>
  );
}

