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
  getRecentSessions,
  getSessionsForWeek,
  getStudyStreakDays,
  getSubjectHistoryTotals,
  getWeekdayIndex,
  getWeekEndKey,
  getWeeklyStudySummary,
  getWeekStartKey,
  isRestDay,
  isValidDateKey,
  isWeekdayIndex,
  MAX_STORED_REST_DATES,
  MAX_STORED_SESSIONS,
  parseDateKey,
  sanitizeRestDaysConfig,
  sanitizeStudySession,
  sanitizeStudySessions,
  shiftYearMonth,
  toggleRestDate,
  toggleRestWeekday,
  toLocalDateKey,
} from './history';
import type { RestDaysConfig, StudySession } from './types';

function makeSession(
  overrides: Partial<StudySession> & Pick<StudySession, 'id' | 'subjectId' | 'subjectName'>,
): StudySession {
  return {
    subjectColor: '#4f46e5',
    durationSeconds: 1500,
    mode: 'focus',
    status: 'completed',
    dateKey: '2026-12-24',
    completedAt: '2026-12-24T14:00:00.000Z',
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

  it('computes Monday-start week boundaries accurately', () => {
    // 2026-12-24 is Thursday
    expect(getWeekStartKey('2026-12-24')).toBe('2026-12-21');
    expect(getWeekEndKey('2026-12-21')).toBe('2026-12-27');

    // Monday stays itself
    expect(getWeekStartKey('2026-12-21')).toBe('2026-12-21');
    // Sunday maps to preceding Monday
    expect(getWeekStartKey('2026-12-27')).toBe('2026-12-21');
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
      subjectId: 's1',
      subjectName: 'Matemática',
      subjectColor: '#4f46e5',
      durationSeconds: 1500,
      mode: 'focus',
      status: 'completed',
      dateKey: '2026-12-24',
      completedAt: now.toISOString(),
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
      subjectId: 'hist',
      subjectName: 'História',
      subjectColor: '#0d9488',
      durationSeconds: 1800,
      mode: 'focus',
      status: 'completed',
      dateKey: '2026-11-15',
      completedAt: localTimestamp,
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
    // Adjacent month day belonging to the same Monday-start week (2026-12-28 .. 2027-01-03)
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
    const summary = getWeeklyStudySummary(sampleSessions, '2026-12-21', 5);
    expect(summary).toEqual({
      weekStartKey: '2026-12-21',
      weekEndKey: '2026-12-27',
      totalSeconds: 13500,
      sessionsCount: 4,
      activeDaysCount: 2,
      goalSeconds: 18000,
      goalProgressPercent: 75,
    });

    const capped = getWeeklyStudySummary(sampleSessions, '2026-12-21', 1);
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

  it('builds monthly calendar grid with full Mon-Sun weeks and cross-month weekly totals', () => {
    const grid = buildMonthlyCalendarGrid(2026, 12, sampleSessions, 5, '2026-12-24');
    expect(grid.year).toBe(2026);
    expect(grid.month).toBe(12);
    expect(grid.weeks.length).toBe(5); // Dec 2026 starts Tue (Nov 30 Mon) and ends Thu (Jan 3 Sun)
    expect(grid.weeks[0]?.weekStartKey).toBe('2026-11-30');
    expect(grid.weeks[0]?.days).toHaveLength(7);
    expect(grid.weeks[4]?.weekStartKey).toBe('2026-12-28');
    expect(grid.weeks[4]?.weekEndKey).toBe('2027-01-03');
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
    expect(restDate?.status).toBe('rest');

    const missedNonRest = allDays.find((d) => d.dateKey === '2026-12-23');
    expect(missedNonRest?.isRestDay).toBe(false);
    expect(missedNonRest?.status).toBe('missed');

    const studiedRestDay = allDays.find((d) => d.dateKey === '2026-12-20');
    expect(studiedRestDay?.isRestDay).toBe(true);
    expect(studiedRestDay?.status).toBe('studied');

    const monDay = allDays.find((d) => d.dateKey === '2026-12-21');
    expect(monDay?.isRestDay).toBe(false);
    expect(monDay?.intensityLevel).toBe(4);
  });

  it('aggregates subject totals by week, month, date, or all time', () => {
    const weekTotals = getSubjectHistoryTotals(sampleSessions, { weekStartKey: '2026-12-21' });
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

  it('returns focus sessions for a Monday-start week sorted newest-first including cross-month days', () => {
    const weekDec21 = getSessionsForWeek(sampleSessions, '2026-12-21');
    expect(weekDec21.map((s) => s.id)).toEqual(['4', '3', '2', '1']);

    const crossMonthWeek = getSessionsForWeek(sampleSessions, '2026-12-28');
    expect(crossMonthWeek.map((s) => s.id)).toEqual(['5']);

    const emptyWeek = getSessionsForWeek(sampleSessions, '2026-12-07');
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
        '2026-12-26', // Saturday -> redundant because weekday 5 is rest
        '2026-12-24',
        '2026-12-22',
        '2026-12-22',
        'invalid',
      ],
      excludedDates: [
        '2026-12-22', // Tuesday -> stale because weekday 1 is not recurring
        '2026-12-27', // Sunday -> valid override
        '2026-12-27',
        '2026-02-30',
      ],
    });
    expect(sanitized).toEqual({
      weekdays: [5, 6],
      dates: ['2026-12-22', '2026-12-24'],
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

    // Toggle the same Saturday back on removes excludedDates entry
    const satRestored = toggleRestDate(satExcluded, '2026-12-26');
    expect(satRestored).toEqual({ weekdays: [5], dates: [], excludedDates: [] });

    // Add a non-recurring specific date (Thursday 2026-12-24)
    const withSpecific = toggleRestDate(satExcluded, '2026-12-24');
    expect(withSpecific.dates).toEqual(['2026-12-24']);
    expect(isRestDay('2026-12-24', withSpecific)).toBe(true);

    // Enabling Thursday (3) canonicalizes redundant date 2026-12-24
    const withThu = toggleRestWeekday(withSpecific, 3);
    expect(withThu.weekdays).toEqual([3, 5]);
    expect(withThu.dates).toEqual([]);

    // Disabling Saturday (5) cleans up excludedDates on Saturday
    const withoutSat = toggleRestWeekday(withThu, 5);
    expect(withoutSat).toEqual({ weekdays: [3], dates: [], excludedDates: [] });

    // Invalid date key is ignored
    expect(toggleRestDate(withoutSat, 'bad-date')).toBe(withoutSat);

    // Toggling off a specific non-recurring date removes it from dates
    const customOnly = toggleRestDate(initial, '2026-12-22');
    expect(customOnly.dates).toEqual(['2026-12-22']);
    expect(toggleRestDate(customOnly, '2026-12-22')).toEqual(initial);
  });
});
