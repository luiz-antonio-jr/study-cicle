import type {
  CalendarDayCell,
  CalendarDayStatus,
  CalendarWeekRow,
  DailyStudySummary,
  DailySubjectBreakdown,
  MonthlyCalendarGrid,
  PomodoroMode,
  SessionCompletionStatus,
  StudySession,
  WeeklyStudySummary,
} from './types';

export const MAX_STORED_SESSIONS = 2000;

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const FALLBACK_COLOR = '#4f46e5';

function pad2(value: number): string {
  return String(Math.floor(Math.max(0, value))).padStart(2, '0');
}

function isPomodoroMode(value: unknown): value is PomodoroMode {
  return value === 'focus' || value === 'shortBreak' || value === 'longBreak';
}

function isSessionCompletionStatus(value: unknown): value is SessionCompletionStatus {
  return value === 'completed' || value === 'partial' || value === 'overtime';
}

export function parseDateKey(dateKey: string): { year: number; month: number; day: number } | null {
  const match = DATE_KEY_RE.exec(dateKey);
  if (!match?.[1] || !match[2] || !match[3]) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  return parseDateKey(value) !== null;
}

export function toLocalDateKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatUtcDateKey(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) {
    return dateKey;
  }
  const utc = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + deltaDays));
  return formatUtcDateKey(utc);
}

export function getWeekStartKey(dateKey: string): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) {
    return dateKey;
  }
  const utc = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const mondayOffset = (utc.getUTCDay() + 6) % 7;
  return addDaysToDateKey(dateKey, -mondayOffset);
}

export function getWeekEndKey(weekStartKey: string): string {
  return addDaysToDateKey(weekStartKey, 6);
}

export function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number,
): { year: number; month: number } {
  const totalMonths = year * 12 + (month - 1) + deltaMonths;
  return {
    year: Math.floor(totalMonths / 12),
    month: (((totalMonths % 12) + 12) % 12) + 1,
  };
}

export function createStudySessionId(): string {
  return `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface CreateStudySessionParams {
  id?: string;
  subjectId: string;
  subjectName: string;
  subjectColor: string;
  durationSeconds: number;
  mode: PomodoroMode;
  status: SessionCompletionStatus;
  now?: Date;
}

export function createStudySession(params: CreateStudySessionParams): StudySession | null {
  const subjectName = params.subjectName.trim().slice(0, 80);
  const durationSeconds = Math.floor(Number(params.durationSeconds));
  if (!subjectName || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return null;
  }
  const now = params.now ?? new Date();
  const subjectColor = HEX_COLOR_RE.test(params.subjectColor)
    ? params.subjectColor
    : FALLBACK_COLOR;

  return {
    id: params.id ?? createStudySessionId(),
    subjectId: params.subjectId,
    subjectName,
    subjectColor,
    durationSeconds,
    mode: params.mode,
    status: params.status,
    dateKey: toLocalDateKey(now),
    completedAt: now.toISOString(),
  };
}

export function sanitizeStudySession(raw: unknown, index: number): StudySession | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const record = raw as Record<string, unknown>;
  const subjectName = typeof record.subjectName === 'string' ? record.subjectName.trim() : '';
  if (!subjectName) {
    return null;
  }
  const rawDuration = Number(record.durationSeconds);
  const durationSeconds = Number.isFinite(rawDuration) ? Math.floor(rawDuration) : 0;
  if (durationSeconds <= 0) {
    return null;
  }

  const rawId = typeof record.id === 'string' ? record.id.trim() : '';
  const id = rawId || `sess-${Date.now()}-${index}`;
  const rawSubjectId = typeof record.subjectId === 'string' ? record.subjectId.trim() : '';
  const subjectId = rawSubjectId || `unknown-${index}`;
  const subjectColor =
    typeof record.subjectColor === 'string' && HEX_COLOR_RE.test(record.subjectColor)
      ? record.subjectColor
      : FALLBACK_COLOR;
  const mode: PomodoroMode = isPomodoroMode(record.mode) ? record.mode : 'focus';
  const status: SessionCompletionStatus = isSessionCompletionStatus(record.status)
    ? record.status
    : 'completed';

  let completedAt = new Date().toISOString();
  let parsedTimestamp: Date | null = null;
  if (typeof record.completedAt === 'string') {
    const candidate = new Date(record.completedAt);
    if (!Number.isNaN(candidate.getTime())) {
      completedAt = candidate.toISOString();
      parsedTimestamp = candidate;
    }
  }

  let dateKey: string;
  if (isValidDateKey(record.dateKey)) {
    dateKey = record.dateKey;
  } else if (parsedTimestamp) {
    dateKey = toLocalDateKey(parsedTimestamp);
  } else {
    dateKey = toLocalDateKey(new Date());
  }

  return {
    id,
    subjectId,
    subjectName: subjectName.slice(0, 80),
    subjectColor,
    durationSeconds,
    mode,
    status,
    dateKey,
    completedAt,
  };
}

export function sanitizeStudySessions(raw: unknown): StudySession[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const sessions: StudySession[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < raw.length; i += 1) {
    const sanitized = sanitizeStudySession(raw[i], i);
    if (!sanitized) {
      continue;
    }
    let uniqueId = sanitized.id;
    let suffix = i;
    while (usedIds.has(uniqueId)) {
      uniqueId = `${sanitized.id}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(uniqueId);
    sessions.push(uniqueId === sanitized.id ? sanitized : { ...sanitized, id: uniqueId });
  }

  if (sessions.length > MAX_STORED_SESSIONS) {
    return sessions.slice(sessions.length - MAX_STORED_SESSIONS);
  }
  return sessions;
}

