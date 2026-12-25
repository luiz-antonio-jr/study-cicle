import { describe, expect, it, vi } from 'vitest';
import {
  buildPomodoroNotificationContent,
  createNotificationService,
  type WebNotificationConstructor,
  type WebNotificationLike,
} from './notifications';

function createMockNotificationCtor(
  permission: NotificationPermission = 'granted',
  requestPermissionImpl?: () => Promise<NotificationPermission>,
): {
  Ctor: WebNotificationConstructor;
  instances: Array<{ title: string; options?: NotificationOptions }>;
  requestPermission: ReturnType<typeof vi.fn<() => Promise<NotificationPermission>>>;
} {
  const instances: Array<{ title: string; options?: NotificationOptions }> = [];
  const requestPermission = vi.fn<() => Promise<NotificationPermission>>(
    requestPermissionImpl ?? (async () => 'granted'),
  );

  class MockNotification implements WebNotificationLike {
    static permission: NotificationPermission = permission;
    static requestPermission = requestPermission;
    readonly title: string;
    readonly options?: NotificationOptions;

    constructor(title: string, options?: NotificationOptions) {
      this.title = title;
      this.options = options;
      instances.push({ title, options });
    }
  }

  return {
    Ctor: MockNotification,
    instances,
    requestPermission,
  };
}

describe('buildPomodoroNotificationContent', () => {
  it('builds pt-BR notification for regular focus completion with short break suggestion', () => {
    const content = buildPomodoroNotificationContent({
      mode: 'focus',
      subjectName: 'Matemática',
      creditedSeconds: 1500,
      suggestedNextMode: 'shortBreak',
      subjectGoalCompleted: false,
    });

    expect(content).toEqual({
      title: 'Bloco de foco concluído!',
      body: 'Matemática: +25min registrados. Hora de fazer uma pausa curta.',
    });
  });

  it('builds pt-BR notification for regular focus completion with long break suggestion and missing details', () => {
    expect(
      buildPomodoroNotificationContent({
        mode: 'focus',
        subjectName: 'Física',
        creditedSeconds: 0,
        suggestedNextMode: 'longBreak',
      }),
    ).toEqual({
      title: 'Bloco de foco concluído!',
      body: 'Física concluído. Hora de fazer uma pausa longa.',
    });

    expect(
      buildPomodoroNotificationContent({
        mode: 'focus',
        suggestedNextMode: 'shortBreak',
      }),
    ).toEqual({
      title: 'Bloco de foco concluído!',
      body: 'Hora de fazer uma pausa curta.',
    });
  });

  it('builds pt-BR notification when subject goal completes during focus', () => {
    expect(
      buildPomodoroNotificationContent({
        mode: 'focus',
        subjectName: 'Química',
        creditedSeconds: 60,
        subjectGoalCompleted: true,
      }),
    ).toEqual({
      title: 'Meta da matéria concluída!',
      body: 'Você concluiu a meta semanal de Química (+1min). Tempo extra em andamento.',
    });

    expect(
      buildPomodoroNotificationContent({
        mode: 'focus',
        subjectGoalCompleted: true,
      }),
    ).toEqual({
      title: 'Meta da matéria concluída!',
      body: 'Você concluiu a meta semanal. Tempo extra em andamento.',
    });
  });

  it('builds distinct pt-BR notifications for short break and long break completion', () => {
    expect(
      buildPomodoroNotificationContent({
        mode: 'shortBreak',
        subjectName: 'História',
      }),
    ).toEqual({
      title: 'Pausa curta finalizada!',
      body: 'Hora de voltar ao foco em História.',
    });

    expect(
      buildPomodoroNotificationContent({
        mode: 'shortBreak',
      }),
    ).toEqual({
      title: 'Pausa curta finalizada!',
      body: 'Hora de voltar ao foco.',
    });

    expect(
      buildPomodoroNotificationContent({
        mode: 'longBreak',
        subjectName: 'Biologia',
      }),
    ).toEqual({
      title: 'Pausa longa finalizada!',
      body: 'Descanso concluído! Pronto para retomar Biologia.',
    });

    expect(
      buildPomodoroNotificationContent({
        mode: 'longBreak',
      }),
    ).toEqual({
      title: 'Pausa longa finalizada!',
      body: 'Descanso concluído! Hora de voltar ao foco.',
    });
  });
});

