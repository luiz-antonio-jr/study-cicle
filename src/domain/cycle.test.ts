import { describe, expect, it } from 'vitest';
import {
  calculateCycle,
  DEFAULT_CYCLE_CONFIG,
  DEFAULT_DIFFICULTY_MULTIPLIERS,
  DEFAULT_WEIGHT,
  DEFAULT_WEIGHT_VALUES,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  getColorLabel,
  getDefaultCycleConfig,
  getDifficulty,
  getNextColor,
  getWeightFactor,
  isDefaultCycleConfig,
  isSubjectGoalCompleted,
  isValidHexColor,
  MAX_MULTIPLIER,
  normalizeHexColor,
  parsePositiveMultiplier,
  parseWeeklyHoursInput,
  pickNextColor,
  SUBJECT_COLOR_OPTIONS,
  SUBJECT_COLORS,
  sanitizeCycleConfig,
  sanitizeMultiplier,
  sanitizeWeight,
  validateCycleConfigInput,
  WEIGHT_OPTIONS,
} from './cycle';
import type { CycleConfig, Subject } from './types';

function makeSubject(overrides: Partial<Subject> & Pick<Subject, 'id' | 'name'>): Subject {
  return {
    difficulty: 'medium',
    weight: 1,
    studiedSeconds: 0,
    completedPomodoros: 0,
    color: '#4f46e5',
    checklist: [],
    ...overrides,
  };
}

describe('cycle constants and helpers', () => {
  it('exposes expected difficulty order, weights, and palette', () => {
    expect(DIFFICULTY_ORDER).toEqual(['easy', 'medium', 'hard']);
    expect(WEIGHT_OPTIONS).toEqual([1, 2, 3, 4, 5]);
    expect(DEFAULT_WEIGHT).toBe(1);
    expect(DIFFICULTIES.easy.label).toBe('Fácil');
    expect(DIFFICULTIES.medium.label).toBe('Média');
    expect(DIFFICULTIES.hard.label).toBe('Difícil');
  });

  it('returns matching difficulty or falls back to medium', () => {
    expect(getDifficulty('easy')).toEqual(DIFFICULTIES.easy);
    expect(getDifficulty('hard')).toEqual(DIFFICULTIES.hard);
    expect(getDifficulty('unknown')).toEqual(DIFFICULTIES.medium);
  });

  it('sanitizes weights to integers within 1..5', () => {
    expect(sanitizeWeight(Number.NaN)).toBe(DEFAULT_WEIGHT);
    expect(sanitizeWeight(0)).toBe(1);
    expect(sanitizeWeight(3.6)).toBe(4);
    expect(sanitizeWeight(99)).toBe(5);
  });

  it('cycles subject palette colors safely via getNextColor', () => {
    expect(getNextColor(0)).toBe(SUBJECT_COLORS[0]);
    expect(getNextColor(-2)).toBe(SUBJECT_COLORS[0]);
    expect(getNextColor(SUBJECT_COLORS.length)).toBe(SUBJECT_COLORS[0]);
    expect(getNextColor(SUBJECT_COLORS.length + 1)).toBe(SUBJECT_COLORS[1]);
  });

  it('prefers unused palette colors before cycling in pickNextColor', () => {
    const first = SUBJECT_COLORS[0] ?? '#4f46e5';
    const second = SUBJECT_COLORS[1] ?? '#0d9488';
    expect(pickNextColor([])).toBe(first);
    expect(pickNextColor([makeSubject({ id: '1', name: 'A', color: first })])).toBe(second);

    const allUsed = SUBJECT_COLORS.map((color, idx) =>
      makeSubject({ id: String(idx), name: `S${idx}`, color }),
    );
    expect(pickNextColor(allUsed)).toBe(getNextColor(allUsed.length));
  });

  it('provides at least 15 unique valid hex colors with pt-BR labels and preserves first 10', () => {
    expect(SUBJECT_COLORS.length).toBe(16);
    expect(SUBJECT_COLOR_OPTIONS.length).toBe(SUBJECT_COLORS.length);
    expect(new Set(SUBJECT_COLORS.map((c) => c.toLowerCase())).size).toBe(SUBJECT_COLORS.length);

    for (const option of SUBJECT_COLOR_OPTIONS) {
      expect(isValidHexColor(option.hex)).toBe(true);
      expect(option.label.trim().length).toBeGreaterThan(0);
    }

    expect(SUBJECT_COLORS.slice(0, 10)).toEqual([
      '#4f46e5',
      '#0d9488',
      '#d97706',
      '#e11d48',
      '#059669',
      '#7c3aed',
      '#0284c7',
      '#ea580c',
      '#c026d3',
      '#0891b2',
    ]);

    expect(normalizeHexColor('#4F46E5', '#000000')).toBe('#4f46e5');
    expect(normalizeHexColor('invalid', '#0d9488')).toBe('#0d9488');
    expect(getColorLabel('#4F46E5')).toBe('Índigo');
    expect(getColorLabel('#2563eb')).toBe('Azul royal');
    expect(getColorLabel('#123456')).toBe('#123456');
  });
});

