import { describe, expect, it, vi } from 'vitest';
import type { StorageLike } from '../domain/types';
import {
  clearState,
  getDefaultState,
  loadState,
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
  it('keeps backwards-compatible v1 storage key and default state shape', () => {
    expect(STORAGE_KEY).toBe('study-cycle-mvp:v1');
    expect(getDefaultState()).toEqual({
      step: 'hours',
      weeklyHours: 20,
      subjects: [],
      theme: null,
      pomodoroConfig: {
        focusMin: 25,
        shortBreakMin: 5,
        longBreakMin: 15,
        soundEnabled: true,
      },
    });
  });

  it('returns defaults when storage is empty or contains invalid JSON', () => {
    expect(loadState(createMemoryStorage())).toEqual(getDefaultState());
    expect(loadState(createMemoryStorage({ [STORAGE_KEY]: '{not-json' }))).toEqual(
      getDefaultState(),
    );
    expect(loadState(createMemoryStorage({ [STORAGE_KEY]: 'null' }))).toEqual(getDefaultState());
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
    });
  });

  it('defaults checklist to empty array for legacy v1 persisted subjects without checklist key', () => {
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
    expect(loaded.subjects[0]?.checklist).toEqual([]);
  });

  it('sanitizes malformed checklist entries and deduplicates ids on subject load', () => {
    const longTask = 'T'.repeat(200);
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
      { id: 'c1', text: 'Ler capítulo 1', done: true },
      { id: 'c1-3', text: 'T'.repeat(160), done: false },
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
    });

    expect(
      sanitizeConfig({
        focusMin: 500,
        shortBreakMin: 0,
        longBreakMin: 120,
        soundEnabled: false,
      }),
    ).toEqual({
      focusMin: 120,
      shortBreakMin: 1,
      longBreakMin: 90,
      soundEnabled: false,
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

    expect(loadState(storage)).toEqual({
      step: 'subjects',
      weeklyHours: 168,
      subjects: [],
      theme: 'dark',
      pomodoroConfig: {
        focusMin: 50,
        shortBreakMin: 5,
        longBreakMin: 15,
        soundEnabled: true,
      },
    });
  });

  it('saves, loads, and clears valid state cleanly', () => {
    const storage = createMemoryStorage();
    const state = {
      step: 'dashboard' as const,
      weeklyHours: 15,
      subjects: [
        {
          id: 'math',
          name: 'Matemática',
          difficulty: 'hard' as const,
          weight: 4,
          studiedSeconds: 1800,
          completedPomodoros: 1,
          color: '#4f46e5',
          checklist: [
            { id: 'chk-1', text: 'Assistir aula 1', done: true },
            { id: 'chk-2', text: 'Fazer lista de exercícios', done: false },
          ],
        },
      ],
      theme: 'light' as const,
      pomodoroConfig: {
        focusMin: 30,
        shortBreakMin: 5,
        longBreakMin: 15,
        soundEnabled: false,
      },
    };

    expect(saveState(state, storage)).toBe(true);
    expect(loadState(storage)).toEqual(state);
    expect(clearState(storage)).toBe(true);
    expect(loadState(storage)).toEqual(getDefaultState());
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

    expect(loadState(broken)).toEqual(getDefaultState());
    expect(saveState(getDefaultState(), broken)).toBe(false);
    expect(clearState(broken)).toBe(false);
  });
});
