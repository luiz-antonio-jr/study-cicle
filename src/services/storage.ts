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
  MAX_STORED_SESSIONS,
  sanitizeRestDaysConfig,
  sanitizeStudySessions,
} from '../domain/history';
import {
  compareIsoTimestamps,
  createEntityId,
  EPOCH_ISO,
  MAX_ENTITY_ID_LENGTH,
  normalizeIsoTimestamp,
} from '../domain/ids';
import {
  createDefaultProfile,
  createEmptyTombstones,
  DEFAULT_PROFILE_NAME,
  DEFAULT_WEEKLY_HOURS,
  MAX_COMPLETED_POMODOROS,
  MAX_PROFILE_NAME_LENGTH,
  MAX_STORED_PROFILES,
  MAX_STUDIED_SECONDS,
  MAX_TOMBSTONES_PER_TYPE,
  syncAllProfilesProgress,
} from '../domain/profiles';
import type {
  AppState,
  EntityTombstone,
  PomodoroConfig,
  StepName,
  StorageLike,
  StudyProfile,
  StudySession,
  Subject,
  ThemePreference,
  TombstoneRegistry,
} from '../domain/types';

export const STORAGE_KEY = 'study-cycle-mvp:v1';
export const MAX_STORED_SUBJECTS = 100;
export { MAX_COMPLETED_POMODOROS, MAX_ENTITY_ID_LENGTH, MAX_STUDIED_SECONDS };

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

export function getDefaultPomodoroConfig(): PomodoroConfig {
  return {
    focusMin: 25,
    shortBreakMin: 5,
    longBreakMin: 15,
    soundEnabled: true,
    notificationsEnabled: true,
  };
}

export function getDefaultState(nowIso: string = EPOCH_ISO): AppState {
  const defaultProfile = createDefaultProfile({
    name: DEFAULT_PROFILE_NAME,
    weeklyHours: DEFAULT_WEEKLY_HOURS,
    nowIso,
    isPristine: true,
  });

  return {
    schemaVersion: 2,
    step: 'hours',
    activeProfileId: defaultProfile.id,
    profiles: [defaultProfile],
    studySessions: [],
    restDays: getDefaultRestDaysConfig(),
    restDaysUpdatedAt: EPOCH_ISO,
    theme: null,
    themeUpdatedAt: EPOCH_ISO,
    pomodoroConfig: getDefaultPomodoroConfig(),
    pomodoroConfigUpdatedAt: EPOCH_ISO,
    tombstones: createEmptyTombstones(),
  };
}

export function sanitizeSubject(
  raw: unknown,
  index: number,
  fallbackUpdatedAt: string = EPOCH_ISO,
): Subject | null {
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
  const updatedAt = normalizeIsoTimestamp(record.updatedAt, fallbackUpdatedAt);

  const subject: Subject = {
    id,
    name: name.slice(0, 80),
    difficulty,
    weight,
    studiedSeconds,
    completedPomodoros,
    color,
    checklist: sanitizeChecklist(record.checklist),
    updatedAt,
  };

  if (
    typeof record.legacyStudiedSeconds === 'number' &&
    Number.isFinite(record.legacyStudiedSeconds)
  ) {
    subject.legacyStudiedSeconds = Math.min(
      MAX_STUDIED_SECONDS,
      Math.max(0, Math.floor(record.legacyStudiedSeconds)),
    );
  }
  if (
    typeof record.legacyCompletedPomodoros === 'number' &&
    Number.isFinite(record.legacyCompletedPomodoros)
  ) {
    subject.legacyCompletedPomodoros = Math.min(
      MAX_COMPLETED_POMODOROS,
      Math.max(0, Math.floor(record.legacyCompletedPomodoros)),
    );
  }

  return subject;
}

