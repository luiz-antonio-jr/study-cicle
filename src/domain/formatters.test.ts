import { describe, expect, it } from 'vitest';
import {
  formatClock,
  formatDurationSeconds,
  formatMinutes,
  formatOvertimeClock,
  pad2,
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
