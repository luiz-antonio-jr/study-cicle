import { getChecklistSummary } from './checklist';
import type {
  CalculatedSubject,
  CycleCalculation,
  DifficultyInfo,
  DifficultyKey,
  HoursValidationResult,
  Subject,
} from './types';

export const DIFFICULTIES: Record<DifficultyKey, DifficultyInfo> = {
  easy: { key: 'easy', label: 'Fácil', factor: 1 },
  medium: { key: 'medium', label: 'Média', factor: 2 },
  hard: { key: 'hard', label: 'Difícil', factor: 3 },
};

export const DIFFICULTY_ORDER: readonly DifficultyKey[] = ['easy', 'medium', 'hard'];

export const WEIGHT_OPTIONS: readonly number[] = [1, 2, 3, 4, 5];

export const DEFAULT_WEIGHT = 1;

export const SUBJECT_COLORS: readonly string[] = [
  '#4f46e5', // indigo
  '#0d9488', // teal
  '#d97706', // amber
  '#e11d48', // rose
  '#059669', // emerald
  '#7c3aed', // violet
  '#0284c7', // sky
  '#ea580c', // orange
  '#c026d3', // fuchsia
  '#0891b2', // cyan
];

const FALLBACK_COLOR = '#4f46e5';

export function isDifficultyKey(value: unknown): value is DifficultyKey {
  return value === 'easy' || value === 'medium' || value === 'hard';
}

export function getDifficulty(key: unknown): DifficultyInfo {
  if (isDifficultyKey(key)) {
    return DIFFICULTIES[key];
  }
  return DIFFICULTIES.medium;
}

export function sanitizeWeight(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return DEFAULT_WEIGHT;
  }
  const rounded = Math.round(num);
  return Math.min(5, Math.max(1, rounded));
}

export function getNextColor(index: number): string {
  const numeric = Number(index);
  const safeIndex = Math.max(0, Math.floor(Number.isFinite(numeric) ? numeric : 0));
  return SUBJECT_COLORS[safeIndex % SUBJECT_COLORS.length] ?? FALLBACK_COLOR;
}

