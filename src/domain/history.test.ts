import { describe, expect, it } from 'vitest';
import {
  addDaysToDateKey,
  buildMonthlyCalendarGrid,
  createStudySession,
  createStudySessionId,
  getCalendarDayStatus,
  getDailyStudyMap,
  getDefaultRestDaysConfig,
  getIntensityLevel,
  getLongestStudyStreakDays,
  getRecentSessions,
  getRestDaysHistoryAnchorDateKey,
  getRestWeekdayOccurrencesBefore,
  getSessionsForWeek,
  getStudyStreakDays,
  getStudyStreakSummary,
  getSubjectHistoryTotals,
  getWeekdayIndex,
  getWeekEndKey,
  getWeeklyStudySummary,
  getWeekStartKey,
  isRestDay,
  isValidDateKey,
  isWeekdayIndex,
  MAX_SESSION_DURATION_SECONDS,
  MAX_SESSION_ID_LENGTH,
  MAX_STORED_REST_DATES,
  MAX_STORED_SESSIONS,
  MAX_VALID_YEAR,
  MIN_VALID_YEAR,
  parseDateKey,
  pinRestDate,
  sanitizeRestDaysConfig,
  sanitizeStudySession,
  sanitizeStudySessions,
  shiftYearMonth,
  toggleRestDate,
  toggleRestWeekday,
  toggleRestWeekdayWithScope,
  toLocalDateKey,
} from './history';
import type { RestDaysConfig, StudySession } from './types';

function makeSession(
  overrides: Partial<StudySession> & Pick<StudySession, 'id' | 'subjectId' | 'subjectName'>,
): StudySession {
  return {
    profileId: 'prof-test',
    profileName: 'Ciclo Principal',
    cycleId: 'cycle-test',
    subjectColor: '#4f46e5',
    durationSeconds: 1500,
    completedPomodoros: 1,
    mode: 'focus',
    status: 'completed',
    dateKey: '2026-12-24',
    completedAt: '2026-12-24T14:00:00.000Z',
    updatedAt: '2026-12-24T14:00:00.000Z',
    ...overrides,
  };
}

