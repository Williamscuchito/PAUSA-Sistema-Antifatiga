import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { evaluateCognitiveDimension } from '../algorithms/cognitiveDimension';
import {
  FacialCalibrator,
  createInitialCalibrationProfile,
} from '../algorithms/facialCalibration';
import {
  FacialIndicatorAnalyzer,
  createEmptyFacialIndicators,
} from '../algorithms/facialIndicatorAnalyzer';
import {
  DEFAULT_FATIGUE_WEIGHTS,
  FatigueEstimationEngine,
  SELF_ASSESSMENT_MAX_AGE_MS,
  calculateSelfAssessmentScore,
  classifyFatigue,
} from '../algorithms/fatigueEngine';
import {
  buildCognitiveBatteryPopupPayload,
  buildCognitiveSinglePopupPayload,
  buildTimedFacialPopupPayload,
} from '../algorithms/evaluationPopupBuilder';
import {
  buildActionableGuidance,
  generateBreakRecommendation,
} from '../algorithms/recommendationEngine';
import {
  TIMED_FACIAL_DURATION_MS,
  TimedFacialEvaluator,
  buildTimedFacialRecord,
} from '../algorithms/timedFacialEvaluation';
import { cameraService } from '../services/cameraService';
import { generateDemoSnapshot } from '../services/demoSimulatorService';
import { mediapipeService } from '../services/mediapipeService';
import {
  BrowserNotificationPermission,
  notificationService,
} from '../services/notificationService';
import {
  DEFAULT_USER_PROFILE,
  DEFAULT_USER_SETTINGS,
  storageService,
} from '../services/storageService';
import {
  ActionableGuidance,
  AppNotification,
  BreakRecommendation,
  BreakRecord,
  CalibrationProfile,
  CameraStatus,
  CognitiveDimensionAssessment,
  CognitiveTestResult,
  DemoScenario,
  EvaluationPopupPayload,
  FacialIndicators,
  FatigueEstimate,
  FatigueSample,
  MonitoringMode,
  NavRoute,
  SelfAssessmentInput,
  SelfAssessmentRecord,
  SessionRecord,
  SessionStatus,
  TimedFacialEvaluationRecord,
  TimedFacialProgress,
  UserProfile,
  UserSettings,
} from '../types';
import { toLocalDateISO } from '../utils/formatters';

export interface ActiveBreakState {
  recommendation: BreakRecommendation;
  totalSeconds: number;
  remainingSeconds: number;
  isPaused: boolean;
  startedAt: number;
}

const FRAME_INTERVAL_MS = 100; // ~10 FPS local processing budget

function createInitialEstimate(): FatigueEstimate {
  return {
    score: 12,
    rawScore: 12,
    category: 'low',
    confidence: 0.25,
    dominantFactor: 'activity',
    explanation:
      'Aún no hay datos suficientes para estimar tu estado. Completa una autoevaluación rápida o activa la cámara local. Resultado orientativo, no constituye diagnóstico médico.',
    breakdown: {
      visualScore: null,
      visualWeightApplied: 0,
      selfAssessmentScore: null,
      selfAssessmentWeightApplied: 0,
      activityScore: 0,
      activityWeightApplied: 100,
      usedCamera: false,
      activityOnlySafeguardApplied: true,
    },
    evaluationQuality: {
      level: 'unreliable',
      label: 'Evaluación no fiable',
      faceTrackingLabel: 'Cámara desactivada (modo sin cámara)',
      signalsDetectedSummary:
        'No se pueden valorar señales con fiabilidad por falta de datos o condiciones inadecuadas.',
      confidenceLabel: 'Confianza baja',
      reasons: [
        'Aún no hay cámara válida, autoevaluación reciente ni pruebas cognitivas registradas.',
      ],
      activeSources: [],
    },
    timestamp: Date.now(),
    isSimulated: false,
  };
}

