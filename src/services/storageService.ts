import { DEFAULT_FATIGUE_WEIGHTS } from '../algorithms/fatigueEngine';
import {
  CognitiveTestResult,
  SessionRecord,
  TimedFacialEvaluationRecord,
  UserProfile,
  UserSettings,
} from '../types';

const STORAGE_KEYS = {
  SETTINGS: 'pausa_v1_settings',
  SESSIONS: 'pausa_v1_sessions',
  COGNITIVE_RESULTS: 'pausa_v1_cognitive_results',
  FACIAL_EVALUATIONS: 'pausa_v1_facial_evaluations',
  ONBOARDED: 'pausa_v1_onboarded',
} as const;

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export const DEFAULT_USER_PROFILE: UserProfile = {
  occupation: '',
  habitualActivity: '',
  activityType: 'office',
  riskLevel: 'low',
  typicalSchedule: '',
  typicalShiftHours: 8,
  isCurrentlyDriving: false,
  configuredAt: null,
};

export const DEFAULT_USER_SETTINGS: UserSettings = {
  alias: 'Usuario',
  selfAssessmentIntervalMinutes: 25,
  breakFrequencyMinutes: 50,
  alertSensitivity: 'medium',
  internalNotificationsEnabled: true,
  browserNotificationsEnabled: false,
  soundEnabled: true,
  theme: 'light',
  showLandmarkOverlay: true,
  preferredMode: 'no-camera',
  weights: { ...DEFAULT_FATIGUE_WEIGHTS },
  experimentalCognitiveIntegration: false,
  profile: { ...DEFAULT_USER_PROFILE },
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const storageService = {
  loadSettings(): UserSettings {
    const stored = safeRead<Partial<UserSettings>>(STORAGE_KEYS.SETTINGS, {});
    return {
      ...DEFAULT_USER_SETTINGS,
      ...stored,
      weights: {
        ...DEFAULT_FATIGUE_WEIGHTS,
        ...(stored.weights ?? {}),
      },
      profile: {
        ...DEFAULT_USER_PROFILE,
        ...(stored.profile ?? {}),
      },
    };
  },

  saveSettings(settings: UserSettings): boolean {
    return safeWrite(STORAGE_KEYS.SETTINGS, settings);
  },

  loadSessions(): SessionRecord[] {
    const stored = safeRead<SessionRecord[]>(STORAGE_KEYS.SESSIONS, []);
    if (!Array.isArray(stored)) return [];
    // Ensure only valid real sessions are retained in permanent storage
    return dedupeById(
      stored.filter(
        (s) =>
          s &&
          typeof s.id === 'string' &&
          typeof s.startedAt === 'number' &&
          s.isSimulated !== true
      )
    );
  },

  saveSessions(sessions: SessionRecord[]): boolean {
    const realOnly = dedupeById(sessions.filter((s) => !s.isSimulated));
    return safeWrite(STORAGE_KEYS.SESSIONS, realOnly);
  },

  loadCognitiveResults(): CognitiveTestResult[] {
    const stored = safeRead<CognitiveTestResult[]>(STORAGE_KEYS.COGNITIVE_RESULTS, []);
    if (!Array.isArray(stored)) return [];
    return dedupeById(
      stored.filter(
        (r) =>
          r &&
          typeof r.id === 'string' &&
          typeof r.completedAt === 'number' &&
          r.valid === true &&
          r.isSimulated !== true
      )
    );
  },

  saveCognitiveResults(results: CognitiveTestResult[]): boolean {
    const validRealOnly = dedupeById(results.filter((r) => r.valid && !r.isSimulated));
    return safeWrite(STORAGE_KEYS.COGNITIVE_RESULTS, validRealOnly);
  },

  loadFacialEvaluations(): TimedFacialEvaluationRecord[] {
    const stored = safeRead<TimedFacialEvaluationRecord[]>(STORAGE_KEYS.FACIAL_EVALUATIONS, []);
    if (!Array.isArray(stored)) return [];
    return dedupeById(
      stored.filter(
        (ev) =>
          ev &&
          typeof ev.id === 'string' &&
          typeof ev.completedAt === 'number' &&
          ev.completed === true &&
          ev.cancelled !== true &&
          ev.isSimulated !== true
      )
    );
  },

  saveFacialEvaluations(evaluations: TimedFacialEvaluationRecord[]): boolean {
    const validRealOnly = dedupeById(
      evaluations.filter((ev) => ev.completed && !ev.cancelled && !ev.isSimulated)
    );
    return safeWrite(STORAGE_KEYS.FACIAL_EVALUATIONS, validRealOnly);
  },

  hasCompletedOnboarding(): boolean {
    return safeRead<boolean>(STORAGE_KEYS.ONBOARDED, false);
  },

  setCompletedOnboarding(done: boolean): void {
    safeWrite(STORAGE_KEYS.ONBOARDED, done);
  },

  clearAllData(): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.removeItem(STORAGE_KEYS.SETTINGS);
      window.localStorage.removeItem(STORAGE_KEYS.SESSIONS);
      window.localStorage.removeItem(STORAGE_KEYS.COGNITIVE_RESULTS);
      window.localStorage.removeItem(STORAGE_KEYS.FACIAL_EVALUATIONS);
      window.localStorage.removeItem(STORAGE_KEYS.ONBOARDED);
    } catch {
      // Ignore clear errors
    }
  },
};

