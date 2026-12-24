import { getChecklistSummary } from './checklist';
import type {
  CalculatedSubject,
  CycleCalculation,
  CycleConfig,
  CycleConfigFieldKey,
  CycleConfigRawInput,
  CycleConfigValidationResult,
  DifficultyInfo,
  DifficultyKey,
  DifficultyMultipliers,
  HoursValidationResult,
  MoveSubjectResult,
  NextSubjectSuggestion,
  NextSubjectSuggestionReason,
  ReorderDirection,
  Subject,
  SubjectColorOption,
  WeightValues,
} from './types';

export const MIN_MULTIPLIER = 0.01;
export const MAX_MULTIPLIER = 100;

export const DEFAULT_DIFFICULTY_MULTIPLIERS: Readonly<DifficultyMultipliers> = {
  easy: 1,
  medium: 2,
  hard: 3,
};

export const DEFAULT_WEIGHT_VALUES: readonly [number, number, number, number, number] = [
  1, 2, 3, 4, 5,
];

export function getDefaultCycleConfig(): CycleConfig {
  return {
    difficultyMultipliers: {
      easy: DEFAULT_DIFFICULTY_MULTIPLIERS.easy,
      medium: DEFAULT_DIFFICULTY_MULTIPLIERS.medium,
      hard: DEFAULT_DIFFICULTY_MULTIPLIERS.hard,
    },
    weightValues: [
      DEFAULT_WEIGHT_VALUES[0],
      DEFAULT_WEIGHT_VALUES[1],
      DEFAULT_WEIGHT_VALUES[2],
      DEFAULT_WEIGHT_VALUES[3],
      DEFAULT_WEIGHT_VALUES[4],
    ],
  };
}

export const DEFAULT_CYCLE_CONFIG: CycleConfig = getDefaultCycleConfig();

export const DIFFICULTIES: Record<DifficultyKey, DifficultyInfo> = {
  easy: { key: 'easy', label: 'Fácil', factor: DEFAULT_DIFFICULTY_MULTIPLIERS.easy },
  medium: { key: 'medium', label: 'Média', factor: DEFAULT_DIFFICULTY_MULTIPLIERS.medium },
  hard: { key: 'hard', label: 'Difícil', factor: DEFAULT_DIFFICULTY_MULTIPLIERS.hard },
};

export const DIFFICULTY_ORDER: readonly DifficultyKey[] = ['easy', 'medium', 'hard'];

export const WEIGHT_OPTIONS: readonly number[] = [1, 2, 3, 4, 5];

export const DEFAULT_WEIGHT = 1;

export const SUBJECT_COLOR_OPTIONS: readonly SubjectColorOption[] = [
  { hex: '#4f46e5', label: 'Índigo' },
  { hex: '#0d9488', label: 'Turquesa' },
  { hex: '#d97706', label: 'Âmbar' },
  { hex: '#e11d48', label: 'Carmim' },
  { hex: '#059669', label: 'Esmeralda' },
  { hex: '#7c3aed', label: 'Violeta' },
  { hex: '#0284c7', label: 'Azul-celeste' },
  { hex: '#ea580c', label: 'Laranja' },
  { hex: '#c026d3', label: 'Fúcsia' },
  { hex: '#0891b2', label: 'Ciano' },
  { hex: '#2563eb', label: 'Azul royal' },
  { hex: '#dc2626', label: 'Vermelho' },
  { hex: '#65a30d', label: 'Verde-lima' },
  { hex: '#db2777', label: 'Rosa' },
  { hex: '#ca8a04', label: 'Dourado' },
  { hex: '#64748b', label: 'Ardósia' },
];

export const SUBJECT_COLORS: readonly string[] = SUBJECT_COLOR_OPTIONS.map((option) => option.hex);

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const FALLBACK_COLOR = '#4f46e5';

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value);
}

export function normalizeHexColor(value: unknown, fallback: string): string {
  if (isValidHexColor(value)) {
    return value.toLowerCase();
  }
  return fallback;
}

export function getColorLabel(hex: string): string {
  const normalized = hex.toLowerCase();
  const match = SUBJECT_COLOR_OPTIONS.find((option) => option.hex.toLowerCase() === normalized);
  return match ? match.label : hex;
}

export function isDifficultyKey(value: unknown): value is DifficultyKey {
  return value === 'easy' || value === 'medium' || value === 'hard';
}

export function sanitizeMultiplier(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0 || num > MAX_MULTIPLIER) {
    return fallback;
  }
  const rounded = Math.round(num * 100) / 100;
  return rounded >= MIN_MULTIPLIER ? rounded : fallback;
}

