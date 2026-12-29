import { describe, expect, it } from 'vitest';
import { getDefaultCycleConfig } from './cycle';
import {
  ALL_PROFILES_FILTER,
  buildAllSubjectsMap,
  createDefaultProfile,
  createProfile,
  deleteProfile,
  getActiveProfile,
  getSessionsForProfileFilter,
  getWeeklyHoursForProfileFilter,
  MAX_PROFILE_NAME_LENGTH,
  MAX_STORED_PROFILES,
  recordTombstone,
  renameProfile,
  resetProfileWeek,
  switchActiveProfile,
  syncProfileSubjectProgress,
  validateProfileName,
} from './profiles';
import type { AppState, StudyProfile, StudySession, Subject } from './types';

function makeSubject(overrides: Partial<Subject> & Pick<Subject, 'id' | 'name'>): Subject {
  return {
    difficulty: 'medium',
    weight: 2,
    studiedSeconds: 0,
    completedPomodoros: 0,
    color: '#4f46e5',
    checklist: [],
    updatedAt: '2026-01-01T12:00:00.000Z',
    ...overrides,
  };
}

function makeSession(overrides: Partial<StudySession> & Pick<StudySession, 'id'>): StudySession {
  return {
    profileId: 'prof-1',
    profileName: 'Concurso',
    cycleId: 'cycle-1',
    subjectId: 'subj-1',
    subjectName: 'Direito',
    subjectColor: '#4f46e5',
    durationSeconds: 1500,
    completedPomodoros: 1,
    mode: 'focus',
    status: 'completed',
    dateKey: '2026-01-05',
    completedAt: '2026-01-05T14:00:00.000Z',
    updatedAt: '2026-01-05T14:00:00.000Z',
    ...overrides,
  };
}

function makeState(profiles: StudyProfile[], studySessions: StudySession[] = []): AppState {
  const first = profiles[0] ?? createDefaultProfile({ id: 'prof-1' });
  return {
    schemaVersion: 2,
    step: 'dashboard',
    activeProfileId: first.id,
    profiles: profiles.length > 0 ? profiles : [first],
    studySessions,
    restDays: { weekdays: [], dates: [], excludedDates: [] },
    restDaysUpdatedAt: '2026-01-01T00:00:00.000Z',
    theme: null,
    themeUpdatedAt: '2026-01-01T00:00:00.000Z',
    pomodoroConfig: {
      focusMin: 25,
      shortBreakMin: 5,
      longBreakMin: 15,
      soundEnabled: true,
      notificationsEnabled: true,
    },
    pomodoroConfigUpdatedAt: '2026-01-01T00:00:00.000Z',
    tombstones: { profiles: [], subjects: [], checklistItems: [] },
  };
}

