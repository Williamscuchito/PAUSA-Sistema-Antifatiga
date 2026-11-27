export interface CameraStartResult {
  stream: MediaStream | null;
  errorType: 'none' | 'denied' | 'unavailable' | 'in_use' | 'unsupported' | 'unknown';
  errorMessage: string | null;
}

/**
 * Manages explicit webcam authorization and resource cleanup.
 * Never activates automatically; always releases all MediaStream tracks on stop.
 */
export class CameraService {
  private stream: MediaStream | null = null;

  isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices) &&
      typeof navigator.mediaDevices.getUserMedia === 'function'
    );
  }

  async requestCamera(): Promise<CameraStartResult> {
    if (!this.isSupported()) {
      return {
        stream: null,
        errorType: 'unsupported',
        errorMessage:
          'Este navegador o entorno no admite acceso a cámara web (MediaDevices no disponible). Puedes continuar con el monitoreo sin cámara o el modo demostración.',
      };
    }

    // Ensure previous stream is cleanly released before opening a new one
    this.stopCamera();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640, max: 1280 },
          height: { ideal: 480, max: 720 },
          frameRate: { ideal: 15, max: 30 },
        },
        audio: false,
      });

      this.stream = stream;
      return {
        stream,
        errorType: 'none',
        errorMessage: null,
      };
    } catch (err) {
      const domError = err as DOMException | Error;
      const name = domError?.name ?? '';

      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        return {
          stream: null,
          errorType: 'denied',
          errorMessage:
            'Permiso de cámara denegado. Puedes habilitarlo desde la barra de direcciones del navegador o continuar usando PAUSA sin cámara.',
        };
      }

      if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
        return {
          stream: null,
          errorType: 'unavailable',
          errorMessage:
            'No se encontró ninguna cámara web disponible en este dispositivo. Puedes continuar con autoevaluaciones y seguimiento de actividad.',
        };
      }

      if (name === 'NotReadableError' || name === 'TrackStartError') {
        return {
          stream: null,
          errorType: 'in_use',
          errorMessage:
            'La cámara parece estar ocupada por otra aplicación. Cierra la otra aplicación o continúa el monitoreo sin cámara.',
        };
      }

      return {
        stream: null,
        errorType: 'unknown',
        errorMessage:
          'No fue posible iniciar la cámara web. El resto de mecanismos de estimación siguen disponibles.',
      };
    }
  }

  attachToVideo(videoEl: HTMLVideoElement, stream: MediaStream): Promise<void> {
    return new Promise((resolve, reject) => {
      videoEl.srcObject = stream;
      videoEl.muted = true;
      videoEl.playsInline = true;

      const onLoaded = () => {
        videoEl.removeEventListener('loadedmetadata', onLoaded);
        videoEl
          .play()
          .then(() => resolve())
          .catch((e) => reject(e));
      };

      videoEl.addEventListener('loadedmetadata', onLoaded);
    });
  }

  stopCamera(videoEl?: HTMLVideoElement | null): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      this.stream = null;
    }

    if (videoEl) {
      try {
        videoEl.pause();
        videoEl.srcObject = null;
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  hasActiveStream(): boolean {
    return (
      this.stream !== null &&
      this.stream.getVideoTracks().some((track) => track.readyState === 'live')
    );
  }
}

export const cameraService = new CameraService();
