import { describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  buildBackupFilename,
  createBackupPayload,
  MAX_BACKUP_BYTES,
  mergeAppStateWithBackup,
  parseAndValidateBackup,
  serializeBackup,
} from './backup';
import { getDefaultCycleConfig } from './cycle';
import { EPOCH_ISO } from './ids';
import { createDefaultProfile } from './profiles';
import type { AppState, StudyProfile, StudySession, Subject } from './types';

function makeSubject(overrides: Partial<Subject> & Pick<Subject, 'id' | 'name'>): Subject {
  return {
    difficulty: 'medium',
    weight: 2,
    studiedSeconds: 0,
    completedPomodoros: 0,
    color: '#4f46e5',
    checklist: [],
    updatedAt: '2026-03-01T10:00:00.000Z',
    ...overrides,
  };
}

function makeSession(overrides: Partial<StudySession> & Pick<StudySession, 'id'>): StudySession {
  return {
    profileId: 'prof-main',
    profileName: 'Concurso',
    cycleId: 'cycle-1',
    subjectId: 'subj-1',
    subjectName: 'Direito',
    subjectColor: '#4f46e5',
    durationSeconds: 1500,
    completedPomodoros: 1,
    mode: 'focus',
    status: 'completed',
    dateKey: '2026-03-10',
    completedAt: '2026-03-10T10:00:00.000Z',
    updatedAt: '2026-03-10T10:00:00.000Z',
    ...overrides,
  };
}

function makeState(overrides: Partial<AppState> = {}): AppState {
  const defaultProfile: StudyProfile = {
    id: 'prof-main',
    name: 'Concurso',
    weeklyHours: 20,
    subjects: [makeSubject({ id: 'subj-1', name: 'Direito' })],
    cycleConfig: getDefaultCycleConfig(),
    currentCycleId: 'cycle-1',
    cycleResetAt: '2026-03-09T00:00:00.000Z',
    subjectOrderUpdatedAt: '2026-03-01T10:00:00.000Z',
    updatedAt: '2026-03-01T10:00:00.000Z',
  };
  return {
    schemaVersion: 2,
    step: 'dashboard',
    activeProfileId: defaultProfile.id,
    profiles: [defaultProfile],
    studySessions: [],
    restDays: { weekdays: [], dates: [], excludedDates: [] },
    restDaysUpdatedAt: '2026-03-01T00:00:00.000Z',
    theme: null,
    themeUpdatedAt: '2026-03-01T00:00:00.000Z',
    pomodoroConfig: {
      focusMin: 25,
      shortBreakMin: 5,
      longBreakMin: 15,
      soundEnabled: true,
      notificationsEnabled: true,
    },
    pomodoroConfigUpdatedAt: '2026-03-01T00:00:00.000Z',
    tombstones: { profiles: [], subjects: [], checklistItems: [] },
    ...overrides,
  };
}