export function sanitizeSubjectsList(
  raw: unknown,
  fallbackUpdatedAt: string = EPOCH_ISO,
): Subject[] {
  const rawSubjects = Array.isArray(raw) ? raw : [];
  const subjects: Subject[] = [];
  const usedSubjectIds = new Set<string>();
  for (let i = 0; i < rawSubjects.length && subjects.length < MAX_STORED_SUBJECTS; i += 1) {
    const sanitized = sanitizeSubject(rawSubjects[i], i, fallbackUpdatedAt);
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
  return subjects;
}

export function sanitizeConfig(raw: unknown): PomodoroConfig {
  const defaults = getDefaultPomodoroConfig();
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

export function sanitizeTombstoneList(raw: unknown): EntityTombstone[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const byId = new Map<string, EntityTombstone>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const record = item as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id.trim().slice(0, MAX_ENTITY_ID_LENGTH) : '';
    if (!id) {
      continue;
    }
    const deletedAt = normalizeIsoTimestamp(record.deletedAt, EPOCH_ISO);
    const existing = byId.get(id);
    if (!existing || compareIsoTimestamps(deletedAt, existing.deletedAt) > 0) {
      byId.set(id, { id, deletedAt });
    }
  }
  const sorted = [...byId.values()].sort((a, b) => compareIsoTimestamps(a.deletedAt, b.deletedAt));
  if (sorted.length > MAX_TOMBSTONES_PER_TYPE) {
    return sorted.slice(sorted.length - MAX_TOMBSTONES_PER_TYPE);
  }
  return sorted;
}

export function sanitizeTombstones(raw: unknown): TombstoneRegistry {
  if (!raw || typeof raw !== 'object') {
    return createEmptyTombstones();
  }
  const record = raw as Record<string, unknown>;
  return {
    profiles: sanitizeTombstoneList(record.profiles),
    subjects: sanitizeTombstoneList(record.subjects),
    checklistItems: sanitizeTombstoneList(record.checklistItems),
  };
}

export function sanitizeProfile(
  raw: unknown,
  index: number,
  fallbackUpdatedAt: string = EPOCH_ISO,
): StudyProfile | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const record = raw as Record<string, unknown>;
  const rawName = typeof record.name === 'string' ? record.name.trim() : '';
  const name = (rawName || `${DEFAULT_PROFILE_NAME} ${index + 1}`).slice(
    0,
    MAX_PROFILE_NAME_LENGTH,
  );
  const rawId =
    typeof record.id === 'string' ? record.id.trim().slice(0, MAX_ENTITY_ID_LENGTH) : '';
  const id = rawId || createEntityId('prof');
  const weeklyHours = clampNumber(record.weeklyHours, 0.5, 168, DEFAULT_WEEKLY_HOURS);
  const updatedAt = normalizeIsoTimestamp(record.updatedAt, fallbackUpdatedAt);
  const subjects = sanitizeSubjectsList(record.subjects, updatedAt);
  const cycleConfig = sanitizeCycleConfig(record.cycleConfig);
  const rawCycleId =
    typeof record.currentCycleId === 'string'
      ? record.currentCycleId.trim().slice(0, MAX_ENTITY_ID_LENGTH)
      : '';
  const currentCycleId = rawCycleId || createEntityId('cycle');
  const cycleResetAt = normalizeIsoTimestamp(record.cycleResetAt, updatedAt);
  const subjectOrderUpdatedAt = normalizeIsoTimestamp(record.subjectOrderUpdatedAt, updatedAt);

  const profile: StudyProfile = {
    id,
    name,
    weeklyHours,
    subjects,
    cycleConfig,
    currentCycleId,
    cycleResetAt,
    subjectOrderUpdatedAt,
    updatedAt,
  };
  if (record.isPristine === true) {
    profile.isPristine = true;
  }
  return profile;
}

function deduplicateSessionsById(sessions: readonly StudySession[]): StudySession[] {
  const byId = new Map<string, StudySession>();
  for (const session of sessions) {
    const existing = byId.get(session.id);
    if (!existing) {
      byId.set(session.id, session);
      continue;
    }
    if (
      session.durationSeconds > existing.durationSeconds ||
      (session.durationSeconds === existing.durationSeconds &&
        compareIsoTimestamps(session.updatedAt, existing.updatedAt) > 0)
    ) {
      byId.set(session.id, {
        ...session,
        completedPomodoros: Math.max(session.completedPomodoros, existing.completedPomodoros),
      });
    } else if (session.completedPomodoros > existing.completedPomodoros) {
      byId.set(session.id, {
        ...existing,
        completedPomodoros: session.completedPomodoros,
      });
    }
  }
  const merged = [...byId.values()];
  if (merged.length > MAX_STORED_SESSIONS) {
    return merged.slice(merged.length - MAX_STORED_SESSIONS);
  }
  return merged;
}

function resolveStep(
  rawStep: unknown,
  activeProfile: StudyProfile,
  studySessions: readonly StudySession[],
): StepName {
  let step: StepName = isStepName(rawStep)
    ? rawStep
    : activeProfile.weeklyHours > 0 && activeProfile.subjects.length > 0
      ? 'dashboard'
      : 'hours';

  if (step === 'dashboard' && activeProfile.subjects.length === 0) {
    step = 'subjects';
  }
  if (step === 'evolution' && activeProfile.subjects.length === 0 && studySessions.length === 0) {
    step = 'subjects';
  }
  return step;
}