export function pickNextColor(subjects: readonly Subject[]): string {
  const used = new Set(subjects.map((subject) => subject.color));
  for (const candidate of SUBJECT_COLORS) {
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return getNextColor(subjects.length);
}

interface EnrichedSubject {
  subject: Subject;
  diff: DifficultyInfo;
  weight: number;
  score: number;
  index: number;
}

interface AllocationEntry {
  index: number;
  score: number;
  weight: number;
  difficultyFactor: number;
  base: number;
  remainder: number;
}

export function isSubjectGoalCompleted(
  allocatedSeconds: number,
  remainingSeconds: number,
): boolean {
  return allocatedSeconds > 0 && remainingSeconds === 0;
}

/**
 * Distributes weeklyHours across subjects proportionally by (difficultyFactor * weight)
 * using the Largest Remainder Method (Hamilton's method) on integer minutes,
 * guaranteeing sum(allocatedMinutes) === totalMinutes with zero drift.
 */
export function calculateCycle(
  weeklyHours: number,
  subjects: readonly Subject[],
  focusMinutes = 25,
): CycleCalculation {
  const hours = Number(weeklyHours);
  const totalMinutes = Number.isFinite(hours) && hours > 0 ? Math.round(hours * 60) : 0;
  const parsedFocus = Number(focusMinutes);
  const focusMin = Number.isFinite(parsedFocus) && parsedFocus > 0 ? parsedFocus : 25;

  if (totalMinutes <= 0 || subjects.length === 0) {
    return {
      totalMinutes,
      totalScore: 0,
      completedSubjectsCount: 0,
      items: [],
    };
  }

  let totalScore = 0;
  const enriched: EnrichedSubject[] = subjects.map((subject, index) => {
    const diff = getDifficulty(subject.difficulty);
    const weight = sanitizeWeight(subject.weight);
    const score = diff.factor * weight;
    totalScore += score;
    return {
      subject,
      diff,
      weight,
      score,
      index,
    };
  });

  const allocations: AllocationEntry[] = enriched.map((entry) => {
    const exact = (totalMinutes * entry.score) / totalScore;
    const base = Math.floor(exact);
    return {
      index: entry.index,
      score: entry.score,
      weight: entry.weight,
      difficultyFactor: entry.diff.factor,
      base,
      remainder: exact - base,
    };
  });

  const baseSum = allocations.reduce((acc, item) => acc + item.base, 0);
  const leftToDistribute = totalMinutes - baseSum;

  const sortedForRemainder = [...allocations].sort((a, b) => {
    if (Math.abs(b.remainder - a.remainder) > 1e-9) {
      return b.remainder - a.remainder;
    }
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    if (b.weight !== a.weight) {
      return b.weight - a.weight;
    }
    if (b.difficultyFactor !== a.difficultyFactor) {
      return b.difficultyFactor - a.difficultyFactor;
    }
    return a.index - b.index;
  });

  for (let i = 0; i < leftToDistribute && i < sortedForRemainder.length; i += 1) {
    const target = sortedForRemainder[i];
    if (target) {
      target.base += 1;
    }
  }

  const minutesByIndex = new Map<number, number>();
  for (const item of allocations) {
    minutesByIndex.set(item.index, item.base);
  }

  const items: CalculatedSubject[] = enriched.map((entry) => {
    const subject = entry.subject;
    const allocatedMinutes = minutesByIndex.get(entry.index) ?? 0;
    const allocatedSeconds = allocatedMinutes * 60;
    const rawStudied = Number(subject.studiedSeconds);
    const studiedSeconds = Math.max(0, Math.floor(Number.isFinite(rawStudied) ? rawStudied : 0));
    const rawPomos = Number(subject.completedPomodoros);
    const completedPomodoros = Math.max(0, Math.floor(Number.isFinite(rawPomos) ? rawPomos : 0));
    const percentage = totalMinutes > 0 ? (allocatedMinutes / totalMinutes) * 100 : 0;
    const progressPercent =
      allocatedSeconds > 0 ? Math.min(100, (studiedSeconds / allocatedSeconds) * 100) : 0;
    const remainingSeconds = Math.max(0, allocatedSeconds - studiedSeconds);
    const extraSeconds = allocatedSeconds > 0 ? Math.max(0, studiedSeconds - allocatedSeconds) : 0;
    const isCompleted = isSubjectGoalCompleted(allocatedSeconds, remainingSeconds);
    const estimatedPomodoros =
      allocatedMinutes > 0 ? Math.max(1, Math.round(allocatedMinutes / focusMin)) : 0;
    const checklist = Array.isArray(subject.checklist) ? subject.checklist : [];
    const checklistSummary = getChecklistSummary(checklist);

    return {
      id: subject.id,
      name: subject.name,
      difficulty: entry.diff.key,
      difficultyLabel: entry.diff.label,
      difficultyFactor: entry.diff.factor,
      weight: entry.weight,
      score: entry.score,
      color: subject.color || getNextColor(entry.index),
      studiedSeconds,
      completedPomodoros,
      allocatedMinutes,
      allocatedSeconds,
      percentage,
      progressPercent,
      remainingSeconds,
      extraSeconds,
      isCompleted,
      estimatedPomodoros,
      checklist,
      checklistSummary,
    };
  });

  const completedSubjectsCount = items.filter((item) => item.isCompleted).length;

  return {
    totalMinutes,
    totalScore,
    completedSubjectsCount,
    items,
  };
}

export function parseWeeklyHoursInput(rawValue: string): HoursValidationResult {
  const normalized = rawValue.trim().replace(',', '.');
  if (!normalized) {
    return { valid: false, message: 'Informe um valor entre 0,5 e 168 horas semanais.' };
  }
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0.5) {
    return { valid: false, message: 'Informe um valor entre 0,5 e 168 horas semanais.' };
  }
  if (value > 168) {
    return { valid: false, message: 'Uma semana tem no máximo 168 horas.' };
  }
  const roundedHalf = Math.round(value * 2) / 2;
  return {
    valid: true,
    value: roundedHalf === value ? value : Math.round(value * 100) / 100,
  };
}
