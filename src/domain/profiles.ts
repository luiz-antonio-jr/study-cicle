import { getDefaultCycleConfig } from './cycle';
import { compareIsoTimestamps, createEntityId, EPOCH_ISO, normalizeIsoTimestamp } from './ids';
import type {
  AppState,
  EntityTombstone,
  StudyProfile,
  StudySession,
  Subject,
  TombstoneRegistry,
} from './types';

export const DEFAULT_PROFILE_NAME = 'Ciclo Principal';
export const DEFAULT_WEEKLY_HOURS = 20;
export const MAX_PROFILE_NAME_LENGTH = 60;
export const MAX_STORED_PROFILES = 50;
export const MAX_TOMBSTONES_PER_TYPE = 5000;
export const MAX_STUDIED_SECONDS = 31_536_000;
export const MAX_COMPLETED_POMODOROS = 100_000;

export const ALL_PROFILES_FILTER = 'all';

export type ProfileNameValidationResult =
  | { readonly valid: true; readonly name: string }
  | { readonly valid: false; readonly message: string };

export type ProfileMutationResult =
  | { readonly ok: true; readonly state: AppState; readonly profile: StudyProfile }
  | { readonly ok: false; readonly message: string };

export function createEmptyTombstones(): TombstoneRegistry {
  return {
    profiles: [],
    subjects: [],
    checklistItems: [],
  };
}

export function createDefaultProfile(
  options: {
    id?: string;
    name?: string;
    weeklyHours?: number;
    nowIso?: string;
    isPristine?: boolean;
  } = {},
): StudyProfile {
  const nowIso = normalizeIsoTimestamp(options.nowIso, EPOCH_ISO);
  return {
    id: options.id ?? createEntityId('prof'),
    name: options.name ?? DEFAULT_PROFILE_NAME,
    weeklyHours: options.weeklyHours ?? DEFAULT_WEEKLY_HOURS,
    subjects: [],
    cycleConfig: getDefaultCycleConfig(),
    currentCycleId: createEntityId('cycle'),
    cycleResetAt: nowIso,
    subjectOrderUpdatedAt: nowIso,
    updatedAt: nowIso,
    ...(options.isPristine ? { isPristine: true } : {}),
  };
}

export function getActiveProfile(state: AppState): StudyProfile {
  const match = state.profiles.find((profile) => profile.id === state.activeProfileId);
  if (match) {
    return match;
  }
  const first = state.profiles[0];
  if (first) {
    return first;
  }
  return createDefaultProfile({ isPristine: true });
}

export function validateProfileName(raw: string): ProfileNameValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, message: 'Digite um nome para o perfil de estudos.' };
  }
  if (trimmed.length > MAX_PROFILE_NAME_LENGTH) {
    return {
      valid: false,
      message: `O nome do perfil deve ter no máximo ${MAX_PROFILE_NAME_LENGTH} caracteres.`,
    };
  }
  return { valid: true, name: trimmed };
}

export function recordTombstone(
  list: readonly EntityTombstone[],
  id: string,
  deletedAt: string = new Date().toISOString(),
): EntityTombstone[] {
  const normalizedId = id.trim();
  if (!normalizedId) {
    return [...list];
  }
  const normalizedTime = normalizeIsoTimestamp(deletedAt);
  const byId = new Map<string, EntityTombstone>();
  for (const item of list) {
    const existing = byId.get(item.id);
    if (!existing || compareIsoTimestamps(item.deletedAt, existing.deletedAt) > 0) {
      byId.set(item.id, item);
    }
  }
  const current = byId.get(normalizedId);
  if (!current || compareIsoTimestamps(normalizedTime, current.deletedAt) >= 0) {
    byId.set(normalizedId, { id: normalizedId, deletedAt: normalizedTime });
  }
  const sorted = [...byId.values()].sort((a, b) => compareIsoTimestamps(a.deletedAt, b.deletedAt));
  if (sorted.length > MAX_TOMBSTONES_PER_TYPE) {
    return sorted.slice(sorted.length - MAX_TOMBSTONES_PER_TYPE);
  }
  return sorted;
}

export function syncProfileSubjectProgress(
  profile: StudyProfile,
  sessions: readonly StudySession[],
): StudyProfile {
  const totalsBySubject = new Map<string, { seconds: number; pomodoros: number }>();

  for (const session of sessions) {
    if (
      session.mode !== 'focus' ||
      session.profileId !== profile.id ||
      session.cycleId !== profile.currentCycleId
    ) {
      continue;
    }
    const existing = totalsBySubject.get(session.subjectId);
    const addedSeconds = Math.max(0, Math.floor(session.durationSeconds));
    const addedPomodoros = Math.max(0, Math.floor(session.completedPomodoros));
    if (existing) {
      existing.seconds += addedSeconds;
      existing.pomodoros += addedPomodoros;
    } else {
      totalsBySubject.set(session.subjectId, {
        seconds: addedSeconds,
        pomodoros: addedPomodoros,
      });
    }
  }

  const subjects: Subject[] = profile.subjects.map((subject) => {
    const fromSessions = totalsBySubject.get(subject.id);
    const baseSeconds = Math.max(0, Math.floor(subject.legacyStudiedSeconds ?? 0));
    const basePomodoros = Math.max(0, Math.floor(subject.legacyCompletedPomodoros ?? 0));
    const studiedSeconds = Math.min(
      MAX_STUDIED_SECONDS,
      baseSeconds + (fromSessions?.seconds ?? 0),
    );
    const completedPomodoros = Math.min(
      MAX_COMPLETED_POMODOROS,
      basePomodoros + (fromSessions?.pomodoros ?? 0),
    );
    if (
      subject.studiedSeconds === studiedSeconds &&
      subject.completedPomodoros === completedPomodoros
    ) {
      return subject;
    }
    return {
      ...subject,
      studiedSeconds,
      completedPomodoros,
    };
  });

  return {
    ...profile,
    subjects,
  };
}

