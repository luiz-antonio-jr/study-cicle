import { sanitizeChecklist } from '../domain/checklist';
import {
  getDefaultCycleConfig,
  getNextColor,
  isDifficultyKey,
  normalizeHexColor,
  sanitizeCycleConfig,
} from '../domain/cycle';
import {
  getDefaultRestDaysConfig,
  sanitizeRestDaysConfig,
  sanitizeStudySessions,
} from '../domain/history';
import type {
  AppState,
  PomodoroConfig,
  StepName,
  StorageLike,
  Subject,
  ThemePreference,
} from '../domain/types';

export const STORAGE_KEY = 'study-cycle-mvp:v1';
export const MAX_STORED_SUBJECTS = 100;
export const MAX_ENTITY_ID_LENGTH = 64;
export const MAX_STUDIED_SECONDS = 31_536_000;
export const MAX_COMPLETED_POMODOROS = 100_000;

function isStepName(value: unknown): value is StepName {
  return (
    value === 'hours' || value === 'subjects' || value === 'dashboard' || value === 'evolution'
  );
}

function isThemeMode(value: unknown): value is 'light' | 'dark' {
  return value === 'light' || value === 'dark';
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, num));
}

function getDefaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function getDefaultState(): AppState {
  return {
    step: 'hours',
    weeklyHours: 20,
    subjects: [],
    studySessions: [],
    restDays: getDefaultRestDaysConfig(),
    theme: null,
    pomodoroConfig: {
      focusMin: 25,
      shortBreakMin: 5,
      longBreakMin: 15,
      soundEnabled: true,
      notificationsEnabled: true,
    },
    cycleConfig: getDefaultCycleConfig(),
  };
}

export function sanitizeSubject(raw: unknown, index: number): Subject | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const record = raw as Record<string, unknown>;
  const name = typeof record.name === 'string' ? record.name.trim() : '';
  if (!name) {
    return null;
  }
  const rawId =
    typeof record.id === 'string' ? record.id.trim().slice(0, MAX_ENTITY_ID_LENGTH) : '';
  const id = rawId || `subj-${Date.now()}-${index}`;
  const difficulty = isDifficultyKey(record.difficulty) ? record.difficulty : 'medium';
  const weight = Math.round(clampNumber(record.weight, 1, 5, 1));
  const rawStudied = Number(record.studiedSeconds);
  const studiedSeconds = Math.min(
    MAX_STUDIED_SECONDS,
    Math.max(0, Math.floor(Number.isFinite(rawStudied) ? rawStudied : 0)),
  );
  const rawPomos = Number(record.completedPomodoros);
  const completedPomodoros = Math.min(
    MAX_COMPLETED_POMODOROS,
    Math.max(0, Math.floor(Number.isFinite(rawPomos) ? rawPomos : 0)),
  );
  const colorFallback = getNextColor(index);
  const color = normalizeHexColor(record.color, colorFallback);

  return {
    id,
    name: name.slice(0, 80),
    difficulty,
    weight,
    studiedSeconds,
    completedPomodoros,
    color,
    checklist: sanitizeChecklist(record.checklist),
  };
}

export function sanitizeConfig(raw: unknown): PomodoroConfig {
  const defaults = getDefaultState().pomodoroConfig;
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }
  const record = raw as Record<string, unknown>;
  return {
    focusMin: Math.round(clampNumber(record.focusMin, 1, 120, defaults.focusMin)),
    shortBreakMin: Math.round(clampNumber(record.shortBreakMin, 1, 60, defaults.shortBreakMin)),
    longBreakMin: Math.round(clampNumber(record.longBreakMin, 1, 90, defaults.longBreakMin)),
    soundEnabled:
      typeof record.soundEnabled === 'boolean' ? record.soundEnabled : defaults.soundEnabled,
    notificationsEnabled:
      typeof record.notificationsEnabled === 'boolean'
        ? record.notificationsEnabled
        : defaults.notificationsEnabled,
  };
}

export function loadState(storage: StorageLike | null = getDefaultStorage()): AppState {
  const defaults = getDefaultState();
  if (!storage) {
    return defaults;
  }
  try {
    const rawText = storage.getItem(STORAGE_KEY);
    if (!rawText) {
      return defaults;
    }
    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object') {
      return defaults;
    }
    const record = parsed as Record<string, unknown>;
    const weeklyHours = clampNumber(record.weeklyHours, 0.5, 168, defaults.weeklyHours);
    const rawSubjects = Array.isArray(record.subjects) ? record.subjects : [];
    const subjects: Subject[] = [];
    const usedSubjectIds = new Set<string>();
    for (let i = 0; i < rawSubjects.length && subjects.length < MAX_STORED_SUBJECTS; i += 1) {
      const sanitized = sanitizeSubject(rawSubjects[i], i);
      if (!sanitized) {
        continue;
      }
      let uniqueId = sanitized.id;
      let suffix = i;
      while (usedSubjectIds.has(uniqueId)) {
        uniqueId = `${sanitized.id}-${suffix}`;
        suffix += 1;
      }
      usedSubjectIds.add(uniqueId);
      subjects.push(uniqueId === sanitized.id ? sanitized : { ...sanitized, id: uniqueId });
    }
    const studySessions = sanitizeStudySessions(record.studySessions);

    let step: StepName = isStepName(record.step)
      ? record.step
      : weeklyHours > 0 && subjects.length > 0
        ? 'dashboard'
        : 'hours';

    if (step === 'dashboard' && subjects.length === 0) {
      step = 'subjects';
    }
    if (step === 'evolution' && subjects.length === 0 && studySessions.length === 0) {
      step = 'subjects';
    }

    const theme: ThemePreference = isThemeMode(record.theme) ? record.theme : null;

    return {
      step,
      weeklyHours,
      subjects,
      studySessions,
      restDays: sanitizeRestDaysConfig(record.restDays),
      theme,
      pomodoroConfig: sanitizeConfig(record.pomodoroConfig),
      cycleConfig: sanitizeCycleConfig(record.cycleConfig),
    };
  } catch {
    return defaults;
  }
}

export function saveState(
  state: AppState,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) {
    return false;
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearState(storage: StorageLike | null = getDefaultStorage()): boolean {
  if (!storage) {
    return false;
  }
  try {
    storage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
