export * from './cognitive';
import type { CognitiveDimensionAssessment } from './cognitive';

export type NavRoute =
  | 'dashboard'
  | 'monitoring'
  | 'evaluation'
  | 'profile'
  | 'sessions'
  | 'history'
  | 'statistics'
  | 'settings'
  | 'info';

export type MonitoringMode = 'camera' | 'no-camera' | 'demo';

export type FatigueCategory = 'low' | 'moderate' | 'elevated' | 'very_high';

export type EvaluationQualityLevel = 'valid' | 'partial' | 'unreliable';

export type LightingQuality = 'good' | 'low' | 'overexposed' | 'unknown';

export type RecommendationActionState =
  | 'no_clear_signals'
  | 'caution'
  | 'rest_recommended'
  | 'unreliable';

export type ActivityType =
  | 'study'
  | 'office'
  | 'driving'
  | 'machinery'
  | 'customer_service'
  | 'other';

export type RiskLevel = 'low' | 'moderate' | 'high';

export interface UserProfile {
  occupation: string;
  habitualActivity: string;
  activityType: ActivityType;
  riskLevel: RiskLevel;
  typicalSchedule: string;
  typicalShiftHours: number;
  isCurrentlyDriving: boolean;
  configuredAt: number | null;
}

export type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'loading_model'
  | 'calibrating'
  | 'active'
  | 'no_face'
  | 'denied'
  | 'unavailable'
  | 'error';

export type SessionStatus = 'idle' | 'running' | 'paused' | 'on_break';

export type AlertSensitivity = 'low' | 'medium' | 'high';

export type DemoScenario =
  | 'low'
  | 'moderate'
  | 'elevated'
  | 'very_high'
  | 'insufficient_data'
  | 'unreliable_camera'
  | 'high_sleepiness_kss';

export interface HeadPose {
  pitch: number; // degrees, positive = looking down/drooping
  yaw: number;   // degrees, left/right rotation
  roll: number;  // degrees, head tilt
  reliable: boolean;
}

export interface RawFacialFrame {
  timestamp: number;
  faceDetected: boolean;
  eyeBlinkLeft: number;  // 0..1 (higher = more closed)
  eyeBlinkRight: number; // 0..1
  jawOpen: number;       // 0..1 (higher = mouth wider open)
  headPose: HeadPose;
  detectionConfidence: number; // 0..1
  lightingQuality?: LightingQuality;
  meanLuminance?: number; // 0..255
  faceCentered?: boolean;
  landmarks?: Array<{ x: number; y: number; z: number }>;
}

export interface CalibrationProfile {
  completed: boolean;
  progress: number; // 0..100
  sampleCount: number;
  targetSamples: number;
  baselineBlinkScore: number;   // normal open-eye blink blendshape score
  eyeClosureThreshold: number;  // personalized threshold for closed eye
  baselineJawOpen: number;      // normal resting jawOpen
  yawnJawThreshold: number;     // personalized threshold for wide mouth opening
  baselinePitch: number;        // neutral head pitch (deg)
  baselineRoll: number;         // neutral head roll (deg)
  calibratedAt: number | null;
}

export interface FacialIndicators {
  timestamp: number;
  faceDetected: boolean;
  eyesClosedNow: boolean;
  currentClosureDurationMs: number;
  blinkRatePerMin: number;          // normal ~12-20/min; drops during screen stare or spikes with eye strain
  avgBlinkDurationMs: number;       // normal 100-350ms
  prolongedClosuresCount: number;   // closures >= 500ms in rolling 2-min window
  perclos: number;                  // 0..100 (% time eyes closed >= 70% over last 60s)
  yawnCountRecent: number;          // sustained mouth openings (>=1.5s) in rolling 5-min window
  isYawningNow: boolean;
  headDroopDegrees: number;         // deviation downward from neutral pitch
  headTiltDegrees: number;          // deviation in roll
  headStabilityScore: number;       // 0..100 (lower = frequent nodding/slouching)
  visualFatigueScore: number;       // 0..100 estimated score strictly from visual signals
  confidence: number;               // 0..1 overall reliability of visual signal
  detectionRatio?: number;          // 0..1 share of recent frames with reliable face tracking
  sampleCount?: number;             // valid ocular frames in rolling window
  lightingQuality?: LightingQuality;
  extremeHeadAngle?: boolean;       // true when |yaw| or |pitch| degrades ocular tracking
  qualityLevel?: EvaluationQualityLevel;
  qualityIssues?: string[];         // concrete human-readable issues affecting reliability
  isSimulated: boolean;
}