describe('calendar date helpers', () => {
  it('validates YYYY-MM-DD date keys against real Gregorian calendar dates', () => {
    expect(isValidDateKey('2026-12-24')).toBe(true);
    expect(isValidDateKey('2024-02-29')).toBe(true);
    expect(isValidDateKey('2026-02-29')).toBe(false);
    expect(isValidDateKey('2026-13-01')).toBe(false);
    expect(isValidDateKey('2026-00-10')).toBe(false);
    expect(isValidDateKey('2026-1-5')).toBe(false);
    expect(isValidDateKey(null)).toBe(false);
    expect(isValidDateKey('')).toBe(false);
  });

  it('parses valid date keys and rejects invalid ones', () => {
    expect(parseDateKey('2026-12-24')).toEqual({ year: 2026, month: 12, day: 24 });
    expect(parseDateKey('2026-02-30')).toBeNull();
    expect(parseDateKey('invalid')).toBeNull();
  });

  it('bounds accepted years to prevent unbounded calendar loop DoS', () => {
    expect(MIN_VALID_YEAR).toBe(1970);
    expect(MAX_VALID_YEAR).toBe(2100);
    expect(isValidDateKey('1970-01-01')).toBe(true);
    expect(isValidDateKey('2100-12-31')).toBe(true);
    expect(parseDateKey('1970-01-01')).toEqual({ year: 1970, month: 1, day: 1 });
    expect(parseDateKey('2100-12-31')).toEqual({ year: 2100, month: 12, day: 31 });

    expect(isValidDateKey('0001-01-01')).toBe(false);
    expect(isValidDateKey('1969-12-31')).toBe(false);
    expect(isValidDateKey('2101-01-01')).toBe(false);
    expect(isValidDateKey('9999-12-31')).toBe(false);
    expect(parseDateKey('0001-01-01')).toBeNull();
    expect(parseDateKey('9999-12-31')).toBeNull();

    const sanitized = sanitizeStudySessions([
      {
        id: 'extreme-date',
        subjectId: 's1',
        subjectName: 'Matemática',
        durationSeconds: 1500,
        dateKey: '0001-01-01',
        completedAt: '2026-12-24T12:00:00.000Z',
      },
    ]);
    // Out-of-range dateKey must be rejected rather than persisted
    expect(sanitized[0]?.dateKey).toBe('2026-12-24');
  });

  it('formats local Date objects into YYYY-MM-DD without UTC drift', () => {
    const lateLocal = new Date(2026, 11, 24, 23, 55, 0);
    expect(toLocalDateKey(lateLocal)).toBe('2026-12-24');

    const earlyLocal = new Date(2026, 0, 1, 0, 5, 0);
    expect(toLocalDateKey(earlyLocal)).toBe('2026-01-01');
  });

  it('adds days using UTC calendar arithmetic across month/year/leap boundaries', () => {
    expect(addDaysToDateKey('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDaysToDateKey('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDaysToDateKey('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDaysToDateKey('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('computes Sunday-start week boundaries accurately', () => {
    // 2026-12-24 is Thursday
    expect(getWeekStartKey('2026-12-24')).toBe('2026-12-20');
    expect(getWeekEndKey('2026-12-20')).toBe('2026-12-26');

    // Sunday stays itself
    expect(getWeekStartKey('2026-12-20')).toBe('2026-12-20');
    // Saturday maps to preceding Sunday
    expect(getWeekStartKey('2026-12-26')).toBe('2026-12-20');
  });

  it('shifts year/month tuples cleanly across year boundaries', () => {
    expect(shiftYearMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftYearMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftYearMonth(2026, 6, 14)).toEqual({ year: 2027, month: 8 });
  });
});

describe('session creation and sanitization', () => {
  it('generates prefixed unique ids', () => {
    const a = createStudySessionId();
    const b = createStudySessionId();
    expect(a).toMatch(/^sess-/);
    expect(b).toMatch(/^sess-/);
    expect(a).not.toBe(b);
  });

  it('creates study sessions with local dateKey and ISO timestamp', () => {
    const now = new Date(2026, 11, 24, 15, 30, 0);
    expect(
      createStudySession({
        subjectId: 's1',
        subjectName: '   ',
        subjectColor: '#4f46e5',
        durationSeconds: 1500,
        mode: 'focus',
        status: 'completed',
        now,
      }),
    ).toBeNull();

    expect(
      createStudySession({
        subjectId: 's1',
        subjectName: 'Matemática',
        subjectColor: '#4f46e5',
        durationSeconds: 0,
        mode: 'focus',
        status: 'completed',
        now,
      }),
    ).toBeNull();

    const session = createStudySession({
      id: 'sess-fixed',
      subjectId: 's1',
      subjectName: '  Matemática  ',
      subjectColor: 'invalid',
      durationSeconds: 1500.8,
      mode: 'focus',
      status: 'completed',
      now,
    });

    expect(session).toEqual({
      id: 'sess-fixed',
      profileId: '',
      profileName: '',
      cycleId: null,
      subjectId: 's1',
      subjectName: 'Matemática',
      subjectColor: '#4f46e5',
      durationSeconds: 1500,
      completedPomodoros: 1,
      mode: 'focus',
      status: 'completed',
      dateKey: '2026-12-24',
      completedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });
  });

  it('sanitizes legacy sessions missing dateKey by deriving from completedAt', () => {
    const localTimestamp = new Date(2026, 10, 15, 19, 10, 0).toISOString();
    const migrated = sanitizeStudySession(
      {
        id: 'old-1',
        subjectId: 'hist',
        subjectName: 'História',
        subjectColor: '#0d9488',
        durationSeconds: 1800,
        completedAt: localTimestamp,
      },
      0,
    );

    expect(migrated).toEqual({
      id: 'old-1',
      profileId: '',
      profileName: '',
      cycleId: null,
      subjectId: 'hist',
      subjectName: 'História',
      subjectColor: '#0d9488',
      durationSeconds: 1800,
      completedPomodoros: 1,
      mode: 'focus',
      status: 'completed',
      dateKey: '2026-11-15',
      completedAt: localTimestamp,
      updatedAt: localTimestamp,
    });

    expect(sanitizeStudySession(null, 0)).toBeNull();
    expect(sanitizeStudySession({ subjectName: 'A', durationSeconds: -10 }, 0)).toBeNull();
    expect(sanitizeStudySession({ subjectName: '   ', durationSeconds: 60 }, 0)).toBeNull();
  });

  it('deduplicates session ids and retains the most recent MAX_STORED_SESSIONS items', () => {
    expect(sanitizeStudySessions('bad')).toEqual([]);

    const deduped = sanitizeStudySessions([
      { id: 'dup', subjectId: 's1', subjectName: 'A', durationSeconds: 60, dateKey: '2026-12-20' },
      null,
      { id: 'dup', subjectId: 's1', subjectName: 'B', durationSeconds: 120, dateKey: '2026-12-21' },
    ]);
    expect(deduped).toHaveLength(2);
    expect(new Set(deduped.map((s) => s.id)).size).toBe(2);

    const overflow = Array.from({ length: MAX_STORED_SESSIONS + 5 }, (_, idx) => ({
      id: `s-${idx}`,
      subjectId: 's1',
      subjectName: 'A',
      durationSeconds: 60,
      dateKey: '2026-12-24',
      completedAt: new Date(Date.UTC(2026, 11, 1, 0, idx, 0)).toISOString(),
    }));
    const capped = sanitizeStudySessions(overflow);
    expect(capped).toHaveLength(MAX_STORED_SESSIONS);
    expect(capped[0]?.id).toBe('s-5');
    expect(capped[capped.length - 1]?.id).toBe(`s-${MAX_STORED_SESSIONS + 4}`);
  });
});

describe('daily, weekly, monthly, and subject aggregations', () => {
  const sampleSessions: StudySession[] = [
    makeSession({
      id: '1',
      subjectId: 'math',
      subjectName: 'Matemática',
      subjectColor: '#4f46e5',
      durationSeconds: 3600,
      status: 'completed',
      dateKey: '2026-12-21',
      completedAt: '2026-12-21T10:00:00.000Z',
    }),
    makeSession({
      id: '2',
      subjectId: 'math',
      subjectName: 'Matemática',
      subjectColor: '#4f46e5',
      durationSeconds: 900,
      status: 'partial',
      dateKey: '2026-12-21',
      completedAt: '2026-12-21T12:00:00.000Z',
    }),
    makeSession({
      id: '3',
      subjectId: 'hist',
      subjectName: 'História',
      subjectColor: '#0d9488',
      durationSeconds: 1800,
      status: 'completed',
      dateKey: '2026-12-21',
      completedAt: '2026-12-21T15:00:00.000Z',
    }),
    makeSession({
      id: 'break-ignored',
      subjectId: 'hist',
      subjectName: 'História',
      durationSeconds: 300,
      mode: 'shortBreak',
      status: 'completed',
      dateKey: '2026-12-21',
      completedAt: '2026-12-21T15:30:00.000Z',
    }),
    makeSession({
      id: '4',
      subjectId: 'phys',
      subjectName: 'Física',
      subjectColor: '#d97706',
      durationSeconds: 7200,
      status: 'completed',
      dateKey: '2026-12-24',
      completedAt: '2026-12-24T11:00:00.000Z',
    }),
    // Adjacent month day belonging to the same Sunday-start week (2026-12-27 .. 2027-01-02)
    makeSession({
      id: '5',
      subjectId: 'phys',
      subjectName: 'Física',
      subjectColor: '#d97706',
      durationSeconds: 3600,
      status: 'overtime',
      dateKey: '2027-01-02',
      completedAt: '2027-01-02T09:00:00.000Z',
    }),
    makeSession({
      id: '6',
      subjectId: 'math',
      subjectName: 'Matemática',
      subjectColor: '#4f46e5',
      durationSeconds: 1800,
      status: 'completed',
      dateKey: '2026-11-10',
      completedAt: '2026-11-10T09:00:00.000Z',
    }),
  ];

  it('aggregates daily study map ignoring break modes and sorting subjects descending', () => {
    const map = getDailyStudyMap(sampleSessions);
    const day21 = map.get('2026-12-21');
    expect(day21).toEqual({
      dateKey: '2026-12-21',
      totalSeconds: 6300,
      sessionsCount: 3,
      completedPomodoros: 2,
      bySubject: [
        {
          subjectId: 'math',
          subjectName: 'Matemática',
          subjectColor: '#4f46e5',
          totalSeconds: 4500,
          sessionsCount: 2,
        },
        {
          subjectId: 'hist',
          subjectName: 'História',
          subjectColor: '#0d9488',
          totalSeconds: 1800,
          sessionsCount: 1,
        },
      ],
    });
  });

  it('computes weekly study summary including goal progress capped at 100%', () => {
    const summary = getWeeklyStudySummary(sampleSessions, '2026-12-20', 5);
    expect(summary).toEqual({
      weekStartKey: '2026-12-20',
      weekEndKey: '2026-12-26',
      totalSeconds: 13500,
      sessionsCount: 4,
      activeDaysCount: 2,
      goalSeconds: 18000,
      goalProgressPercent: 75,
    });

    const capped = getWeeklyStudySummary(sampleSessions, '2026-12-20', 1);
    expect(capped.goalProgressPercent).toBe(100);
  });

  it('maps intensity levels against daily target with minimum 30min floor', () => {
    expect(getIntensityLevel(0, 7200)).toBe(0);
    // Daily target floor = 1800s (30min)
    expect(getIntensityLevel(300, 600)).toBe(1); // 0.16
    expect(getIntensityLevel(900, 600)).toBe(2); // 0.50
    expect(getIntensityLevel(1500, 600)).toBe(3); // 0.83
    expect(getIntensityLevel(1800, 600)).toBe(4); // 1.00
  });

  it('builds monthly calendar grid with full Sun-Sat weeks and cross-month weekly totals', () => {
    const grid = buildMonthlyCalendarGrid(2026, 12, sampleSessions, 5, '2026-12-24');
    expect(grid.year).toBe(2026);
    expect(grid.month).toBe(12);
    expect(grid.weeks.length).toBe(5); // Dec 2026 starts Tue (Nov 29 Sun) and ends Thu (Jan 2 Sat)
    expect(grid.weeks[0]?.weekStartKey).toBe('2026-11-29');
    expect(grid.weeks[0]?.days).toHaveLength(7);
    expect(grid.weeks[4]?.weekStartKey).toBe('2026-12-27');
    expect(grid.weeks[4]?.weekEndKey).toBe('2027-01-02');
    // Cross-month week includes session on 2027-01-02
    expect(grid.weeks[4]?.summary.totalSeconds).toBe(3600);
    // Month totals count strictly December days
    expect(grid.monthTotalSeconds).toBe(13500);
    expect(grid.monthActiveDays).toBe(2);
    expect(grid.monthSessionsCount).toBe(4);

    const todayCell = grid.weeks.flatMap((w) => w.days).find((d) => d.dateKey === '2026-12-24');
    expect(todayCell?.isToday).toBe(true);
    expect(todayCell?.inCurrentMonth).toBe(true);
    expect(todayCell?.totalSeconds).toBe(7200);
    expect(todayCell?.status).toBe('studied');

    const missedCell = grid.weeks.flatMap((w) => w.days).find((d) => d.dateKey === '2026-12-22');
    expect(missedCell?.status).toBe('missed');

    const futureCell = grid.weeks.flatMap((w) => w.days).find((d) => d.dateKey === '2026-12-25');
    expect(futureCell?.status).toBe('default');
  });

  it('classifies calendar day status as studied, rest, missed, or default', () => {
    expect(getCalendarDayStatus('2026-12-20', 120, '2026-12-24')).toBe('studied');
    expect(getCalendarDayStatus('2026-12-24', 60, '2026-12-24')).toBe('studied');
    expect(getCalendarDayStatus('2026-12-23', 0, '2026-12-24')).toBe('missed');
    expect(getCalendarDayStatus('2026-12-24', 0, '2026-12-24')).toBe('default');
    expect(getCalendarDayStatus('2026-12-25', 0, '2026-12-24')).toBe('default');
    expect(getCalendarDayStatus('2026-12-25', 600, '2026-12-24')).toBe('studied');
    expect(getCalendarDayStatus('2026-12-23', 0, '2026-12-24', true)).toBe('rest');
    expect(getCalendarDayStatus('2026-12-24', 0, '2026-12-24', true)).toBe('rest');
    expect(getCalendarDayStatus('2026-12-25', 0, '2026-12-24', true)).toBe('rest');
    expect(getCalendarDayStatus('2026-12-23', 300, '2026-12-24', true)).toBe('studied');
  });

  it('builds monthly calendar grid with rest days and scales daily intensity target', () => {
    // 2026-12-22 is Tuesday (weekday 1), 2026-12-26 is Saturday (weekday 5), 2026-12-27 is Sunday (weekday 6)
    const restDays: RestDaysConfig = {
      weekdays: [5, 6],
      dates: ['2026-12-22'],
      excludedDates: [],
    };
    const sessions: StudySession[] = [
      makeSession({
        id: 'rest-study',
        subjectId: 'math',
        subjectName: 'Matemática',
        durationSeconds: 3600,
        dateKey: '2026-12-20', // Sunday (rest weekday) with study
        completedAt: '2026-12-20T10:00:00.000Z',
      }),
      makeSession({
        id: 'intensity-check',
        subjectId: 'math',
        subjectName: 'Matemática',
        durationSeconds: 3600,
        dateKey: '2026-12-21', // Monday
        completedAt: '2026-12-21T10:00:00.000Z',
      }),
    ];

    // Weekly goal 5h (18000s) / 5 planned study days = 3600s/day -> 3600s reaches intensity level 4
    const grid = buildMonthlyCalendarGrid(2026, 12, sessions, 5, '2026-12-24', restDays);
    const allDays = grid.weeks.flatMap((w) => w.days);

    const restDate = allDays.find((d) => d.dateKey === '2026-12-22');
    expect(restDate?.isRestDay).toBe(true);
    expect(restDate?.isIndividualRestDay).toBe(true);
    expect(restDate?.status).toBe('rest');

    const missedNonRest = allDays.find((d) => d.dateKey === '2026-12-23');
    expect(missedNonRest?.isRestDay).toBe(false);
    expect(missedNonRest?.isIndividualRestDay).toBe(false);
    expect(missedNonRest?.status).toBe('missed');

    const studiedRestDay = allDays.find((d) => d.dateKey === '2026-12-20');
    expect(studiedRestDay?.isRestDay).toBe(true);
    expect(studiedRestDay?.isIndividualRestDay).toBe(false);
    expect(studiedRestDay?.status).toBe('studied');

    const monDay = allDays.find((d) => d.dateKey === '2026-12-21');
    expect(monDay?.isRestDay).toBe(false);
    expect(monDay?.isIndividualRestDay).toBe(false);
    expect(monDay?.intensityLevel).toBe(4);
  });

  it('aggregates subject totals by week, month, date, or all time', () => {
    const weekTotals = getSubjectHistoryTotals(sampleSessions, { weekStartKey: '2026-12-20' });
    expect(weekTotals.map((t) => [t.subjectId, t.totalSeconds])).toEqual([
      ['phys', 7200],
      ['math', 4500],
      ['hist', 1800],
    ]);

    const monthTotals = getSubjectHistoryTotals(sampleSessions, {
      yearMonth: { year: 2026, month: 12 },
    });
    expect(monthTotals.map((t) => [t.subjectId, t.totalSeconds])).toEqual([
      ['phys', 7200],
      ['math', 4500],
      ['hist', 1800],
    ]);

    const allTotals = getSubjectHistoryTotals(sampleSessions);
    expect(allTotals.find((t) => t.subjectId === 'math')?.totalSeconds).toBe(6300);
    expect(allTotals.find((t) => t.subjectId === 'phys')?.totalSeconds).toBe(10800);
  });

  it('returns recent focus sessions sorted newest-first and respects limit/dateKey', () => {
    const recent = getRecentSessions(sampleSessions, 2);
    expect(recent.map((s) => s.id)).toEqual(['5', '4']);

    const day21 = getRecentSessions(sampleSessions, 10, '2026-12-21');
    expect(day21.map((s) => s.id)).toEqual(['3', '2', '1']);
  });

  it('returns focus sessions for a Sunday-start week sorted newest-first including cross-month days', () => {
    const weekDec20 = getSessionsForWeek(sampleSessions, '2026-12-20');
    expect(weekDec20.map((s) => s.id)).toEqual(['4', '3', '2', '1']);

    const crossMonthWeek = getSessionsForWeek(sampleSessions, '2026-12-27');
    expect(crossMonthWeek.map((s) => s.id)).toEqual(['5']);

    const emptyWeek = getSessionsForWeek(sampleSessions, '2026-12-06');
    expect(emptyWeek).toEqual([]);
  });

  it('computes study streaks ending today or yesterday', () => {
    const streakSessions = [
      makeSession({ id: 'a', subjectId: 's', subjectName: 'S', dateKey: '2026-12-22' }),
      makeSession({ id: 'b', subjectId: 's', subjectName: 'S', dateKey: '2026-12-23' }),
      makeSession({ id: 'c', subjectId: 's', subjectName: 'S', dateKey: '2026-12-24' }),
    ];
    expect(getStudyStreakDays(streakSessions, '2026-12-24')).toBe(3);
    // Today has no study yet, yesterday counts
    expect(getStudyStreakDays(streakSessions, '2026-12-25')).toBe(3);
    // Gap of 2 days breaks streak
    expect(getStudyStreakDays(streakSessions, '2026-12-26')).toBe(0);
    expect(getStudyStreakDays([], '2026-12-24')).toBe(0);
  });

  it('preserves study streaks across planned rest days without inflating the count', () => {
    // 2026-12-18 Fri, 2026-12-19 Sat (rest), 2026-12-20 Sun (rest), 2026-12-21 Mon
    const weekendRest: RestDaysConfig = { weekdays: [5, 6], dates: [], excludedDates: [] };
    const sessions = [
      makeSession({ id: 'fri', subjectId: 's', subjectName: 'S', dateKey: '2026-12-18' }),
      makeSession({ id: 'mon', subjectId: 's', subjectName: 'S', dateKey: '2026-12-21' }),
    ];
    expect(getStudyStreakDays(sessions, '2026-12-21', weekendRest)).toBe(2);

    // Studied on a rest day counts as +1
    const withSatStudy = [
      ...sessions,
      makeSession({ id: 'sat', subjectId: 's', subjectName: 'S', dateKey: '2026-12-19' }),
    ];
    expect(getStudyStreakDays(withSatStudy, '2026-12-21', weekendRest)).toBe(3);

    // Today (Mon) unstudied, Sat & Sun rest, Fri studied -> streak stays 1
    expect(
      getStudyStreakDays(
        [makeSession({ id: 'fri2', subjectId: 's', subjectName: 'S', dateKey: '2026-12-18' })],
        '2026-12-21',
        weekendRest,
      ),
    ).toBe(1);

    // Missed non-rest day breaks streak even when adjacent days are rest
    const withGap = [
      makeSession({ id: 'thu', subjectId: 's', subjectName: 'S', dateKey: '2026-12-17' }),
      makeSession({ id: 'mon2', subjectId: 's', subjectName: 'S', dateKey: '2026-12-21' }),
    ];
    expect(getStudyStreakDays(withGap, '2026-12-21', weekendRest)).toBe(1);

    // All 7 weekdays configured as rest terminates cleanly
    const allRest: RestDaysConfig = {
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      dates: [],
      excludedDates: [],
    };
    expect(getStudyStreakDays([], '2026-12-24', allRest)).toBe(0);
    expect(getStudyStreakDays(sessions, '2026-12-24', allRest)).toBe(2);
  });

  it('ignores future focus sessions and non-focus sessions in streak calculations', () => {
    const sessions = [
      makeSession({
        id: 'past',
        subjectId: 's',
        subjectName: 'S',
        dateKey: '2026-12-23',
      }),
      makeSession({
        id: 'break-today',
        subjectId: 's',
        subjectName: 'S',
        mode: 'shortBreak',
        dateKey: '2026-12-24',
      }),
      makeSession({
        id: 'future',
        subjectId: 's',
        subjectName: 'S',
        dateKey: '2026-12-26',
      }),
    ];
    expect(getStudyStreakDays(sessions, '2026-12-24')).toBe(1);
    expect(getLongestStudyStreakDays(sessions, '2026-12-24')).toBe(1);
    expect(getStudyStreakSummary(sessions, '2026-12-24')).toEqual({
      currentDays: 1,
      longestDays: 1,
      studiedToday: false,
      isTodayRestDay: false,
      status: 'at-risk',
    });

    // Only future sessions return 0 and inactive
    expect(
      getStudyStreakSummary(
        [
          makeSession({
            id: 'only-future',
            subjectId: 's',
            subjectName: 'S',
            dateKey: '2026-12-28',
          }),
        ],
        '2026-12-24',
      ),
    ).toEqual({
      currentDays: 0,
      longestDays: 0,
      studiedToday: false,
      isTodayRestDay: false,
      status: 'inactive',
    });
  });

  it('computes longest study streak and summary across all streak statuses', () => {
    // Empty sessions on normal day
    expect(getStudyStreakSummary([], '2026-12-24')).toEqual({
      currentDays: 0,
      longestDays: 0,
      studiedToday: false,
      isTodayRestDay: false,
      status: 'inactive',
    });

    // Empty sessions on a rest day (Thursday = weekday 3)
    const thuRest: RestDaysConfig = { weekdays: [3], dates: [], excludedDates: [] };
    expect(getStudyStreakSummary([], '2026-12-24', thuRest)).toEqual({
      currentDays: 0,
      longestDays: 0,
      studiedToday: false,
      isTodayRestDay: true,
      status: 'inactive',
    });

    // Studied today only
    expect(
      getStudyStreakSummary(
        [makeSession({ id: 'today', subjectId: 's', subjectName: 'S', dateKey: '2026-12-24' })],
        '2026-12-24',
      ),
    ).toEqual({
      currentDays: 1,
      longestDays: 1,
      studiedToday: true,
      isTodayRestDay: false,
      status: 'active-today',
    });

    // Studied on a rest day counts as +1 and stays active-today with isTodayRestDay
    expect(
      getStudyStreakSummary(
        [
          makeSession({ id: 'prev', subjectId: 's', subjectName: 'S', dateKey: '2026-12-23' }),
          makeSession({ id: 'today', subjectId: 's', subjectName: 'S', dateKey: '2026-12-24' }),
        ],
        '2026-12-24',
        thuRest,
      ),
    ).toEqual({
      currentDays: 2,
      longestDays: 2,
      studiedToday: true,
      isTodayRestDay: true,
      status: 'active-today',
    });

    // Studied before rest days, today is rest day -> rest-day status preserves streak without inflating
    const weekendRest: RestDaysConfig = { weekdays: [5, 6], dates: [], excludedDates: [] };
    expect(
      getStudyStreakSummary(
        [
          makeSession({ id: 'thu', subjectId: 's', subjectName: 'S', dateKey: '2026-12-17' }),
          makeSession({ id: 'fri', subjectId: 's', subjectName: 'S', dateKey: '2026-12-18' }),
        ],
        '2026-12-20', // Sunday (rest)
        weekendRest,
      ),
    ).toEqual({
      currentDays: 2,
      longestDays: 2,
      studiedToday: false,
      isTodayRestDay: true,
      status: 'rest-day',
    });

    // Historical longer streak bridged by recurring weekdays and specific rest dates
    const mixedRest: RestDaysConfig = {
      weekdays: [5, 6], // Sat, Sun
      dates: ['2026-11-11'], // Wed specific rest date
      excludedDates: ['2026-11-14'], // Override Sat Nov 14 -> breaks streak if missed
    };
    const historicalSessions = [
      // Run 1: Fri Nov 6, Mon Nov 9 (bridged by Sat Nov 7, Sun Nov 8), Tue Nov 10, Thu Nov 12 (bridged by Wed Nov 11) => 4 days
      makeSession({ id: 'h1', subjectId: 's', subjectName: 'S', dateKey: '2026-11-06' }),
      makeSession({ id: 'h2', subjectId: 's', subjectName: 'S', dateKey: '2026-11-09' }),
      makeSession({ id: 'h3', subjectId: 's', subjectName: 'S', dateKey: '2026-11-10' }),
      makeSession({ id: 'h4', subjectId: 's', subjectName: 'S', dateKey: '2026-11-12' }),
      // Excluded Saturday Nov 14 missed -> breaks bridge to Mon Nov 16!
      makeSession({ id: 'h5', subjectId: 's', subjectName: 'S', dateKey: '2026-11-16' }),
      makeSession({ id: 'h6', subjectId: 's', subjectName: 'S', dateKey: '2026-11-17' }),
      // Current streak: 1 day (yesterday Dec 23)
      makeSession({ id: 'c1', subjectId: 's', subjectName: 'S', dateKey: '2026-12-23' }),
    ];
    expect(getLongestStudyStreakDays(historicalSessions, '2026-12-24', mixedRest)).toBe(4);
    expect(getStudyStreakSummary(historicalSessions, '2026-12-24', mixedRest)).toEqual({
      currentDays: 1,
      longestDays: 4,
      studiedToday: false,
      isTodayRestDay: false,
      status: 'at-risk',
    });

    // When current streak is 0, historical longestDays is still preserved
    expect(getStudyStreakSummary(historicalSessions, '2026-12-26', mixedRest)).toEqual({
      currentDays: 0,
      longestDays: 4,
      studiedToday: false,
      isTodayRestDay: true,
      status: 'inactive',
    });

    // Excluded override in current streak also breaks currentDays
    const excludedInCurrent: RestDaysConfig = {
      weekdays: [5, 6],
      dates: [],
      excludedDates: ['2026-12-19'], // Sat Dec 19 override
    };
    const currentBroken = [
      makeSession({ id: 'f1', subjectId: 's', subjectName: 'S', dateKey: '2026-12-18' }),
      makeSession({ id: 'm1', subjectId: 's', subjectName: 'S', dateKey: '2026-12-21' }),
    ];
    expect(getStudyStreakDays(currentBroken, '2026-12-21', excludedInCurrent)).toBe(1);
    expect(getLongestStudyStreakDays(currentBroken, '2026-12-21', excludedInCurrent)).toBe(1);
  });

  it('handles all 7 weekdays as rest across multi-year spans accurately and fast', () => {
    const allRest: RestDaysConfig = {
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      dates: [],
      excludedDates: [],
    };
    const multiYear = [
      makeSession({ id: 'y1', subjectId: 's', subjectName: 'S', dateKey: '2020-01-01' }),
      makeSession({ id: 'y2', subjectId: 's', subjectName: 'S', dateKey: '2026-12-24' }),
    ];
    expect(getStudyStreakDays(multiYear, '2026-12-24', allRest)).toBe(2);
    expect(getLongestStudyStreakDays(multiYear, '2026-12-24', allRest)).toBe(2);

    const allRestWithExcluded: RestDaysConfig = {
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      dates: [],
      excludedDates: ['2023-06-15'],
    };
    expect(getStudyStreakDays(multiYear, '2026-12-24', allRestWithExcluded)).toBe(1);
    expect(getLongestStudyStreakDays(multiYear, '2026-12-24', allRestWithExcluded)).toBe(1);
  });
});

describe('rest day configuration helpers', () => {
  it('validates Monday-first weekday indices and computes weekday from date key', () => {
    expect(isWeekdayIndex(0)).toBe(true);
    expect(isWeekdayIndex(6)).toBe(true);
    expect(isWeekdayIndex(-1)).toBe(false);
    expect(isWeekdayIndex(7)).toBe(false);
    expect(isWeekdayIndex(1.5)).toBe(false);
    expect(isWeekdayIndex('0')).toBe(false);

    expect(getWeekdayIndex('2026-12-21')).toBe(0); // Monday
    expect(getWeekdayIndex('2026-12-22')).toBe(1); // Tuesday
    expect(getWeekdayIndex('2026-12-23')).toBe(2); // Wednesday
    expect(getWeekdayIndex('2026-12-24')).toBe(3); // Thursday
    expect(getWeekdayIndex('2026-12-25')).toBe(4); // Friday
    expect(getWeekdayIndex('2026-12-26')).toBe(5); // Saturday
    expect(getWeekdayIndex('2026-12-27')).toBe(6); // Sunday
    expect(getWeekdayIndex('invalid')).toBeNull();
  });

  it('sanitizes, deduplicates, canonicalizes, and caps rest day configs', () => {
    expect(getDefaultRestDaysConfig()).toEqual({
      weekdays: [],
      dates: [],
      excludedDates: [],
    });
    expect(sanitizeRestDaysConfig(null)).toEqual(getDefaultRestDaysConfig());
    expect(sanitizeRestDaysConfig('bad')).toEqual(getDefaultRestDaysConfig());

    const sanitized = sanitizeRestDaysConfig({
      weekdays: [6, 5, 6, 99, -1, '0'],
      dates: [
        '2026-12-26', // Saturday -> preserved independently even though weekday 5 is rest
        '2026-12-24',
        '2026-12-22',
        '2026-12-22',
        'invalid',
      ],
      excludedDates: [
        '2026-12-22', // Tuesday -> stale because weekday 1 is not recurring
        '2026-12-26', // Ignored because already present in dates
        '2026-12-27', // Sunday -> valid override
        '2026-12-27',
        '2026-02-30',
      ],
    });
    expect(sanitized).toEqual({
      weekdays: [5, 6],
      dates: ['2026-12-22', '2026-12-24', '2026-12-26'],
      excludedDates: ['2026-12-27'],
    });

    const overflowDates = Array.from({ length: MAX_STORED_REST_DATES + 5 }, (_, idx) =>
      addDaysToDateKey('2020-01-01', idx),
    );
    const capped = sanitizeRestDaysConfig({ dates: overflowDates });
    expect(capped.dates).toHaveLength(MAX_STORED_REST_DATES);
    expect(capped.dates[0]).toBe(overflowDates[5]);
    expect(capped.dates[capped.dates.length - 1]).toBe(overflowDates[overflowDates.length - 1]);
  });

  it('checks and toggles recurring weekdays and specific date overrides purely', () => {
    const initial = getDefaultRestDaysConfig();
    expect(isRestDay('2026-12-26', undefined)).toBe(false);
    expect(isRestDay('2026-12-26', initial)).toBe(false);

    // Toggle Saturday (5) on
    const withSat = toggleRestWeekday(initial, 5);
    expect(initial.weekdays).toEqual([]); // pure
    expect(withSat).toEqual({ weekdays: [5], dates: [], excludedDates: [] });
    expect(isRestDay('2026-12-26', withSat)).toBe(true);

    // Override a specific Saturday off via excludedDates
    const satExcluded = toggleRestDate(withSat, '2026-12-26');
    expect(satExcluded).toEqual({ weekdays: [5], dates: [], excludedDates: ['2026-12-26'] });
    expect(isRestDay('2026-12-26', satExcluded)).toBe(false);
    expect(isRestDay('2026-12-19', satExcluded)).toBe(true);

    // Toggle the same Saturday back on removes excludedDates entry and records it as an individual rest date
    const satRestored = toggleRestDate(satExcluded, '2026-12-26');
    expect(satRestored).toEqual({ weekdays: [5], dates: ['2026-12-26'], excludedDates: [] });

    // Add a non-recurring specific date (Thursday 2026-12-24)
    const withSpecific = toggleRestDate(satExcluded, '2026-12-24');
    expect(withSpecific.dates).toEqual(['2026-12-24']);
    expect(isRestDay('2026-12-24', withSpecific)).toBe(true);

    // Enabling Thursday (3) preserves specific date 2026-12-24 independently
    const withThu = toggleRestWeekday(withSpecific, 3);
    expect(withThu.weekdays).toEqual([3, 5]);
    expect(withThu.dates).toEqual(['2026-12-24']);

    // Disabling Thursday (3) keeps 2026-12-24 as a specific rest day
    const withoutThu = toggleRestWeekday(withThu, 3);
    expect(withoutThu.weekdays).toEqual([5]);
    expect(withoutThu.dates).toEqual(['2026-12-24']);
    expect(isRestDay('2026-12-24', withoutThu)).toBe(true);
    expect(isRestDay('2026-12-17', withoutThu)).toBe(false);

    // Sunday scenario: mark specific Sunday -> enable all Sundays -> disable all Sundays
    const specificSun = toggleRestDate(initial, '2026-12-27');
    const withRecurringSun = toggleRestWeekday(specificSun, 6);
    expect(withRecurringSun).toEqual({
      weekdays: [6],
      dates: ['2026-12-27'],
      excludedDates: [],
    });
    expect(isRestDay('2026-12-20', withRecurringSun)).toBe(true);
    expect(isRestDay('2026-12-27', withRecurringSun)).toBe(true);

    const withoutRecurringSun = toggleRestWeekday(withRecurringSun, 6);
    expect(withoutRecurringSun).toEqual({
      weekdays: [],
      dates: ['2026-12-27'],
      excludedDates: [],
    });
    expect(isRestDay('2026-12-27', withoutRecurringSun)).toBe(true);
    expect(isRestDay('2026-12-20', withoutRecurringSun)).toBe(false);

    // Order independence: enable recurring Sunday -> unmark Dec 13 -> re-mark Dec 13 -> disable recurring Sunday
    const recurringSunOnly = toggleRestWeekday(initial, 6);
    const dec13Removed = toggleRestDate(recurringSunOnly, '2026-12-13');
    expect(isRestDay('2026-12-13', dec13Removed)).toBe(false);
    const dec13Remarked = toggleRestDate(dec13Removed, '2026-12-13');
    expect(dec13Remarked).toEqual({
      weekdays: [6],
      dates: ['2026-12-13'],
      excludedDates: [],
    });
    const recurringSunDisabled = toggleRestWeekday(dec13Remarked, 6);
    expect(recurringSunDisabled).toEqual({
      weekdays: [],
      dates: ['2026-12-13'],
      excludedDates: [],
    });
    expect(isRestDay('2026-12-13', recurringSunDisabled)).toBe(true);
    expect(isRestDay('2026-12-20', recurringSunDisabled)).toBe(false);

    // Explicitly removing a date that is both specific and recurring removes it from dates and excludes it
    const explicitlyRemovedSun = toggleRestDate(withRecurringSun, '2026-12-27');
    expect(explicitlyRemovedSun).toEqual({
      weekdays: [6],
      dates: [],
      excludedDates: ['2026-12-27'],
    });
    expect(isRestDay('2026-12-27', explicitlyRemovedSun)).toBe(false);

    // Disabling Saturday (5) cleans up excludedDates on Saturday
    const withoutSat = toggleRestWeekday(withThu, 5);
    expect(withoutSat).toEqual({ weekdays: [3], dates: ['2026-12-24'], excludedDates: [] });

    // Invalid date key is ignored
    expect(toggleRestDate(withoutSat, 'bad-date')).toBe(withoutSat);

    // Toggling off a specific non-recurring date removes it from dates
    const customOnly = toggleRestDate(initial, '2026-12-22');
    expect(customOnly.dates).toEqual(['2026-12-22']);
    expect(toggleRestDate(customOnly, '2026-12-22')).toEqual(initial);
  });

  it('pins individual rest dates with priority over recurring weekdays across removals', () => {
    const recurringSun: RestDaysConfig = { weekdays: [6], dates: [], excludedDates: [] };

    // Invalid date key is a no-op
    expect(pinRestDate(recurringSun, 'invalid')).toBe(recurringSun);

    // Pin a recurring Sunday
    const pinned = pinRestDate(recurringSun, '2026-12-20');
    expect(pinned).toEqual({
      weekdays: [6],
      dates: ['2026-12-20'],
      excludedDates: [],
    });
    expect(isRestDay('2026-12-20', pinned)).toBe(true);

    // Pinning an excluded recurring Sunday removes it from excludedDates and pins it
    const excludedSun: RestDaysConfig = {
      weekdays: [6],
      dates: [],
      excludedDates: ['2026-12-13'],
    };
    const pinnedFromExcluded = pinRestDate(excludedSun, '2026-12-13');
    expect(pinnedFromExcluded).toEqual({
      weekdays: [6],
      dates: ['2026-12-13'],
      excludedDates: [],
    });
    expect(isRestDay('2026-12-13', pinnedFromExcluded)).toBe(true);

    // Removing recurring Sunday with 'all' preserves pinned date
    const removedAll = toggleRestWeekdayWithScope(pinned, 6, 'all', '2026-12-24', '2026-12-01');
    expect(isRestDay('2026-12-20', removedAll)).toBe(true);
    expect(isRestDay('2026-12-13', removedAll)).toBe(false);

    // Removing recurring Sunday with 'future-only' also preserves pinned date
    const removedFuture = toggleRestWeekdayWithScope(
      pinned,
      6,
      'future-only',
      '2026-12-24',
      '2026-12-06',
    );
    expect(isRestDay('2026-12-20', removedFuture)).toBe(true);
    expect(isRestDay('2026-12-27', removedFuture)).toBe(false);
  });

  it('lists recurring weekday occurrences and computes history anchor date keys', () => {
    // Sundays (weekday 6) in [2026-12-01, 2026-12-24): Dec 6, Dec 13, Dec 20
    expect(getRestWeekdayOccurrencesBefore(6, '2026-12-01', '2026-12-24')).toEqual([
      '2026-12-06',
      '2026-12-13',
      '2026-12-20',
    ]);
    // End exclusive: if end date itself is Sunday, it is excluded
    expect(getRestWeekdayOccurrencesBefore(6, '2026-12-06', '2026-12-20')).toEqual([
      '2026-12-06',
      '2026-12-13',
    ]);
    // Empty when start >= end or invalid
    expect(getRestWeekdayOccurrencesBefore(6, '2026-12-24', '2026-12-24')).toEqual([]);
    expect(getRestWeekdayOccurrencesBefore(6, 'invalid', '2026-12-24')).toEqual([]);

    // Anchor defaults to Sunday of (today - 365d)
    const defaultAnchor = getRestDaysHistoryAnchorDateKey(
      [],
      getDefaultRestDaysConfig(),
      '2026-12-24',
    );
    expect(defaultAnchor).toBe(getWeekStartKey(addDaysToDateKey('2026-12-24', -365)));

    // Earlier session or rest date pushes anchor back to its Sunday week start
    const earlierAnchor = getRestDaysHistoryAnchorDateKey(
      [makeSession({ id: 'old', subjectId: 's', subjectName: 'S', dateKey: '2024-05-10' })],
      { weekdays: [], dates: ['2023-03-15'], excludedDates: [] },
      '2026-12-24',
    );
    expect(earlierAnchor).toBe(getWeekStartKey('2023-03-15'));

    // Earlier visible month pushes anchor back when older than 365 days
    const monthAnchor = getRestDaysHistoryAnchorDateKey(
      [],
      getDefaultRestDaysConfig(),
      '2026-12-24',
      '2022-02-01',
    );
    expect(monthAnchor).toBe(getWeekStartKey('2022-02-01'));
  });

  it('truncates oversized session ids and caps durationSeconds during sanitization and creation', () => {
    const oversizedId = 's'.repeat(MAX_SESSION_ID_LENGTH + 40);
    const oversizedSubjectId = 'u'.repeat(MAX_SESSION_ID_LENGTH + 40);
    const sanitized = sanitizeStudySession(
      {
        id: oversizedId,
        subjectId: oversizedSubjectId,
        subjectName: 'Matemática',
        subjectColor: '#4f46e5',
        durationSeconds: MAX_SESSION_DURATION_SECONDS + 50_000,
        completedAt: '2026-12-24T14:00:00.000Z',
      },
      0,
    );

    expect(sanitized?.id).toHaveLength(MAX_SESSION_ID_LENGTH);
    expect(sanitized?.subjectId).toHaveLength(MAX_SESSION_ID_LENGTH);
    expect(sanitized?.durationSeconds).toBe(MAX_SESSION_DURATION_SECONDS);

    const created = createStudySession({
      subjectId: 'math',
      subjectName: 'Matemática',
      subjectColor: '#4f46e5',
      durationSeconds: MAX_SESSION_DURATION_SECONDS + 9_999,
      mode: 'focus',
      status: 'overtime',
      now: new Date(2026, 11, 24, 14, 0, 0),
    });
    expect(created?.durationSeconds).toBe(MAX_SESSION_DURATION_SECONDS);
  });

  it('terminates cleanly and clamps out-of-bounds years in buildMonthlyCalendarGrid', () => {
    const jan1970 = buildMonthlyCalendarGrid(1970, 1, [], 20, '1970-01-15');
    expect(jan1970.year).toBe(MIN_VALID_YEAR);
    expect(jan1970.month).toBe(1);
    expect(jan1970.weeks).toHaveLength(5);
    expect(jan1970.weeks[0]?.days[0]?.dateKey).toBe('1969-12-28');
    expect(jan1970.weeks[0]?.days[0]?.inCurrentMonth).toBe(false);
    expect(jan1970.weeks[0]?.days[4]?.dateKey).toBe('1970-01-01');
    expect(jan1970.weeks[0]?.days[4]?.inCurrentMonth).toBe(true);

    const dec2100 = buildMonthlyCalendarGrid(2100, 12, [], 20, '2100-12-15');
    expect(dec2100.year).toBe(MAX_VALID_YEAR);
    expect(dec2100.month).toBe(12);
    expect(dec2100.weeks).toHaveLength(5);
    expect(dec2100.weeks[4]?.days[6]?.dateKey).toBe('2101-01-01');
    expect(dec2100.weeks[4]?.days[6]?.inCurrentMonth).toBe(false);

    const belowMin = buildMonthlyCalendarGrid(1969, 12, [], 20, '1970-01-01');
    expect(belowMin.year).toBe(MIN_VALID_YEAR);
    expect(belowMin.weeks.length).toBeLessThanOrEqual(6);

    const aboveMax = buildMonthlyCalendarGrid(2101, 1, [], 20, '2100-12-31');
    expect(aboveMax.year).toBe(MAX_VALID_YEAR);
    expect(aboveMax.weeks.length).toBeLessThanOrEqual(6);

    expect(getWeekEndKey('1969-12-28')).toBe('1970-01-03');
    expect(getWeekEndKey('2100-12-26')).toBe('2101-01-01');
  });

  it('toggles recurring weekdays with future-only vs all scopes accurately', () => {
    const today = '2026-12-20'; // Sunday (weekday 6)
    const anchor = '2026-12-06'; // Sunday (Dec 6, Dec 13 before today)

    // Removing recurring Sunday with future-only keeps past Sundays (respecting excludedDates) and drops today + future
    const withPastExcluded: RestDaysConfig = {
      weekdays: [6],
      dates: ['2026-12-27'], // future Sunday pinned individually
      excludedDates: ['2026-12-13'], // past Sunday explicitly unmarked
    };
    const removedFuture = toggleRestWeekdayWithScope(
      withPastExcluded,
      6,
      'future-only',
      today,
      anchor,
    );
    expect(removedFuture.weekdays).toEqual([]);
    expect(removedFuture.excludedDates).toEqual([]);
    expect(removedFuture.dates).toEqual(['2026-12-06', '2026-12-27']);
    expect(isRestDay('2026-12-06', removedFuture)).toBe(true); // preserved past
    expect(isRestDay('2026-12-13', removedFuture)).toBe(false); // stayed excluded
    expect(isRestDay('2026-12-20', removedFuture)).toBe(false); // today removed
    expect(isRestDay('2026-12-27', removedFuture)).toBe(true); // individually pinned future kept
    expect(isRestDay('2027-01-03', removedFuture)).toBe(false); // unpinned future removed

    // Removing with 'future-only' preserves streak bridged by past rest Sunday
    const streakSessions = [
      makeSession({ id: 'sat', subjectId: 's', subjectName: 'S', dateKey: '2026-12-05' }),
      makeSession({ id: 'mon', subjectId: 's', subjectName: 'S', dateKey: '2026-12-07' }),
    ];
    const sundayOnly: RestDaysConfig = { weekdays: [6], dates: [], excludedDates: [] };
    expect(getStudyStreakDays(streakSessions, '2026-12-07', sundayOnly)).toBe(2);
    const sundayRemovedFuture = toggleRestWeekdayWithScope(
      sundayOnly,
      6,
      'future-only',
      '2026-12-07',
      '2026-12-06',
    );
    expect(getStudyStreakDays(streakSessions, '2026-12-07', sundayRemovedFuture)).toBe(2);
    const sundayRemovedAll = toggleRestWeekdayWithScope(
      sundayOnly,
      6,
      'all',
      '2026-12-07',
      '2026-12-06',
    );
    expect(getStudyStreakDays(streakSessions, '2026-12-07', sundayRemovedAll)).toBe(1);

    // Adding recurring Sunday with future-only excludes unpinned past Sundays (preserving past pinned dates)
    const beforeAdd: RestDaysConfig = {
      weekdays: [],
      dates: ['2026-12-06'],
      excludedDates: [],
    };
    const addedFuture = toggleRestWeekdayWithScope(beforeAdd, 6, 'future-only', today, anchor);
    expect(addedFuture).toEqual({
      weekdays: [6],
      dates: ['2026-12-06'],
      excludedDates: ['2026-12-13'],
    });
    expect(isRestDay('2026-12-06', addedFuture)).toBe(true); // individually marked past kept
    expect(isRestDay('2026-12-13', addedFuture)).toBe(false); // unpinned past stays non-rest
    expect(isRestDay('2026-12-20', addedFuture)).toBe(true); // today active
    expect(isRestDay('2026-12-27', addedFuture)).toBe(true); // future active

    // Adding with 'all' applies retroactively to past unpinned Sundays too
    const addedAll = toggleRestWeekdayWithScope(beforeAdd, 6, 'all', today, anchor);
    expect(isRestDay('2026-12-06', addedAll)).toBe(true);
    expect(isRestDay('2026-12-13', addedAll)).toBe(true);
    expect(isRestDay('2026-12-20', addedAll)).toBe(true);
  });
});