describe('createNotificationService', () => {
  it('does not notify when disabled or when title is blank', async () => {
    const invokeTauri = vi.fn(async () => true);
    const web = createMockNotificationCtor('granted');
    const service = createNotificationService({ invokeTauri, NotificationCtor: web.Ctor });

    expect(await service.notify({ title: 'Teste', body: 'Corpo' }, false)).toBe(false);
    expect(await service.notify({ title: '   ', body: 'Corpo' }, true)).toBe(false);
    expect(invokeTauri).not.toHaveBeenCalled();
    expect(web.instances).toHaveLength(0);
  });

  it('uses Tauri native notification command when available and returns true', async () => {
    const invokeTauri = vi.fn(async () => true);
    const web = createMockNotificationCtor('granted');
    const service = createNotificationService({ invokeTauri, NotificationCtor: web.Ctor });

    expect(service.isDesktopRuntime()).toBe(true);
    expect(service.getPermissionStatus()).toBe('native');
    expect(await service.requestPermission()).toBe('native');

    const sent = await service.notifyPomodoroComplete(
      {
        mode: 'focus',
        subjectName: 'Português',
        creditedSeconds: 1500,
        suggestedNextMode: 'shortBreak',
      },
      true,
    );

    expect(sent).toBe(true);
    expect(invokeTauri).toHaveBeenCalledWith('send_notification', {
      title: 'Bloco de foco concluído!',
      body: 'Português: +25min registrados. Hora de fazer uma pausa curta.',
    });
    expect(web.instances).toHaveLength(0);
  });

  it('falls back to Web Notifications API when Tauri returns false or throws', async () => {
    const invokeFalse = vi.fn(async () => false);
    const web1 = createMockNotificationCtor('granted');
    const service1 = createNotificationService({
      invokeTauri: invokeFalse,
      NotificationCtor: web1.Ctor,
    });

    expect(await service1.notify({ title: 'Aviso', body: 'Detalhes' }, true)).toBe(true);
    expect(web1.instances).toEqual([
      { title: 'Aviso', options: { body: 'Detalhes', tag: 'study-cycle-pomodoro' } },
    ]);

    const invokeThrows = vi.fn(async () => {
      throw new Error('ipc failed');
    });
    const web2 = createMockNotificationCtor('granted');
    const service2 = createNotificationService({
      invokeTauri: invokeThrows,
      NotificationCtor: web2.Ctor,
    });

    expect(await service2.notify({ title: 'Aviso 2', body: 'Detalhes 2' }, true)).toBe(true);
    expect(web2.instances).toHaveLength(1);
  });

  it('never auto-requests web permission during notify and handles denied/unsupported safely', async () => {
    const webDefault = createMockNotificationCtor('default');
    const serviceDefault = createNotificationService({
      invokeTauri: null,
      NotificationCtor: webDefault.Ctor,
    });
    expect(serviceDefault.getPermissionStatus()).toBe('default');
    expect(await serviceDefault.notify({ title: 'Teste', body: 'Corpo' }, true)).toBe(false);
    expect(webDefault.requestPermission).not.toHaveBeenCalled();
    expect(webDefault.instances).toHaveLength(0);

    const webDenied = createMockNotificationCtor('denied');
    const serviceDenied = createNotificationService({
      invokeTauri: null,
      NotificationCtor: webDenied.Ctor,
    });
    expect(serviceDenied.getPermissionStatus()).toBe('denied');
    expect(await serviceDenied.requestPermission()).toBe('denied');
    expect(webDenied.requestPermission).not.toHaveBeenCalled();
    expect(await serviceDenied.notify({ title: 'Teste', body: 'Corpo' }, true)).toBe(false);

    const serviceUnsupported = createNotificationService({
      invokeTauri: null,
      NotificationCtor: null,
    });
    expect(serviceUnsupported.getPermissionStatus()).toBe('unsupported');
    expect(await serviceUnsupported.requestPermission()).toBe('unsupported');
    expect(await serviceUnsupported.notify({ title: 'Teste', body: 'Corpo' }, true)).toBe(false);
  });

  it('requests web notification permission on explicit call and handles rejections safely', async () => {
    const webGranted = createMockNotificationCtor('default', async () => 'granted');
    const service = createNotificationService({
      invokeTauri: null,
      NotificationCtor: webGranted.Ctor,
    });
    expect(await service.requestPermission()).toBe('granted');
    expect(webGranted.requestPermission).toHaveBeenCalledTimes(1);

    const webReject = createMockNotificationCtor('default', async () => {
      throw new Error('blocked');
    });
    const serviceReject = createNotificationService({
      invokeTauri: null,
      NotificationCtor: webReject.Ctor,
    });
    expect(await serviceReject.requestPermission()).toBe('default');
  });

  it('reports non-desktop runtime and uses web fallback outside Tauri without injected invoke', async () => {
    const web = createMockNotificationCtor('granted');
    const service = createNotificationService({ NotificationCtor: web.Ctor });

    expect(service.isDesktopRuntime()).toBe(false);
    expect(service.getPermissionStatus()).toBe('granted');
    expect(await service.notify({ title: 'Aviso web', body: 'Sem Tauri' }, true)).toBe(true);
    expect(web.instances).toHaveLength(1);
  });

  it('returns false when Web Notification constructor throws', async () => {
    class ThrowingNotification implements WebNotificationLike {
      static permission: NotificationPermission = 'granted';
      static requestPermission = async (): Promise<NotificationPermission> => 'granted';
      constructor() {
        throw new Error('not allowed in context');
      }
    }

    const service = createNotificationService({
      invokeTauri: null,
      NotificationCtor: ThrowingNotification,
    });
    expect(await service.notify({ title: 'Teste', body: 'Corpo' }, true)).toBe(false);
  });
});