export interface EvaluationQualityReport {
  level: EvaluationQualityLevel;
  label: string;
  faceTrackingLabel: string;
  signalsDetectedSummary: string;
  confidenceLabel: string;
  reasons: string[];
  activeSources: string[];
}

export interface SafetyProtocolAlert {
  active: boolean;
  severity: 'critical' | 'caution';
  title: string;
  message: string;
  drivingGuidance?: string;
  disclaimer: string;
  triggeredBy: Array<'high_risk_profile' | 'kss_high_sleepiness' | 'visual_signals' | 'self_assessment' | 'cognitive_change'>;
}

export interface ActionableGuidance {
  state: RecommendationActionState;
  stateLabel: string;
  headline: string;
  needRestAnswer: string;
  shortReason: string;
  actionTitle: string;
  actionDescription: string;
  primaryButtonLabel: string;
  primaryButtonAction: 'start_break' | 'open_assessment' | 'go_monitoring' | 'start_session' | 'go_evaluation';
  suggestedMinutesMin: number;
  suggestedMinutesMax: number;
  prudentDisclaimer: string;
  evaluationQuality: EvaluationQualityReport;
  safetyAlert: SafetyProtocolAlert | null;
  isSimulated: boolean;
  updatedAt: number;
}

export interface SelfAssessmentInput {
  perceivedTiredness: number; // 1 (Nada cansado) .. 5 (Muy cansado)
  concentrationLevel: number; // 1 (Muy alta) .. 5 (Muy baja / dispersa)
  eyeStrain: number;          // 1 (Sin molestias) .. 5 (Mucho cansancio visual)
  needForBreak: number;       // 1 (No lo necesito) .. 5 (Necesito parar ahora)
}

export interface SelfAssessmentRecord extends SelfAssessmentInput {
  id: string;
  timestamp: number;
  computedScore: number; // 0..100
}

export interface FatigueWeights {
  visual: number;         // default 0.40
  selfAssessment: number; // default 0.40
  activityTime: number;   // default 0.20
}

export interface FatigueBreakdown {
  visualScore: number | null;
  visualWeightApplied: number;
  selfAssessmentScore: number | null;
  selfAssessmentWeightApplied: number;
  activityScore: number;
  activityWeightApplied: number;
  usedCamera: boolean;
  activityOnlySafeguardApplied: boolean;
}

export interface FatigueEstimate {
  score: number;              // smoothed 0..100
  rawScore: number;           // pre-smoothing 0..100
  category: FatigueCategory;
  confidence: number;         // 0..1
  dominantFactor: 'visual' | 'self_assessment' | 'activity' | 'balanced';
  explanation: string;
  breakdown: FatigueBreakdown;
  evaluationQuality?: EvaluationQualityReport;
  cognitiveDimension?: CognitiveDimensionAssessment;
  experimentalCognitiveApplied?: boolean;
  timestamp: number;
  isSimulated: boolean;
}

export interface BreakActivity {
  id: string;
  title: string;
  description: string;
  category: 'visual' | 'mobility' | 'hydration' | 'posture' | 'disconnect';
}

export interface BreakRecommendation {
  id: string;
  createdAt: number;
  category: FatigueCategory;
  actionState?: RecommendationActionState;
  fatigueScore: number;
  reason: string;
  suggestedMinutesMin: number;
  suggestedMinutesMax: number;
  defaultDurationSeconds: number;
  activity: BreakActivity;
  secondaryActivities: BreakActivity[];
  status: 'active' | 'started' | 'snoozed' | 'completed' | 'dismissed';
  snoozedUntil?: number;
}

