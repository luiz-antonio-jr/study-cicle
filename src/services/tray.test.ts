import { describe, expect, it, vi } from 'vitest';
import type { TauriUnlistenFn, TrayPomodoroStatus } from '../domain/types';
import { createTrayService, TRAY_TOGGLE_POMODORO_EVENT } from './tray';

function makeStatus(overrides: Partial<TrayPomodoroStatus> = {}): TrayPomodoroStatus {
  return {
    isOpen: true,
    isRunning: true,
    isOvertime: false,
    mode: 'focus',
    clockText: '24:59',
    subjectName: 'Matemática',
    ...overrides,
  };
}

describe('createTrayService', () => {
  it('reports unavailable and no-ops cleanly when Tauri IPC is absent', async () => {
    const service = createTrayService({ invokeTauri: null, listenTauri: null });
    expect(service.isAvailable()).toBe(false);

    await expect(service.syncStatus(makeStatus())).resolves.toBeUndefined();
    await expect(service.setMinimizeToTray(false)).resolves.toBeUndefined();
    const unlisten = await service.onTogglePomodoro(vi.fn());
    expect(typeof unlisten).toBe('function');
    expect(() => unlisten()).not.toThrow();
  });

  it('deduplicates consecutive identical status payloads', async () => {
    const invokeTauri = vi.fn(async () => true);
    const service = createTrayService({ invokeTauri, listenTauri: null });
    expect(service.isAvailable()).toBe(true);

    const status = makeStatus();
    await service.syncStatus(status);
    await service.syncStatus({ ...status });
    expect(invokeTauri).toHaveBeenCalledTimes(1);
    expect(invokeTauri).toHaveBeenCalledWith('update_tray_status', { status });

    const next = makeStatus({ clockText: '24:58' });
    await service.syncStatus(next);
    expect(invokeTauri).toHaveBeenCalledTimes(2);
    expect(invokeTauri).toHaveBeenLastCalledWith('update_tray_status', { status: next });
  });

  it('swallows IPC failures gracefully for status and minimize preference', async () => {
    const invokeTauri = vi.fn(async () => {
      throw new Error('ipc unavailable');
    });
    const service = createTrayService({ invokeTauri, listenTauri: null });

    await expect(service.syncStatus(makeStatus())).resolves.toBeUndefined();
    await expect(service.setMinimizeToTray(true)).resolves.toBeUndefined();
    expect(invokeTauri).toHaveBeenCalledWith('set_minimize_to_tray', { enabled: true });
  });

  it('subscribes to tray toggle event and safely unsubscribes', async () => {
    const unlisten = vi.fn<TauriUnlistenFn>();
    let registeredHandler: (() => void) | null = null;
    const listenTauri = vi.fn(async (_event: string, handler: () => void) => {
      registeredHandler = handler;
      return unlisten;
    });
    const service = createTrayService({ invokeTauri: vi.fn(async () => true), listenTauri });
    const onToggle = vi.fn();

    const dispose = await service.onTogglePomodoro(onToggle);
    expect(listenTauri).toHaveBeenCalledWith(TRAY_TOGGLE_POMODORO_EVENT, expect.any(Function));
    expect(registeredHandler).not.toBeNull();
    if (registeredHandler) {
      (registeredHandler as () => void)();
    }
    expect(onToggle).toHaveBeenCalledTimes(1);

    dispose();
    expect(unlisten).toHaveBeenCalledTimes(1);
  });

  it('handles unlistening cleanly if listen rejects', async () => {
    const listenTauri = vi.fn(async () => {
      throw new Error('permission denied');
    });
    const service = createTrayService({ invokeTauri: vi.fn(async () => true), listenTauri });
    const dispose = await service.onTogglePomodoro(vi.fn());
    expect(() => dispose()).not.toThrow();
  });
});