export function sanitizeCycleConfig(raw: unknown): CycleConfig {
  const defaults = getDefaultCycleConfig();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }
  const record = raw as Record<string, unknown>;
  const rawDiff =
    record.difficultyMultipliers && typeof record.difficultyMultipliers === 'object'
      ? (record.difficultyMultipliers as Record<string, unknown>)
      : {};

  const difficultyMultipliers: DifficultyMultipliers = {
    easy: sanitizeMultiplier(rawDiff.easy, defaults.difficultyMultipliers.easy),
    medium: sanitizeMultiplier(rawDiff.medium, defaults.difficultyMultipliers.medium),
    hard: sanitizeMultiplier(rawDiff.hard, defaults.difficultyMultipliers.hard),
  };

  const rawWeights = Array.isArray(record.weightValues) ? record.weightValues : [];
  const weightValues: WeightValues = [
    sanitizeMultiplier(rawWeights[0], defaults.weightValues[0]),
    sanitizeMultiplier(rawWeights[1], defaults.weightValues[1]),
    sanitizeMultiplier(rawWeights[2], defaults.weightValues[2]),
    sanitizeMultiplier(rawWeights[3], defaults.weightValues[3]),
    sanitizeMultiplier(rawWeights[4], defaults.weightValues[4]),
  ];

  return { difficultyMultipliers, weightValues };
}

export function isDefaultCycleConfig(config: CycleConfig): boolean {
  const diff = config.difficultyMultipliers;
  const weights = config.weightValues;
  return (
    diff.easy === DEFAULT_DIFFICULTY_MULTIPLIERS.easy &&
    diff.medium === DEFAULT_DIFFICULTY_MULTIPLIERS.medium &&
    diff.hard === DEFAULT_DIFFICULTY_MULTIPLIERS.hard &&
    weights[0] === DEFAULT_WEIGHT_VALUES[0] &&
    weights[1] === DEFAULT_WEIGHT_VALUES[1] &&
    weights[2] === DEFAULT_WEIGHT_VALUES[2] &&
    weights[3] === DEFAULT_WEIGHT_VALUES[3] &&
    weights[4] === DEFAULT_WEIGHT_VALUES[4]
  );
}

export function parsePositiveMultiplier(rawValue: string): HoursValidationResult {
  const normalized = rawValue.trim().replace(',', '.');
  if (!normalized) {
    return { valid: false, message: 'Informe apenas números positivos maiores que zero.' };
  }
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0) {
    return { valid: false, message: 'Informe apenas números positivos maiores que zero.' };
  }
  if (value > MAX_MULTIPLIER) {
    return { valid: false, message: 'Use valores de até 100 para multiplicadores e pesos.' };
  }
  const rounded = Math.round(value * 100) / 100;
  if (rounded < MIN_MULTIPLIER) {
    return { valid: false, message: 'Informe apenas números positivos maiores que zero.' };
  }
  return { valid: true, value: rounded };
}

export function validateCycleConfigInput(raw: CycleConfigRawInput): CycleConfigValidationResult {
  const diffChecks: Array<{ key: DifficultyKey; value: string }> = [
    { key: 'easy', value: raw.easy },
    { key: 'medium', value: raw.medium },
    { key: 'hard', value: raw.hard },
  ];

  const parsedDiff: DifficultyMultipliers = {
    easy: DEFAULT_DIFFICULTY_MULTIPLIERS.easy,
    medium: DEFAULT_DIFFICULTY_MULTIPLIERS.medium,
    hard: DEFAULT_DIFFICULTY_MULTIPLIERS.hard,
  };

  for (const check of diffChecks) {
    const result = parsePositiveMultiplier(check.value);
    if (!result.valid) {
      return { valid: false, message: result.message, invalidField: check.key };
    }
    parsedDiff[check.key] = result.value;
  }

  const parsedWeights: WeightValues = [
    DEFAULT_WEIGHT_VALUES[0],
    DEFAULT_WEIGHT_VALUES[1],
    DEFAULT_WEIGHT_VALUES[2],
    DEFAULT_WEIGHT_VALUES[3],
    DEFAULT_WEIGHT_VALUES[4],
  ];

  for (let i = 0; i < 5; i += 1) {
    const fieldKey = `weight-${i + 1}` as CycleConfigFieldKey;
    const result = parsePositiveMultiplier(raw.weights[i] ?? '');
    if (!result.valid) {
      return { valid: false, message: result.message, invalidField: fieldKey };
    }
    parsedWeights[i] = result.value;
  }

  return {
    valid: true,
    config: {
      difficultyMultipliers: parsedDiff,
      weightValues: parsedWeights,
    },
  };
}

export function getDifficulty(key: unknown, cycleConfig?: CycleConfig): DifficultyInfo {
  const resolvedKey: DifficultyKey = isDifficultyKey(key) ? key : 'medium';
  const base = DIFFICULTIES[resolvedKey];
  if (!cycleConfig) {
    return base;
  }
  const factor = sanitizeMultiplier(cycleConfig.difficultyMultipliers[resolvedKey], base.factor);
  return { key: base.key, label: base.label, factor };
}