export function getDailyStudyMap(
  sessions: readonly StudySession[],
): Map<string, DailyStudySummary> {
  const map = new Map<string, DailyStudySummary>();
  const subjectMaps = new Map<string, Map<string, DailySubjectBreakdown>>();

  for (const session of sessions) {
    if (session.mode !== 'focus' || session.durationSeconds <= 0) {
      continue;
    }
    let daySummary = map.get(session.dateKey);
    let subjectMap = subjectMaps.get(session.dateKey);
    if (!daySummary || !subjectMap) {
      daySummary = {
        dateKey: session.dateKey,
        totalSeconds: 0,
        sessionsCount: 0,
        completedPomodoros: 0,
        bySubject: [],
      };
      subjectMap = new Map<string, DailySubjectBreakdown>();
      map.set(session.dateKey, daySummary);
      subjectMaps.set(session.dateKey, subjectMap);
    }

    daySummary.totalSeconds += session.durationSeconds;
    daySummary.sessionsCount += 1;
    if (session.status === 'completed' || session.status === 'overtime') {
      daySummary.completedPomodoros += 1;
    }

    const existingSubject = subjectMap.get(session.subjectId);
    if (existingSubject) {
      existingSubject.totalSeconds += session.durationSeconds;
      existingSubject.sessionsCount += 1;
      existingSubject.subjectName = session.subjectName;
      existingSubject.subjectColor = session.subjectColor;
    } else {
      subjectMap.set(session.subjectId, {
        subjectId: session.subjectId,
        subjectName: session.subjectName,
        subjectColor: session.subjectColor,
        totalSeconds: session.durationSeconds,
        sessionsCount: 1,
      });
    }
  }

  for (const [dateKey, daySummary] of map.entries()) {
    const subjectMap = subjectMaps.get(dateKey);
    if (subjectMap) {
      daySummary.bySubject = [...subjectMap.values()].sort(
        (a, b) => b.totalSeconds - a.totalSeconds,
      );
    }
  }

  return map;
}

