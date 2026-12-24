import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlarmService } from '../services/alarm';
import { createPomodoro } from './timer';

function createMockAlarm(): AlarmService {
  return {
    unlockAudio: vi.fn(),
    playChime: vi.fn(async () => {}),
  };
}

describe('createPomodoro', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('initializes with default focus duration and idle state', () => {
    const alarm = createMockAlarm();
    const timer = createPomodoro({ alarmService: alarm });
    expect(timer.getState()).toEqual({
      mode: 'focus',
      isRunning: false,
      isOvertime: false,
      overtimeMs: 0,
      overtimeSeconds: 0,
      remainingMs: 25 * 60 * 1000,
      remainingSeconds: 25 * 60,
      totalDurationMs: 25 * 60 * 1000,
      progressRatio: 0,
      unsavedFocusSeconds: 0,
      sessionPomodoros: 0,
      config: {
        focusMin: 25,
        shortBreakMin: 5,
        longBreakMin: 15,
        soundEnabled: true,
        notificationsEnabled: true,
      },
    });
  });

  it('starts, pauses, and resumes while preserving remaining time and unsaved focus', () => {
    const alarm = createMockAlarm();
    const onTick = vi.fn();
    const timer = createPomodoro({
      config: { focusMin: 1, shortBreakMin: 1, longBreakMin: 2, soundEnabled: true },
      alarmService: alarm,
      onTick,
    });

    timer.start();
    expect(alarm.unlockAudio).toHaveBeenCalledTimes(1);
    expect(timer.getState().isRunning).toBe(true);

    vi.advanceTimersByTime(10_500);
    timer.pause();

    const paused = timer.getState();
    expect(paused.isRunning).toBe(false);
    expect(paused.remainingSeconds).toBe(50);
    expect(paused.unsavedFocusSeconds).toBe(10);

    // Consuming whole seconds preserves the 500ms remainder
    expect(timer.consumeUnsavedFocusSeconds()).toBe(10);
    expect(timer.getState().unsavedFocusSeconds).toBe(0);

    timer.start();
    vi.advanceTimersByTime(1_600);
    timer.pause();
    expect(timer.getState().unsavedFocusSeconds).toBe(2);

    timer.discardUnsavedFocus();
    expect(timer.getState().unsavedFocusSeconds).toBe(0);
    expect(onTick).toHaveBeenCalled();
  });

  it('does not accumulate unsaved focus seconds during break modes', () => {
    const alarm = createMockAlarm();
    const timer = createPomodoro({
      config: { focusMin: 1, shortBreakMin: 1, longBreakMin: 2, soundEnabled: true },
      alarmService: alarm,
    });

    timer.setMode('shortBreak');
    timer.start();
    vi.advanceTimersByTime(15_000);
    timer.pause();

    expect(timer.getState().unsavedFocusSeconds).toBe(0);
  });

  it('completes focus blocks, plays chime, and suggests longBreak on every 4th pomodoro', () => {
    const alarm = createMockAlarm();
    const onComplete = vi.fn();
    const timer = createPomodoro({
      config: { focusMin: 1, shortBreakMin: 1, longBreakMin: 2, soundEnabled: true },
      alarmService: alarm,
      onComplete,
    });

    for (let i = 1; i <= 4; i += 1) {
      timer.setMode('focus');
      timer.start();
      vi.advanceTimersByTime(60_000);
      expect(onComplete).toHaveBeenLastCalledWith({
        mode: 'focus',
        creditedSeconds: 60,
        suggestedNextMode: i === 4 ? 'longBreak' : 'shortBreak',
      });
      expect(timer.getState().sessionPomodoros).toBe(i);
      expect(timer.getState().isRunning).toBe(true);
      expect(timer.getState().isOvertime).toBe(true);
      expect(timer.getState().overtimeSeconds).toBe(0);
      expect(timer.getState().remainingSeconds).toBe(0);
    }

    expect(alarm.playChime).toHaveBeenCalledTimes(4);

    // Completing a break suggests returning to focus and stops normally
    timer.setMode('shortBreak');
    timer.start();
    vi.advanceTimersByTime(60_000);
    expect(onComplete).toHaveBeenLastCalledWith({
      mode: 'shortBreak',
      creditedSeconds: 0,
      suggestedNextMode: 'focus',
    });
    expect(timer.getState().isRunning).toBe(false);
    expect(timer.getState().isOvertime).toBe(false);
  });

  it('continues counting overtime past 00:00 and accumulates unsaved focus seconds', () => {
    const alarm = createMockAlarm();
    const onComplete = vi.fn();
    const timer = createPomodoro({
      config: { focusMin: 1, shortBreakMin: 1, longBreakMin: 2, soundEnabled: true },
      alarmService: alarm,
      onComplete,
    });

    timer.start();
    vi.advanceTimersByTime(60_000);
    vi.advanceTimersByTime(15_500);

    const state = timer.getState();
    expect(state.isRunning).toBe(true);
    expect(state.isOvertime).toBe(true);
    expect(state.overtimeSeconds).toBe(15);
    expect(state.unsavedFocusSeconds).toBe(15);
    expect(state.remainingSeconds).toBe(0);
    expect(state.progressRatio).toBe(1);
    expect(state.sessionPomodoros).toBe(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(alarm.playChime).toHaveBeenCalledTimes(1);
  });

  it('pauses and resumes during overtime without resetting elapsed overtime', () => {
    const alarm = createMockAlarm();
    const timer = createPomodoro({
      config: { focusMin: 1, shortBreakMin: 1, longBreakMin: 2, soundEnabled: true },
      alarmService: alarm,
    });

    timer.start();
    vi.advanceTimersByTime(60_000);
    vi.advanceTimersByTime(12_000);
    timer.pause();

    expect(timer.getState().isRunning).toBe(false);
    expect(timer.getState().isOvertime).toBe(true);
    expect(timer.getState().overtimeSeconds).toBe(12);

    vi.advanceTimersByTime(10_000);
    expect(timer.getState().overtimeSeconds).toBe(12);

    timer.start();
    vi.advanceTimersByTime(8_000);
    expect(timer.getState().isRunning).toBe(true);
    expect(timer.getState().isOvertime).toBe(true);
    expect(timer.getState().overtimeSeconds).toBe(20);
    expect(timer.getState().unsavedFocusSeconds).toBe(20);
  });

  it('clears overtime state on reset, setMode, resetSession, and stopOvertime', () => {
    const alarm = createMockAlarm();
    const timer = createPomodoro({
      config: { focusMin: 1, shortBreakMin: 1, longBreakMin: 2, soundEnabled: true },
      alarmService: alarm,
    });

    timer.start();
    vi.advanceTimersByTime(65_000);
    expect(timer.getState().isOvertime).toBe(true);

    timer.reset({ clearUnsaved: true });
    expect(timer.getState().isOvertime).toBe(false);
    expect(timer.getState().overtimeMs).toBe(0);
    expect(timer.getState().overtimeSeconds).toBe(0);

    timer.start();
    vi.advanceTimersByTime(65_000);
    timer.setMode('shortBreak');
    expect(timer.getState().isOvertime).toBe(false);
    expect(timer.getState().overtimeMs).toBe(0);
    expect(timer.getState().overtimeSeconds).toBe(0);

    timer.setMode('focus');
    timer.start();
    vi.advanceTimersByTime(65_000);
    timer.resetSession();
    expect(timer.getState().isOvertime).toBe(false);
    expect(timer.getState().overtimeMs).toBe(0);
    expect(timer.getState().overtimeSeconds).toBe(0);

    timer.start();
    vi.advanceTimersByTime(65_000);
    timer.stopOvertime();
    expect(timer.getState().isRunning).toBe(false);
    expect(timer.getState().isOvertime).toBe(false);
    expect(timer.getState().overtimeMs).toBe(0);
    expect(timer.getState().overtimeSeconds).toBe(0);
  });

  it('clamps configure values and updates remainingMs only while stopped', () => {
    const alarm = createMockAlarm();
    const timer = createPomodoro({ alarmService: alarm });

    timer.configure({ focusMin: 999, shortBreakMin: 0, longBreakMin: 500, soundEnabled: false });
    expect(timer.getState().config).toEqual({
      focusMin: 120,
      shortBreakMin: 1,
      longBreakMin: 90,
      soundEnabled: false,
      notificationsEnabled: true,
    });
    expect(timer.getState().remainingSeconds).toBe(120 * 60);

    timer.configure({ focusMin: 10, shortBreakMin: 3, longBreakMin: 20, soundEnabled: true });
    expect(timer.getState().remainingSeconds).toBe(10 * 60);

    timer.start();
    vi.advanceTimersByTime(5_000);
    timer.configure({ focusMin: 40 });
    expect(timer.getState().config.focusMin).toBe(40);
    expect(timer.getState().totalDurationMs).toBe(10 * 60 * 1000);
    timer.destroy();
  });

  it('supports reset with optional clearUnsaved and full resetSession', () => {
    const alarm = createMockAlarm();
    const timer = createPomodoro({
      config: { focusMin: 1, shortBreakMin: 1, longBreakMin: 2, soundEnabled: true },
      alarmService: alarm,
    });

    timer.start();
    vi.advanceTimersByTime(5_000);
    timer.reset({ clearUnsaved: false });
    expect(timer.getState().remainingSeconds).toBe(60);
    expect(timer.getState().unsavedFocusSeconds).toBe(5);

    timer.reset({ clearUnsaved: true });
    expect(timer.getState().unsavedFocusSeconds).toBe(0);

    timer.start();
    vi.advanceTimersByTime(60_000);
    expect(timer.getState().sessionPomodoros).toBe(1);
    timer.setMode('shortBreak');
    timer.resetSession();
    expect(timer.getState().mode).toBe('focus');
    expect(timer.getState().sessionPomodoros).toBe(0);
    expect(timer.getState().unsavedFocusSeconds).toBe(0);
  });
});