describe('cycleConfig defaults, sanitization, and validation', () => {
  it('exposes default multipliers and weight values with fresh copies', () => {
    expect(DEFAULT_DIFFICULTY_MULTIPLIERS).toEqual({ easy: 1, medium: 2, hard: 3 });
    expect(DEFAULT_WEIGHT_VALUES).toEqual([1, 2, 3, 4, 5]);
    expect(MAX_MULTIPLIER).toBe(100);

    const copy = getDefaultCycleConfig();
    expect(copy).toEqual(DEFAULT_CYCLE_CONFIG);
    expect(isDefaultCycleConfig(copy)).toBe(true);

    copy.difficultyMultipliers.hard = 5;
    expect(DEFAULT_CYCLE_CONFIG.difficultyMultipliers.hard).toBe(3);
    expect(isDefaultCycleConfig(copy)).toBe(false);
  });

  it('sanitizes multipliers and partial/malformed cycleConfig objects per field', () => {
    expect(sanitizeMultiplier(2.345, 1)).toBe(2.35);
    expect(sanitizeMultiplier(0, 2)).toBe(2);
    expect(sanitizeMultiplier(-3, 2)).toBe(2);
    expect(sanitizeMultiplier(150, 3)).toBe(3);
    expect(sanitizeMultiplier(0.001, 1)).toBe(1);
    expect(sanitizeMultiplier('abc', 4)).toBe(4);

    expect(sanitizeCycleConfig(null)).toEqual(getDefaultCycleConfig());
    expect(
      sanitizeCycleConfig({
        difficultyMultipliers: { easy: 1.5, medium: -1, hard: 200 },
        weightValues: [1, 0, 'bad', 6.25, 10],
      }),
    ).toEqual({
      difficultyMultipliers: { easy: 1.5, medium: 2, hard: 3 },
      weightValues: [1, 2, 3, 6.25, 10],
    });
  });

  it('parses and validates positive multiplier inputs with dot or comma decimals', () => {
    expect(parsePositiveMultiplier('2,5')).toEqual({ valid: true, value: 2.5 });
    expect(parsePositiveMultiplier(' 0.75 ')).toEqual({ valid: true, value: 0.75 });
    expect(parsePositiveMultiplier('100')).toEqual({ valid: true, value: 100 });

    expect(parsePositiveMultiplier('')).toEqual({
      valid: false,
      message: 'Informe apenas números positivos maiores que zero.',
    });
    expect(parsePositiveMultiplier('0')).toEqual({
      valid: false,
      message: 'Informe apenas números positivos maiores que zero.',
    });
    expect(parsePositiveMultiplier('-2')).toEqual({
      valid: false,
      message: 'Informe apenas números positivos maiores que zero.',
    });
    expect(parsePositiveMultiplier('abc')).toEqual({
      valid: false,
      message: 'Informe apenas números positivos maiores que zero.',
    });
    expect(parsePositiveMultiplier('0,001')).toEqual({
      valid: false,
      message: 'Informe apenas números positivos maiores que zero.',
    });
    expect(parsePositiveMultiplier('101')).toEqual({
      valid: false,
      message: 'Use valores de até 100 para multiplicadores e pesos.',
    });
  });

  it('validates all cycle config fields and identifies the first invalid field', () => {
    expect(
      validateCycleConfigInput({
        easy: '1',
        medium: '2,5',
        hard: '5',
        weights: ['1', '2', '4', '6', '8'],
      }),
    ).toEqual({
      valid: true,
      config: {
        difficultyMultipliers: { easy: 1, medium: 2.5, hard: 5 },
        weightValues: [1, 2, 4, 6, 8],
      },
    });

    expect(
      validateCycleConfigInput({
        easy: '0',
        medium: '2',
        hard: '3',
        weights: ['1', '2', '3', '4', '5'],
      }),
    ).toEqual({
      valid: false,
      message: 'Informe apenas números positivos maiores que zero.',
      invalidField: 'easy',
    });

    expect(
      validateCycleConfigInput({
        easy: '1',
        medium: '2',
        hard: '3',
        weights: ['1', '2', 'abc', '4', '5'],
      }),
    ).toEqual({
      valid: false,
      message: 'Informe apenas números positivos maiores que zero.',
      invalidField: 'weight-3',
    });

    expect(
      validateCycleConfigInput({
        easy: '1',
        medium: '2',
        hard: '3',
        weights: ['1', '2', '3', '4', '150'],
      }),
    ).toEqual({
      valid: false,
      message: 'Use valores de até 100 para multiplicadores e pesos.',
      invalidField: 'weight-5',
    });
  });

  it('resolves difficulty and weight factors from custom cycleConfig', () => {
    const custom: CycleConfig = {
      difficultyMultipliers: { easy: 1.5, medium: 3, hard: 4.5 },
      weightValues: [1, 2.5, 4, 7, 10],
    };
    expect(getDifficulty('easy', custom).factor).toBe(1.5);
    expect(getDifficulty('hard', custom).factor).toBe(4.5);
    expect(getWeightFactor(2, custom)).toBe(2.5);
    expect(getWeightFactor(5, custom)).toBe(10);
  });
});