export function getWeeklyStudySummary(
  sessions: readonly StudySession[],
  weekStartKey: string,
  weeklyGoalHours: number,
  dailyMap: Map<string, DailyStudySummary> = getDailyStudyMap(sessions),
): WeeklyStudySummary {
  const weekEndKey = getWeekEndKey(weekStartKey);
  const goalHours = Number(weeklyGoalHours);
  const goalSeconds =
    Number.isFinite(goalHours) && goalHours > 0 ? Math.round(goalHours * 3600) : 0;

  let totalSeconds = 0;
  let sessionsCount = 0;
  let activeDaysCount = 0;

  for (let i = 0; i < 7; i += 1) {
    const dateKey = addDaysToDateKey(weekStartKey, i);
    const day = dailyMap.get(dateKey);
    if (day && day.totalSeconds > 0) {
      totalSeconds += day.totalSeconds;
      sessionsCount += day.sessionsCount;
      activeDaysCount += 1;
    }
  }

  const goalProgressPercent =
    goalSeconds > 0 ? Math.min(100, (totalSeconds / goalSeconds) * 100) : 0;

  return {
    weekStartKey,
    weekEndKey,
    totalSeconds,
    sessionsCount,
    activeDaysCount,
    goalSeconds,
    goalProgressPercent,
  };
}

export function getIntensityLevel(
  totalSeconds: number,
  dailyTargetSeconds: number,
): 0 | 1 | 2 | 3 | 4 {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return 0;
  }
  const target = Math.max(1800, Number.isFinite(dailyTargetSeconds) ? dailyTargetSeconds : 0);
  const ratio = totalSeconds / target;
  if (ratio < 0.25) {
    return 1;
  }
  if (ratio < 0.6) {
    return 2;
  }
  if (ratio < 1.0) {
    return 3;
  }
  return 4;
}

export function getCalendarDayStatus(
  dateKey: string,
  totalSeconds: number,
  todayDateKey: string,
): CalendarDayStatus {
  if (Number.isFinite(totalSeconds) && totalSeconds > 0) {
    return 'studied';
  }
  if (dateKey < todayDateKey) {
    return 'missed';
  }
  return 'default';
}

export function buildMonthlyCalendarGrid(
  year: number,
  month: number,
  sessions: readonly StudySession[],
  weeklyGoalHours: number,
  todayDateKey: string,
): MonthlyCalendarGrid {
  const dailyMap = getDailyStudyMap(sessions);
  const goalHours = Number(weeklyGoalHours);
  const weeklyGoalSeconds =
    Number.isFinite(goalHours) && goalHours > 0 ? Math.round(goalHours * 3600) : 0;
  const dailyTargetSeconds = weeklyGoalSeconds > 0 ? weeklyGoalSeconds / 7 : 3600;

  const firstDayKey = `${year}-${pad2(month)}-01`;
  const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lastDayKey = `${year}-${pad2(month)}-${pad2(lastDayOfMonth)}`;

  const gridStartKey = getWeekStartKey(firstDayKey);
  const lastWeekStartKey = getWeekStartKey(lastDayKey);

  const weeks: CalendarWeekRow[] = [];
  let monthTotalSeconds = 0;
  let monthActiveDays = 0;
  let monthSessionsCount = 0;

  let currentWeekStart = gridStartKey;
  while (currentWeekStart <= lastWeekStartKey) {
    const days: CalendarDayCell[] = [];
    for (let offset = 0; offset < 7; offset += 1) {
      const dateKey = addDaysToDateKey(currentWeekStart, offset);
      const parsed = parseDateKey(dateKey);
      const inCurrentMonth = parsed !== null && parsed.year === year && parsed.month === month;
      const daySummary = dailyMap.get(dateKey);
      const totalSeconds = daySummary?.totalSeconds ?? 0;
      const sessionsCount = daySummary?.sessionsCount ?? 0;

      if (inCurrentMonth && totalSeconds > 0) {
        monthTotalSeconds += totalSeconds;
        monthActiveDays += 1;
        monthSessionsCount += sessionsCount;
      }

      days.push({
        dateKey,
        dayOfMonth: parsed?.day ?? 1,
        inCurrentMonth,
        isToday: dateKey === todayDateKey,
        totalSeconds,
        sessionsCount,
        intensityLevel: getIntensityLevel(totalSeconds, dailyTargetSeconds),
        status: getCalendarDayStatus(dateKey, totalSeconds, todayDateKey),
      });
    }

    const summary = getWeeklyStudySummary(sessions, currentWeekStart, weeklyGoalHours, dailyMap);
    weeks.push({
      weekStartKey: currentWeekStart,
      weekEndKey: summary.weekEndKey,
      days,
      summary,
    });

    currentWeekStart = addDaysToDateKey(currentWeekStart, 7);
  }

  return {
    year,
    month,
    weeks,
    monthTotalSeconds,
    monthActiveDays,
    monthSessionsCount,
  };
}

