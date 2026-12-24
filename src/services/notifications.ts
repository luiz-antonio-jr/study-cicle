import { formatDurationSeconds } from '../domain/formatters';
import type { PomodoroMode } from '../domain/types';

export interface NotificationPayload {
  readonly title: string;
  readonly body: string;
}

export type NotificationPermissionStatus =
  'native' | 'granted' | 'denied' | 'default' | 'unsupported';

export interface PomodoroNotificationParams {
  mode: PomodoroMode;
  subjectName?: string;
  creditedSeconds?: number;
  suggestedNextMode?: PomodoroMode;
  subjectGoalCompleted?: boolean;
}

export type WebNotificationLike = object;

export interface WebNotificationConstructor {
  readonly permission: NotificationPermission;
  requestPermission(): Promise<NotificationPermission>;
  new (title: string, options?: NotificationOptions): WebNotificationLike;
}

export interface NotificationService {
  isDesktopRuntime(): boolean;
  getPermissionStatus(): NotificationPermissionStatus;
  requestPermission(): Promise<NotificationPermissionStatus>;
  notify(payload: NotificationPayload, enabled: boolean): Promise<boolean>;
  notifyPomodoroComplete(params: PomodoroNotificationParams, enabled: boolean): Promise<boolean>;
}

export interface NotificationServiceDeps {
  invokeTauri?: ((command: string, args?: Record<string, unknown>) => Promise<unknown>) | null;
  NotificationCtor?: WebNotificationConstructor | null;
}

const NOTIFICATION_TAG = 'study-cycle-pomodoro';

function getDefaultTauriInvoke():
  | ((command: string, args?: Record<string, unknown>) => Promise<unknown>)
  | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const invoke = window.__TAURI__?.core?.invoke;
  return typeof invoke === 'function' ? (command, args) => invoke(command, args) : null;
}

function getDefaultNotificationCtor(): WebNotificationConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const ctor = (window as Window & { Notification?: WebNotificationConstructor }).Notification;
  return typeof ctor === 'function' ? ctor : null;
}

export function buildPomodoroNotificationContent(
  params: PomodoroNotificationParams,
): NotificationPayload {
  const subjectName = params.subjectName?.trim() ?? '';
  const creditedSeconds =
    typeof params.creditedSeconds === 'number' && Number.isFinite(params.creditedSeconds)
      ? Math.max(0, Math.floor(params.creditedSeconds))
      : 0;

  if (params.mode === 'focus') {
    if (params.subjectGoalCompleted) {
      const durationSuffix =
        creditedSeconds > 0 ? ` (+${formatDurationSeconds(creditedSeconds)})` : '';
      const subjectPart = subjectName ? ` de ${subjectName}` : '';
      return {
        title: 'Meta da matéria concluída!',
        body: `Você concluiu a meta semanal${subjectPart}${durationSuffix}. Tempo extra em andamento.`,
      };
    }

    const nextBreakText =
      params.suggestedNextMode === 'longBreak'
        ? 'Hora de fazer uma pausa longa.'
        : 'Hora de fazer uma pausa curta.';

    let prefix = '';
    if (subjectName && creditedSeconds > 0) {
      prefix = `${subjectName}: +${formatDurationSeconds(creditedSeconds)} registrados. `;
    } else if (subjectName) {
      prefix = `${subjectName} concluído. `;
    } else if (creditedSeconds > 0) {
      prefix = `+${formatDurationSeconds(creditedSeconds)} registrados. `;
    }

    return {
      title: 'Bloco de foco concluído!',
      body: `${prefix}${nextBreakText}`,
    };
  }

  if (params.mode === 'longBreak') {
    return {
      title: 'Pausa longa finalizada!',
      body: subjectName
        ? `Descanso concluído! Pronto para retomar ${subjectName}.`
        : 'Descanso concluído! Hora de voltar ao foco.',
    };
  }

  return {
    title: 'Pausa curta finalizada!',
    body: subjectName ? `Hora de voltar ao foco em ${subjectName}.` : 'Hora de voltar ao foco.',
  };
}

export function createNotificationService(deps: NotificationServiceDeps = {}): NotificationService {
  function resolveTauriInvoke():
    | ((command: string, args?: Record<string, unknown>) => Promise<unknown>)
    | null {
    return deps.invokeTauri !== undefined ? deps.invokeTauri : getDefaultTauriInvoke();
  }

  function resolveNotificationCtor(): WebNotificationConstructor | null {
    return deps.NotificationCtor !== undefined
      ? deps.NotificationCtor
      : getDefaultNotificationCtor();
  }

  function isDesktopRuntime(): boolean {
    return resolveTauriInvoke() !== null;
  }

  function getPermissionStatus(): NotificationPermissionStatus {
    if (isDesktopRuntime()) {
      return 'native';
    }
    const Ctor = resolveNotificationCtor();
    if (!Ctor) {
      return 'unsupported';
    }
    return Ctor.permission;
  }

  async function requestPermission(): Promise<NotificationPermissionStatus> {
    if (isDesktopRuntime()) {
      return 'native';
    }
    const Ctor = resolveNotificationCtor();
    if (!Ctor) {
      return 'unsupported';
    }
    const current = Ctor.permission;
    if (current === 'granted' || current === 'denied') {
      return current;
    }
    try {
      return await Ctor.requestPermission();
    } catch {
      return Ctor.permission;
    }
  }

  async function notify(payload: NotificationPayload, enabled: boolean): Promise<boolean> {
    if (!enabled) {
      return false;
    }
    const title = payload.title.trim();
    if (!title) {
      return false;
    }
    const body = payload.body.trim();

    const invokeTauri = resolveTauriInvoke();
    if (invokeTauri) {
      try {
        const sent = await invokeTauri('send_notification', { title, body });
        if (sent) {
          return true;
        }
      } catch {
        // Fall through to Web Notifications API fallback
      }
    }

    const Ctor = resolveNotificationCtor();
    if (Ctor?.permission !== 'granted') {
      return false;
    }

    try {
      new Ctor(title, { body, tag: NOTIFICATION_TAG });
      return true;
    } catch {
      return false;
    }
  }

  async function notifyPomodoroComplete(
    params: PomodoroNotificationParams,
    enabled: boolean,
  ): Promise<boolean> {
    if (!enabled) {
      return false;
    }
    return notify(buildPomodoroNotificationContent(params), true);
  }

  return {
    isDesktopRuntime,
    getPermissionStatus,
    requestPermission,
    notify,
    notifyPomodoroComplete,
  };
}