export function syncAllProfilesProgress(
  profiles: readonly StudyProfile[],
  sessions: readonly StudySession[],
): StudyProfile[] {
  return profiles.map((profile) => syncProfileSubjectProgress(profile, sessions));
}

export function createProfile(
  state: AppState,
  rawName: string,
  nowIso: string = new Date().toISOString(),
): ProfileMutationResult {
  if (state.profiles.length >= MAX_STORED_PROFILES) {
    return {
      ok: false,
      message: `Limite máximo de ${MAX_STORED_PROFILES} perfis atingido.`,
    };
  }
  const validation = validateProfileName(rawName);
  if (!validation.valid) {
    return { ok: false, message: validation.message };
  }
  const profile = createDefaultProfile({
    name: validation.name,
    weeklyHours: DEFAULT_WEEKLY_HOURS,
    nowIso,
    isPristine: false,
  });
  return {
    ok: true,
    profile,
    state: {
      ...state,
      profiles: [...state.profiles, profile],
      activeProfileId: profile.id,
      step: 'hours',
    },
  };
}

export function renameProfile(
  state: AppState,
  profileId: string,
  rawName: string,
  nowIso: string = new Date().toISOString(),
): ProfileMutationResult {
  const validation = validateProfileName(rawName);
  if (!validation.valid) {
    return { ok: false, message: validation.message };
  }
  const index = state.profiles.findIndex((item) => item.id === profileId);
  const existing = state.profiles[index];
  if (!existing) {
    return { ok: false, message: 'Perfil não encontrado.' };
  }
  const updated: StudyProfile = {
    ...existing,
    name: validation.name,
    updatedAt: normalizeIsoTimestamp(nowIso),
    isPristine: false,
  };
  const profiles = state.profiles.map((item) => (item.id === profileId ? updated : item));
  const studySessions = state.studySessions.map((session) =>
    session.profileId === profileId ? { ...session, profileName: validation.name } : session,
  );
  return {
    ok: true,
    profile: updated,
    state: {
      ...state,
      profiles,
      studySessions,
    },
  };
}

export function deleteProfile(
  state: AppState,
  profileId: string,
  nowIso: string = new Date().toISOString(),
): ProfileMutationResult {
  if (state.profiles.length <= 1) {
    return {
      ok: false,
      message: 'Você precisa manter pelo menos um perfil de estudos.',
    };
  }
  const target = state.profiles.find((item) => item.id === profileId);
  if (!target) {
    return { ok: false, message: 'Perfil não encontrado.' };
  }
  const normalizedNow = normalizeIsoTimestamp(nowIso);
  const remainingProfiles = state.profiles.filter((item) => item.id !== profileId);
  const nextActiveProfile =
    state.activeProfileId === profileId ? remainingProfiles[0] : getActiveProfile(state);

  if (!nextActiveProfile) {
    return {
      ok: false,
      message: 'Você precisa manter pelo menos um perfil de estudos.',
    };
  }

  let nextStep = state.step;
  if (state.activeProfileId === profileId && state.step !== 'evolution') {
    nextStep = nextActiveProfile.subjects.length > 0 ? 'dashboard' : 'hours';
  }

  return {
    ok: true,
    profile: nextActiveProfile,
    state: {
      ...state,
      profiles: remainingProfiles,
      activeProfileId: nextActiveProfile.id,
      step: nextStep,
      tombstones: {
        ...state.tombstones,
        profiles: recordTombstone(state.tombstones.profiles, profileId, normalizedNow),
      },
    },
  };
}

export function switchActiveProfile(state: AppState, profileId: string): AppState {
  const target = state.profiles.find((item) => item.id === profileId);
  if (!target) {
    return state;
  }
  let nextStep = state.step;
  if (state.step !== 'evolution') {
    nextStep = target.subjects.length > 0 ? 'dashboard' : 'hours';
  }
  return {
    ...state,
    activeProfileId: target.id,
    step: nextStep,
  };
}

export function resetProfileWeek(
  profile: StudyProfile,
  nowIso: string = new Date().toISOString(),
): StudyProfile {
  const normalizedNow = normalizeIsoTimestamp(nowIso);
  return {
    ...profile,
    currentCycleId: createEntityId('cycle'),
    cycleResetAt: normalizedNow,
    updatedAt: normalizedNow,
    isPristine: false,
    subjects: profile.subjects.map((subject) => ({
      ...subject,
      studiedSeconds: 0,
      completedPomodoros: 0,
      legacyStudiedSeconds: 0,
      legacyCompletedPomodoros: 0,
      updatedAt: normalizedNow,
    })),
  };
}

export function getSessionsForProfileFilter(
  sessions: readonly StudySession[],
  profileFilter: string,
): StudySession[] {
  if (profileFilter === ALL_PROFILES_FILTER) {
    return [...sessions];
  }
  return sessions.filter((session) => session.profileId === profileFilter);
}

export function getWeeklyHoursForProfileFilter(
  profiles: readonly StudyProfile[],
  profileFilter: string,
): number {
  if (profileFilter === ALL_PROFILES_FILTER) {
    let total = 0;
    for (const profile of profiles) {
      total += profile.weeklyHours;
    }
    return total;
  }
  const match = profiles.find((profile) => profile.id === profileFilter);
  return match ? match.weeklyHours : 0;
}

export function buildAllSubjectsMap(profiles: readonly StudyProfile[]): Map<string, Subject> {
  const map = new Map<string, Subject>();
  for (const profile of profiles) {
    for (const subject of profile.subjects) {
      map.set(subject.id, subject);
    }
  }
  return map;
}
