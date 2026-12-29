import { describe, expect, it, vi } from 'vitest';
import { CHECKLIST_ITEM_MAX_LENGTH } from '../domain/checklist';
import { getDefaultCycleConfig } from '../domain/cycle';
import { EPOCH_ISO } from '../domain/ids';
import { DEFAULT_PROFILE_NAME } from '../domain/profiles';
import type { AppState, StorageLike } from '../domain/types';
import {
  clearState,
  getDefaultState,
  loadState,
  MAX_COMPLETED_POMODOROS,
  MAX_ENTITY_ID_LENGTH,
  MAX_STORED_SUBJECTS,
  MAX_STUDIED_SECONDS,
  STORAGE_KEY,
  sanitizeConfig,
  sanitizeSubject,
  saveState,
} from './storage';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('storage', () => {
  it('keeps backwards-compatible v1 storage key and produces a valid pristine v2 default state', () => {
    expect(STORAGE_KEY).toBe('study-cycle-mvp:v1');
    const defaults = getDefaultState();
    expect(defaults.schemaVersion).toBe(2);
    expect(defaults.step).toBe('hours');
    expect(defaults.profiles).toHaveLength(1);
    expect(defaults.activeProfileId).toBe(defaults.profiles[0]?.id);
    expect(defaults.profiles[0]?.name).toBe(DEFAULT_PROFILE_NAME);
    expect(defaults.profiles[0]?.weeklyHours).toBe(20);
    expect(defaults.profiles[0]?.subjects).toEqual([]);
    expect(defaults.profiles[0]?.cycleConfig).toEqual(getDefaultCycleConfig());
    expect(defaults.profiles[0]?.isPristine).toBe(true);
    expect(defaults.studySessions).toEqual([]);
    expect(defaults.restDays).toEqual({ weekdays: [], dates: [], excludedDates: [] });
    expect(defaults.theme).toBeNull();
    expect(defaults.pomodoroConfig).toEqual({
      focusMin: 25,
      shortBreakMin: 5,
      longBreakMin: 15,
      soundEnabled: true,
      notificationsEnabled: true,
    });
    expect(defaults.tombstones).toEqual({ profiles: [], subjects: [], checklistItems: [] });
  });

  it('returns pristine defaults when storage is empty or contains invalid JSON', () => {
    const empty = loadState(createMemoryStorage());
    expect(empty.schemaVersion).toBe(2);
    expect(empty.profiles[0]?.isPristine).toBe(true);

    const invalid = loadState(createMemoryStorage({ [STORAGE_KEY]: '{not-json' }));
    expect(invalid.schemaVersion).toBe(2);
    expect(invalid.profiles[0]?.isPristine).toBe(true);

    const nullVal = loadState(createMemoryStorage({ [STORAGE_KEY]: 'null' }));
    expect(nullVal.schemaVersion).toBe(2);
    expect(nullVal.profiles[0]?.isPristine).toBe(true);
  });

  it('sanitizes subjects, trims/truncates names, validates hex colors, and strips invalid entries', () => {
    expect(sanitizeSubject(null, 0)).toBeNull();
    expect(sanitizeSubject({ name: '   ' }, 0)).toBeNull();

    const longName = `  ${'A'.repeat(100)}  `;
    const sanitized = sanitizeSubject(
      {
        id: 'subj-1',
        name: longName,
        difficulty: 'invalid',
        weight: 99,
        studiedSeconds: -5,
        completedPomodoros: 2.9,
        color: 'not-hex',
      },
      1,
    );

    expect(sanitized).toEqual({
      id: 'subj-1',
      name: 'A'.repeat(80),
      difficulty: 'medium',
      weight: 5,
      studiedSeconds: 0,
      completedPomodoros: 2,
      color: '#0d9488',
      checklist: [],
      updatedAt: EPOCH_ISO,
    });
  });

  it('migrates legacy v1 subjects preserving baseline progress and defaulting checklist', () => {
    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        step: 'dashboard',
        weeklyHours: 10,
        subjects: [
          {
            id: 'legacy-1',
            name: 'História',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 600,
            completedPomodoros: 1,
            color: '#4f46e5',
          },
        ],
        theme: 'light',
        pomodoroConfig: { focusMin: 25, shortBreakMin: 5, longBreakMin: 15, soundEnabled: true },
      }),
    });

    const loaded = loadState(storage);
    const profile = loaded.profiles[0];
    expect(loaded.schemaVersion).toBe(2);
    expect(profile?.isPristine).toBeUndefined();
    expect(profile?.subjects[0]?.checklist).toEqual([]);
    expect(profile?.subjects[0]?.studiedSeconds).toBe(600);
    expect(profile?.subjects[0]?.legacyStudiedSeconds).toBe(600);
    expect(profile?.subjects[0]?.completedPomodoros).toBe(1);
    expect(profile?.subjects[0]?.legacyCompletedPomodoros).toBe(1);
  });

  it('sanitizes malformed checklist entries and deduplicates ids on subject load', () => {
    const longTask = 'T'.repeat(CHECKLIST_ITEM_MAX_LENGTH + 40);
    const sanitized = sanitizeSubject(
      {
        id: 'subj-chk',
        name: 'Física',
        difficulty: 'hard',
        weight: 3,
        studiedSeconds: 0,
        completedPomodoros: 0,
        color: '#4f46e5',
        checklist: [
          { id: 'c1', text: '  Ler capítulo 1  ', done: true },
          null,
          { id: 'c1', text: '   ', done: false },
          { id: 'c1', text: longTask, done: 'not-bool' },
        ],
      },
      0,
    );

    expect(sanitized?.checklist).toEqual([
      { id: 'c1', text: 'Ler capítulo 1', done: true, updatedAt: EPOCH_ISO },
      {
        id: 'c1-3',
        text: 'T'.repeat(CHECKLIST_ITEM_MAX_LENGTH),
        done: false,
        updatedAt: EPOCH_ISO,
      },
    ]);

    expect(
      sanitizeSubject(
        {
          id: 'subj-bad-chk',
          name: 'Biologia',
          checklist: 'not-an-array',
        },
        0,
      )?.checklist,
    ).toEqual([]);
  });

  it('clamps pomodoro configuration values within allowed bounds', () => {
    expect(sanitizeConfig(null)).toEqual({
      focusMin: 25,
      shortBreakMin: 5,
      longBreakMin: 15,
      soundEnabled: true,
      notificationsEnabled: true,
    });

    expect(
      sanitizeConfig({
        focusMin: 999,
        shortBreakMin: 0,
        longBreakMin: 'invalid',
        soundEnabled: false,
        notificationsEnabled: false,
      }),
    ).toEqual({
      focusMin: 120,
      shortBreakMin: 1,
      longBreakMin: 15,
      soundEnabled: false,
      notificationsEnabled: false,
    });

    expect(
      sanitizeConfig({
        focusMin: 30,
        shortBreakMin: 5,
        longBreakMin: 15,
        soundEnabled: true,
      }),
    ).toEqual({
      focusMin: 30,
      shortBreakMin: 5,
      longBreakMin: 15,
      soundEnabled: true,
      notificationsEnabled: true,
    });
  });

  it('clamps weeklyHours and redirects dashboard step to subjects when subjects list is empty', () => {
    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        step: 'dashboard',
        weeklyHours: 999,
        subjects: [],
        theme: 'dark',
        pomodoroConfig: { focusMin: 50 },
      }),
    });

    const loaded = loadState(storage);
    expect(loaded.schemaVersion).toBe(2);
    expect(loaded.step).toBe('subjects');
    expect(loaded.profiles[0]?.weeklyHours).toBe(168);
    expect(loaded.profiles[0]?.subjects).toEqual([]);
    expect(loaded.theme).toBe('dark');
    expect(loaded.pomodoroConfig).toEqual({
      focusMin: 50,
      shortBreakMin: 5,
      longBreakMin: 15,
      soundEnabled: true,
      notificationsEnabled: true,
    });
    expect(loaded.profiles[0]?.cycleConfig).toEqual(getDefaultCycleConfig());
  });

  it('migrates legacy v1 studySessions with profileId and cycleId: null to prevent double-counting', () => {
    const completedAt = new Date(2026, 11, 20, 18, 30, 0).toISOString();
    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        step: 'evolution',
        weeklyHours: 12,
        subjects: [],
        studySessions: [
          {
            id: 'legacy-sess-1',
            subjectId: 'math',
            subjectName: 'Matemática',
            subjectColor: '#4f46e5',
            durationSeconds: 1500,
            completedAt,
          },
          { id: 'bad', subjectName: '   ', durationSeconds: 100 },
        ],
        theme: 'light',
        pomodoroConfig: { focusMin: 25, shortBreakMin: 5, longBreakMin: 15, soundEnabled: true },
      }),
    });

    const loaded = loadState(storage);
    expect(loaded.step).toBe('evolution');
    expect(loaded.studySessions).toEqual([
      {
        id: 'legacy-sess-1',
        profileId: loaded.activeProfileId,
        profileName: DEFAULT_PROFILE_NAME,
        cycleId: null,
        subjectId: 'math',
        subjectName: 'Matemática',
        subjectColor: '#4f46e5',
        durationSeconds: 1500,
        completedPomodoros: 1,
        mode: 'focus',
        status: 'completed',
        dateKey: '2026-12-20',
        completedAt,
        updatedAt: completedAt,
      },
    ]);

    const emptyEvolutionStorage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        step: 'evolution',
        weeklyHours: 10,
        subjects: [],
        studySessions: [],
      }),
    });
    expect(loadState(emptyEvolutionStorage).step).toBe('subjects');
  });

  it('saves, loads, and clears valid v2 state cleanly with synced session progress', () => {
    const storage = createMemoryStorage();
    const state: AppState = {
      schemaVersion: 2,
      step: 'dashboard',
      activeProfileId: 'prof-1',
      profiles: [
        {
          id: 'prof-1',
          name: 'Concurso TJ',
          weeklyHours: 15,
          subjects: [
            {
              id: 'math',
              name: 'Matemática',
              difficulty: 'hard',
              weight: 4,
              studiedSeconds: 1800,
              completedPomodoros: 1,
              color: '#4f46e5',
              checklist: [
                {
                  id: 'chk-1',
                  text: 'Assistir aula 1',
                  done: true,
                  updatedAt: '2026-12-24T12:00:00.000Z',
                },
                {
                  id: 'chk-2',
                  text: 'Fazer lista de exercícios',
                  done: false,
                  updatedAt: '2026-12-24T12:05:00.000Z',
                },
              ],
              updatedAt: '2026-12-24T12:05:00.000Z',
            },
          ],
          cycleConfig: {
            difficultyMultipliers: { easy: 1.5, medium: 2.5, hard: 4 },
            weightValues: [1, 2, 3.5, 5, 8],
          },
          currentCycleId: 'cycle-1',
          cycleResetAt: '2026-12-20T00:00:00.000Z',
          subjectOrderUpdatedAt: '2026-12-20T00:00:00.000Z',
          updatedAt: '2026-12-24T12:05:00.000Z',
        },
      ],
      studySessions: [
        {
          id: 'sess-1',
          profileId: 'prof-1',
          profileName: 'Concurso TJ',
          cycleId: 'cycle-1',
          subjectId: 'math',
          subjectName: 'Matemática',
          subjectColor: '#4f46e5',
          durationSeconds: 1800,
          completedPomodoros: 1,
          mode: 'focus',
          status: 'completed',
          dateKey: '2026-12-24',
          completedAt: '2026-12-24T14:00:00.000Z',
          updatedAt: '2026-12-24T14:00:00.000Z',
        },
      ],
      restDays: {
        weekdays: [5, 6],
        dates: ['2026-12-25'],
        excludedDates: ['2026-12-27'],
      },
      restDaysUpdatedAt: '2026-12-24T10:00:00.000Z',
      theme: 'light',
      themeUpdatedAt: '2026-12-24T10:00:00.000Z',
      pomodoroConfig: {
        focusMin: 30,
        shortBreakMin: 5,
        longBreakMin: 15,
        soundEnabled: false,
        notificationsEnabled: false,
      },
      pomodoroConfigUpdatedAt: '2026-12-24T10:00:00.000Z',
      tombstones: {
        profiles: [],
        subjects: [{ id: 'old-subj', deletedAt: '2026-12-21T00:00:00.000Z' }],
        checklistItems: [],
      },
    };

    expect(saveState(state, storage)).toBe(true);
    expect(loadState(storage)).toEqual(state);
    expect(clearState(storage)).toBe(true);
    expect(loadState(storage).profiles[0]?.isPristine).toBe(true);
  });

  it('ignores obsolete minimizeToTray property from legacy persisted state', () => {
    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        step: 'hours',
        weeklyHours: 12,
        subjects: [],
        theme: 'light',
        minimizeToTray: true,
      }),
    });

    const loaded = loadState(storage);
    expect(loaded.profiles[0]?.weeklyHours).toBe(12);
    expect(loaded.theme).toBe('light');
    expect('minimizeToTray' in loaded).toBe(false);
  });

  it('defaults cycleConfig for legacy v1 state and sanitizes malformed cycleConfig fields per field', () => {
    const legacyStorage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        step: 'dashboard',
        weeklyHours: 10,
        subjects: [
          {
            id: 's1',
            name: 'Direito',
            difficulty: 'medium',
            weight: 2,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#2563EB',
          },
        ],
        theme: 'light',
        pomodoroConfig: { focusMin: 25, shortBreakMin: 5, longBreakMin: 15, soundEnabled: true },
      }),
    });

    const legacyLoaded = loadState(legacyStorage);
    expect(legacyLoaded.profiles[0]?.cycleConfig).toEqual(getDefaultCycleConfig());
    expect(legacyLoaded.profiles[0]?.subjects[0]?.color).toBe('#2563eb');

    const malformedStorage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        step: 'subjects',
        weeklyHours: 10,
        subjects: [],
        cycleConfig: {
          difficultyMultipliers: { easy: 1.25, medium: 0, hard: -5 },
          weightValues: [1.5, 'bad', 200, 4.5, null],
        },
      }),
    });

    expect(loadState(malformedStorage).profiles[0]?.cycleConfig).toEqual({
      difficultyMultipliers: { easy: 1.25, medium: 2, hard: 3 },
      weightValues: [1.5, 2, 3, 4.5, 5],
    });
  });

  it('defaults restDays for legacy v1 state and sanitizes malformed restDays entries', () => {
    const legacyStorage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        step: 'evolution',
        weeklyHours: 10,
        subjects: [
          {
            id: 's1',
            name: 'História',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
          },
        ],
        theme: 'light',
      }),
    });

    expect(loadState(legacyStorage).restDays).toEqual({
      weekdays: [],
      dates: [],
      excludedDates: [],
    });

    const malformedStorage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        step: 'subjects',
        weeklyHours: 10,
        subjects: [],
        restDays: {
          weekdays: [6, 99, 'bad', 6],
          dates: ['2026-12-27', '2026-12-24', 'bad'],
          excludedDates: ['2026-12-24', '2026-12-20'],
        },
      }),
    });

    expect(loadState(malformedStorage).restDays).toEqual({
      weekdays: [6],
      dates: ['2026-12-24', '2026-12-27'],
      excludedDates: ['2026-12-20'],
    });
  });

  it('truncates subject ids, clamps numeric counters, caps subject count, and deduplicates ids', () => {
    const oversizedId = 'x'.repeat(MAX_ENTITY_ID_LENGTH + 25);
    const bounded = sanitizeSubject(
      {
        id: oversizedId,
        name: 'Química',
        difficulty: 'medium',
        weight: 2,
        studiedSeconds: MAX_STUDIED_SECONDS + 10_000,
        completedPomodoros: MAX_COMPLETED_POMODOROS + 500,
        color: '#4f46e5',
      },
      0,
    );

    expect(bounded?.id).toHaveLength(MAX_ENTITY_ID_LENGTH);
    expect(bounded?.studiedSeconds).toBe(MAX_STUDIED_SECONDS);
    expect(bounded?.completedPomodoros).toBe(MAX_COMPLETED_POMODOROS);

    const overflowSubjects = [
      { id: 'dup', name: 'A' },
      { id: 'dup', name: 'B' },
      ...Array.from({ length: MAX_STORED_SUBJECTS + 15 }, (_, idx) => ({
        id: `subj-${idx}`,
        name: `Matéria ${idx}`,
      })),
    ];
    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        step: 'dashboard',
        weeklyHours: 20,
        subjects: overflowSubjects,
      }),
    });

    const loaded = loadState(storage);
    const loadedSubjects = loaded.profiles[0]?.subjects ?? [];
    expect(loadedSubjects).toHaveLength(MAX_STORED_SUBJECTS);
    const uniqueIds = new Set(loadedSubjects.map((subject) => subject.id));
    expect(uniqueIds.size).toBe(MAX_STORED_SUBJECTS);
    expect(loadedSubjects[0]?.id).toBe('dup');
    expect(loadedSubjects[1]?.id).not.toBe('dup');
  });

  it('handles storage errors gracefully without throwing', () => {
    const broken: StorageLike = {
      getItem: vi.fn(() => {
        throw new Error('denied');
      }),
      setItem: vi.fn(() => {
        throw new Error('quota exceeded');
      }),
      removeItem: vi.fn(() => {
        throw new Error('denied');
      }),
    };

    expect(loadState(broken).schemaVersion).toBe(2);
    expect(saveState(getDefaultState(), broken)).toBe(false);
    expect(clearState(broken)).toBe(false);
  });

  it('preserves checklist indent 1|2 and 300-char text while keeping legacy flat items valid', () => {
    const longTopic = 'L'.repeat(285);
    const sanitized = sanitizeSubject(
      {
        id: 'subj-hier',
        name: 'Português',
        difficulty: 'medium',
        weight: 1,
        studiedSeconds: 0,
        completedPomodoros: 0,
        color: '#4f46e5',
        checklist: [
          { id: 'i0', text: '1. Pai', done: false, updatedAt: EPOCH_ISO },
          { id: 'i1', text: longTopic, done: false, indent: 1, updatedAt: EPOCH_ISO },
          { id: 'i2', text: '1.1.1 Neto', done: true, indent: 2, updatedAt: EPOCH_ISO },
          { id: 'i3', text: '1.2 Inválido', done: false, indent: 5, updatedAt: EPOCH_ISO },
        ],
      },
      0,
    );

    expect(sanitized?.checklist).toEqual([
      { id: 'i0', text: '1. Pai', done: false, updatedAt: EPOCH_ISO },
      { id: 'i1', text: longTopic, done: false, indent: 1, updatedAt: EPOCH_ISO },
      { id: 'i2', text: '1.1.1 Neto', done: true, indent: 2, updatedAt: EPOCH_ISO },
      { id: 'i3', text: '1.2 Inválido', done: false, updatedAt: EPOCH_ISO },
    ]);
  });

  it('falls back from ephemeral import-syllabus step when loading persisted state', () => {
    const defaultState = getDefaultState();
    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        ...defaultState,
        step: 'import-syllabus',
      }),
    });
    const loaded = loadState(storage);
    expect(loaded.step).toBe('hours');
  });
});