describe('calculateCycle', () => {
  it('returns empty items when total hours <= 0 or subjects list is empty', () => {
    expect(calculateCycle(0, [makeSubject({ id: '1', name: 'Math' })], 25)).toEqual({
      totalMinutes: 0,
      totalScore: 0,
      completedSubjectsCount: 0,
      items: [],
    });
    expect(calculateCycle(10, [], 25)).toEqual({
      totalMinutes: 600,
      totalScore: 0,
      completedSubjectsCount: 0,
      items: [],
    });
  });

  it('allocates exact total minutes with zero drift using Hamilton largest-remainder method', () => {
    const subjects = [
      makeSubject({ id: 'a', name: 'A', difficulty: 'easy', weight: 1 }),
      makeSubject({ id: 'b', name: 'B', difficulty: 'easy', weight: 1 }),
      makeSubject({ id: 'c', name: 'C', difficulty: 'easy', weight: 1 }),
    ];
    // 1.05 hours = 63 minutes split 3 ways = 21 each; try 100 minutes (1.6667h -> 100m)
    const result = calculateCycle(10 / 6, subjects, 25);
    expect(result.totalMinutes).toBe(100);
    const sum = result.items.reduce((acc, item) => acc + item.allocatedMinutes, 0);
    expect(sum).toBe(100);
    expect(result.items.map((i) => i.allocatedMinutes)).toEqual([34, 33, 33]);
  });

  it('breaks remainder ties by score, weight, difficulty factor, then original index', () => {
    // All equal remainder = 0.5 with totalMinutes = 3 and 2 equal-score subjects:
    // Subject 1: easy(1) * weight(3) = score 3
    // Subject 2: hard(3) * weight(1) = score 3
    // Same remainder (0.5), same score (3) -> higher weight wins
    const byWeight = calculateCycle(3 / 60, [
      makeSubject({ id: 'hard-w1', name: 'Hard W1', difficulty: 'hard', weight: 1 }),
      makeSubject({ id: 'easy-w3', name: 'Easy W3', difficulty: 'easy', weight: 3 }),
    ]);
    const easyItem = byWeight.items.find((i) => i.id === 'easy-w3');
    const hardItem = byWeight.items.find((i) => i.id === 'hard-w1');
    expect(easyItem?.allocatedMinutes).toBe(2);
    expect(hardItem?.allocatedMinutes).toBe(1);

    // Higher score wins when remainders tie
    // 10 minutes across score 1 and score 3 -> exact 2.5 and 7.5 (tie at 0.5)
    const byScore = calculateCycle(10 / 60, [
      makeSubject({ id: 'low', name: 'Low', difficulty: 'easy', weight: 1 }),
      makeSubject({ id: 'high', name: 'High', difficulty: 'hard', weight: 1 }),
    ]);
    expect(byScore.items.find((i) => i.id === 'high')?.allocatedMinutes).toBe(8);
    expect(byScore.items.find((i) => i.id === 'low')?.allocatedMinutes).toBe(2);
  });

  it('computes progressPercent capped at 100%, remainingSeconds >= 0, and estimatedPomodoros', () => {
    const result = calculateCycle(
      1,
      [
        makeSubject({
          id: 'done',
          name: 'Done',
          difficulty: 'easy',
          weight: 1,
          studiedSeconds: 5000,
          completedPomodoros: 3,
        }),
      ],
      25,
    );
    const item = result.items[0];
    expect(item).toBeDefined();
    expect(item?.allocatedMinutes).toBe(60);
    expect(item?.allocatedSeconds).toBe(3600);
    expect(item?.progressPercent).toBe(100);
    expect(item?.remainingSeconds).toBe(0);
    expect(item?.extraSeconds).toBe(1400);
    expect(item?.isCompleted).toBe(true);
    expect(item?.estimatedPomodoros).toBe(2);
    expect(item?.percentage).toBe(100);
    expect(result.completedSubjectsCount).toBe(1);
  });

  it('evaluates isSubjectGoalCompleted and aggregates completedSubjectsCount', () => {
    expect(isSubjectGoalCompleted(0, 0)).toBe(false);
    expect(isSubjectGoalCompleted(3600, 1)).toBe(false);
    expect(isSubjectGoalCompleted(3600, 0)).toBe(true);

    const partial = calculateCycle(2, [
      makeSubject({ id: 'a', name: 'A', difficulty: 'easy', weight: 1, studiedSeconds: 3600 }),
      makeSubject({ id: 'b', name: 'B', difficulty: 'easy', weight: 1, studiedSeconds: 1800 }),
    ]);
    expect(partial.completedSubjectsCount).toBe(1);
    expect(partial.items.find((item) => item.id === 'a')?.isCompleted).toBe(true);
    expect(partial.items.find((item) => item.id === 'a')?.extraSeconds).toBe(0);
    expect(partial.items.find((item) => item.id === 'b')?.isCompleted).toBe(false);
    expect(partial.items.find((item) => item.id === 'b')?.extraSeconds).toBe(0);

    const allDone = calculateCycle(2, [
      makeSubject({ id: 'a', name: 'A', difficulty: 'easy', weight: 1, studiedSeconds: 3600 }),
      makeSubject({ id: 'b', name: 'B', difficulty: 'easy', weight: 1, studiedSeconds: 4000 }),
    ]);
    expect(allDone.completedSubjectsCount).toBe(2);
    expect(allDone.items.every((item) => item.isCompleted)).toBe(true);
    expect(allDone.items.find((item) => item.id === 'a')?.extraSeconds).toBe(0);
    expect(allDone.items.find((item) => item.id === 'b')?.extraSeconds).toBe(400);
  });

  it('propagates subject checklist and computes checklistSummary', () => {
    const checklist = [
      { id: 'c1', text: 'Aula 1', done: true },
      { id: 'c2', text: 'Exercícios', done: false },
      { id: 'c3', text: 'Revisão', done: true },
    ];
    const result = calculateCycle(2, [
      makeSubject({ id: 'a', name: 'A', difficulty: 'medium', weight: 1, checklist }),
    ]);
    const item = result.items[0];
    expect(item?.checklist).toEqual(checklist);
    expect(item?.checklistSummary).toEqual({ total: 3, completed: 2 });
  });

  it('calculates proportional allocation using custom difficulty multipliers and decimal weights with zero drift', () => {
    const customConfig: CycleConfig = {
      difficultyMultipliers: { easy: 1, medium: 2.5, hard: 5 },
      weightValues: [1, 2, 4, 6, 8],
    };
    const subjects = [
      makeSubject({ id: 'a', name: 'A', difficulty: 'easy', weight: 1 }), // 1 * 1 = 1
      makeSubject({ id: 'b', name: 'B', difficulty: 'medium', weight: 2 }), // 2.5 * 2 = 5
      makeSubject({ id: 'c', name: 'C', difficulty: 'hard', weight: 3 }), // 5 * 4 = 20
    ];
    // Total score = 26, weeklyHours = 10 -> 600min
    const result = calculateCycle(10, subjects, 25, customConfig);
    expect(result.totalScore).toBe(26);
    const sum = result.items.reduce((acc, item) => acc + item.allocatedMinutes, 0);
    expect(sum).toBe(600);

    const itemA = result.items.find((i) => i.id === 'a');
    const itemB = result.items.find((i) => i.id === 'b');
    const itemC = result.items.find((i) => i.id === 'c');
    expect(itemA?.difficultyFactor).toBe(1);
    expect(itemA?.weightFactor).toBe(1);
    expect(itemA?.score).toBe(1);
    expect(itemB?.difficultyFactor).toBe(2.5);
    expect(itemB?.weightFactor).toBe(2);
    expect(itemB?.score).toBe(5);
    expect(itemC?.difficultyFactor).toBe(5);
    expect(itemC?.weightFactor).toBe(4);
    expect(itemC?.score).toBe(20);
    // Exact: A = 23.0769, B = 115.3846, C = 461.5385 -> Hamilton gives 23, 115, 462
    expect(itemA?.allocatedMinutes).toBe(23);
    expect(itemB?.allocatedMinutes).toBe(115);
    expect(itemC?.allocatedMinutes).toBe(462);
  });
});