export function getWeightFactor(weightSlot: number, cycleConfig?: CycleConfig): number {
  const slot = sanitizeWeight(weightSlot);
  const index = slot - 1;
  const fallback = DEFAULT_WEIGHT_VALUES[index] ?? DEFAULT_WEIGHT;
  if (!cycleConfig) {
    return fallback;
  }
  return sanitizeMultiplier(cycleConfig.weightValues[index], fallback);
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
  const used = new Set(subjects.map((subject) => subject.color.toLowerCase()));
  for (const candidate of SUBJECT_COLORS) {
    if (!used.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return getNextColor(subjects.length);
}

interface EnrichedSubject {
  subject: Subject;
  diff: DifficultyInfo;
  weight: number;
  weightFactor: number;
  score: number;
  index: number;
}

interface AllocationEntry {
  index: number;
  score: number;
  weightFactor: number;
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
 * Distributes weeklyHours across subjects proportionally by (difficultyFactor * weightFactor)
 * using the Largest Remainder Method (Hamilton's method) on integer minutes,
 * guaranteeing sum(allocatedMinutes) === totalMinutes with zero drift.
 */
export function calculateCycle(
  weeklyHours: number,
  subjects: readonly Subject[],
  focusMinutes = 25,
  cycleConfig: CycleConfig = DEFAULT_CYCLE_CONFIG,
): CycleCalculation {
  const hours = Number(weeklyHours);
  const totalMinutes = Number.isFinite(hours) && hours > 0 ? Math.round(hours * 60) : 0;
  const parsedFocus = Number(focusMinutes);
  const focusMin = Number.isFinite(parsedFocus) && parsedFocus > 0 ? parsedFocus : 25;
  const safeConfig = sanitizeCycleConfig(cycleConfig);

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
    const diff = getDifficulty(subject.difficulty, safeConfig);
    const weight = sanitizeWeight(subject.weight);
    const weightFactor = getWeightFactor(weight, safeConfig);
    const score = diff.factor * weightFactor;
    totalScore += score;
    return {
      subject,
      diff,
      weight,
      weightFactor,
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
      weightFactor: entry.weightFactor,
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
    if (Math.abs(b.score - a.score) > 1e-9) {
      return b.score - a.score;
    }
    if (Math.abs(b.weightFactor - a.weightFactor) > 1e-9) {
      return b.weightFactor - a.weightFactor;
    }
    if (Math.abs(b.difficultyFactor - a.difficultyFactor) > 1e-9) {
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
      weightFactor: entry.weightFactor,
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

export function reorderSubjects<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }

  const copy = [...items];
  const [moved] = copy.splice(fromIndex, 1);
  if (moved === undefined) {
    return [...items];
  }
  copy.splice(toIndex, 0, moved);
  return copy;
}

export function moveSubjectByDirection<T extends { id: string }>(
  subjects: readonly T[],
  subjectId: string,
  direction: ReorderDirection,
): MoveSubjectResult<T> {
  const fromIndex = subjects.findIndex((subject) => subject.id === subjectId);
  if (fromIndex === -1) {
    return {
      items: [...subjects],
      moved: false,
      fromIndex: -1,
      toIndex: -1,
    };
  }

  const toIndex = direction === 'up' ? fromIndex - 1 : fromIndex + 1;
  if (toIndex < 0 || toIndex >= subjects.length) {
    return {
      items: [...subjects],
      moved: false,
      fromIndex,
      toIndex: fromIndex,
    };
  }

  return {
    items: reorderSubjects(subjects, fromIndex, toIndex),
    moved: true,
    fromIndex,
    toIndex,
  };
}

const PROGRESS_EPSILON = 1e-6;

export function getNextSuggestedSubject(
  items: readonly CalculatedSubject[],
): NextSubjectSuggestion | null {
  const eligible = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !item.isCompleted && item.remainingSeconds > 0);

  if (eligible.length === 0) {
    return null;
  }

  const firstEligible = eligible[0];
  if (eligible.length === 1 && firstEligible) {
    return {
      subject: firstEligible.item,
      reason: 'only-pending',
    };
  }

  const sorted = [...eligible].sort((a, b) => {
    if (Math.abs(a.item.progressPercent - b.item.progressPercent) > PROGRESS_EPSILON) {
      return a.item.progressPercent - b.item.progressPercent;
    }
    if (b.item.remainingSeconds !== a.item.remainingSeconds) {
      return b.item.remainingSeconds - a.item.remainingSeconds;
    }
    return a.index - b.index;
  });

  const winner = sorted[0];
  const runnerUp = sorted[1];
  if (!winner) {
    return null;
  }
  if (!runnerUp) {
    return {
      subject: winner.item,
      reason: 'only-pending',
    };
  }

  let reason: NextSubjectSuggestionReason = 'cycle-order';
  if (runnerUp.item.progressPercent - winner.item.progressPercent > PROGRESS_EPSILON) {
    reason = 'lowest-progress';
  } else if (winner.item.remainingSeconds > runnerUp.item.remainingSeconds) {
    reason = 'highest-remaining';
  }

  return {
    subject: winner.item,
    reason,
  };
}

export function getNextSuggestionReasonLabel(reason: NextSubjectSuggestionReason): string {
  switch (reason) {
    case 'lowest-progress':
      return 'Menor progresso no ciclo';
    case 'highest-remaining':
      return 'Maior saldo pendente';
    case 'cycle-order':
      return 'Próxima na ordem do ciclo';
    case 'only-pending':
      return 'Única matéria pendente';
  }
}
