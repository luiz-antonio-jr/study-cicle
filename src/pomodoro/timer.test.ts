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
      expect(timer.getState().isRunning).toBe(false);
    }

    expect(alarm.playChime).toHaveBeenCalledTimes(4);

    // Completing a break suggests returning to focus
    timer.setMode('shortBreak');
    timer.start();
    vi.advanceTimersByTime(60_000);
    expect(onComplete).toHaveBeenLastCalledWith({
      mode: 'shortBreak',
      creditedSeconds: 0,
      suggestedNextMode: 'focus',
    });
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
