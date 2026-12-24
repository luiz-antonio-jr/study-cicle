import type { TauriUnlistenFn, TrayPomodoroStatus } from '../domain/types';

export const TRAY_TOGGLE_POMODORO_EVENT = 'tray-toggle-pomodoro';

export interface TrayService {
  isAvailable(): boolean;
  syncStatus(status: TrayPomodoroStatus): Promise<void>;
  setMinimizeToTray(enabled: boolean): Promise<void>;
  onTogglePomodoro(handler: () => void): Promise<TauriUnlistenFn>;
}

export interface TrayServiceDeps {
  invokeTauri?: ((command: string, args?: Record<string, unknown>) => Promise<unknown>) | null;
  listenTauri?: ((event: string, handler: () => void) => Promise<TauriUnlistenFn>) | null;
}

function getDefaultTauriInvoke():
  | ((command: string, args?: Record<string, unknown>) => Promise<unknown>)
  | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const invoke = window.__TAURI__?.core?.invoke;
  return typeof invoke === 'function' ? (command, args) => invoke(command, args) : null;
}

function getDefaultTauriListen():
  | ((event: string, handler: () => void) => Promise<TauriUnlistenFn>)
  | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const listen = window.__TAURI__?.event?.listen;
  return typeof listen === 'function' ? (event, handler) => listen(event, () => handler()) : null;
}

function serializeStatus(status: TrayPomodoroStatus): string {
  return JSON.stringify([
    status.isOpen,
    status.isRunning,
    status.isOvertime,
    status.mode,
    status.clockText,
    status.subjectName,
  ]);
}

export function createTrayService(deps: TrayServiceDeps = {}): TrayService {
  let lastSerializedStatus: string | null = null;

  function resolveInvoke():
    | ((command: string, args?: Record<string, unknown>) => Promise<unknown>)
    | null {
    return deps.invokeTauri !== undefined ? deps.invokeTauri : getDefaultTauriInvoke();
  }

  function resolveListen():
    | ((event: string, handler: () => void) => Promise<TauriUnlistenFn>)
    | null {
    return deps.listenTauri !== undefined ? deps.listenTauri : getDefaultTauriListen();
  }

  function isAvailable(): boolean {
    return resolveInvoke() !== null;
  }

  async function syncStatus(status: TrayPomodoroStatus): Promise<void> {
    const invoke = resolveInvoke();
    if (!invoke) {
      return;
    }
    const serialized = serializeStatus(status);
    if (serialized === lastSerializedStatus) {
      return;
    }
    lastSerializedStatus = serialized;
    try {
      await invoke('update_tray_status', { status });
    } catch {
      // Ignore tray IPC errors outside supported desktop environments
    }
  }

  async function setMinimizeToTray(enabled: boolean): Promise<void> {
    const invoke = resolveInvoke();
    if (!invoke) {
      return;
    }
    try {
      await invoke('set_minimize_to_tray', { enabled });
    } catch {
      // Ignore tray IPC errors outside supported desktop environments
    }
  }

  async function onTogglePomodoro(handler: () => void): Promise<TauriUnlistenFn> {
    const listen = resolveListen();
    if (!listen) {
      return () => {};
    }
    try {
      const unlisten = await listen(TRAY_TOGGLE_POMODORO_EVENT, handler);
      return () => {
        try {
          unlisten();
        } catch {
          // Ignore cleanup errors
        }
      };
    } catch {
      return () => {};
    }
  }

  return {
    isAvailable,
    syncStatus,
    setMinimizeToTray,
    onTogglePomodoro,
  };
}
