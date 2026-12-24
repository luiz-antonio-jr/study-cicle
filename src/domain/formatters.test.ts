import { describe, expect, it } from 'vitest';
import {
  formatClock,
  formatCompactDuration,
  formatDateKeyFull,
  formatDateKeyShort,
  formatDurationSeconds,
  formatMinutes,
  formatMonthYear,
  formatMultiplierValue,
  formatOvertimeClock,
  formatTimeFromIso,
  formatWeekRange,
  pad2,
  WEEKDAY_LABELS_SHORT,
} from './formatters';

describe('pad2', () => {
  it('pads single-digit non-negative integers with leading zero', () => {
    expect(pad2(0)).toBe('00');
    expect(pad2(5)).toBe('05');
    expect(pad2(9)).toBe('09');
  });

  it('preserves multi-digit integers and floors decimals', () => {
    expect(pad2(12)).toBe('12');
    expect(pad2(120)).toBe('120');
    expect(pad2(7.9)).toBe('07');
  });

  it('clamps negative values to zero', () => {
    expect(pad2(-3)).toBe('00');
  });
});

describe('formatMinutes', () => {
  it('formats zero, negative, and NaN values as 0min', () => {
    expect(formatMinutes(0)).toBe('0min');
    expect(formatMinutes(-15)).toBe('0min');
    expect(formatMinutes(Number.NaN)).toBe('0min');
  });

  it('formats values below one hour in minutes only', () => {
    expect(formatMinutes(5)).toBe('5min');
    expect(formatMinutes(59)).toBe('59min');
  });

  it('formats hours with zero-padded remainder minutes', () => {
    expect(formatMinutes(60)).toBe('1h 00min');
    expect(formatMinutes(65)).toBe('1h 05min');
    expect(formatMinutes(120)).toBe('2h 00min');
    expect(formatMinutes(135.4)).toBe('2h 15min');
  });
});

describe('formatDurationSeconds', () => {
  it('formats zero, negative, and NaN values as 0min', () => {
    expect(formatDurationSeconds(0)).toBe('0min');
    expect(formatDurationSeconds(-10)).toBe('0min');
    expect(formatDurationSeconds(Number.NaN)).toBe('0min');
  });

  it('formats sub-minute durations in seconds', () => {
    expect(formatDurationSeconds(1)).toBe('1s');
    expect(formatDurationSeconds(45)).toBe('45s');
    expect(formatDurationSeconds(59.9)).toBe('59s');
  });

  it('formats minute and hour durations using minutes formatting', () => {
    expect(formatDurationSeconds(60)).toBe('1min');
    expect(formatDurationSeconds(3599)).toBe('59min');
    expect(formatDurationSeconds(3600)).toBe('1h 00min');
    expect(formatDurationSeconds(3900)).toBe('1h 05min');
  });
});

describe('formatClock', () => {
  it('formats countdowns as MM:SS with zero padding', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(-5)).toBe('00:00');
    expect(formatClock(Number.NaN)).toBe('00:00');
    expect(formatClock(309)).toBe('05:09');
    expect(formatClock(1500)).toBe('25:00');
    expect(formatClock(7200)).toBe('120:00');
  });
});

describe('formatOvertimeClock', () => {
  it('prefixes positive elapsed overtime seconds with a plus sign', () => {
    expect(formatOvertimeClock(0)).toBe('+00:00');
    expect(formatOvertimeClock(5)).toBe('+00:05');
    expect(formatOvertimeClock(65)).toBe('+01:05');
    expect(formatOvertimeClock(-10)).toBe('+00:00');
    expect(formatOvertimeClock(Number.NaN)).toBe('+00:00');
  });
});

describe('calendar and compact duration formatters', () => {
  it('exposes Sunday-first short weekday labels in pt-BR', () => {
    expect(WEEKDAY_LABELS_SHORT).toEqual(['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']);
  });

  it('formats month/year headings in pt-BR', () => {
    expect(formatMonthYear(2026, 1)).toBe('Janeiro de 2026');
    expect(formatMonthYear(2026, 12)).toBe('Dezembro de 2026');
    expect(formatMonthYear(2026, 0)).toBe('2026');
  });

  it('formats date keys short, full, and as week ranges', () => {
    expect(formatDateKeyShort('2026-12-24')).toBe('24/12');
    expect(formatDateKeyShort('bad')).toBe('bad');
    expect(formatDateKeyFull('2026-12-24')).toBe('24 de dezembro de 2026');
    expect(formatDateKeyFull('bad')).toBe('bad');
    expect(formatWeekRange('2026-12-21', '2026-12-27')).toBe('21/12 – 27/12');
  });

  it('formats ISO timestamps as local HH:MM or --:-- on invalid input', () => {
    const localDate = new Date(2026, 11, 24, 9, 5, 0);
    expect(formatTimeFromIso(localDate.toISOString())).toBe('09:05');
    expect(formatTimeFromIso('not-a-date')).toBe('--:--');
  });

  it('formats compact durations for calendar cells', () => {
    expect(formatCompactDuration(0)).toBe('');
    expect(formatCompactDuration(-30)).toBe('');
    expect(formatCompactDuration(45)).toBe('45s');
    expect(formatCompactDuration(1500)).toBe('25m');
    expect(formatCompactDuration(3600)).toBe('1h');
    expect(formatCompactDuration(5400)).toBe('1h30');
    expect(formatCompactDuration(7500)).toBe('2h05');
  });
});

describe('formatMultiplierValue', () => {
  it('formats integers without decimal separator and decimals with pt-BR comma', () => {
    expect(formatMultiplierValue(1)).toBe('1');
    expect(formatMultiplierValue(3.0)).toBe('3');
    expect(formatMultiplierValue(1.5)).toBe('1,5');
    expect(formatMultiplierValue(2.25)).toBe('2,25');
    expect(formatMultiplierValue(2.349)).toBe('2,35');
    expect(formatMultiplierValue(1.2)).toBe('1,2');
  });

  it('falls back to 1 on non-finite values', () => {
    expect(formatMultiplierValue(Number.NaN)).toBe('1');
    expect(formatMultiplierValue(Number.POSITIVE_INFINITY)).toBe('1');
  });
});