describe('backup serialization and validation', () => {
  it('builds backup filename with local calendar date', () => {
    const date = new Date(2026, 2, 7, 15, 30, 0);
    expect(buildBackupFilename(date)).toBe('ciclo-de-estudos-backup-2026-03-07.json');
  });

  it('round-trips a valid serialized backup', () => {
    const state = makeState({
      studySessions: [makeSession({ id: 's-1' })],
      theme: 'dark',
      themeUpdatedAt: '2026-03-10T11:00:00.000Z',
    });
    const raw = serializeBackup(state, '2026-03-10T12:00:00.000Z');
    const result = parseAndValidateBackup(raw);
    expect(result.valid).toBe(true);
    if (!result.valid) {
      return;
    }
    expect(result.payload.format).toBe(BACKUP_FORMAT);
    expect(result.payload.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(result.payload.data.profiles).toHaveLength(1);
    expect(result.payload.data.studySessions).toHaveLength(1);
    expect(result.payload.data.theme).toBe('dark');
  });

  it('rejects empty, malformed, oversized, wrong format, and out-of-range payloads with pt-BR messages', () => {
    expect(parseAndValidateBackup('   ').valid).toBe(false);
    expect(parseAndValidateBackup('{not json').valid).toBe(false);
    expect(parseAndValidateBackup('x'.repeat(MAX_BACKUP_BYTES + 10)).valid).toBe(false);

    const wrongFormat = parseAndValidateBackup(
      JSON.stringify({ format: 'other-app', schemaVersion: 2 }),
    );
    expect(wrongFormat.valid).toBe(false);

    const wrongVersion = parseAndValidateBackup(
      JSON.stringify({ format: BACKUP_FORMAT, schemaVersion: 99 }),
    );
    expect(wrongVersion.valid).toBe(false);

    const state = makeState();
    const badHours = createBackupPayload(state);
    if (badHours.data.profiles[0]) {
      badHours.data.profiles[0].weeklyHours = 500;
    }
    expect(parseAndValidateBackup(JSON.stringify(badHours)).valid).toBe(false);

    const badWeight = createBackupPayload(state);
    if (badWeight.data.profiles[0]?.subjects[0]) {
      badWeight.data.profiles[0].subjects[0].weight = 9;
    }
    expect(parseAndValidateBackup(JSON.stringify(badWeight)).valid).toBe(false);

    const badColor = createBackupPayload(state);
    if (badColor.data.profiles[0]?.subjects[0]) {
      badColor.data.profiles[0].subjects[0].color = 'red';
    }
    expect(parseAndValidateBackup(JSON.stringify(badColor)).valid).toBe(false);

    const badPomo = createBackupPayload(state);
    badPomo.data.pomodoroConfig.focusMin = 0;
    expect(parseAndValidateBackup(JSON.stringify(badPomo)).valid).toBe(false);

    const dupSessions = createBackupPayload(
      makeState({ studySessions: [makeSession({ id: 'dup' }), makeSession({ id: 'dup' })] }),
    );
    expect(parseAndValidateBackup(JSON.stringify(dupSessions)).valid).toBe(false);
  });
});

describe('CRDT backup merge', () => {
  it('merges same-day Linux and Windows sessions without duplicating shared IDs', () => {
    const shared = makeSession({
      id: 'sess-shared',
      durationSeconds: 1500,
      completedPomodoros: 1,
      completedAt: '2026-03-10T09:00:00.000Z',
    });
    const linuxOnly = makeSession({
      id: 'sess-linux',
      durationSeconds: 1800,
      completedPomodoros: 1,
      completedAt: '2026-03-10T11:00:00.000Z',
    });
    const windowsOnly = makeSession({
      id: 'sess-windows',
      durationSeconds: 900,
      completedPomodoros: 0,
      status: 'partial',
      completedAt: '2026-03-10T15:00:00.000Z',
    });

    const linuxState = makeState({ studySessions: [shared, linuxOnly] });
    const windowsState = makeState({ studySessions: [shared, windowsOnly] });

    const merged = mergeAppStateWithBackup(windowsState, createBackupPayload(linuxState));
    expect(merged.summary.sessionsAdded).toBe(1);
    expect(merged.summary.sessionsSkippedDuplicates).toBe(1);
    expect(merged.state.studySessions.map((s) => s.id)).toEqual([
      'sess-shared',
      'sess-linux',
      'sess-windows',
    ]);
    expect(merged.state.profiles[0]?.subjects[0]?.studiedSeconds).toBe(1500 + 1800 + 900);
    expect(merged.state.profiles[0]?.subjects[0]?.completedPomodoros).toBe(2);

    // Idempotency: importing the same backup a second time changes nothing
    const mergedAgain = mergeAppStateWithBackup(merged.state, createBackupPayload(linuxState));
    expect(mergedAgain.summary.sessionsAdded).toBe(0);
    expect(mergedAgain.summary.sessionsSkippedDuplicates).toBe(2);
    expect(mergedAgain.state.studySessions).toHaveLength(3);
    expect(mergedAgain.state.profiles[0]?.subjects[0]?.studiedSeconds).toBe(4200);

    // Commutativity: merging Windows into Linux produces identical IDs and totals
    const reverseMerged = mergeAppStateWithBackup(linuxState, createBackupPayload(windowsState));
    expect(reverseMerged.state.studySessions.map((s) => s.id)).toEqual(
      merged.state.studySessions.map((s) => s.id),
    );
    expect(reverseMerged.state.profiles[0]?.subjects[0]?.studiedSeconds).toBe(4200);
  });

  it('keeps the longer overtime duration when the same session ID is updated', () => {
    const localSession = makeSession({
      id: 'sess-1',
      durationSeconds: 1500,
      status: 'completed',
      updatedAt: '2026-03-10T10:00:00.000Z',
    });
    const remoteSession = makeSession({
      id: 'sess-1',
      durationSeconds: 1920,
      status: 'overtime',
      updatedAt: '2026-03-10T10:07:00.000Z',
    });

    const local = makeState({ studySessions: [localSession] });
    const remote = makeState({ studySessions: [remoteSession] });

    const result = mergeAppStateWithBackup(local, createBackupPayload(remote));
    expect(result.summary.sessionsUpdated).toBe(1);
    expect(result.state.studySessions).toHaveLength(1);
    expect(result.state.studySessions[0]?.durationSeconds).toBe(1920);
    expect(result.state.studySessions[0]?.status).toBe('overtime');
    expect(result.state.profiles[0]?.subjects[0]?.studiedSeconds).toBe(1920);
  });

  it('applies newer cycleResetAt while preserving all older sessions in Evolution', () => {
    const oldSession = makeSession({
      id: 'sess-old',
      cycleId: 'cycle-1',
      durationSeconds: 1500,
      completedAt: '2026-03-09T12:00:00.000Z',
    });
    const newSession = makeSession({
      id: 'sess-new',
      cycleId: 'cycle-2',
      durationSeconds: 600,
      completedPomodoros: 0,
      status: 'partial',
      completedAt: '2026-03-10T14:00:00.000Z',
    });

    const local = makeState({ studySessions: [oldSession] });
    const remote = makeState({
      studySessions: [newSession],
    });
    if (remote.profiles[0]) {
      remote.profiles[0].currentCycleId = 'cycle-2';
      remote.profiles[0].cycleResetAt = '2026-03-10T13:00:00.000Z';
    }

    const result = mergeAppStateWithBackup(local, createBackupPayload(remote));
    expect(result.state.profiles[0]?.currentCycleId).toBe('cycle-2');
    expect(result.state.profiles[0]?.subjects[0]?.studiedSeconds).toBe(600);
    expect(result.state.studySessions).toHaveLength(2);
  });

  it('does not resurrect cleared legacy baselines when local has a newer weekly reset than backup', () => {
    const localReset = makeState({ studySessions: [] });
    if (localReset.profiles[0]) {
      localReset.profiles[0].currentCycleId = 'cycle-2';
      localReset.profiles[0].cycleResetAt = '2026-03-10T15:00:00.000Z';
      localReset.profiles[0].subjects = [
        makeSubject({
          id: 'subj-1',
          name: 'Direito',
          legacyStudiedSeconds: 0,
          legacyCompletedPomodoros: 0,
          studiedSeconds: 0,
          completedPomodoros: 0,
          updatedAt: '2026-03-10T15:00:00.000Z',
        }),
      ];
    }

    const oldRemote = makeState({
      studySessions: [
        makeSession({
          id: 'sess-old-cycle',
          cycleId: 'cycle-1',
          durationSeconds: 1500,
          completedAt: '2026-03-09T12:00:00.000Z',
        }),
      ],
    });
    if (oldRemote.profiles[0]) {
      oldRemote.profiles[0].currentCycleId = 'cycle-1';
      oldRemote.profiles[0].cycleResetAt = '2026-03-08T00:00:00.000Z';
      oldRemote.profiles[0].subjects = [
        makeSubject({
          id: 'subj-1',
          name: 'Direito',
          legacyStudiedSeconds: 600,
          legacyCompletedPomodoros: 1,
          studiedSeconds: 2100,
          completedPomodoros: 2,
          updatedAt: '2026-03-09T12:00:00.000Z',
        }),
      ];
    }

    const result = mergeAppStateWithBackup(localReset, createBackupPayload(oldRemote));
    expect(result.state.profiles[0]?.currentCycleId).toBe('cycle-2');
    expect(result.state.profiles[0]?.subjects[0]?.legacyStudiedSeconds).toBe(0);
    expect(result.state.profiles[0]?.subjects[0]?.legacyCompletedPomodoros).toBe(0);
    expect(result.state.profiles[0]?.subjects[0]?.studiedSeconds).toBe(0);
    expect(result.state.profiles[0]?.subjects[0]?.completedPomodoros).toBe(0);
    expect(result.state.studySessions.map((s) => s.id)).toEqual(['sess-old-cycle']);
  });

  it('resolves entity edits using updatedAt LWW for subjects, checklist, ordering, and global configs', () => {
    const local = makeState({
      restDays: { weekdays: [6], dates: [], excludedDates: [] },
      restDaysUpdatedAt: '2026-03-05T00:00:00.000Z',
      theme: 'light',
      themeUpdatedAt: '2026-03-02T00:00:00.000Z',
    });
    if (local.profiles[0]) {
      local.profiles[0].subjects = [
        makeSubject({
          id: 's1',
          name: 'Nome Antigo',
          weight: 2,
          updatedAt: '2026-03-01T10:00:00.000Z',
          checklist: [
            {
              id: 'chk-1',
              text: 'Aula 1',
              done: false,
              updatedAt: '2026-03-01T10:00:00.000Z',
            },
          ],
        }),
        makeSubject({ id: 's2', name: 'Matemática', updatedAt: '2026-03-01T10:00:00.000Z' }),
      ];
      local.profiles[0].subjectOrderUpdatedAt = '2026-03-01T10:00:00.000Z';
    }

    const remote = makeState({
      restDays: { weekdays: [5], dates: [], excludedDates: [] },
      restDaysUpdatedAt: '2026-03-03T00:00:00.000Z', // older than local
      theme: 'dark',
      themeUpdatedAt: '2026-03-08T00:00:00.000Z', // newer than local
    });
    if (remote.profiles[0]) {
      remote.profiles[0].subjects = [
        makeSubject({ id: 's2', name: 'Matemática', updatedAt: '2026-03-01T10:00:00.000Z' }),
        makeSubject({
          id: 's1',
          name: 'Nome Novo',
          weight: 5,
          updatedAt: '2026-03-07T10:00:00.000Z',
          checklist: [
            {
              id: 'chk-1',
              text: 'Aula 1',
              done: true,
              updatedAt: '2026-03-07T12:00:00.000Z',
            },
          ],
        }),
      ];
      remote.profiles[0].subjectOrderUpdatedAt = '2026-03-07T11:00:00.000Z';
    }

    const result = mergeAppStateWithBackup(local, createBackupPayload(remote));
    const profile = result.state.profiles[0];
    expect(profile?.subjects.map((s) => s.id)).toEqual(['s2', 's1']);
    expect(profile?.subjects[1]?.name).toBe('Nome Novo');
    expect(profile?.subjects[1]?.weight).toBe(5);
    expect(profile?.subjects[1]?.checklist[0]?.done).toBe(true);
    expect(result.state.restDays.weekdays).toEqual([6]); // local newer
    expect(result.state.theme).toBe('dark'); // remote newer
    expect(result.summary.subjectsUpdated).toBe(1);
    expect(result.summary.checklistItemsUpdated).toBe(1);
    expect(result.summary.themeUpdated).toBe(true);
    expect(result.summary.restDaysUpdated).toBe(false);
  });

  it('respects tombstones so deleted profiles, subjects, and checklist items do not resurrect', () => {
    const local = makeState({
      studySessions: [
        makeSession({ id: 'sess-deleted-prof', profileId: 'prof-old', profileName: 'Antigo' }),
      ],
      tombstones: {
        profiles: [{ id: 'prof-old', deletedAt: '2026-03-10T10:00:00.000Z' }],
        subjects: [{ id: 'subj-del', deletedAt: '2026-03-10T10:00:00.000Z' }],
        checklistItems: [{ id: 'chk-del', deletedAt: '2026-03-10T10:00:00.000Z' }],
      },
    });
    if (local.profiles[0]?.subjects[0]) {
      local.profiles[0].subjects[0].checklist = [];
    }

    const remoteProfileOld: StudyProfile = {
      id: 'prof-old',
      name: 'Antigo',
      weeklyHours: 10,
      subjects: [],
      cycleConfig: getDefaultCycleConfig(),
      currentCycleId: 'c-old',
      cycleResetAt: '2026-03-01T00:00:00.000Z',
      subjectOrderUpdatedAt: '2026-03-01T00:00:00.000Z',
      updatedAt: '2026-03-05T00:00:00.000Z', // older than tombstone
    };
    const remote = makeState();
    remote.profiles.push(remoteProfileOld);
    if (remote.profiles[0]) {
      remote.profiles[0].subjects.push(
        makeSubject({ id: 'subj-del', name: 'Removida', updatedAt: '2026-03-05T00:00:00.000Z' }),
      );
      if (remote.profiles[0].subjects[0]) {
        remote.profiles[0].subjects[0].checklist = [
          {
            id: 'chk-del',
            text: 'Apagado',
            done: false,
            updatedAt: '2026-03-05T00:00:00.000Z',
          },
        ];
      }
    }

    const result = mergeAppStateWithBackup(local, createBackupPayload(remote));
    expect(result.state.profiles.map((p) => p.id)).toEqual(['prof-main']);
    expect(result.state.profiles[0]?.subjects.map((s) => s.id)).toEqual(['subj-1']);
    expect(result.state.profiles[0]?.subjects[0]?.checklist).toEqual([]);
    // Historical session of deleted profile is preserved in Evolution
    expect(result.state.studySessions.map((s) => s.id)).toEqual(['sess-deleted-prof']);
  });

  it('replaces a pristine fresh-install local state cleanly with imported profiles', () => {
    const pristineProfile = createDefaultProfile({
      id: 'local-empty',
      name: 'Ciclo Principal',
      nowIso: EPOCH_ISO,
      isPristine: true,
    });
    const localFresh: AppState = {
      schemaVersion: 2,
      step: 'hours',
      activeProfileId: pristineProfile.id,
      profiles: [pristineProfile],
      studySessions: [],
      restDays: { weekdays: [], dates: [], excludedDates: [] },
      restDaysUpdatedAt: EPOCH_ISO,
      theme: null,
      themeUpdatedAt: EPOCH_ISO,
      pomodoroConfig: {
        focusMin: 25,
        shortBreakMin: 5,
        longBreakMin: 15,
        soundEnabled: true,
        notificationsEnabled: true,
      },
      pomodoroConfigUpdatedAt: EPOCH_ISO,
      tombstones: { profiles: [], subjects: [], checklistItems: [] },
    };

    const incoming = makeState({
      studySessions: [makeSession({ id: 's1' })],
      theme: 'dark',
      themeUpdatedAt: '2026-03-10T09:00:00.000Z',
    });

    const result = mergeAppStateWithBackup(localFresh, createBackupPayload(incoming));
    expect(result.summary.replacedPristineLocal).toBe(true);
    expect(result.state.profiles.map((p) => p.id)).toEqual(['prof-main']);
    expect(result.state.activeProfileId).toBe('prof-main');
    expect(result.state.step).toBe('dashboard');
    expect(result.state.theme).toBe('dark');
  });

  it('keeps independent profiles side by side when IDs differ', () => {
    const local = makeState();
    const otherProfile: StudyProfile = {
      id: 'prof-faculdade',
      name: 'Faculdade',
      weeklyHours: 12,
      subjects: [makeSubject({ id: 'subj-calc', name: 'Cálculo' })],
      cycleConfig: getDefaultCycleConfig(),
      currentCycleId: 'cycle-fac',
      cycleResetAt: '2026-03-01T00:00:00.000Z',
      subjectOrderUpdatedAt: '2026-03-01T00:00:00.000Z',
      updatedAt: '2026-03-01T00:00:00.000Z',
    };
    const remote = makeState({
      profiles: [otherProfile],
      activeProfileId: 'prof-faculdade',
    });

    const result = mergeAppStateWithBackup(local, createBackupPayload(remote));
    expect(result.state.profiles.map((p) => p.id)).toEqual(['prof-main', 'prof-faculdade']);
    expect(result.summary.profilesAdded).toBe(1);
    expect(result.summary.subjectsAdded).toBe(1);
  });

  it('validates, preserves, and merges optional checklist indent and 300-char text', () => {
    const longText = 'T'.repeat(290);
    const local = makeState({
      profiles: [
        {
          id: 'prof-main',
          name: 'Concurso',
          weeklyHours: 20,
          subjects: [
            makeSubject({
              id: 'subj-1',
              name: 'Direito',
              checklist: [
                {
                  id: 'c-parent',
                  text: '1. Pai',
                  done: false,
                  updatedAt: '2026-03-01T10:00:00.000Z',
                },
                {
                  id: 'c-child',
                  text: longText,
                  done: false,
                  indent: 1,
                  updatedAt: '2026-03-01T10:00:00.000Z',
                },
              ],
            }),
          ],
          cycleConfig: getDefaultCycleConfig(),
          currentCycleId: 'cycle-1',
          cycleResetAt: '2026-03-09T00:00:00.000Z',
          subjectOrderUpdatedAt: '2026-03-01T10:00:00.000Z',
          updatedAt: '2026-03-01T10:00:00.000Z',
        },
      ],
    });

    const serialized = serializeBackup(local, '2026-03-10T12:00:00.000Z');
    const parsed = parseAndValidateBackup(serialized);
    expect(parsed.valid).toBe(true);
    if (!parsed.valid) {
      return;
    }
    expect(parsed.payload.data.profiles[0]?.subjects[0]?.checklist[1]?.indent).toBe(1);
    expect(parsed.payload.data.profiles[0]?.subjects[0]?.checklist[1]?.text).toHaveLength(290);

    // Invalid indent values must be rejected
    const badIndentPayload = JSON.parse(serialized) as {
      data: { profiles: Array<{ subjects: Array<{ checklist: Array<Record<string, unknown>> }> }> };
    };
    const badItem = badIndentPayload.data.profiles[0]?.subjects[0]?.checklist[1];
    if (badItem) {
      badItem.indent = 3;
    }
    expect(parseAndValidateBackup(JSON.stringify(badIndentPayload)).valid).toBe(false);

    // Changing only indent with newer updatedAt counts as a checklist update during merge
    const incomingState = structuredClone(local);
    const incomingChild = incomingState.profiles[0]?.subjects[0]?.checklist[1];
    if (incomingChild) {
      incomingChild.indent = 2;
      incomingChild.updatedAt = '2026-03-10T15:00:00.000Z';
    }
    const merged = mergeAppStateWithBackup(local, createBackupPayload(incomingState));
    expect(merged.state.profiles[0]?.subjects[0]?.checklist[1]?.indent).toBe(2);
    expect(merged.summary.checklistItemsUpdated).toBe(1);
  });
});
