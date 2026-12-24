import type {
  PomodoroCompletionInfo,
  PomodoroConfig,
  PomodoroMode,
  PomodoroSnapshot,
} from '../domain/types';
import { type AlarmService, createAlarmService } from '../services/alarm';

export interface PomodoroOptions {
  config?: Partial<PomodoroConfig>;
  alarmService?: AlarmService;
  onTick?: (snapshot: PomodoroSnapshot) => void;
  onComplete?: (info: PomodoroCompletionInfo) => void;
}

export interface PomodoroResetOptions {
  clearUnsaved?: boolean;
}

export interface PomodoroController {
  configure(nextConfig: Partial<PomodoroConfig>): void;
  setMode(nextMode: PomodoroMode): void;
  start(): void;
  pause(): void;
  reset(options?: PomodoroResetOptions): void;
  resetSession(): void;
  consumeUnsavedFocusSeconds(): number;
  discardUnsavedFocus(): void;
  getState(): PomodoroSnapshot;
  playChime(force?: boolean): void;
  destroy(): void;
}

function clampConfigValue(value: number | undefined, min: number, max: number): number | null {
  if (value === undefined) {
    return null;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return null;
  }
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function createPomodoro(options: PomodoroOptions = {}): PomodoroController {
  const onTick = options.onTick ?? (() => {});
  const onComplete = options.onComplete ?? (() => {});
  const alarmService = options.alarmService ?? createAlarmService();

  const config: PomodoroConfig = {
    focusMin: 25,
    shortBreakMin: 5,
    longBreakMin: 15,
    soundEnabled: true,
  };

  function getModeDurationMs(targetMode: PomodoroMode): number {
    if (targetMode === 'shortBreak') {
      return config.shortBreakMin * 60 * 1000;
    }
    if (targetMode === 'longBreak') {
      return config.longBreakMin * 60 * 1000;
    }
    return config.focusMin * 60 * 1000;
  }

  let mode: PomodoroMode = 'focus';
  let isRunning = false;
  let totalDurationMs = getModeDurationMs(mode);
  let remainingMs = totalDurationMs;
  let endTimestamp: number | null = null;
  let lastTickTimestamp: number | null = null;
  let intervalId: ReturnType<typeof setInterval> | null = null;
  let unsavedFocusMs = 0;
  let sessionPomodoros = 0;

  function clearTimer(): void {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }

  function consumeUnsavedFocusSeconds(): number {
    const seconds = Math.floor(unsavedFocusMs / 1000);
    if (seconds > 0) {
      unsavedFocusMs -= seconds * 1000;
    }
    return seconds;
  }

  function getState(): PomodoroSnapshot {
    const remainingSeconds = Math.ceil(remainingMs / 1000);
    const progressRatio =
      totalDurationMs > 0 ? Math.min(1, Math.max(0, 1 - remainingMs / totalDurationMs)) : 0;
    return {
      mode,
      isRunning,
      remainingMs,
      remainingSeconds,
      totalDurationMs,
      progressRatio,
      unsavedFocusSeconds: Math.floor(unsavedFocusMs / 1000),
      sessionPomodoros,
      config: { ...config },
    };
  }

  function syncClock(): boolean {
    if (!isRunning || endTimestamp === null || lastTickTimestamp === null) {
      return false;
    }
    const now = Date.now();
    const elapsed = Math.max(0, now - lastTickTimestamp);
    const consumed = Math.min(elapsed, remainingMs);

    if (mode === 'focus' && consumed > 0) {
      unsavedFocusMs += consumed;
    }

    lastTickTimestamp = now;
    remainingMs = Math.max(0, endTimestamp - now);

    if (remainingMs <= 0) {
      clearTimer();
      isRunning = false;
      endTimestamp = null;
      lastTickTimestamp = null;

      const finishedMode = mode;
      let creditedSeconds = 0;
      let suggestedNextMode: PomodoroMode = 'focus';

      if (finishedMode === 'focus') {
        creditedSeconds = consumeUnsavedFocusSeconds();
        sessionPomodoros += 1;
        suggestedNextMode = sessionPomodoros % 4 === 0 ? 'longBreak' : 'shortBreak';
      }

      void alarmService.playChime(config.soundEnabled, false);
      onTick(getState());
      onComplete({
        mode: finishedMode,
        creditedSeconds,
        suggestedNextMode,
      });
      return true;
    }

    onTick(getState());
    return false;
  }

  function configure(nextConfig: Partial<PomodoroConfig>): void {
    const focusMin = clampConfigValue(nextConfig.focusMin, 1, 120);
    const shortBreakMin = clampConfigValue(nextConfig.shortBreakMin, 1, 60);
    const longBreakMin = clampConfigValue(nextConfig.longBreakMin, 1, 90);

    if (focusMin !== null) {
      config.focusMin = focusMin;
    }
    if (shortBreakMin !== null) {
      config.shortBreakMin = shortBreakMin;
    }
    if (longBreakMin !== null) {
      config.longBreakMin = longBreakMin;
    }
    if (typeof nextConfig.soundEnabled === 'boolean') {
      config.soundEnabled = nextConfig.soundEnabled;
    }

    if (!isRunning) {
      totalDurationMs = getModeDurationMs(mode);
      remainingMs = totalDurationMs;
    }
    onTick(getState());
  }

  function pause(): void {
    if (!isRunning) {
      return;
    }
    const completed = syncClock();
    if (!completed) {
      clearTimer();
      isRunning = false;
      endTimestamp = null;
      lastTickTimestamp = null;
      onTick(getState());
    }
  }

  function start(): void {
    if (isRunning) {
      return;
    }
    alarmService.unlockAudio();
    if (remainingMs <= 0) {
      totalDurationMs = getModeDurationMs(mode);
      remainingMs = totalDurationMs;
    }
    const now = Date.now();
    isRunning = true;
    endTimestamp = now + remainingMs;
    lastTickTimestamp = now;
    clearTimer();
    intervalId = setInterval(syncClock, 250);
    onTick(getState());
  }

  function setMode(nextMode: PomodoroMode): void {
    pause();
    mode = nextMode;
    totalDurationMs = getModeDurationMs(mode);
    remainingMs = totalDurationMs;
    onTick(getState());
  }

  function reset(resetOptions?: PomodoroResetOptions): void {
    clearTimer();
    isRunning = false;
    endTimestamp = null;
    lastTickTimestamp = null;
    totalDurationMs = getModeDurationMs(mode);
    remainingMs = totalDurationMs;
    if (resetOptions?.clearUnsaved) {
      unsavedFocusMs = 0;
    }
    onTick(getState());
  }

  function resetSession(): void {
    clearTimer();
    isRunning = false;
    mode = 'focus';
    totalDurationMs = getModeDurationMs(mode);
    remainingMs = totalDurationMs;
    endTimestamp = null;
    lastTickTimestamp = null;
    unsavedFocusMs = 0;
    sessionPomodoros = 0;
    onTick(getState());
  }

  function discardUnsavedFocus(): void {
    unsavedFocusMs = 0;
    onTick(getState());
  }

  function playChime(force = false): void {
    void alarmService.playChime(config.soundEnabled, force);
  }

  function destroy(): void {
    clearTimer();
    isRunning = false;
    endTimestamp = null;
    lastTickTimestamp = null;
  }

  if (options.config) {
    configure(options.config);
  }

  return {
    configure,
    setMode,
    start,
    pause,
    reset,
    resetSession,
    consumeUnsavedFocusSeconds,
    discardUnsavedFocus,
    getState,
    playChime,
    destroy,
  };
}
