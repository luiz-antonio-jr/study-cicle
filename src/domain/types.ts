export type StepName = 'hours' | 'subjects' | 'dashboard' | 'evolution';

export type DifficultyKey = 'easy' | 'medium' | 'hard';

export interface DifficultyInfo {
  readonly key: DifficultyKey;
  readonly label: string;
  readonly factor: number;
}

export interface DifficultyMultipliers {
  easy: number;
  medium: number;
  hard: number;
}

export type WeightLevel = 1 | 2 | 3 | 4 | 5;

export type WeightValues = [number, number, number, number, number];

export interface CycleConfig {
  difficultyMultipliers: DifficultyMultipliers;
  weightValues: WeightValues;
}

export interface SubjectColorOption {
  readonly hex: string;
  readonly label: string;
}

export type CycleConfigFieldKey =
  'easy' | 'medium' | 'hard' | 'weight-1' | 'weight-2' | 'weight-3' | 'weight-4' | 'weight-5';

export interface CycleConfigRawInput {
  easy: string;
  medium: string;
  hard: string;
  weights: [string, string, string, string, string];
}

export type CycleConfigValidationResult =
  | { readonly valid: true; readonly config: CycleConfig }
  | { readonly valid: false; readonly message: string; readonly invalidField: CycleConfigFieldKey };

export type ThemeMode = 'light' | 'dark';

export type ThemePreference = ThemeMode | null;

export type PomodoroMode = 'focus' | 'shortBreak' | 'longBreak';

export interface PomodoroConfig {
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  soundEnabled: boolean;
  notificationsEnabled: boolean;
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

export type SessionCompletionStatus = 'completed' | 'partial' | 'overtime';

export interface StudySession {
  id: string;
  subjectId: string;
  subjectName: string;
  subjectColor: string;
  durationSeconds: number;
  mode: PomodoroMode;
  status: SessionCompletionStatus;
  dateKey: string; // Local calendar date 'YYYY-MM-DD'
  completedAt: string; // ISO 8601 timestamp
}

export interface DailySubjectBreakdown {
  subjectId: string;
  subjectName: string;
  subjectColor: string;
  totalSeconds: number;
  sessionsCount: number;
}

export type ChartViewMode = 'pie' | 'bar';

export interface PieChartSlice {
  subjectId: string;
  subjectName: string;
  subjectColor: string;
  totalSeconds: number;
  sessionsCount: number;
  percentage: number;
  startAngleDeg: number;
  endAngleDeg: number;
  isFullCircle: boolean;
  pathData: string;
}

export interface BarChartDatum {
  subjectId: string;
  subjectName: string;
  subjectColor: string;
  totalSeconds: number;
  sessionsCount: number;
  percentageOfTotal: number;
  barWidthPercent: number;
}

export interface DailyStudySummary {
  dateKey: string;
  totalSeconds: number;
  sessionsCount: number;
  completedPomodoros: number;
  bySubject: DailySubjectBreakdown[];
}

export interface WeeklyStudySummary {
  weekStartKey: string; // Sunday 'YYYY-MM-DD'
  weekEndKey: string; // Saturday 'YYYY-MM-DD'
  totalSeconds: number;
  sessionsCount: number;
  activeDaysCount: number;
  goalSeconds: number;
  goalProgressPercent: number;
}

export type CalendarDayStatus = 'studied' | 'missed' | 'rest' | 'default';

export type StudyStreakStatus = 'active-today' | 'at-risk' | 'rest-day' | 'inactive';

export interface StudyStreakSummary {
  currentDays: number;
  longestDays: number;
  studiedToday: boolean;
  isTodayRestDay: boolean;
  status: StudyStreakStatus;
}

export type WeekdayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0=Mon (Seg) .. 6=Sun (Dom)

export type RestWeekdayChangeScope = 'all' | 'future-only';

export interface RestDaysConfig {
  weekdays: WeekdayIndex[];
  dates: string[];
  excludedDates: string[];
}

export interface CalendarDayCell {
  dateKey: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  isRestDay: boolean;
  isIndividualRestDay: boolean;
  totalSeconds: number;
  sessionsCount: number;
  intensityLevel: 0 | 1 | 2 | 3 | 4;
  status: CalendarDayStatus;
}

export interface CalendarWeekRow {
  weekStartKey: string;
  weekEndKey: string;
  days: CalendarDayCell[]; // Always 7 items (Sun..Sat)
  summary: WeeklyStudySummary;
}

export interface MonthlyCalendarGrid {
  year: number;
  month: number; // 1..12
  weeks: CalendarWeekRow[];
  monthTotalSeconds: number;
  monthActiveDays: number;
  monthSessionsCount: number;
}

export interface TrayPomodoroStatus {
  isOpen: boolean;
  isRunning: boolean;
  isOvertime: boolean;
  mode: PomodoroMode;
  clockText: string;
  subjectName: string | null;
}

export interface AppState {
  step: StepName;
  weeklyHours: number;
  subjects: Subject[];
  studySessions: StudySession[];
  restDays: RestDaysConfig;
  theme: ThemePreference;
  minimizeToTray: boolean;
  pomodoroConfig: PomodoroConfig;
  cycleConfig: CycleConfig;
}

export interface CalculatedSubject {
  id: string;
  name: string;
  difficulty: DifficultyKey;
  difficultyLabel: string;
  difficultyFactor: number;
  weight: number;
  weightFactor: number;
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

export type ReorderDirection = 'up' | 'down';

export interface MoveSubjectResult<T> {
  readonly items: T[];
  readonly moved: boolean;
  readonly fromIndex: number;
  readonly toIndex: number;
}

export type NextSubjectSuggestionReason =
  'lowest-progress' | 'highest-remaining' | 'cycle-order' | 'only-pending';

export interface NextSubjectSuggestion {
  readonly subject: CalculatedSubject;
  readonly reason: NextSubjectSuggestionReason;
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

export interface TauriEvent<T = unknown> {
  event: string;
  id: number;
  payload: T;
}

export type TauriUnlistenFn = () => void;

export interface TauriEventApi {
  listen<T = unknown>(
    event: string,
    handler: (event: TauriEvent<T>) => void,
  ): Promise<TauriUnlistenFn>;
}

export interface TauriGlobal {
  core?: TauriCore;
  event?: TauriEventApi;
}

declare global {
  interface Window {
    __TAURI__?: TauriGlobal;
  }
}