export interface SubjectHistoryFilter {
  dateKey?: string;
  weekStartKey?: string;
  yearMonth?: { year: number; month: number };
}

export function getSubjectHistoryTotals(
  sessions: readonly StudySession[],
  filter?: SubjectHistoryFilter,
): DailySubjectBreakdown[] {
  const bySubject = new Map<string, DailySubjectBreakdown>();
  const weekEndKey = filter?.weekStartKey ? getWeekEndKey(filter.weekStartKey) : null;
  const monthPrefix = filter?.yearMonth
    ? `${filter.yearMonth.year}-${pad2(filter.yearMonth.month)}-`
    : null;

  for (const session of sessions) {
    if (session.mode !== 'focus' || session.durationSeconds <= 0) {
      continue;
    }
    if (filter?.dateKey && session.dateKey !== filter.dateKey) {
      continue;
    }
    if (filter?.weekStartKey && weekEndKey) {
      if (session.dateKey < filter.weekStartKey || session.dateKey > weekEndKey) {
        continue;
      }
    }
    if (monthPrefix && !session.dateKey.startsWith(monthPrefix)) {
      continue;
    }

    const existing = bySubject.get(session.subjectId);
    if (existing) {
      existing.totalSeconds += session.durationSeconds;
      existing.sessionsCount += 1;
      existing.subjectName = session.subjectName;
      existing.subjectColor = session.subjectColor;
    } else {
      bySubject.set(session.subjectId, {
        subjectId: session.subjectId,
        subjectName: session.subjectName,
        subjectColor: session.subjectColor,
        totalSeconds: session.durationSeconds,
        sessionsCount: 1,
      });
    }
  }

  return [...bySubject.values()].sort((a, b) => b.totalSeconds - a.totalSeconds);
}

export function getRecentSessions(
  sessions: readonly StudySession[],
  limit = 15,
  dateKey?: string,
): StudySession[] {
  const filtered = sessions.filter((session) => {
    if (session.mode !== 'focus' || session.durationSeconds <= 0) {
      return false;
    }
    if (dateKey && session.dateKey !== dateKey) {
      return false;
    }
    return true;
  });

  filtered.sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  return filtered.slice(0, Math.max(0, limit));
}

export function getSessionsForWeek(
  sessions: readonly StudySession[],
  weekStartKey: string,
): StudySession[] {
  const weekEndKey = getWeekEndKey(weekStartKey);
  const filtered = sessions.filter((session) => {
    if (session.mode !== 'focus' || session.durationSeconds <= 0) {
      return false;
    }
    return session.dateKey >= weekStartKey && session.dateKey <= weekEndKey;
  });

  filtered.sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  return filtered;
}

export function getStudyStreakDays(
  sessions: readonly StudySession[],
  todayDateKey: string,
): number {
  const dailyMap = getDailyStudyMap(sessions);
  const hasStudy = (key: string): boolean => (dailyMap.get(key)?.totalSeconds ?? 0) > 0;

  let cursor: string;
  if (hasStudy(todayDateKey)) {
    cursor = todayDateKey;
  } else {
    const yesterday = addDaysToDateKey(todayDateKey, -1);
    if (!hasStudy(yesterday)) {
      return 0;
    }
    cursor = yesterday;
  }

  let streak = 0;
  while (hasStudy(cursor)) {
    streak += 1;
    cursor = addDaysToDateKey(cursor, -1);
  }
  return streak;
}