export function usePausaApp() {
  // Check ?autostart=1 query param for instant entry
  const initialAutostart = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  }, []);

  const [settings, setSettings] = useState<UserSettings>(() => storageService.loadSettings());
  const [savedSessions, setSavedSessions] = useState<SessionRecord[]>(() =>
    storageService.loadSessions()
  );
  const [cognitiveResults, setCognitiveResults] = useState<CognitiveTestResult[]>(() =>
    storageService.loadCognitiveResults()
  );
  const [facialEvaluations, setFacialEvaluations] = useState<TimedFacialEvaluationRecord[]>(() =>
    storageService.loadFacialEvaluations()
  );
  const [showWelcome, setShowWelcome] = useState<boolean>(() => {
    if (initialAutostart) return false;
    return !storageService.hasCompletedOnboarding();
  });
  const [activeRoute, setActiveRoute] = useState<NavRoute>('dashboard');

  // Monitoring & session state
  const [monitoringMode, setMonitoringMode] = useState<MonitoringMode>(settings.preferredMode);
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>('idle');
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null);
  const [activeSeconds, setActiveSeconds] = useState<number>(0);
  const [pausedSeconds, setPausedSeconds] = useState<number>(0);
  const [secondsSinceLastBreak, setSecondsSinceLastBreak] = useState<number>(0);
  const [secondsSinceLastAssessment, setSecondsSinceLastAssessment] = useState<number>(0);

  // Current session records
  const [currentSamples, setCurrentSamples] = useState<FatigueSample[]>([]);
  const [currentBreaks, setCurrentBreaks] = useState<BreakRecord[]>([]);
  const [currentAssessments, setCurrentAssessments] = useState<SelfAssessmentRecord[]>([]);
  const [latestAssessment, setLatestAssessment] = useState<SelfAssessmentRecord | null>(null);

  // Camera & MediaPipe state
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [calibration, setCalibration] = useState<CalibrationProfile>(() =>
    createInitialCalibrationProfile()
  );
  const [facialIndicators, setFacialIndicators] = useState<FacialIndicators>(() =>
    createEmptyFacialIndicators(false)
  );
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [latestLandmarks, setLatestLandmarks] = useState<
    Array<{ x: number; y: number; z: number }> | undefined
  >(undefined);

  // Demo mode state (strictly isolated from real data)
  const [demoScenario, setDemoScenarioState] = useState<DemoScenario>('moderate');
  const [simulatedCognitiveDimension, setSimulatedCognitiveDimension] =
    useState<CognitiveDimensionAssessment | null>(null);
  const demoTickRef = useRef<number>(0);

  // Fatigue & recommendations state
  const [fatigueEstimate, setFatigueEstimate] = useState<FatigueEstimate>(() =>
    createInitialEstimate()
  );
  const [currentRecommendation, setCurrentRecommendation] = useState<BreakRecommendation | null>(
    null
  );
  const [recentRecommendations, setRecentRecommendations] = useState<BreakRecommendation[]>([]);
  const [activeBreak, setActiveBreak] = useState<ActiveBreakState | null>(null);
  const [snoozedUntil, setSnoozedUntil] = useState<number>(0);

  // Modals, automatic evaluation result popup & notifications
  const [isAssessmentModalOpen, setIsAssessmentModalOpen] = useState<boolean>(false);
  const [evaluationPopup, setEvaluationPopup] = useState<EvaluationPopupPayload | null>(null);
  const [timedFacialProgress, setTimedFacialProgress] = useState<TimedFacialProgress | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [browserPermission, setBrowserPermission] = useState<BrowserNotificationPermission>(() =>
    notificationService.getBrowserPermission()
  );

  // Persistent engine refs
  const calibratorRef = useRef(new FacialCalibrator());
  const facialAnalyzerRef = useRef(new FacialIndicatorAnalyzer());
  const timedEvaluatorRef = useRef(new TimedFacialEvaluator());
  const timedFacialFinalizedRef = useRef<boolean>(false);
  const timedSimTimerRef = useRef<number | null>(null);
  const fatigueEngineRef = useRef(new FatigueEstimationEngine());
  const processingVideoRef = useRef<HTMLVideoElement | null>(null);
  const frameLoopRef = useRef<number | null>(null);
  const lastFrameRunRef = useRef<number>(0);
  const recommendationRotationRef = useRef<number>(0);
  const lastAlertCategoryRef = useRef<string>('low');
  const assessmentPromptedRef = useRef<boolean>(false);

  const cognitiveDimension = useMemo(() => {
    if (monitoringMode === 'demo' && simulatedCognitiveDimension) {
      return simulatedCognitiveDimension;
    }
    const now = Date.now();
    const freshScore =
      latestAssessment && Math.max(0, now - latestAssessment.timestamp) <= SELF_ASSESSMENT_MAX_AGE_MS
        ? latestAssessment.computedScore
        : null;
    return evaluateCognitiveDimension(cognitiveResults, now, freshScore);
  }, [cognitiveResults, latestAssessment, monitoringMode, simulatedCognitiveDimension]);

  const actionableGuidance = useMemo(
    () =>
      buildActionableGuidance({
        estimate: fatigueEstimate,
        facialIndicators,
        latestAssessment,
        secondsSinceLastBreak,
        breakFrequencyMinutes: settings.breakFrequencyMinutes,
        sensitivity: settings.alertSensitivity,
        cognitiveDimension,
        profile: settings.profile,
        cameraStatus,
        sessionStatus,
      }),
    [
      cameraStatus,
      cognitiveDimension,
      facialIndicators,
      fatigueEstimate,
      latestAssessment,
      secondsSinceLastBreak,
      sessionStatus,
      settings.alertSensitivity,
      settings.breakFrequencyMinutes,
      settings.profile,
    ]
  );

  // Refs for fresh state inside interval/RAF loops without tearing down intervals
  const stateRef = useRef({
    settings,
    monitoringMode,
    sessionStatus,
    activeSeconds,
    secondsSinceLastBreak,
    latestAssessment,
    facialIndicators,
    cameraStatus,
    snoozedUntil,
    activeBreak,
    fatigueEstimate,
    demoScenario,
    cognitiveDimension,
    cognitiveResults,
  });
  stateRef.current = {
    settings,
    monitoringMode,
    sessionStatus,
    activeSeconds,
    secondsSinceLastBreak,
    latestAssessment,
    facialIndicators,
    cameraStatus,
    snoozedUntil,
    activeBreak,
    fatigueEstimate,
    demoScenario,
    cognitiveDimension,
    cognitiveResults,
  };

  // Sync Tailwind dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Persist settings
  useEffect(() => {
    storageService.saveSettings(settings);
  }, [settings]);

  // Persist real sessions
  useEffect(() => {
    storageService.saveSessions(savedSessions);
  }, [savedSessions]);

  // Persist valid real cognitive evaluations
  useEffect(() => {
    storageService.saveCognitiveResults(cognitiveResults);
  }, [cognitiveResults]);

  // Persist completed non-simulated timed facial evaluations
  useEffect(() => {
    storageService.saveFacialEvaluations(facialEvaluations);
  }, [facialEvaluations]);

  // Tab visibility guard for active 2-minute timed facial evaluation so pauses NEVER count as fatigue
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && timedEvaluatorRef.current.isRunning()) {
        timedEvaluatorRef.current.recordInterruption();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const pushNotification = useCallback(
    (
      payload: Omit<AppNotification, 'id' | 'timestamp' | 'read'>,
      options?: { playSound?: boolean; sendBrowser?: boolean; soundVariant?: 'soft' | 'alert' }
    ) => {
      const cfg = stateRef.current.settings;
      if (!cfg.internalNotificationsEnabled && !options?.sendBrowser) return;

      const item: AppNotification = {
        ...payload,
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        read: false,
      };

      if (cfg.internalNotificationsEnabled) {
        setNotifications((prev) => [item, ...prev].slice(0, 6));
        const ttlMs = payload.type === 'break' || payload.type === 'assessment' ? 8000 : 4800;
        window.setTimeout(() => {
          setNotifications((prev) => prev.filter((n) => n.id !== item.id));
        }, ttlMs);
      }

      if (options?.playSound && cfg.soundEnabled) {
        notificationService.playGentleChime(options.soundVariant ?? 'soft');
      }

      if (options?.sendBrowser && cfg.browserNotificationsEnabled) {
        notificationService.sendBrowserNotification(payload.title, payload.message);
      }
    },
    []
  );

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...patch,
      weights: patch.weights ? { ...prev.weights, ...patch.weights } : prev.weights,
      profile: patch.profile ? { ...prev.profile, ...patch.profile } : prev.profile,
    }));
  }, []);

  const updateProfile = useCallback((patch: Partial<UserProfile>) => {
    setSettings((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        ...patch,
      },
    }));
  }, []);

  const resetProfile = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      profile: { ...DEFAULT_USER_PROFILE },
    }));
    pushNotification({
      type: 'info',
      title: 'Perfil restablecido',
      message: 'Se han borrado los datos de tu perfil local.',
    });
  }, [pushNotification]);

  const resetWeights = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      weights: { ...DEFAULT_FATIGUE_WEIGHTS },
    }));
  }, []);

  const toggleTheme = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  }, []);

  // Recompute fatigue & recommendations from current sources
  const recomputeFatigue = useCallback(
    (overrides?: {
      facial?: FacialIndicators | null;
      assessment?: SelfAssessmentRecord | null;
      simulatedCameraActive?: boolean;
      simulatedCognitive?: CognitiveDimensionAssessment | null;
      activeSec?: number;
      sinceBreakSec?: number;
      isSimulated?: boolean;
      recordSample?: boolean;
      forceRecommendationUpdate?: boolean;
      immediateShift?: boolean;
    }) => {
      const s = stateRef.current;
      const now = Date.now();
      const isSim = overrides?.isSimulated ?? s.monitoringMode === 'demo';
      const facial = overrides?.facial !== undefined ? overrides.facial : s.facialIndicators;
      const assessment =
        overrides?.assessment !== undefined ? overrides.assessment : s.latestAssessment;
      const activeSec = overrides?.activeSec ?? s.activeSeconds;
      const sinceBreakSec = overrides?.sinceBreakSec ?? s.secondsSinceLastBreak;

      const cameraEnabled = isSim
        ? overrides?.simulatedCameraActive ?? true
        : s.monitoringMode === 'camera' &&
          (s.cameraStatus === 'active' ||
            s.cameraStatus === 'calibrating' ||
            s.cameraStatus === 'no_face');

      const cameraActive = isSim
        ? overrides?.simulatedCameraActive ?? true
        : s.monitoringMode === 'camera' &&
          (s.cameraStatus === 'active' || s.cameraStatus === 'calibrating');

      const freshAssessmentScore =
        assessment && Math.max(0, now - assessment.timestamp) <= SELF_ASSESSMENT_MAX_AGE_MS
          ? assessment.computedScore
          : null;

      const cogDim = isSim
        ? overrides?.simulatedCognitive ?? null
        : evaluateCognitiveDimension(
            s.cognitiveResults,
            now,
            freshAssessmentScore
          );

      const estimate = fatigueEngineRef.current.estimate({
        now,
        cameraActive,
        cameraEnabled,
        facialIndicators: facial,
        latestAssessment: assessment,
        activeSeconds: activeSec,
        secondsSinceLastBreak: sinceBreakSec,
        breakFrequencyMinutes: s.settings.breakFrequencyMinutes,
        weights: s.settings.weights,
        isSimulated: isSim,
        immediateShift: overrides?.immediateShift,
        cognitiveDimension: cogDim,
        experimentalCognitiveIntegration: s.settings.experimentalCognitiveIntegration,
      });

      setFatigueEstimate(estimate);

      // Record sample into active session timeline
      if (overrides?.recordSample && (s.sessionStatus === 'running' || isSim)) {
        const sample: FatigueSample = {
          timestamp: now,
          elapsedSeconds: activeSec,
          score: estimate.score,
          category: estimate.category,
          visualScore: estimate.breakdown.visualScore,
          selfScore: estimate.breakdown.selfAssessmentScore,
          activityScore: estimate.breakdown.activityScore,
        };
        setCurrentSamples((prev) => [...prev, sample].slice(-180));
      }

      // Generate or refresh recommendation
      const isSnoozed = now < s.snoozedUntil && !overrides?.forceRecommendationUpdate;
      const categoryChanged = estimate.category !== lastAlertCategoryRef.current;

      if (overrides?.forceRecommendationUpdate || categoryChanged || !isSnoozed) {
        if (categoryChanged || overrides?.forceRecommendationUpdate) {
          recommendationRotationRef.current += 1;
          const rec = generateBreakRecommendation({
            estimate,
            facialIndicators: facial,
            latestAssessment: assessment,
            secondsSinceLastBreak: sinceBreakSec,
            breakFrequencyMinutes: s.settings.breakFrequencyMinutes,
            sensitivity: s.settings.alertSensitivity,
            rotationIndex: recommendationRotationRef.current,
            cognitiveDimension: cogDim,
            profile: s.settings.profile,
            cameraStatus: s.cameraStatus,
            sessionStatus: s.sessionStatus,
          });
          setCurrentRecommendation(rec);
          setRecentRecommendations((prev) => [rec, ...prev].slice(0, 8));

          // Trigger alert notification only when actionable guidance recommends caution/rest (never when unreliable)
          if (
            categoryChanged &&
            !s.activeBreak &&
            (rec.actionState === 'caution' || rec.actionState === 'rest_recommended')
          ) {
            const toastGuidance = buildActionableGuidance({
              estimate,
              facialIndicators: facial,
              latestAssessment: assessment,
              secondsSinceLastBreak: sinceBreakSec,
              breakFrequencyMinutes: s.settings.breakFrequencyMinutes,
              sensitivity: s.settings.alertSensitivity,
              rotationIndex: recommendationRotationRef.current,
              cognitiveDimension: cogDim,
              profile: s.settings.profile,
              cameraStatus: s.cameraStatus,
              sessionStatus: s.sessionStatus,
            });
            const simPrefix = isSim ? '[SIMULACIÓN] ' : '';
            const isSafetyUrgent = toastGuidance.safetyAlert?.severity === 'critical';
            const toastTitle = isSafetyUrgent
              ? `${simPrefix}Alerta de seguridad: descanso recomendado`
              : rec.actionState === 'rest_recommended'
                ? `${simPrefix}Descanso recomendado ahora`
                : `${simPrefix}Precaución: conviene programar una pausa`;
            const toastMessage = isSafetyUrgent
              ? toastGuidance.actionTitle
              : `${toastGuidance.actionTitle} (${rec.suggestedMinutesMin}–${rec.suggestedMinutesMax} min).`;

            pushNotification(
              {
                type: isSafetyUrgent ? 'warning' : 'break',
                title: toastTitle,
                message: toastMessage,
                actionLabel:
                  s.settings.profile.activityType === 'driving' &&
                  s.settings.profile.isCurrentlyDriving
                    ? undefined
                    : 'Iniciar descanso',
                actionType:
                  s.settings.profile.activityType === 'driving' &&
                  s.settings.profile.isCurrentlyDriving
                    ? undefined
                    : 'start_break',
              },
              {
                playSound: true,
                sendBrowser: !isSim,
                soundVariant:
                  isSafetyUrgent || rec.actionState === 'rest_recommended' ? 'alert' : 'soft',
              }
            );
          }
          lastAlertCategoryRef.current = estimate.category;
        }
      }

      return estimate;
    },
    [pushNotification]
  );

  // Recompute immediately when fatigue-relevant preferences change (e.g. experimental cognitive toggle or weights)
  const settingsRecomputeMountedRef = useRef(false);
  useEffect(() => {
    if (!settingsRecomputeMountedRef.current) {
      settingsRecomputeMountedRef.current = true;
      return;
    }
    if (stateRef.current.monitoringMode === 'demo') return;
    recomputeFatigue({
      immediateShift: true,
      forceRecommendationUpdate: true,
    });
  }, [
    settings.experimentalCognitiveIntegration,
    settings.weights,
    settings.breakFrequencyMinutes,
    settings.alertSensitivity,
    recomputeFatigue,
  ]);

  // Finalize an active real 2-minute timed facial evaluation cleanly (deduplicated)
  const finalizeTimedFacialEvaluation = useCallback(() => {
    if (timedFacialFinalizedRef.current || !timedEvaluatorRef.current.isRunning()) return;
    timedFacialFinalizedRef.current = true;

    const now = Date.now();
    const startedAt = timedEvaluatorRef.current.getStartedAt() || now - TIMED_FACIAL_DURATION_MS;
    const finalized = timedEvaluatorRef.current.finalize(now, calibratorRef.current.getProfile());

    setFacialIndicators(finalized.indicators);
    setTimedFacialProgress({
      status: 'completed',
      durationMs: finalized.plannedDurationMs,
      elapsedMs: finalized.durationMs,
      remainingMs: 0,
      remainingSeconds: 0,
      progressPct: 100,
      totalFrames: finalized.totalFrames,
      validFrames: finalized.validFrames,
      discardedFrames: finalized.discardedFrames,
      validRatio: finalized.validRatio,
      interruptionCount: finalized.interruptionCount,
      currentFaceDetected: finalized.indicators.faceDetected,
      currentQualityLevel: finalized.qualityLevel,
      positioningHint: finalized.isReliable
        ? 'Evaluación facial de 2 minutos completada.'
        : 'Evaluación finalizada con muestras insuficientes.',
      currentIssues: finalized.qualityReasons,
      readyToFinish: false,
    });

    const s = stateRef.current;
    const estimate = recomputeFatigue({
      facial: finalized.indicators,
      simulatedCameraActive: true,
      isSimulated: false,
      immediateShift: true,
      forceRecommendationUpdate: true,
      recordSample: s.sessionStatus === 'running',
    });

    const freshAssessmentScore =
      s.latestAssessment &&
      Math.max(0, now - s.latestAssessment.timestamp) <= SELF_ASSESSMENT_MAX_AGE_MS
        ? s.latestAssessment.computedScore
        : null;
    const cogDim = evaluateCognitiveDimension(s.cognitiveResults, now, freshAssessmentScore);

    const guidance: ActionableGuidance = buildActionableGuidance({
      estimate,
      facialIndicators: finalized.indicators,
      latestAssessment: s.latestAssessment,
      secondsSinceLastBreak: s.secondsSinceLastBreak,
      breakFrequencyMinutes: s.settings.breakFrequencyMinutes,
      sensitivity: s.settings.alertSensitivity,
      cognitiveDimension: cogDim,
      profile: s.settings.profile,
      cameraStatus: finalized.isReliable ? 'active' : 'no_face',
      sessionStatus: s.sessionStatus,
    });

    const linkedSessionId =
      s.sessionStatus !== 'idle' && sessionStartedAt ? `ses-${sessionStartedAt}` : undefined;

    const record = buildTimedFacialRecord({
      startedAt,
      completedAt: now,
      finalized,
      actionState: guidance.state,
      stateLabel: guidance.stateLabel,
      fatigueScore: finalized.isReliable ? estimate.score : null,
      isSimulated: false,
      linkedSessionId,
    });

    setFacialEvaluations((prev) => {
      if (prev.some((ev) => ev.id === record.id)) return prev;
      return [record, ...prev];
    });

    setEvaluationPopup(buildTimedFacialPopupPayload(record, guidance));

    pushNotification(
      {
        type: finalized.isReliable ? 'success' : 'warning',
        title: finalized.isReliable
          ? 'Evaluación facial (2 min) completada'
          : 'Evaluación facial no fiable',
        message: finalized.isReliable
          ? `Estado: ${guidance.stateLabel} · ${finalized.validFrames} muestras válidas guardadas.`
          : 'No se alcanzó una cantidad suficiente de muestras fiables.',
      },
      { playSound: true }
    );
  }, [pushNotification, recomputeFatigue, sessionStartedAt]);

  const cancelTimedFacialEvaluation = useCallback(() => {
    if (timedSimTimerRef.current !== null) {
      window.clearInterval(timedSimTimerRef.current);
      timedSimTimerRef.current = null;
    }
    const wasRunning = timedEvaluatorRef.current.isRunning();
    timedEvaluatorRef.current.reset();
    timedFacialFinalizedRef.current = false;
    setTimedFacialProgress(null);

    if (wasRunning) {
      pushNotification({
        type: 'info',
        title: 'Evaluación facial cancelada',
        message: 'La evaluación interrumpida no se ha guardado en tu historial.',
      });
    }
  }, [pushNotification]);

  // Stop camera & release tracks completely
  const stopCameraMonitoring = useCallback(() => {
    if (frameLoopRef.current !== null) {
      cancelAnimationFrame(frameLoopRef.current);
      frameLoopRef.current = null;
    }
    if (timedSimTimerRef.current !== null) {
      window.clearInterval(timedSimTimerRef.current);
      timedSimTimerRef.current = null;
    }
    if (timedEvaluatorRef.current.isRunning()) {
      timedEvaluatorRef.current.reset();
      timedFacialFinalizedRef.current = false;
      setTimedFacialProgress(null);
    }
    cameraService.stopCamera(processingVideoRef.current);
    setCameraStream(null);
    setLatestLandmarks(undefined);
    setCameraStatus('idle');
    setFacialIndicators(createEmptyFacialIndicators(false));
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (frameLoopRef.current !== null) {
        cancelAnimationFrame(frameLoopRef.current);
      }
      if (timedSimTimerRef.current !== null) {
        window.clearInterval(timedSimTimerRef.current);
      }
      cameraService.stopCamera(processingVideoRef.current);
      mediapipeService.dispose();
    };
  }, []);

  // Explicit user-triggered camera authorization & MediaPipe loop
  const startCameraMonitoring = useCallback(async () => {
    setCameraError(null);
    setCameraStatus('requesting');

    const camRes = await cameraService.requestCamera();
    if (!camRes.stream) {
      setCameraStatus(camRes.errorType === 'denied' ? 'denied' : 'unavailable');
      setCameraError(camRes.errorMessage);
      pushNotification({
        type: 'warning',
        title: 'Cámara no disponible',
        message:
          camRes.errorMessage ??
          'No se pudo acceder a la cámara. Puedes continuar sin cámara.',
      });
      return false;
    }

    // Create persistent off-screen video element so camera stays alive across page navigation
    if (!processingVideoRef.current) {
      const vid = document.createElement('video');
      vid.muted = true;
      vid.playsInline = true;
      processingVideoRef.current = vid;
    }

    try {
      await cameraService.attachToVideo(processingVideoRef.current, camRes.stream);
    } catch {
      cameraService.stopCamera(processingVideoRef.current);
      setCameraStatus('error');
      setCameraError('No se pudo reproducir el flujo de vídeo local.');
      return false;
    }

    setCameraStream(camRes.stream);
    setMonitoringMode('camera');
    setCameraStatus('loading_model');

    const mpRes = await mediapipeService.initialize();
    if (!mpRes.ok) {
      // Keep camera stopped if MediaPipe fails so resources aren't wasted, let user continue without camera
      cameraService.stopCamera(processingVideoRef.current);
      setCameraStream(null);
      setCameraStatus('error');
      setCameraError(mpRes.errorMessage);
      pushNotification({
        type: 'warning',
        title: 'Error al cargar análisis facial',
        message:
          mpRes.errorMessage ??
          'El motor de visión artificial no se pudo inicializar. Puedes continuar sin cámara.',
      });
      return false;
    }

    // Reset calibration & analyzer for fresh individualized baseline
    const freshCal = calibratorRef.current.reset();
    facialAnalyzerRef.current.reset();
    setCalibration(freshCal);
    setCameraStatus('calibrating');

    let calibrationNotified = false;
    let consecutiveNoFace = 0;

    const tickLoop = (rafNow: number) => {
      if (!cameraService.hasActiveStream()) {
        setCameraStatus('error');
        setCameraError(
          'La señal de la cámara se interrumpió. El seguimiento continúa mediante autoevaluaciones y tiempo de actividad.'
        );
        setCameraStream(null);
        return;
      }

      if (rafNow - lastFrameRunRef.current >= FRAME_INTERVAL_MS) {
        lastFrameRunRef.current = rafNow;
        const vid = processingVideoRef.current;
        if (vid) {
          const rawFrame = mediapipeService.processVideoFrame(vid, rafNow);
          if (rawFrame) {
            setLatestLandmarks(rawFrame.landmarks);

            if (!rawFrame.faceDetected) {
              consecutiveNoFace += 1;
              if (consecutiveNoFace >= 10) {
                setCameraStatus('no_face');
              }
            } else {
              consecutiveNoFace = 0;
            }

            let currentCal = calibratorRef.current.getProfile();
            if (!currentCal.completed) {
              currentCal = calibratorRef.current.addSample(rawFrame);
              setCalibration(currentCal);
              if (currentCal.completed && !calibrationNotified) {
                calibrationNotified = true;
                setCameraStatus('active');
                pushNotification(
                  {
                    type: 'success',
                    title: 'Calibración facial completada',
                    message:
                      'Referencias individuales establecidas. El análisis local de indicadores está activo.',
                  },
                  { playSound: true }
                );
              }
            } else if (rawFrame.faceDetected) {
              setCameraStatus('active');
            }

            const analyzed = facialAnalyzerRef.current.processFrame(rawFrame, currentCal);
            setFacialIndicators(analyzed);

            if (timedEvaluatorRef.current.isRunning()) {
              const timedOut = timedEvaluatorRef.current.processFrame(rawFrame, currentCal);
              setTimedFacialProgress(timedOut.progress);
              if (timedOut.progress.readyToFinish) {
                finalizeTimedFacialEvaluation();
              }
            }
          }
        }
      }

      frameLoopRef.current = requestAnimationFrame(tickLoop);
    };

    lastFrameRunRef.current = 0;
    frameLoopRef.current = requestAnimationFrame(tickLoop);
    return true;
  }, [finalizeTimedFacialEvaluation, pushNotification]);

  const startTimedFacialEvaluation = useCallback(
    async (durationMs = TIMED_FACIAL_DURATION_MS) => {
      if (timedSimTimerRef.current !== null) {
        window.clearInterval(timedSimTimerRef.current);
        timedSimTimerRef.current = null;
      }
      if (stateRef.current.monitoringMode === 'demo') {
        setMonitoringMode('camera');
      }
      if (!cameraService.hasActiveStream()) {
        const ok = await startCameraMonitoring();
        if (!ok) return false;
      }
      timedFacialFinalizedRef.current = false;
      const initialProgress = timedEvaluatorRef.current.start(Date.now(), durationMs);
      setTimedFacialProgress(initialProgress);
      pushNotification({
        type: 'info',
        title: 'Evaluación facial de 2 minutos iniciada',
        message:
          'Coloca tu rostro centrado con buena iluminación. Al llegar a 00:00 se mostrará el resultado automáticamente.',
      });
      return true;
    },
    [pushNotification, startCameraMonitoring]
  );

  const runSimulatedTimedFacialEvaluation = useCallback(
    (scenario: DemoScenario, previewSeconds = 3) => {
      if (timedSimTimerRef.current !== null) {
        window.clearInterval(timedSimTimerRef.current);
        timedSimTimerRef.current = null;
      }
      if (timedEvaluatorRef.current.isRunning()) {
        timedEvaluatorRef.current.reset();
      }
      timedFacialFinalizedRef.current = false;

      const safePreview = Math.max(1, previewSeconds);
      const startedAt = Date.now();
      let ticksLeft = safePreview;

      const emitSimulatedProgress = (leftSec: number) => {
        const ratioDone = (safePreview - leftSec) / safePreview;
        const simulatedRemainingSec = Math.max(0, Math.round(120 * (1 - ratioDone)));
        const simulatedTotal = Math.round(ratioDone * 1200);
        const isUnreliableSc = scenario === 'unreliable_camera' || scenario === 'insufficient_data';
        const simulatedValid = isUnreliableSc
          ? Math.round(simulatedTotal * 0.22)
          : Math.round(simulatedTotal * 0.88);
        setTimedFacialProgress({
          status: leftSec > 0 ? 'running' : 'completed',
          durationMs: TIMED_FACIAL_DURATION_MS,
          elapsedMs: (120 - simulatedRemainingSec) * 1000,
          remainingMs: simulatedRemainingSec * 1000,
          remainingSeconds: simulatedRemainingSec,
          progressPct: Math.round(ratioDone * 100),
          totalFrames: simulatedTotal,
          validFrames: simulatedValid,
          discardedFrames: Math.max(0, simulatedTotal - simulatedValid),
          validRatio: simulatedTotal > 0 ? Math.round((simulatedValid / simulatedTotal) * 100) / 100 : 0,
          interruptionCount: isUnreliableSc ? 4 : 0,
          currentFaceDetected: !isUnreliableSc,
          currentQualityLevel: isUnreliableSc ? 'unreliable' : 'valid',
          positioningHint: isUnreliableSc
            ? 'SIMULACIÓN: baja continuidad de muestras faciales para probar el estado no fiable.'
            : 'SIMULACIÓN: analizando fotogramas válidos de prueba (no se guarda en historial).',
          currentIssues: isUnreliableSc
            ? ['Muestras válidas insuficientes en el escenario simulado.']
            : [],
          readyToFinish: leftSec <= 0,
        });
      };

      emitSimulatedProgress(ticksLeft);

      timedSimTimerRef.current = window.setInterval(() => {
        ticksLeft -= 1;
        if (ticksLeft > 0) {
          emitSimulatedProgress(ticksLeft);
          return;
        }
        if (timedSimTimerRef.current !== null) {
          window.clearInterval(timedSimTimerRef.current);
          timedSimTimerRef.current = null;
        }
        emitSimulatedProgress(0);

        const now = Date.now();
        const snap = generateDemoSnapshot(scenario, 2, now);
        setDemoScenarioState(scenario);
        setFacialIndicators(snap.facialIndicators);
        setLatestAssessment(snap.simulatedAssessment);
        setSimulatedCognitiveDimension(snap.simulatedCognitiveDimension);
        setActiveSeconds(snap.simulatedActiveSeconds);
        setSecondsSinceLastBreak(snap.simulatedSinceBreakSeconds);

        const est = recomputeFatigue({
          facial: snap.facialIndicators,
          assessment: snap.simulatedAssessment,
          simulatedCameraActive: snap.simulatedCameraActive,
          simulatedCognitive: snap.simulatedCognitiveDimension,
          activeSec: snap.simulatedActiveSeconds,
          sinceBreakSec: snap.simulatedSinceBreakSeconds,
          isSimulated: true,
          recordSample: true,
          forceRecommendationUpdate: true,
          immediateShift: true,
        });

        const s = stateRef.current;
        const guidance = buildActionableGuidance({
          estimate: est,
          facialIndicators: snap.facialIndicators,
          latestAssessment: snap.simulatedAssessment,
          secondsSinceLastBreak: snap.simulatedSinceBreakSeconds,
          breakFrequencyMinutes: s.settings.breakFrequencyMinutes,
          sensitivity: s.settings.alertSensitivity,
          cognitiveDimension: snap.simulatedCognitiveDimension,
          profile: s.settings.profile,
          cameraStatus: snap.simulatedCameraActive ? 'active' : 'no_face',
          sessionStatus: 'running',
        });

        const isUnreliableSc =
          scenario === 'unreliable_camera' ||
          scenario === 'insufficient_data' ||
          guidance.state === 'unreliable';

        const simRecord = buildTimedFacialRecord({
          id: `sim-fac-${now}`,
          startedAt,
          completedAt: now,
          finalized: {
            indicators: snap.facialIndicators,
            qualityLevel: isUnreliableSc ? 'unreliable' : snap.facialIndicators.qualityLevel ?? 'valid',
            qualityReasons:
              snap.facialIndicators.qualityIssues && snap.facialIndicators.qualityIssues.length > 0
                ? snap.facialIndicators.qualityIssues
                : isUnreliableSc
                  ? ['No se alcanzó una cantidad suficiente de muestras fiables en la simulación.']
                  : [],
            isReliable: !isUnreliableSc,
            totalFrames: 1200,
            validFrames: isUnreliableSc ? 240 : 1056,
            discardedFrames: isUnreliableSc ? 960 : 144,
            validRatio: isUnreliableSc ? 0.2 : 0.88,
            interruptionCount: isUnreliableSc ? 4 : 0,
            calibrated: !isUnreliableSc,
            durationMs: TIMED_FACIAL_DURATION_MS,
            plannedDurationMs: TIMED_FACIAL_DURATION_MS,
          },
          actionState: guidance.state,
          stateLabel: guidance.stateLabel,
          fatigueScore: isUnreliableSc ? null : est.score,
          isSimulated: true,
        });

        // Simulated timed evaluations are NEVER saved to LocalStorage or facialEvaluations!
        setEvaluationPopup(buildTimedFacialPopupPayload(simRecord, guidance));
      }, 900);
    },
    [recomputeFatigue]
  );

  const recalibrateCamera = useCallback(() => {
    if (!cameraService.hasActiveStream()) return;
    const freshCal = calibratorRef.current.reset();
    facialAnalyzerRef.current.reset();
    setCalibration(freshCal);
    setCameraStatus('calibrating');
    pushNotification({
      type: 'info',
      title: 'Recalibrando referencia facial',
      message: 'Mantén una postura cómoda mirando a la pantalla durante unos segundos.',
    });
  }, [pushNotification]);

  // Demo mode controls
  const applyDemoScenario = useCallback(
    (scenario: DemoScenario, resetTick = true) => {
      if (resetTick) {
        demoTickRef.current = 0;
      }
      setDemoScenarioState(scenario);
      const snap = generateDemoSnapshot(scenario, demoTickRef.current, Date.now());
      setFacialIndicators(snap.facialIndicators);
      setLatestAssessment(snap.simulatedAssessment);
      setSimulatedCognitiveDimension(snap.simulatedCognitiveDimension);
      setActiveSeconds(snap.simulatedActiveSeconds);
      setSecondsSinceLastBreak(snap.simulatedSinceBreakSeconds);
      recomputeFatigue({
        facial: snap.facialIndicators,
        assessment: snap.simulatedAssessment,
        simulatedCameraActive: snap.simulatedCameraActive,
        simulatedCognitive: snap.simulatedCognitiveDimension,
        activeSec: snap.simulatedActiveSeconds,
        sinceBreakSec: snap.simulatedSinceBreakSeconds,
        isSimulated: true,
        recordSample: true,
        forceRecommendationUpdate: true,
        immediateShift: true,
      });
    },
    [recomputeFatigue]
  );

  const enableDemoMode = useCallback(
    (scenario: DemoScenario = 'moderate') => {
      stopCameraMonitoring();
      setMonitoringMode('demo');
      setSessionStatus('running');
      setSessionStartedAt(Date.now());
      setCurrentSamples([]);
      setCurrentBreaks([]);
      setCurrentAssessments([]);
      fatigueEngineRef.current.reset();
      lastAlertCategoryRef.current = 'low';
      applyDemoScenario(scenario, true);
      pushNotification({
        type: 'info',
        title: 'Modo simulación activo',
        message:
          'Los indicadores mostrados son simulados para pruebas. No se guardan ni mezclan con tu historial real.',
      });
    },
    [applyDemoScenario, pushNotification, stopCameraMonitoring]
  );

  const exitDemoMode = useCallback(() => {
    if (timedSimTimerRef.current !== null) {
      window.clearInterval(timedSimTimerRef.current);
      timedSimTimerRef.current = null;
    }
    setTimedFacialProgress(null);
    setEvaluationPopup((prev) => (prev?.isSimulated ? null : prev));
    setMonitoringMode('no-camera');
    setSessionStatus('idle');
    setSessionStartedAt(null);
    setActiveSeconds(0);
    setPausedSeconds(0);
    setSecondsSinceLastBreak(0);
    setSecondsSinceLastAssessment(0);
    setCurrentSamples([]);
    setCurrentBreaks([]);
    setCurrentAssessments([]);
    setLatestAssessment(null);
    setSimulatedCognitiveDimension(null);
    setActiveBreak(null);
    setFacialIndicators(createEmptyFacialIndicators(false));
    fatigueEngineRef.current.reset();
    setFatigueEstimate(createInitialEstimate());
    setCurrentRecommendation(null);
    lastAlertCategoryRef.current = 'low';
  }, []);

  // Enter app from Welcome page
  const enterApp = useCallback(
    (mode: MonitoringMode) => {
      storageService.setCompletedOnboarding(true);
      setShowWelcome(false);
      updateSettings({ preferredMode: mode });

      if (mode === 'demo') {
        enableDemoMode('moderate');
        setActiveRoute('dashboard');
      } else if (mode === 'camera') {
        setMonitoringMode('camera');
        // Never auto-start camera: direct user to Monitoring screen to authorize explicitly
        setActiveRoute('monitoring');
      } else {
        setMonitoringMode('no-camera');
        setActiveRoute('dashboard');
      }
    },
    [enableDemoMode, updateSettings]
  );

  // Session lifecycle (Real sessions)
  const startSession = useCallback(
    (modeOverride?: MonitoringMode) => {
      const targetMode = modeOverride ?? monitoringMode;
      if (targetMode === 'demo') {
        enableDemoMode(demoScenario);
        return;
      }

      setMonitoringMode(targetMode);
      setSessionStatus('running');
      setSessionStartedAt(Date.now());
      setActiveSeconds(0);
      setPausedSeconds(0);
      setSecondsSinceLastBreak(0);
      setSecondsSinceLastAssessment(0);
      setCurrentSamples([]);
      setCurrentBreaks([]);
      setCurrentAssessments([]);
      assessmentPromptedRef.current = false;
      fatigueEngineRef.current.reset();
      lastAlertCategoryRef.current = 'low';

      const est = recomputeFatigue({
        activeSec: 0,
        sinceBreakSec: 0,
        isSimulated: false,
        recordSample: true,
        forceRecommendationUpdate: true,
      });

      setCurrentSamples([
        {
          timestamp: Date.now(),
          elapsedSeconds: 0,
          score: est.score,
          category: est.category,
          visualScore: est.breakdown.visualScore,
          selfScore: est.breakdown.selfAssessmentScore,
          activityScore: est.breakdown.activityScore,
        },
      ]);

      pushNotification({
        type: 'success',
        title: 'Sesión iniciada',
        message:
          targetMode === 'camera'
            ? 'Sesión activa. Puedes activar la cámara local en Monitoreo cuando lo desees.'
            : 'Sesión activa sin cámara. Usa las autoevaluaciones periódicas para estimar tu fatiga.',
      });
    },
    [demoScenario, enableDemoMode, monitoringMode, pushNotification, recomputeFatigue]
  );

  const pauseSession = useCallback(() => {
    if (sessionStatus === 'running') {
      setSessionStatus('paused');
    }
  }, [sessionStatus]);

  const resumeSession = useCallback(() => {
    if (sessionStatus === 'paused') {
      setSessionStatus('running');
    }
  }, [sessionStatus]);

  const finishSession = useCallback(() => {
    if (sessionStatus === 'idle') return;

    const now = Date.now();
    const isSim = monitoringMode === 'demo';

    if (!isSim && sessionStartedAt !== null) {
      const samples =
        currentSamples.length > 0
          ? currentSamples
          : [
              {
                timestamp: now,
                elapsedSeconds: activeSeconds,
                score: fatigueEstimate.score,
                category: fatigueEstimate.category,
                visualScore: fatigueEstimate.breakdown.visualScore,
                selfScore: fatigueEstimate.breakdown.selfAssessmentScore,
                activityScore: fatigueEstimate.breakdown.activityScore,
              },
            ];

      const avgFatigue = Math.round(
        samples.reduce((acc, s) => acc + s.score, 0) / samples.length
      );
      const maxFatigue = Math.max(...samples.map((s) => s.score));

      const record: SessionRecord = {
        id: `ses-${sessionStartedAt}`,
        dateISO: toLocalDateISO(new Date(sessionStartedAt)),
        startedAt: sessionStartedAt,
        endedAt: now,
        activeSeconds: Math.max(1, activeSeconds),
        pausedSeconds,
        mode: monitoringMode,
        isSimulated: false,
        samples,
        breaks: currentBreaks,
        selfAssessments: currentAssessments,
        recommendationsCount: recentRecommendations.length,
        avgFatigue,
        maxFatigue,
        finalCategory: classifyFatigue(avgFatigue),
      };

      setSavedSessions((prev) => [record, ...prev]);
      pushNotification({
        type: 'success',
        title: 'Sesión guardada en tu historial',
        message: `Duración registrada: ${Math.max(1, Math.round(activeSeconds / 60))} min · Fatiga promedio: ${avgFatigue}/100.`,
      });
    } else if (isSim) {
      pushNotification({
        type: 'info',
        title: 'Sesión de demostración finalizada',
        message: 'Al ser una simulación, no se ha guardado en el historial real.',
      });
    }

    stopCameraMonitoring();
    setSessionStatus('idle');
    setSessionStartedAt(null);
    setActiveSeconds(0);
    setPausedSeconds(0);
    setSecondsSinceLastBreak(0);
    setSecondsSinceLastAssessment(0);
    setActiveBreak(null);
    setCurrentSamples([]);
    setCurrentBreaks([]);
    setCurrentAssessments([]);
    setLatestAssessment(null);
    setSimulatedCognitiveDimension(null);
    setCurrentRecommendation(null);
    setRecentRecommendations([]);
    if (isSim) {
      setMonitoringMode('no-camera');
    }
    fatigueEngineRef.current.reset();
    setFatigueEstimate(createInitialEstimate());
    lastAlertCategoryRef.current = 'low';
  }, [
    activeSeconds,
    currentAssessments,
    currentBreaks,
    currentSamples,
    fatigueEstimate,
    monitoringMode,
    pausedSeconds,
    pushNotification,
    recentRecommendations.length,
    sessionStartedAt,
    sessionStatus,
    stopCameraMonitoring,
  ]);

  // Self-assessment submission
  const submitSelfAssessment = useCallback(
    (input: SelfAssessmentInput) => {
      const now = Date.now();
      const computedScore = calculateSelfAssessmentScore(input);
      const record: SelfAssessmentRecord = {
        ...input,
        id: `sa-${now}`,
        timestamp: now,
        computedScore,
      };

      setLatestAssessment(record);
      setSecondsSinceLastAssessment(0);
      assessmentPromptedRef.current = false;
      setIsAssessmentModalOpen(false);

      if (sessionStatus !== 'idle') {
        setCurrentAssessments((prev) => [record, ...prev]);
      }

      // Immediately update fatigue estimate with fresh self-assessment
      recomputeFatigue({
        assessment: record,
        recordSample: sessionStatus === 'running',
        forceRecommendationUpdate: true,
        immediateShift: true,
      });

      pushNotification({
        type: 'success',
        title: 'Autoevaluación registrada',
        message: `Índice percibido: ${computedScore}/100. Motor de estimación actualizado.`,
      });
    },
    [pushNotification, recomputeFatigue, sessionStatus]
  );

  // Break timer controls
  const startBreak = useCallback(
    (rec?: BreakRecommendation, customDurationSeconds?: number) => {
      const targetRec =
        rec ??
        currentRecommendation ??
        generateBreakRecommendation({
          estimate: fatigueEstimate,
          facialIndicators,
          latestAssessment,
          secondsSinceLastBreak,
          breakFrequencyMinutes: settings.breakFrequencyMinutes,
          sensitivity: settings.alertSensitivity,
        });

      const durationSec = Math.max(
        30,
        customDurationSeconds ?? targetRec.defaultDurationSeconds
      );

      setActiveBreak({
        recommendation: { ...targetRec, status: 'started' },
        totalSeconds: durationSec,
        remainingSeconds: durationSec,
        isPaused: false,
        startedAt: Date.now(),
      });

      if (sessionStatus === 'running') {
        setSessionStatus('on_break');
      }
    },
    [
      currentRecommendation,
      facialIndicators,
      fatigueEstimate,
      latestAssessment,
      secondsSinceLastBreak,
      sessionStatus,
      settings.alertSensitivity,
      settings.breakFrequencyMinutes,
    ]
  );

  const togglePauseBreak = useCallback(() => {
    setActiveBreak((prev) => (prev ? { ...prev, isPaused: !prev.isPaused } : null));
  }, []);

  const completeActiveBreak = useCallback(
    (completedEarly = false) => {
      const brk = stateRef.current.activeBreak;
      if (!brk) return;

      const now = Date.now();
      const actualSec = Math.max(1, brk.totalSeconds - brk.remainingSeconds);

      const breakRecord: BreakRecord = {
        id: `brk-${now}`,
        startedAt: brk.startedAt,
        endedAt: now,
        plannedDurationSeconds: brk.totalSeconds,
        actualDurationSeconds: actualSec,
        completed: true,
        activityTitle: brk.recommendation.activity.title,
        fatigueBefore: stateRef.current.fatigueEstimate.score,
        reason: brk.recommendation.reason,
      };

      setCurrentBreaks((prev) => [breakRecord, ...prev]);
      setSecondsSinceLastBreak(0);
      setActiveBreak(null);
      setCurrentRecommendation((prev) =>
        prev ? { ...prev, status: 'completed' } : null
      );

      if (stateRef.current.sessionStatus === 'on_break') {
        setSessionStatus('running');
      }

      // Gently reduce smoothed fatigue after a completed break
      const reduced = Math.max(8, stateRef.current.fatigueEstimate.score - (completedEarly ? 12 : 22));
      fatigueEngineRef.current.reset(reduced);
      recomputeFatigue({
        sinceBreakSec: 0,
        recordSample: true,
        forceRecommendationUpdate: true,
      });

      pushNotification(
        {
          type: 'success',
          title: 'Descanso finalizado',
          message: `Has completado "${brk.recommendation.activity.title}". Temporizador de actividad reiniciado.`,
        },
        { playSound: true, sendBrowser: true }
      );
    },
    [pushNotification, recomputeFatigue]
  );

  const cancelActiveBreak = useCallback(() => {
    setActiveBreak(null);
    if (stateRef.current.sessionStatus === 'on_break') {
      setSessionStatus('running');
    }
  }, []);

  const snoozeRecommendation = useCallback(
    (minutes = 10) => {
      const until = Date.now() + minutes * 60_000;
      setSnoozedUntil(until);
      setCurrentRecommendation((prev) =>
        prev ? { ...prev, status: 'snoozed', snoozedUntil: until } : null
      );
      pushNotification({
        type: 'info',
        title: 'Recomendación pospuesta',
        message: `Te recordaremos hacer una pausa en ${minutes} minutos si la fatiga continúa.`,
      });
    },
    [pushNotification]
  );

  const dismissRecommendation = useCallback(() => {
    setCurrentRecommendation((prev) =>
      prev ? { ...prev, status: 'dismissed' } : null
    );
  }, []);

  // Main 1-second timer loop (session duration, break countdown, self-assessment schedule, periodic fatigue recompute)
  useEffect(() => {
    const interval = window.setInterval(() => {
      const s = stateRef.current;

      // 0. Keep real 2-minute timed facial countdown ticking smoothly & auto-finish at 00:00
      if (timedEvaluatorRef.current.isRunning()) {
        const progress = timedEvaluatorRef.current.getProgress(
          Date.now(),
          s.facialIndicators.faceDetected,
          s.facialIndicators.qualityLevel ?? 'unreliable',
          s.facialIndicators.qualityIssues ?? []
        );
        setTimedFacialProgress(progress);
        if (progress.readyToFinish) {
          finalizeTimedFacialEvaluation();
        }
      }

      // 1. Active break countdown
      if (s.activeBreak && !s.activeBreak.isPaused) {
        if (s.activeBreak.remainingSeconds <= 1) {
          completeActiveBreak(false);
        } else {
          setActiveBreak((prev) =>
            prev ? { ...prev, remainingSeconds: prev.remainingSeconds - 1 } : null
          );
        }
        return;
      }

      // 2. Demo mode periodic simulation update (every 3s)
      if (s.monitoringMode === 'demo' && s.sessionStatus === 'running') {
        demoTickRef.current += 1;
        if (demoTickRef.current % 3 === 0) {
          const snap = generateDemoSnapshot(s.demoScenario, demoTickRef.current, Date.now());
          setFacialIndicators(snap.facialIndicators);
          setSimulatedCognitiveDimension(snap.simulatedCognitiveDimension);
          setActiveSeconds(snap.simulatedActiveSeconds);
          setSecondsSinceLastBreak(snap.simulatedSinceBreakSeconds);
          recomputeFatigue({
            facial: snap.facialIndicators,
            assessment: snap.simulatedAssessment,
            simulatedCameraActive: snap.simulatedCameraActive,
            simulatedCognitive: snap.simulatedCognitiveDimension,
            activeSec: snap.simulatedActiveSeconds,
            sinceBreakSec: snap.simulatedSinceBreakSeconds,
            isSimulated: true,
            recordSample: true,
          });
        }
        return;
      }

      // 3. Real session timers
      if (s.sessionStatus === 'running') {
        const nextActive = s.activeSeconds + 1;
        const nextSinceBreak = s.secondsSinceLastBreak + 1;
        setActiveSeconds(nextActive);
        setSecondsSinceLastBreak(nextSinceBreak);

        setSecondsSinceLastAssessment((prev) => {
          const next = prev + 1;
          const intervalSec = s.settings.selfAssessmentIntervalMinutes * 60;
          if (next >= intervalSec && !assessmentPromptedRef.current) {
            assessmentPromptedRef.current = true;
            pushNotification(
              {
                type: 'assessment',
                title: 'Hora de tu autoevaluación breve',
                message:
                  'Cuéntanos cómo percibes tu cansancio y concentración para afinar la estimación.',
                actionLabel: 'Responder ahora',
                actionType: 'open_assessment',
              },
              { playSound: true, sendBrowser: true }
            );
          }
          return next;
        });

        // Recompute fatigue every 5 seconds and store a chart sample every 10 seconds
        if (nextActive % 5 === 0) {
          recomputeFatigue({
            activeSec: nextActive,
            sinceBreakSec: nextSinceBreak,
            isSimulated: false,
            recordSample: nextActive % 10 === 0,
          });
        }
      } else if (s.sessionStatus === 'paused') {
        setPausedSeconds((prev) => prev + 1);
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [completeActiveBreak, finalizeTimedFacialEvaluation, pushNotification, recomputeFatigue]);

  // Browser notification explicit permission request
  const requestBrowserNotifications = useCallback(async () => {
    const perm = await notificationService.requestBrowserPermission();
    setBrowserPermission(perm);
    if (perm === 'granted') {
      updateSettings({ browserNotificationsEnabled: true });
      pushNotification({
        type: 'success',
        title: 'Notificaciones del navegador activadas',
        message: 'Recibirás avisos discretos cuando sea recomendable tomar una pausa.',
      });
    } else {
      updateSettings({ browserNotificationsEnabled: false });
      pushNotification({
        type: 'warning',
        title: 'Notificaciones del navegador no autorizadas',
        message: 'Seguirás viendo las alertas internas dentro de PAUSA.',
      });
    }
    return perm;
  }, [pushNotification, updateSettings]);

  const addCognitiveResult = useCallback(
    (result: CognitiveTestResult, options?: { openPopup?: boolean }) => {
      if (!result.valid || result.isSimulated) return;
      // Deduplicate by ID so accidental double callbacks can never duplicate stored results
      if (stateRef.current.cognitiveResults.some((r) => r.id === result.id)) return;

      const linkedSessionId =
        sessionStatus !== 'idle' && sessionStartedAt ? `ses-${sessionStartedAt}` : undefined;
      const enriched: CognitiveTestResult = linkedSessionId
        ? { ...result, linkedSessionId }
        : result;

      const nextResults = [enriched, ...stateRef.current.cognitiveResults];
      stateRef.current.cognitiveResults = nextResults;
      setCognitiveResults(nextResults);

      const est = recomputeFatigue({
        forceRecommendationUpdate: true,
        immediateShift: settings.experimentalCognitiveIntegration,
        recordSample: sessionStatus === 'running',
      });

      if (options?.openPopup !== false) {
        const s = stateRef.current;
        const now = Date.now();
        const freshScore =
          s.latestAssessment &&
          Math.max(0, now - s.latestAssessment.timestamp) <= SELF_ASSESSMENT_MAX_AGE_MS
            ? s.latestAssessment.computedScore
            : null;
        const cogDim = evaluateCognitiveDimension(nextResults, now, freshScore);
        const guidance = buildActionableGuidance({
          estimate: est,
          facialIndicators: s.facialIndicators,
          latestAssessment: s.latestAssessment,
          secondsSinceLastBreak: s.secondsSinceLastBreak,
          breakFrequencyMinutes: s.settings.breakFrequencyMinutes,
          sensitivity: s.settings.alertSensitivity,
          cognitiveDimension: cogDim,
          profile: s.settings.profile,
          cameraStatus: s.cameraStatus,
          sessionStatus: s.sessionStatus,
        });
        setEvaluationPopup(buildCognitiveSinglePopupPayload(enriched, nextResults, guidance));
      }

      pushNotification({
        type: 'success',
        title: 'Evaluación cognitiva guardada',
        message: 'Resultado registrado en tu historial local y referencia personal.',
      });
    },
    [
      pushNotification,
      recomputeFatigue,
      sessionStartedAt,
      sessionStatus,
      settings.experimentalCognitiveIntegration,
    ]
  );

  const openBatteryCompletePopup = useCallback(
    (completedResults: CognitiveTestResult[], totalSteps: number) => {
      const s = stateRef.current;
      const now = Date.now();
      const est = recomputeFatigue({
        forceRecommendationUpdate: true,
        immediateShift: s.settings.experimentalCognitiveIntegration,
      });
      const freshScore =
        s.latestAssessment &&
        Math.max(0, now - s.latestAssessment.timestamp) <= SELF_ASSESSMENT_MAX_AGE_MS
          ? s.latestAssessment.computedScore
          : null;
      const cogDim = evaluateCognitiveDimension(s.cognitiveResults, now, freshScore);
      const guidance = buildActionableGuidance({
        estimate: est,
        facialIndicators: s.facialIndicators,
        latestAssessment: s.latestAssessment,
        secondsSinceLastBreak: s.secondsSinceLastBreak,
        breakFrequencyMinutes: s.settings.breakFrequencyMinutes,
        sensitivity: s.settings.alertSensitivity,
        cognitiveDimension: cogDim,
        profile: s.settings.profile,
        cameraStatus: s.cameraStatus,
        sessionStatus: s.sessionStatus,
      });
      setEvaluationPopup(
        buildCognitiveBatteryPopupPayload(completedResults, totalSteps, s.cognitiveResults, guidance)
      );
    },
    [recomputeFatigue]
  );

  const dismissEvaluationPopup = useCallback(() => {
    setEvaluationPopup(null);
  }, []);

  const deleteCognitiveResult = useCallback(
    (id: string) => {
      setCognitiveResults((prev) => {
        const next = prev.filter((r) => r.id !== id);
        stateRef.current.cognitiveResults = next;
        return next;
      });
      if (stateRef.current.monitoringMode !== 'demo') {
        recomputeFatigue({
          immediateShift: true,
          forceRecommendationUpdate: true,
        });
      }
    },
    [recomputeFatigue]
  );

  const deleteFacialEvaluation = useCallback((id: string) => {
    setFacialEvaluations((prev) => prev.filter((ev) => ev.id !== id));
  }, []);

  const deleteSavedSession = useCallback((id: string) => {
    setSavedSessions((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const clearAllData = useCallback(() => {
    stopCameraMonitoring();
    storageService.clearAllData();
    setSavedSessions([]);
    setCognitiveResults([]);
    setFacialEvaluations([]);
    setTimedFacialProgress(null);
    setEvaluationPopup(null);
    setSettings({
      ...DEFAULT_USER_SETTINGS,
      weights: { ...DEFAULT_FATIGUE_WEIGHTS },
      profile: { ...DEFAULT_USER_PROFILE },
    });
    setSessionStatus('idle');
    setSessionStartedAt(null);
    setActiveSeconds(0);
    setPausedSeconds(0);
    setSecondsSinceLastBreak(0);
    setSecondsSinceLastAssessment(0);
    setCurrentSamples([]);
    setCurrentBreaks([]);
    setCurrentAssessments([]);
    setLatestAssessment(null);
    setSimulatedCognitiveDimension(null);
    setCurrentRecommendation(null);
    setRecentRecommendations([]);
    setActiveBreak(null);
    setNotifications([]);
    fatigueEngineRef.current.reset();
    setFatigueEstimate(createInitialEstimate());
    pushNotification({
      type: 'info',
      title: 'Datos locales eliminados',
      message: 'Se han borrado todas las sesiones y restablecido las preferencias.',
    });
  }, [pushNotification, stopCameraMonitoring]);

  const nextAssessmentInSeconds = Math.max(
    0,
    settings.selfAssessmentIntervalMinutes * 60 - secondsSinceLastAssessment
  );

  return {
    // Navigation & Welcome
    showWelcome,
    setShowWelcome,
    enterApp,
    activeRoute,
    setActiveRoute,

    // Settings, Profile & Theme
    settings,
    updateSettings,
    updateProfile,
    resetProfile,
    resetWeights,
    toggleTheme,
    clearAllData,

    // Session & Mode
    monitoringMode,
    setMonitoringMode,
    sessionStatus,
    sessionStartedAt,
    activeSeconds,
    pausedSeconds,
    secondsSinceLastBreak,
    nextAssessmentInSeconds,
    currentSamples,
    currentBreaks,
    currentAssessments,
    savedSessions,
    deleteSavedSession,
    startSession,
    pauseSession,
    resumeSession,
    finishSession,

    // Camera, MediaPipe & Timed 2-minute Facial Evaluation
    cameraStatus,
    cameraError,
    cameraStream,
    calibration,
    facialIndicators,
    latestLandmarks,
    startCameraMonitoring,
    stopCameraMonitoring,
    recalibrateCamera,
    timedFacialProgress,
    facialEvaluations,
    startTimedFacialEvaluation,
    cancelTimedFacialEvaluation,
    runSimulatedTimedFacialEvaluation,
    deleteFacialEvaluation,

    // Demo / Simulation Mode
    demoScenario,
    setDemoScenario: (scenario: DemoScenario) => applyDemoScenario(scenario, true),
    enableDemoMode,
    exitDemoMode,

    // Fatigue, Actionable Guidance & Recommendations
    fatigueEstimate,
    actionableGuidance,
    currentRecommendation,
    recentRecommendations,
    activeBreak,
    startBreak,
    togglePauseBreak,
    completeActiveBreak,
    cancelActiveBreak,
    snoozeRecommendation,
    dismissRecommendation,

    // Automatic Evaluation Result Popup
    evaluationPopup,
    dismissEvaluationPopup,
    openBatteryCompletePopup,

    // Self Assessment
    isAssessmentModalOpen,
    openAssessmentModal: () => setIsAssessmentModalOpen(true),
    closeAssessmentModal: () => setIsAssessmentModalOpen(false),
    submitSelfAssessment,
    latestAssessment,

    // Cognitive Evaluation Center
    cognitiveResults,
    cognitiveDimension,
    addCognitiveResult,
    deleteCognitiveResult,

    // Notifications
    notifications,
    dismissNotification,
    browserPermission,
    requestBrowserNotifications,
  };
}

export type PausaAppController = ReturnType<typeof usePausaApp>;
