export type StepName = 'hours' | 'subjects' | 'dashboard';

export type DifficultyKey = 'easy' | 'medium' | 'hard';

export interface DifficultyInfo {
  readonly key: DifficultyKey;
  readonly label: string;
  readonly factor: number;
}

export type ThemeMode = 'light' | 'dark';

export type ThemePreference = ThemeMode | null;

export type PomodoroMode = 'focus' | 'shortBreak' | 'longBreak';

export interface PomodoroConfig {
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  soundEnabled: boolean;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface ChecklistSummary {
  total: number;
  completed: number;
}

export interface Subject {
  id: string;
  name: string;
  difficulty: DifficultyKey;
  weight: number;
  studiedSeconds: number;
  completedPomodoros: number;
  color: string;
  checklist: ChecklistItem[];
}

export interface AppState {
  step: StepName;
  weeklyHours: number;
  subjects: Subject[];
  theme: ThemePreference;
  pomodoroConfig: PomodoroConfig;
}

export interface CalculatedSubject {
  id: string;
  name: string;
  difficulty: DifficultyKey;
  difficultyLabel: string;
  difficultyFactor: number;
  weight: number;
  score: number;
  color: string;
  studiedSeconds: number;
  completedPomodoros: number;
  allocatedMinutes: number;
  allocatedSeconds: number;
  percentage: number;
  progressPercent: number;
  remainingSeconds: number;
  extraSeconds: number;
  isCompleted: boolean;
  estimatedPomodoros: number;
  checklist: ChecklistItem[];
  checklistSummary: ChecklistSummary;
}

export interface CycleCalculation {
  totalMinutes: number;
  totalScore: number;
  completedSubjectsCount: number;
  items: CalculatedSubject[];
}

export interface PomodoroSnapshot {
  mode: PomodoroMode;
  isRunning: boolean;
  isOvertime: boolean;
  overtimeMs: number;
  overtimeSeconds: number;
  remainingMs: number;
  remainingSeconds: number;
  totalDurationMs: number;
  progressRatio: number;
  unsavedFocusSeconds: number;
  sessionPomodoros: number;
  config: PomodoroConfig;
}

export interface PomodoroCompletionInfo {
  mode: PomodoroMode;
  creditedSeconds: number;
  suggestedNextMode: PomodoroMode;
}

export type HoursValidationResult =
  | { readonly valid: true; readonly value: number }
  | { readonly valid: false; readonly message: string };

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface TauriCore {
  invoke(command: string, args?: Record<string, unknown>): Promise<unknown>;
}

export interface TauriGlobal {
  core?: TauriCore;
}

declare global {
  interface Window {
    __TAURI__?: TauriGlobal;
  }
}