function migrateLegacyV1Record(record: Record<string, unknown>, nowIso: string): AppState {
  const weeklyHours = clampNumber(record.weeklyHours, 0.5, 168, DEFAULT_WEEKLY_HOURS);
  const subjects = sanitizeSubjectsList(record.subjects, nowIso).map((subject) => ({
    ...subject,
    legacyStudiedSeconds: subject.studiedSeconds,
    legacyCompletedPomodoros: subject.completedPomodoros,
    updatedAt: subject.updatedAt === EPOCH_ISO ? nowIso : subject.updatedAt,
  }));
  const rawSessions = sanitizeStudySessions(record.studySessions);
  const restDays = sanitizeRestDaysConfig(record.restDays);
  const theme: ThemePreference = isThemeMode(record.theme) ? record.theme : null;
  const pomodoroConfig = sanitizeConfig(record.pomodoroConfig);
  const cycleConfig = sanitizeCycleConfig(record.cycleConfig);

  const hasCustomWeeklyHours = weeklyHours !== DEFAULT_WEEKLY_HOURS;
  const hasAnyProgress = subjects.length > 0 || rawSessions.length > 0;
  const hasCustomRestDays =
    restDays.weekdays.length > 0 || restDays.dates.length > 0 || restDays.excludedDates.length > 0;
  const hasCustomStep = isStepName(record.step) && record.step !== 'hours';
  const isPristine = !hasAnyProgress && !hasCustomWeeklyHours && !hasCustomStep;

  const migratedProfile: StudyProfile = {
    id: createEntityId('prof'),
    name: DEFAULT_PROFILE_NAME,
    weeklyHours,
    subjects,
    cycleConfig: cycleConfig ?? getDefaultCycleConfig(),
    currentCycleId: createEntityId('cycle'),
    cycleResetAt: nowIso,
    subjectOrderUpdatedAt: nowIso,
    updatedAt: nowIso,
    ...(isPristine ? { isPristine: true } : {}),
  };

  // Legacy sessions get `cycleId: null` so they stay in Evolution without double-counting
  // against the migrated `legacyStudiedSeconds` baseline on Dashboard.
  const studySessions: StudySession[] = rawSessions.map((session) => ({
    ...session,
    profileId: session.profileId || migratedProfile.id,
    profileName: session.profileName || migratedProfile.name,
    cycleId: null,
    updatedAt: session.updatedAt || session.completedAt,
  }));

  const step = resolveStep(record.step, migratedProfile, studySessions);

  return {
    schemaVersion: 2,
    step,
    activeProfileId: migratedProfile.id,
    profiles: [migratedProfile],
    studySessions,
    restDays,
    restDaysUpdatedAt: hasCustomRestDays ? nowIso : EPOCH_ISO,
    theme,
    themeUpdatedAt: theme !== null ? nowIso : EPOCH_ISO,
    pomodoroConfig,
    pomodoroConfigUpdatedAt: record.pomodoroConfig ? nowIso : EPOCH_ISO,
    tombstones: createEmptyTombstones(),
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
    const nowIso = new Date().toISOString();

    if (record.schemaVersion !== 2 || !Array.isArray(record.profiles)) {
      return migrateLegacyV1Record(record, nowIso);
    }

    const profiles: StudyProfile[] = [];
    const usedProfileIds = new Set<string>();
    for (let i = 0; i < record.profiles.length && profiles.length < MAX_STORED_PROFILES; i += 1) {
      const sanitized = sanitizeProfile(record.profiles[i], i, EPOCH_ISO);
      if (!sanitized) {
        continue;
      }
      let uniqueId = sanitized.id;
      let suffix = i;
      while (usedProfileIds.has(uniqueId)) {
        uniqueId = `${sanitized.id}-${suffix}`;
        suffix += 1;
      }
      usedProfileIds.add(uniqueId);
      profiles.push(uniqueId === sanitized.id ? sanitized : { ...sanitized, id: uniqueId });
    }

    if (profiles.length === 0) {
      return defaults;
    }

    const rawSessions = sanitizeStudySessions(record.studySessions);
    const studySessions = deduplicateSessionsById(rawSessions);
    const syncedProfiles = syncAllProfilesProgress(profiles, studySessions);

    const requestedActiveId =
      typeof record.activeProfileId === 'string' ? record.activeProfileId.trim() : '';
    const activeProfile =
      syncedProfiles.find((item) => item.id === requestedActiveId) ?? syncedProfiles[0];
    if (!activeProfile) {
      return defaults;
    }

    const step = resolveStep(record.step, activeProfile, studySessions);
    const theme: ThemePreference = isThemeMode(record.theme) ? record.theme : null;

    return {
      schemaVersion: 2,
      step,
      activeProfileId: activeProfile.id,
      profiles: syncedProfiles,
      studySessions,
      restDays: sanitizeRestDaysConfig(record.restDays),
      restDaysUpdatedAt: normalizeIsoTimestamp(record.restDaysUpdatedAt, EPOCH_ISO),
      theme,
      themeUpdatedAt: normalizeIsoTimestamp(record.themeUpdatedAt, EPOCH_ISO),
      pomodoroConfig: sanitizeConfig(record.pomodoroConfig),
      pomodoroConfigUpdatedAt: normalizeIsoTimestamp(record.pomodoroConfigUpdatedAt, EPOCH_ISO),
      tombstones: sanitizeTombstones(record.tombstones),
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