describe('parseWeeklyHoursInput', () => {
  it('accepts dot and comma decimals within 0.5..168', () => {
    expect(parseWeeklyHoursInput('20')).toEqual({ valid: true, value: 20 });
    expect(parseWeeklyHoursInput('12,5')).toEqual({ valid: true, value: 12.5 });
    expect(parseWeeklyHoursInput('0.5')).toEqual({ valid: true, value: 0.5 });
    expect(parseWeeklyHoursInput('168')).toEqual({ valid: true, value: 168 });
    expect(parseWeeklyHoursInput('12,345')).toEqual({ valid: true, value: 12.35 });
  });

  it('rejects values below 0.5 or non-numeric with pt-BR message', () => {
    expect(parseWeeklyHoursInput('')).toEqual({
      valid: false,
      message: 'Informe um valor entre 0,5 e 168 horas semanais.',
    });
    expect(parseWeeklyHoursInput('0.2')).toEqual({
      valid: false,
      message: 'Informe um valor entre 0,5 e 168 horas semanais.',
    });
    expect(parseWeeklyHoursInput('abc')).toEqual({
      valid: false,
      message: 'Informe um valor entre 0,5 e 168 horas semanais.',
    });
  });

  it('rejects values above 168 with pt-BR message', () => {
    expect(parseWeeklyHoursInput('169')).toEqual({
      valid: false,
      message: 'Uma semana tem no máximo 168 horas.',
    });
  });
});