describe('profile domain helpers', () => {
  it('validates profile names with Brazilian Portuguese messages', () => {
    expect(validateProfileName('   ')).toEqual({
      valid: false,
      message: 'Digite um nome para o perfil de estudos.',
    });
    expect(validateProfileName('A'.repeat(MAX_PROFILE_NAME_LENGTH + 1))).toEqual({
      valid: false,
      message: `O nome do perfil deve ter no máximo ${MAX_PROFILE_NAME_LENGTH} caracteres.`,
    });
    expect(validateProfileName('  Concurso TJ  ')).toEqual({
      valid: true,
      name: 'Concurso TJ',
    });
  });

  it('creates, renames, switches, and deletes profiles while preserving sessions and guarding last profile', () => {
    const initial = createDefaultProfile({
      id: 'prof-1',
      name: 'Ciclo Principal',
      weeklyHours: 20,
      nowIso: '2026-01-01T10:00:00.000Z',
    });
    initial.subjects = [makeSubject({ id: 's1', name: 'Português' })];
    const session = makeSession({
      id: 'sess-1',
      profileId: 'prof-1',
      profileName: 'Ciclo Principal',
    });
    const baseState = makeState([initial], [session]);

    // Cannot delete the last remaining profile
    const deniedDelete = deleteProfile(baseState, 'prof-1', '2026-01-02T10:00:00.000Z');
    expect(deniedDelete.ok).toBe(false);

    // Create a second profile
    const created = createProfile(baseState, 'Faculdade', '2026-01-02T10:00:00.000Z');
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    expect(created.state.profiles).toHaveLength(2);
    expect(created.state.activeProfileId).toBe(created.profile.id);
    expect(created.state.step).toBe('hours');

    // Rename first profile (updates denormalized session profileName too)
    const renamed = renameProfile(
      created.state,
      'prof-1',
      'Concurso Federal',
      '2026-01-03T10:00:00.000Z',
    );
    expect(renamed.ok).toBe(true);
    if (!renamed.ok) {
      return;
    }
    expect(renamed.state.profiles[0]?.name).toBe('Concurso Federal');
    expect(renamed.state.studySessions[0]?.profileName).toBe('Concurso Federal');

    // Switch back to first profile (jumps to dashboard since it has subjects)
    const switched = switchActiveProfile(renamed.state, 'prof-1');
    expect(switched.activeProfileId).toBe('prof-1');
    expect(switched.step).toBe('dashboard');

    // Delete first profile -> tombstone recorded, sessions preserved, switches to second profile
    const deleted = deleteProfile(switched, 'prof-1', '2026-01-04T10:00:00.000Z');
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) {
      return;
    }
    expect(deleted.state.profiles).toHaveLength(1);
    expect(deleted.state.activeProfileId).toBe(created.profile.id);
    expect(deleted.state.studySessions).toHaveLength(1);
    expect(deleted.state.tombstones.profiles).toEqual([
      { id: 'prof-1', deletedAt: '2026-01-04T10:00:00.000Z' },
    ]);
  });

  it('derives subject progress from legacy baseline plus matching cycleId focus sessions', () => {
    const profile: StudyProfile = {
      id: 'prof-1',
      name: 'Concurso',
      weeklyHours: 20,
      subjects: [
        makeSubject({
          id: 'subj-1',
          name: 'Direito',
          legacyStudiedSeconds: 300,
          legacyCompletedPomodoros: 1,
        }),
      ],
      cycleConfig: getDefaultCycleConfig(),
      currentCycleId: 'cycle-current',
      cycleResetAt: '2026-01-05T00:00:00.000Z',
      subjectOrderUpdatedAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-05T00:00:00.000Z',
    };

    const sessions: StudySession[] = [
      makeSession({
        id: 'a',
        cycleId: 'cycle-current',
        durationSeconds: 1500,
        completedPomodoros: 1,
      }),
      makeSession({
        id: 'b',
        cycleId: 'cycle-current',
        durationSeconds: 600,
        completedPomodoros: 0,
        status: 'partial',
      }),
      makeSession({ id: 'c', cycleId: 'cycle-old', durationSeconds: 3600, completedPomodoros: 2 }),
      makeSession({
        id: 'd',
        profileId: 'prof-2',
        cycleId: 'cycle-current',
        durationSeconds: 1800,
        completedPomodoros: 1,
      }),
      makeSession({
        id: 'e',
        cycleId: 'cycle-current',
        mode: 'shortBreak',
        durationSeconds: 300,
        completedPomodoros: 0,
      }),
    ];

    const synced = syncProfileSubjectProgress(profile, sessions);
    expect(synced.subjects[0]?.studiedSeconds).toBe(300 + 1500 + 600);
    expect(synced.subjects[0]?.completedPomodoros).toBe(1 + 1);
  });

  it('resets weekly cycle with a fresh cycleId and clears legacy baselines', () => {
    const profile = createDefaultProfile({ id: 'prof-1', nowIso: '2026-01-01T00:00:00.000Z' });
    profile.subjects = [
      makeSubject({
        id: 's1',
        name: 'Matemática',
        studiedSeconds: 3600,
        completedPomodoros: 2,
        legacyStudiedSeconds: 600,
        legacyCompletedPomodoros: 1,
      }),
    ];

    const reset = resetProfileWeek(profile, '2026-01-08T10:00:00.000Z');
    expect(reset.currentCycleId).not.toBe(profile.currentCycleId);
    expect(reset.cycleResetAt).toBe('2026-01-08T10:00:00.000Z');
    expect(reset.subjects[0]?.studiedSeconds).toBe(0);
    expect(reset.subjects[0]?.completedPomodoros).toBe(0);
    expect(reset.subjects[0]?.legacyStudiedSeconds).toBe(0);
    expect(reset.subjects[0]?.legacyCompletedPomodoros).toBe(0);
  });

  it('filters sessions, sums weekly hours, resolves active profile, and builds subject map', () => {
    const p1 = createDefaultProfile({ id: 'p1', name: 'A', weeklyHours: 10 });
    p1.subjects = [makeSubject({ id: 's1', name: 'Sub 1' })];
    const p2 = createDefaultProfile({ id: 'p2', name: 'B', weeklyHours: 15 });
    p2.subjects = [makeSubject({ id: 's2', name: 'Sub 2' })];
    const sessions = [
      makeSession({ id: 'x1', profileId: 'p1' }),
      makeSession({ id: 'x2', profileId: 'p2' }),
    ];
    const state = makeState([p1, p2], sessions);

    expect(getActiveProfile(state).id).toBe('p1');
    expect(getSessionsForProfileFilter(sessions, ALL_PROFILES_FILTER)).toHaveLength(2);
    expect(getSessionsForProfileFilter(sessions, 'p2').map((s) => s.id)).toEqual(['x2']);
    expect(getWeeklyHoursForProfileFilter([p1, p2], ALL_PROFILES_FILTER)).toBe(25);
    expect(getWeeklyHoursForProfileFilter([p1, p2], 'p2')).toBe(15);
    expect(getWeeklyHoursForProfileFilter([p1, p2], 'deleted-id')).toBe(0);
    expect(buildAllSubjectsMap([p1, p2]).size).toBe(2);
  });

  it('deduplicates tombstones keeping latest deletedAt and rejects profile creation past cap', () => {
    const t1 = recordTombstone([], 'id-1', '2026-01-01T00:00:00.000Z');
    const t2 = recordTombstone(t1, 'id-1', '2026-01-02T00:00:00.000Z');
    const t3 = recordTombstone(t2, 'id-1', '2025-12-31T00:00:00.000Z');
    expect(t3).toEqual([{ id: 'id-1', deletedAt: '2026-01-02T00:00:00.000Z' }]);

    const fullProfiles = Array.from({ length: MAX_STORED_PROFILES }, (_, idx) =>
      createDefaultProfile({ id: `p-${idx}`, name: `Perfil ${idx}` }),
    );
    const fullState = makeState(fullProfiles);
    expect(createProfile(fullState, 'Extra').ok).toBe(false);
  });
});
