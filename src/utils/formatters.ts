import {
  ActivityType,
  CameraStatus,
  DemoScenario,
  EvaluationQualityLevel,
  FatigueCategory,
  MonitoringMode,
  RecommendationActionState,
  RiskLevel,
} from '../types';

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatMinutesLabel(totalSeconds: number): string {
  const mins = Math.round(Math.max(0, totalSeconds) / 60);
  if (mins < 1) return '< 1 min';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
}

export function formatTimeShort(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateSpanish(timestampOrIso: number | string): string {
  const date =
    typeof timestampOrIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(timestampOrIso)
      ? new Date(`${timestampOrIso}T12:00:00`)
      : new Date(timestampOrIso);
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function toLocalDateISO(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface CategoryMeta {
  label: string;
  shortLabel: string;
  rangeText: string;
  strokeColor: string;
  textColorClass: string;
  subtleBgClass: string;
  borderClass: string;
  summary: string;
}

export const FATIGUE_CATEGORY_META: Record<FatigueCategory, CategoryMeta> = {
  low: {
    label: 'Fatiga baja',
    shortLabel: 'Baja',
    rangeText: '0–34',
    strokeColor: '#16A34A',
    textColorClass: 'text-emerald-700 dark:text-emerald-400',
    subtleBgClass: 'bg-emerald-50/80 dark:bg-emerald-950/35',
    borderClass: 'border-emerald-200 dark:border-emerald-800/60',
    summary: 'Estado estable y adecuado para continuar con hábitos saludables de descanso.',
  },
  moderate: {
    label: 'Fatiga moderada',
    shortLabel: 'Moderada',
    rangeText: '35–59',
    strokeColor: '#CA8A04',
    textColorClass: 'text-amber-700 dark:text-amber-400',
    subtleBgClass: 'bg-amber-50/80 dark:bg-amber-950/35',
    borderClass: 'border-amber-200 dark:border-amber-800/60',
    summary: 'Señales iniciales de cansancio. Conviene planificar una micropausa breve.',
  },
  elevated: {
    label: 'Fatiga elevada',
    shortLabel: 'Elevada',
    rangeText: '60–79',
    strokeColor: '#EA580C',
    textColorClass: 'text-orange-700 dark:text-orange-400',
    subtleBgClass: 'bg-orange-50/80 dark:bg-orange-950/35',
    borderClass: 'border-orange-200 dark:border-orange-800/60',
    summary: 'Nivel de cansancio notable. Se recomienda realizar un descanso de 5 a 10 minutos.',
  },
  very_high: {
    label: 'Fatiga muy elevada',
    shortLabel: 'Muy elevada',
    rangeText: '80–100',
    strokeColor: '#DC2626',
    textColorClass: 'text-red-700 dark:text-red-400',
    subtleBgClass: 'bg-red-50/80 dark:bg-red-950/35',
    borderClass: 'border-red-200 dark:border-red-800/60',
    summary: 'Signos acusados de agotamiento. Conviene detener la actividad 10 a 15 minutos.',
  },
};

export interface ActionStateMeta {
  label: string;
  textColorClass: string;
  surfaceClass: string;
  borderClass: string;
  dotClass: string;
  buttonClass: string;
}

export const ACTION_STATE_META: Record<RecommendationActionState, ActionStateMeta> = {
  no_clear_signals: {
    label: 'SIN SEÑALES CLARAS',
    textColorClass: 'text-emerald-700 dark:text-emerald-300',
    surfaceClass: 'bg-emerald-50/70 dark:bg-emerald-950/25',
    borderClass: 'border-emerald-200/90 dark:border-emerald-800/60',
    dotClass: 'bg-emerald-500',
    buttonClass:
      'bg-[#0F5E73] hover:bg-[#0c4d5f] dark:bg-[#167A93] dark:hover:bg-[#1b8ea9] text-white',
  },
  caution: {
    label: 'PRECAUCIÓN',
    textColorClass: 'text-amber-800 dark:text-amber-300',
    surfaceClass: 'bg-amber-50/75 dark:bg-amber-950/25',
    borderClass: 'border-amber-200/90 dark:border-amber-800/60',
    dotClass: 'bg-amber-500',
    buttonClass:
      'bg-amber-600 hover:bg-amber-700 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950',
  },
  rest_recommended: {
    label: 'DESCANSO RECOMENDADO',
    textColorClass: 'text-red-700 dark:text-red-300',
    surfaceClass: 'bg-red-50/80 dark:bg-red-950/30',
    borderClass: 'border-red-200/90 dark:border-red-800/70',
    dotClass: 'bg-red-600',
    buttonClass:
      'bg-red-600 hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-400 text-white',
  },
  unreliable: {
    label: 'EVALUACIÓN NO FIABLE',
    textColorClass: 'text-slate-700 dark:text-slate-200',
    surfaceClass: 'bg-slate-100/80 dark:bg-slate-800/55',
    borderClass: 'border-slate-300 dark:border-slate-700',
    dotClass: 'bg-slate-500',
    buttonClass:
      'bg-[#0F5E73] hover:bg-[#0c4d5f] dark:bg-[#167A93] dark:hover:bg-[#1b8ea9] text-white',
  },
};

export const QUALITY_LEVEL_META: Record<
  EvaluationQualityLevel,
  { label: string; shortLabel: string; textColorClass: string; dotClass: string }
> = {
  valid: {
    label: 'Evaluación válida',
    shortLabel: 'Válida',
    textColorClass: 'text-emerald-700 dark:text-emerald-400',
    dotClass: 'bg-emerald-500',
  },
  partial: {
    label: 'Evaluación parcialmente válida',
    shortLabel: 'Parcial',
    textColorClass: 'text-amber-700 dark:text-amber-400',
    dotClass: 'bg-amber-500',
  },
  unreliable: {
    label: 'Evaluación no fiable',
    shortLabel: 'No fiable',
    textColorClass: 'text-slate-600 dark:text-slate-400',
    dotClass: 'bg-slate-400',
  },
};

export const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  study: 'Estudio',
  office: 'Oficina / trabajo intelectual',
  driving: 'Conducción',
  machinery: 'Operación de maquinaria',
  customer_service: 'Atención al público',
  other: 'Otra actividad',
};

export const RISK_LEVEL_LABELS: Record<RiskLevel, string> = {
  low: 'Riesgo bajo',
  moderate: 'Riesgo moderado',
  high: 'Riesgo alto',
};

export const CAMERA_STATUS_LABELS: Record<CameraStatus, string> = {
  idle: 'Inactiva',
  requesting: 'Solicitando permiso',
  loading_model: 'Cargando modelo facial',
  calibrating: 'Calibrando referencia',
  active: 'Activa (local)',
  no_face: 'Rostro no detectado',
  denied: 'Permiso denegado',
  unavailable: 'Dispositivo no disponible',
  error: 'Error de análisis',
};

export const MONITORING_MODE_LABELS: Record<MonitoringMode, string> = {
  camera: 'Con cámara local',
  'no-camera': 'Sin cámara',
  demo: 'Modo simulación',
};

export const DEMO_SCENARIO_LABELS: Record<DemoScenario, string> = {
  low: 'Sin señales claras (baja)',
  moderate: 'Fatiga moderada',
  elevated: 'Fatiga elevada',
  very_high: 'Fatiga muy elevada',
  insufficient_data: 'Datos insuficientes',
  unreliable_camera: 'Cámara no fiable',
  high_sleepiness_kss: 'Somnolencia alta (KSS ≥ 8)',
};