export interface BreakRecord {
  id: string;
  startedAt: number;
  endedAt: number;
  plannedDurationSeconds: number;
  actualDurationSeconds: number;
  completed: boolean;
  activityTitle: string;
  fatigueBefore: number;
  fatigueAfter?: number;
  reason: string;
}

export interface FatigueSample {
  timestamp: number;
  elapsedSeconds: number;
  score: number;
  category: FatigueCategory;
  visualScore: number | null;
  selfScore: number | null;
  activityScore: number;
}

export interface SessionRecord {
  id: string;
  dateISO: string;          // YYYY-MM-DD
  startedAt: number;
  endedAt: number | null;
  activeSeconds: number;
  pausedSeconds: number;
  mode: MonitoringMode;
  isSimulated: boolean;     // NEVER mixed with real history/stats
  samples: FatigueSample[];
  breaks: BreakRecord[];
  selfAssessments: SelfAssessmentRecord[];
  recommendationsCount: number;
  avgFatigue: number;
  maxFatigue: number;
  finalCategory: FatigueCategory;
}

export interface UserSettings {
  alias: string;
  selfAssessmentIntervalMinutes: number; // default 25
  breakFrequencyMinutes: number;         // default 50
  alertSensitivity: AlertSensitivity;    // default 'medium'
  internalNotificationsEnabled: boolean;
  browserNotificationsEnabled: boolean;
  soundEnabled: boolean;
  theme: 'light' | 'dark';
  showLandmarkOverlay: boolean;
  preferredMode: MonitoringMode;
  weights: FatigueWeights;
  experimentalCognitiveIntegration: boolean;
  profile: UserProfile;
}

export interface AppNotification {
  id: string;
  timestamp: number;
  type: 'info' | 'warning' | 'break' | 'assessment' | 'success';
  title: string;
  message: string;
  read: boolean;
  actionLabel?: string;
  actionType?: 'open_assessment' | 'start_break' | 'go_monitoring';
}

export interface DateRangeFilter {
  preset: 'today' | '7d' | '30d' | 'all' | 'custom';
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
}

export type TimedFacialStatus = 'idle' | 'running' | 'completed' | 'cancelled';

export interface TimedFacialProgress {
  status: TimedFacialStatus;
  durationMs: number;
  elapsedMs: number;
  remainingMs: number;
  remainingSeconds: number;
  progressPct: number;
  totalFrames: number;
  validFrames: number;
  discardedFrames: number;
  validRatio: number;
  interruptionCount: number;
  currentFaceDetected: boolean;
  currentQualityLevel: EvaluationQualityLevel;
  positioningHint: string;
  currentIssues: string[];
  readyToFinish: boolean;
}

export interface TimedFacialEvaluationRecord {
  id: string;
  dateISO: string;
  startedAt: number;
  completedAt: number;
  durationMs: number;
  plannedDurationMs: number;
  completed: boolean;
  cancelled: boolean;
  isSimulated: boolean;
  totalFrames: number;
  validFrames: number;
  discardedFrames: number;
  validRatio: number;
  interruptionCount: number;
  calibrated: boolean;
  qualityLevel: EvaluationQualityLevel;
  qualityReasons: string[];
  isReliable: boolean;
  indicators: FacialIndicators;
  actionState: RecommendationActionState;
  stateLabel: string;
  fatigueScore: number | null;
  linkedSessionId?: string;
}

export type EvaluationPopupSource =
  | 'timed_facial'
  | 'cognitive_single'
  | 'cognitive_battery';

export interface EvaluationPopupPayload {
  id: string;
  source: EvaluationPopupSource;
  sourceTitle: string;
  completedAt: number;
  durationLabel: string;
  mainResultTitle: string;
  mainResultValue: string;
  mainResultSubtext?: string;
  preliminaryNotice?: string;
  dataQualityLabel: string;
  dataQualityLevel: EvaluationQualityLevel;
  dataQualityDetail: string;
  dataQualityReasons: string[];
  guidance: ActionableGuidance;
  isSimulated: boolean;
  designNote?: string;
  detailTarget: 'monitoring' | 'evaluation_result' | 'evaluation_battery';
}

