export type StepName = 'hours' | 'subjects' | 'dashboard' | 'evolution' | 'import-syllabus';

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

export type ChecklistIndent = 0 | 1 | 2;

export type ChecklistItemVisualState = 'checked' | 'unchecked' | 'indeterminate';

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
  updatedAt: string;
  indent?: ChecklistIndent;
}

export type SyllabusTopicNode =
  | string
  | {
      readonly text: string;
      readonly subtopics?: readonly SyllabusTopicNode[];
    };

export interface SyllabusPreviewTopic {
  id: string;
  text: string;
  indent: ChecklistIndent;
}

export interface SyllabusPreviewSubject {
  id: string;
  name: string;
  weight: number;
  selected: boolean;
  topics: SyllabusPreviewTopic[];
}

export interface SyllabusPreviewDraft {
  name: string;
  subjects: SyllabusPreviewSubject[];
}

export type SyllabusParseResult =
  | {
      readonly ok: true;
      readonly draft: SyllabusPreviewDraft;
      readonly warnings: readonly string[];
    }
  | { readonly ok: false; readonly message: string };

export type SyllabusApplyResult =
  | {
      readonly ok: true;
      readonly state: AppState;
      readonly targetProfileId: string;
      readonly createdNewProfile: boolean;
      readonly importedSubjectsCount: number;
      readonly importedTopicsCount: number;
    }
  | { readonly ok: false; readonly message: string };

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
  updatedAt: string;
  legacyStudiedSeconds?: number;
  legacyCompletedPomodoros?: number;
}

export type SessionCompletionStatus = 'completed' | 'partial' | 'overtime';

export interface StudySession {
  id: string;
  profileId: string;
  profileName: string;
  cycleId: string | null;
  subjectId: string;
  subjectName: string;
  subjectColor: string;
  durationSeconds: number;
  completedPomodoros: number;
  mode: PomodoroMode;
  status: SessionCompletionStatus;
  dateKey: string; // Local calendar date 'YYYY-MM-DD'
  completedAt: string; // ISO 8601 timestamp
  updatedAt: string; // ISO 8601 timestamp
}

export interface EntityTombstone {
  id: string;
  deletedAt: string;
}

export interface TombstoneRegistry {
  profiles: EntityTombstone[];
  subjects: EntityTombstone[];
  checklistItems: EntityTombstone[];
}

export interface StudyProfile {
  id: string;
  name: string;
  weeklyHours: number;
  subjects: Subject[];
  cycleConfig: CycleConfig;
  currentCycleId: string;
  cycleResetAt: string;
  subjectOrderUpdatedAt: string;
  updatedAt: string;
  isPristine?: boolean;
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

export interface AppState {
  schemaVersion: 2;
  step: StepName;
  activeProfileId: string;
  profiles: StudyProfile[];
  studySessions: StudySession[];
  restDays: RestDaysConfig;
  restDaysUpdatedAt: string;
  theme: ThemePreference;
  themeUpdatedAt: string;
  pomodoroConfig: PomodoroConfig;
  pomodoroConfigUpdatedAt: string;
  tombstones: TombstoneRegistry;
}

export interface BackupData {
  activeProfileId: string;
  profiles: StudyProfile[];
  studySessions: StudySession[];
  restDays: RestDaysConfig;
  restDaysUpdatedAt: string;
  theme: ThemePreference;
  themeUpdatedAt: string;
  pomodoroConfig: PomodoroConfig;
  pomodoroConfigUpdatedAt: string;
  tombstones: TombstoneRegistry;
}

export interface BackupPayload {
  format: 'study-cycle-backup';
  schemaVersion: 2;
  exportedAt: string;
  data: BackupData;
}

export interface MergeSummary {
  replacedPristineLocal: boolean;
  profilesAdded: number;
  profilesUpdated: number;
  profilesRemovedByTombstone: number;
  subjectsAdded: number;
  subjectsUpdated: number;
  subjectsRemovedByTombstone: number;
  checklistItemsAdded: number;
  checklistItemsUpdated: number;
  checklistItemsRemovedByTombstone: number;
  sessionsAdded: number;
  sessionsUpdated: number;
  sessionsSkippedDuplicates: number;
  restDaysUpdated: boolean;
  pomodoroConfigUpdated: boolean;
  themeUpdated: boolean;
}

export type BackupValidationResult =
  | { readonly valid: true; readonly payload: BackupPayload }
  | { readonly valid: false; readonly message: string };

export interface BackupMergeResult {
  readonly state: AppState;
  readonly summary: MergeSummary;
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
