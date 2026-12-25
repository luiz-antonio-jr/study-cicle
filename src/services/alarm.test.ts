import { describe, expect, it, vi } from 'vitest';
import { ALARM_NOTES, buildAlarmWavDataUrl, createAlarmService } from './alarm';

describe('buildAlarmWavDataUrl', () => {
  it('generates a valid RIFF/WAVE base64 data URL', () => {
    const url = buildAlarmWavDataUrl();
    expect(url.startsWith('data:audio/wav;base64,')).toBe(true);
    expect(ALARM_NOTES.length).toBe(6);

    const base64 = url.slice('data:audio/wav;base64,'.length);
    const binary = atob(base64);
    expect(binary.slice(0, 4)).toBe('RIFF');
    expect(binary.slice(8, 12)).toBe('WAVE');
    expect(binary.slice(12, 16)).toBe('fmt ');
    expect(binary.slice(36, 40)).toBe('data');
    expect(binary.length).toBeGreaterThan(44);
  });
});

describe('createAlarmService', () => {
  it('does not play when sound is disabled and force is false', async () => {
    const invoke = vi.fn(async () => true);
    const playFallback = vi.fn();
    const service = createAlarmService({ invokeTauri: invoke, playWebAudio: playFallback });

    await service.playChime(false, false);

    expect(invoke).not.toHaveBeenCalled();
    expect(playFallback).not.toHaveBeenCalled();
  });

  it('plays when force is true even if sound is disabled', async () => {
    const invoke = vi.fn(async () => true);
    const playFallback = vi.fn();
    const service = createAlarmService({ invokeTauri: invoke, playWebAudio: playFallback });

    await service.playChime(false, true);

    expect(invoke).toHaveBeenCalledWith('play_alarm');
    expect(playFallback).not.toHaveBeenCalled();
  });

  it('does not call Web Audio fallback when Tauri native alarm returns true', async () => {
    const invoke = vi.fn(async () => true);
    const playWebAudio = vi.fn();
    const service = createAlarmService({ invokeTauri: invoke, playWebAudio });

    await service.playChime(true);

    expect(invoke).toHaveBeenCalledWith('play_alarm');
    expect(playWebAudio).not.toHaveBeenCalled();
  });

  it('falls back to Web Audio when Tauri alarm returns false or rejects', async () => {
    const playWebAudio = vi.fn();

    const falseService = createAlarmService({
      invokeTauri: vi.fn(async () => false),
      playWebAudio,
    });
    await falseService.playChime(true);
    expect(playWebAudio).toHaveBeenCalledTimes(1);

    const rejectService = createAlarmService({
      invokeTauri: vi.fn(async () => {
        throw new Error('bridge error');
      }),
      playWebAudio,
    });
    await rejectService.playChime(true);
    expect(playWebAudio).toHaveBeenCalledTimes(2);
  });

  it('falls back to HTMLAudio when AudioContext is unavailable', async () => {
    const playAudio = vi.fn(async () => {});
    class MockAudio {
      volume = 1;
      src: string;
      constructor(src: string) {
        this.src = src;
      }
      play = playAudio;
    }

    const service = createAlarmService({
      getAudioContextCtor: () => undefined,
      AudioCtor: MockAudio as unknown as typeof Audio,
    });

    await service.playChime(true);

    expect(playAudio).toHaveBeenCalledTimes(1);
  });

  it('falls back to Web Audio cleanly when running outside Tauri without injected invoke', async () => {
    const playWebAudio = vi.fn();
    const service = createAlarmService({ playWebAudio });

    await service.playChime(true);

    expect(playWebAudio).toHaveBeenCalledTimes(1);
  });

  it('does not throw during unlockAudio when audio APIs are missing', () => {
    const service = createAlarmService({
      getAudioContextCtor: () => undefined,
    });
    expect(() => service.unlockAudio()).not.toThrow();
  });
});
