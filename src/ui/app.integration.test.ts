import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BACEN_SYLLABUS_JSON } from '../domain/__fixtures__/bacen-syllabus';
import { MAX_STORED_SUBJECTS, STORAGE_KEY } from '../services/storage';
import { type AppController, createApp } from './app';

function loadIndexBodyMarkup(): string {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
  const match = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (!match?.[1]) {
    throw new Error('Could not find <body> markup in index.html');
  }
  return match[1].replace(/<script[\s\S]*?<\/script>/gi, '');
}

function getRequiredElement<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) {
    throw new Error(`Missing element: ${selector}`);
  }
  return el;
}

function toggleWeekdayWithModal(selector: string, scope: 'all' | 'future-only' = 'all'): void {
  getRequiredElement<HTMLButtonElement>(selector).click();
  const confirmId = scope === 'all' ? '#btn-rest-weekday-all' : '#btn-rest-weekday-future-only';
  getRequiredElement<HTMLButtonElement>(confirmId).click();
}

describe('app integration flows', () => {
  let app: AppController | null = null;
  const bodyMarkup = loadIndexBodyMarkup();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T12:00:00.000Z'));
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.title = 'Ciclo de Estudos';
    document.body.innerHTML = bodyMarkup;
  });

  afterEach(() => {
    app?.destroy();
    app = null;
    vi.useRealTimers();
  });

  it('validates weekly hours, applies preset chips, and advances to step 2', () => {
    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    const input = getRequiredElement<HTMLInputElement>('#weekly-hours-input');
    const error = getRequiredElement<HTMLElement>('#hours-error');
    const form = getRequiredElement<HTMLFormElement>('#hours-form');
    const preset10 = getRequiredElement<HTMLButtonElement>('[data-hours-preset="10"]');

    preset10.click();
    expect(input.value).toBe('10');
    expect(preset10.classList.contains('active')).toBe(true);

    input.value = '0.2';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(error.classList.contains('hidden')).toBe(false);
    expect(error.textContent).toBe('Informe um valor entre 0,5 e 168 horas semanais.');

    input.value = '12,5';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(error.classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#step-subjects').classList.contains('hidden')).toBe(false);

    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      step: string;
      profiles: Array<{ weeklyHours: number }>;
    };
    expect(persisted.step).toBe('subjects');
    expect(persisted.profiles[0]?.weeklyHours).toBe(12.5);
  });

  it('manages subjects: validates empty/duplicate names, updates difficulty/weight, and removes', () => {
    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    const hoursInput = getRequiredElement<HTMLInputElement>('#weekly-hours-input');
    hoursInput.value = '10';
    getRequiredElement<HTMLFormElement>('#hours-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );

    const nameInput = getRequiredElement<HTMLInputElement>('#subject-name-input');
    const subjectForm = getRequiredElement<HTMLFormElement>('#subject-form');
    const subjectError = getRequiredElement<HTMLElement>('#subject-error');
    const goDashboardBtn = getRequiredElement<HTMLButtonElement>('#btn-go-dashboard');

    // Empty name validation
    nameInput.value = '   ';
    subjectForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(subjectError.textContent).toBe('Digite o nome da matéria antes de adicionar.');
    expect(goDashboardBtn.disabled).toBe(true);

    // Add first subject
    nameInput.value = 'Matemática';
    subjectForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(getRequiredElement('#setup-subject-count').textContent).toBe('1');
    expect(goDashboardBtn.disabled).toBe(false);

    // Duplicate validation (case-insensitive)
    nameInput.value = 'matemática';
    subjectForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(subjectError.textContent).toBe('Essa matéria já está na sua lista.');

    // Add second subject
    nameInput.value = 'História';
    subjectForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(getRequiredElement('#setup-subject-count').textContent).toBe('2');

    // Change first subject difficulty to hard and weight to 3
    const rows = document.querySelectorAll('.setup-subject-row');
    expect(rows.length).toBe(2);
    const firstRow = rows[0];
    const hardBtn = firstRow?.querySelector<HTMLButtonElement>(
      '.inline-diff-btn[data-difficulty="hard"]',
    );
    const weight3Btn = firstRow?.querySelector<HTMLButtonElement>(
      '.inline-weight-btn[data-weight="3"]',
    );
    hardBtn?.click();
    weight3Btn?.click();

    const updatedFirstPreview = document.querySelector(
      '.setup-subject-row .setup-subject-preview strong',
    );
    // 10h = 600min; Math score = 3*3 = 9, History score = 2*1 = 2; Math = floor(600*9/11) = 491min (8h 11min)
    expect(updatedFirstPreview?.textContent).toBe('8h 11min');

    // Remove both subjects and verify dashboard button disables again
    const removeButtons = document.querySelectorAll<HTMLButtonElement>(
      '.setup-subject-row .icon-btn.danger',
    );
    removeButtons[0]?.click();
    expect(getRequiredElement('#setup-subject-count').textContent).toBe('1');
    document.querySelector<HTMLButtonElement>('.setup-subject-row .icon-btn.danger')?.click();
    expect(getRequiredElement('#setup-subject-count').textContent).toBe('0');
    expect(goDashboardBtn.disabled).toBe(true);
  });

  it('renders dashboard KPIs and handles reset-week confirmation bar', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 10,
        subjects: [
          {
            id: 's1',
            name: 'Física',
            difficulty: 'hard',
            weight: 2,
            studiedSeconds: 3600,
            completedPomodoros: 2,
            color: '#4f46e5',
          },
        ],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    expect(getRequiredElement('#kpi-weekly-goal').textContent).toBe('10h 00min');
    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('1h 00min');
    expect(getRequiredElement('#kpi-studied-percent').textContent).toBe('10%');
    expect(getRequiredElement('#kpi-pomodoro-total').textContent).toBe('2 pomodoros concluídos');
    expect(document.querySelectorAll('.distribution-segment').length).toBe(1);

    // Verify reset week button opens modal: cancel, Escape, then confirm
    expect(getRequiredElement('#btn-reset-week').textContent).toBe('Resetar semana');

    getRequiredElement<HTMLButtonElement>('#btn-reset-week').click();
    const resetModal = getRequiredElement('#reset-week-modal');
    expect(resetModal.classList.contains('hidden')).toBe(false);
    expect(resetModal.textContent).toContain('O que será zerado');
    expect(resetModal.textContent).toContain('O que será mantido');
    getRequiredElement<HTMLButtonElement>('#btn-cancel-reset').click();
    expect(resetModal.classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('1h 00min');

    getRequiredElement<HTMLButtonElement>('#btn-reset-week').click();
    expect(resetModal.classList.contains('hidden')).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(resetModal.classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('1h 00min');

    getRequiredElement<HTMLButtonElement>('#btn-reset-week').click();
    getRequiredElement<HTMLButtonElement>('#btn-confirm-reset').click();
    expect(resetModal.classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('0min');
    expect(getRequiredElement('#kpi-pomodoro-total').textContent).toBe('0 pomodoros concluídos');
  });

  it('runs Pomodoro modal lifecycle: start, unsaved prompt, complete, settings, sound, and Escape', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 5,
        subjects: [
          {
            id: 's1',
            name: 'Química',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#0d9488',
          },
        ],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 1,
          shortBreakMin: 1,
          longBreakMin: 2,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    getRequiredElement<HTMLButtonElement>('.btn-study').click();
    const modal = getRequiredElement('#pomodoro-modal');
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#pomo-subject-name').textContent).toBe('Química');
    expect(getRequiredElement('#pomo-clock').textContent).toBe('01:00');

    // Start and advance 10 seconds
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(10_000);
    expect(getRequiredElement('#pomo-clock').textContent).toBe('00:50');
    expect(getRequiredElement('#pomo-status').textContent).toBe('Focando...');
    expect(document.title).toContain('00:50');
    expect(getRequiredElement<HTMLButtonElement>('#btn-pomo-save-exit').disabled).toBe(false);

    // Escape opens unsaved bar; continue keeps modal open
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(getRequiredElement('#pomo-unsaved-bar').classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#pomo-unsaved-text').textContent).toBe(
      'Você tem 00:10 de foco não salvos.',
    );
    getRequiredElement<HTMLButtonElement>('#btn-unsaved-continue').click();
    expect(getRequiredElement('#pomo-unsaved-bar').classList.contains('hidden')).toBe(true);

    // Resume and complete the remaining 50 seconds
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(50_000);
    expect(alarmService.playChime).toHaveBeenCalledTimes(1);
    expect(getRequiredElement('#pomo-complete-banner').classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#kpi-pomodoro-total').textContent).toBe('1 pomodoro concluído');
    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('1min');

    // Toggle sound and save custom config
    getRequiredElement<HTMLButtonElement>('#btn-pomo-sound').click();
    expect(getRequiredElement('#btn-pomo-sound').getAttribute('aria-pressed')).toBe('false');

    getRequiredElement<HTMLButtonElement>('#btn-pomo-settings').click();
    getRequiredElement<HTMLButtonElement>('[data-pomo-preset="50,10,20"]').click();
    getRequiredElement<HTMLButtonElement>('#btn-save-pomo-config').click();

    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      pomodoroConfig: {
        focusMin: number;
        shortBreakMin: number;
        longBreakMin: number;
        soundEnabled: boolean;
        notificationsEnabled: boolean;
      };
    };
    expect(persisted.pomodoroConfig).toEqual({
      focusMin: 50,
      shortBreakMin: 10,
      longBreakMin: 20,
      soundEnabled: false,
      notificationsEnabled: true,
    });

    // Close modal cleanly with no unsaved seconds
    getRequiredElement<HTMLButtonElement>('#btn-pomo-close').click();
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(document.title).toBe('Ciclo de Estudos');
  });

  it('toggles theme, updates aria-pressed, and persists to localStorage', () => {
    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    const toggleBtn = getRequiredElement<HTMLButtonElement>('#btn-theme-toggle');
    const initialTheme = document.documentElement.getAttribute('data-theme');
    toggleBtn.click();

    const nextTheme = document.documentElement.getAttribute('data-theme');
    expect(nextTheme).not.toBe(initialTheme);
    expect(toggleBtn.getAttribute('aria-pressed')).toBe(nextTheme === 'dark' ? 'true' : 'false');

    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      theme: string;
    };
    expect(persisted.theme).toBe(nextTheme);
  });

  it('highlights completed subject cards, locks Pomodoro, and updates completed KPI counter', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 2,
        subjects: [
          {
            id: 's1',
            name: 'Matemática',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 3600,
            completedPomodoros: 2,
            color: '#4f46e5',
          },
          {
            id: 's2',
            name: 'História',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#0d9488',
          },
        ],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    const kpiCount = getRequiredElement<HTMLElement>('#kpi-subject-count');
    expect(kpiCount.textContent).toBe('1 / 2 concluída');
    expect(kpiCount.getAttribute('aria-label')).toBe('1 de 2 matérias concluída no ciclo');
    expect(kpiCount.classList.contains('all-completed')).toBe(false);

    const cards = document.querySelectorAll<HTMLElement>('.subject-card');
    expect(cards.length).toBe(2);

    const completedCard = cards[0];
    const pendingCard = cards[1];
    expect(completedCard?.classList.contains('completed')).toBe(true);
    expect(completedCard?.getAttribute('data-completed')).toBe('true');
    expect(completedCard?.textContent).toContain('Meta concluída!');

    const completedBtn = completedCard?.querySelector<HTMLButtonElement>('.btn-study');
    expect(completedBtn?.disabled).toBe(true);
    expect(completedBtn?.classList.contains('btn-study-completed')).toBe(true);
    expect(completedBtn?.textContent).toContain('Concluída');
    completedBtn?.click();
    expect(getRequiredElement('#pomodoro-modal').classList.contains('hidden')).toBe(true);

    expect(pendingCard?.classList.contains('completed')).toBe(false);
    const pendingBtn = pendingCard?.querySelector<HTMLButtonElement>('.btn-study');
    expect(pendingBtn?.disabled).toBe(false);
    expect(pendingBtn?.textContent).toContain('Estudar');
    pendingBtn?.click();
    expect(getRequiredElement('#pomodoro-modal').classList.contains('hidden')).toBe(false);
  });

  it('continues overtime when subject goal completes mid-session, shows extra time on card, and locks new Pomodoro', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 1,
        subjects: [
          {
            id: 's1',
            name: 'Química',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 3540,
            completedPomodoros: 2,
            color: '#0d9488',
          },
        ],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 1,
          shortBreakMin: 1,
          longBreakMin: 2,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    const kpiCount = getRequiredElement<HTMLElement>('#kpi-subject-count');
    expect(kpiCount.textContent).toBe('0 / 1 concluídas');

    getRequiredElement<HTMLButtonElement>('.btn-study').click();
    const toggleBtn = getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle');
    toggleBtn.click();
    vi.advanceTimersByTime(60_000);

    expect(kpiCount.textContent).toBe('1 / 1 concluída');
    expect(kpiCount.classList.contains('all-completed')).toBe(true);

    // Overtime must keep running even after the subject goal is reached mid-session
    const dialog = getRequiredElement<HTMLElement>('.pomo-dialog');
    expect(dialog.getAttribute('data-overtime')).toBe('true');
    expect(getRequiredElement('#pomo-overtime-badge').classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#pomo-clock').textContent).toBe('+00:00');
    expect(getRequiredElement('#pomo-status').textContent).toBe('Tempo extra em andamento');
    expect(toggleBtn.disabled).toBe(false);
    expect(toggleBtn.textContent).toBe('Pausar');
    expect(getRequiredElement('#pomo-complete-banner').classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#pomo-complete-text').textContent).toBe(
      'Meta concluída! +1min registrados em Química. Contando tempo extra...',
    );

    const nextActionBtn = getRequiredElement<HTMLButtonElement>('#btn-pomo-next-action');
    expect(nextActionBtn.textContent).toBe('Concluir e fechar');

    // Study 25 extra seconds into overtime and finish
    vi.advanceTimersByTime(25_000);
    expect(getRequiredElement('#pomo-clock').textContent).toBe('+00:25');

    nextActionBtn.click();
    expect(getRequiredElement('#pomodoro-modal').classList.contains('hidden')).toBe(true);

    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      profiles: Array<{
        subjects: Array<{ studiedSeconds: number; completedPomodoros: number }>;
      }>;
    };
    expect(persisted.profiles[0]?.subjects[0]?.studiedSeconds).toBe(3625);
    expect(persisted.profiles[0]?.subjects[0]?.completedPomodoros).toBe(3);

    const card = getRequiredElement<HTMLElement>('.subject-card');
    expect(card.classList.contains('completed')).toBe(true);
    expect(card.textContent).toContain('Meta concluída!');
    expect(card.querySelector('.subject-extra-badge')?.textContent).toBe('+25s extra');

    const cardBtn = card.querySelector<HTMLButtonElement>('.btn-study');
    expect(cardBtn?.disabled).toBe(true);
    expect(cardBtn?.textContent).toContain('Concluída');
    cardBtn?.click();
    expect(getRequiredElement('#pomodoro-modal').classList.contains('hidden')).toBe(true);
  });

  it('locks focus button after resetting out of overtime on a completed subject', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 1,
        subjects: [
          {
            id: 's1',
            name: 'Redação',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 3540,
            completedPomodoros: 1,
            color: '#e11d48',
          },
        ],
        theme: 'dark',
        pomodoroConfig: {
          focusMin: 1,
          shortBreakMin: 1,
          longBreakMin: 2,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    getRequiredElement<HTMLButtonElement>('.btn-study').click();
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(70_000);
    expect(getRequiredElement('#pomo-clock').textContent).toBe('+00:10');

    getRequiredElement<HTMLButtonElement>('#btn-pomo-reset').click();
    const toggleBtn = getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle');
    expect(toggleBtn.disabled).toBe(true);
    expect(toggleBtn.textContent).toBe('Concluída');
    expect(getRequiredElement('#pomo-status').textContent).toBe('Meta da matéria concluída');
  });

  it('re-enables completed subjects after resetting the week or increasing weekly hours', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 2,
        subjects: [
          {
            id: 's1',
            name: 'Biologia',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 3600,
            completedPomodoros: 2,
            color: '#059669',
          },
          {
            id: 's2',
            name: 'Geografia',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 3600,
            completedPomodoros: 2,
            color: '#0284c7',
          },
        ],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    const kpiCount = getRequiredElement<HTMLElement>('#kpi-subject-count');
    expect(kpiCount.textContent).toBe('2 / 2 concluídas');
    expect(kpiCount.classList.contains('all-completed')).toBe(true);

    // Increase weekly hours from 2 to 4 -> subjects now have remaining time
    getRequiredElement<HTMLButtonElement>('#btn-dashboard-edit-hours').click();
    const hoursInput = getRequiredElement<HTMLInputElement>('#weekly-hours-input');
    hoursInput.value = '4';
    getRequiredElement<HTMLFormElement>('#hours-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();

    expect(kpiCount.textContent).toBe('0 / 2 concluídas');
    expect(kpiCount.classList.contains('all-completed')).toBe(false);
    for (const card of document.querySelectorAll<HTMLElement>('.subject-card')) {
      expect(card.classList.contains('completed')).toBe(false);
      const btn = card.querySelector<HTMLButtonElement>('.btn-study');
      expect(btn?.disabled).toBe(false);
      expect(btn?.textContent).toContain('Estudar');
    }

    // Now test reset week from completed state
    app.destroy();
    document.body.innerHTML = bodyMarkup;
    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });
    // Reduce back to 2h so both are completed again
    getRequiredElement<HTMLButtonElement>('#btn-dashboard-edit-hours').click();
    getRequiredElement<HTMLInputElement>('#weekly-hours-input').value = '2';
    getRequiredElement<HTMLFormElement>('#hours-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();
    expect(getRequiredElement('#kpi-subject-count').textContent).toBe('2 / 2 concluídas');

    getRequiredElement<HTMLButtonElement>('#btn-reset-week').click();
    getRequiredElement<HTMLButtonElement>('#btn-confirm-reset').click();

    expect(getRequiredElement('#kpi-subject-count').textContent).toBe('0 / 2 concluídas');
    const firstBtn = document.querySelector<HTMLButtonElement>('.subject-card .btn-study');
    expect(firstBtn?.disabled).toBe(false);
    expect(firstBtn?.textContent).toContain('Estudar');
    firstBtn?.click();
    expect(getRequiredElement('#pomodoro-modal').classList.contains('hidden')).toBe(false);
  });

  it('continues counting overtime after focus finishes and saves extra seconds without duplicating pomodoro count', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 5,
        subjects: [
          {
            id: 's1',
            name: 'Direito',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
          },
        ],
        theme: 'dark',
        pomodoroConfig: {
          focusMin: 1,
          shortBreakMin: 1,
          longBreakMin: 2,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    getRequiredElement<HTMLButtonElement>('.btn-study').click();
    const dialog = getRequiredElement<HTMLElement>('.pomo-dialog');
    const badge = getRequiredElement<HTMLElement>('#pomo-overtime-badge');
    const clock = getRequiredElement<HTMLElement>('#pomo-clock');
    const status = getRequiredElement<HTMLElement>('#pomo-status');
    const toggleBtn = getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle');
    const saveExitBtn = getRequiredElement<HTMLButtonElement>('#btn-pomo-save-exit');

    toggleBtn.click();
    vi.advanceTimersByTime(60_000);

    expect(dialog.getAttribute('data-overtime')).toBe('true');
    expect(badge.classList.contains('hidden')).toBe(false);
    expect(badge.textContent).toBe('Tempo extra');
    expect(clock.textContent).toBe('+00:00');
    expect(status.textContent).toBe('Tempo extra em andamento');
    expect(toggleBtn.textContent).toBe('Pausar');

    vi.advanceTimersByTime(15_000);
    expect(clock.textContent).toBe('+00:15');
    expect(document.title).toContain('+00:15');
    expect(saveExitBtn.disabled).toBe(false);
    expect(saveExitBtn.textContent).toBe('Salvar 00:15 e sair');
    expect(alarmService.playChime).toHaveBeenCalledTimes(1);

    // Pause and resume during overtime (completion banner remains available)
    toggleBtn.click();
    expect(status.textContent).toBe('Tempo extra pausado');
    expect(toggleBtn.textContent).toBe('Retomar');
    expect(getRequiredElement('#pomo-complete-banner').classList.contains('hidden')).toBe(false);

    toggleBtn.click();
    vi.advanceTimersByTime(10_000);
    expect(clock.textContent).toBe('+00:25');

    saveExitBtn.click();
    expect(getRequiredElement('#pomodoro-modal').classList.contains('hidden')).toBe(true);

    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      profiles: Array<{
        subjects: Array<{ studiedSeconds: number; completedPomodoros: number }>;
      }>;
    };
    expect(persisted.profiles[0]?.subjects[0]?.studiedSeconds).toBe(85);
    expect(persisted.profiles[0]?.subjects[0]?.completedPomodoros).toBe(1);
  });

  it('flushes overtime focus seconds when switching to break via completion banner', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 5,
        subjects: [
          {
            id: 's1',
            name: 'Português',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#0d9488',
          },
        ],
        theme: 'dark',
        pomodoroConfig: {
          focusMin: 1,
          shortBreakMin: 1,
          longBreakMin: 2,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    getRequiredElement<HTMLButtonElement>('.btn-study').click();
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(70_000);

    const dialog = getRequiredElement<HTMLElement>('.pomo-dialog');
    const badge = getRequiredElement<HTMLElement>('#pomo-overtime-badge');
    expect(getRequiredElement('#pomo-clock').textContent).toBe('+00:10');

    const nextActionBtn = getRequiredElement<HTMLButtonElement>('#btn-pomo-next-action');
    expect(nextActionBtn.textContent).toBe('Iniciar pausa curta');
    nextActionBtn.click();

    expect(dialog.hasAttribute('data-overtime')).toBe(false);
    expect(dialog.getAttribute('data-mode')).toBe('shortBreak');
    expect(badge.classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#pomo-clock').textContent).toBe('01:00');
    expect(getRequiredElement('#pomo-status').textContent).toBe('Em pausa curta');

    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      profiles: Array<{
        subjects: Array<{ studiedSeconds: number; completedPomodoros: number }>;
      }>;
    };
    expect(persisted.profiles[0]?.subjects[0]?.studiedSeconds).toBe(70);
    expect(persisted.profiles[0]?.subjects[0]?.completedPomodoros).toBe(1);
  });

  it('supports dashboard checklist CRUD, expand/collapse, persistence, and survives reset-week', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 6,
        subjects: [
          {
            id: 's1',
            name: 'Cálculo I',
            difficulty: 'hard',
            weight: 3,
            studiedSeconds: 1800,
            completedPomodoros: 1,
            color: '#4f46e5',
          },
        ],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    const details = getRequiredElement<HTMLDetailsElement>(
      '.subject-card details.subject-checklist',
    );
    expect(details.open).toBe(false);
    expect(details.querySelector('.subject-checklist-title')?.textContent).toBe(
      'Tópicos e tarefas',
    );
    expect(details.querySelector('.subject-checklist-count')?.textContent).toBe('0 itens');

    // Expand checklist and validate empty submission
    details.open = true;
    details.dispatchEvent(new Event('toggle'));

    const addInput = getRequiredElement<HTMLInputElement>('.subject-card .checklist-add-input');
    const addForm = getRequiredElement<HTMLFormElement>('.subject-card .checklist-add-form');
    addInput.value = '   ';
    addForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const addError = getRequiredElement<HTMLElement>('.subject-card .checklist-error');
    expect(addError.classList.contains('hidden')).toBe(false);
    expect(addError.textContent).toBe('Digite uma tarefa antes de adicionar.');
    expect(addInput.getAttribute('aria-invalid')).toBe('true');

    // Add two items
    addInput.value = 'Assistir aula de limites';
    addForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(
      getRequiredElement<HTMLDetailsElement>('.subject-card details.subject-checklist').open,
    ).toBe(true);
    expect(getRequiredElement('.subject-card .subject-checklist-count').textContent).toBe(
      '0/1 item',
    );
    expect(document.activeElement?.classList.contains('checklist-add-input')).toBe(true);

    const secondAddInput = getRequiredElement<HTMLInputElement>(
      '.subject-card .checklist-add-input',
    );
    secondAddInput.value = 'Resolver lista 1';
    getRequiredElement<HTMLFormElement>('.subject-card .checklist-add-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    expect(getRequiredElement('.subject-card .subject-checklist-count').textContent).toBe(
      '0/2 itens',
    );

    // Toggle both items to complete
    const firstCheckbox = document.querySelectorAll<HTMLInputElement>(
      '.subject-card .checklist-checkbox',
    )[0];
    expect(firstCheckbox).toBeDefined();
    if (firstCheckbox) {
      firstCheckbox.checked = true;
      firstCheckbox.dispatchEvent(new Event('change', { bubbles: true }));
    }
    expect(getRequiredElement('.subject-card .subject-checklist-count').textContent).toBe(
      '1/2 itens',
    );
    expect(
      document.querySelectorAll('.subject-card .checklist-item')[0]?.classList.contains('is-done'),
    ).toBe(true);

    const secondCheckbox = document.querySelectorAll<HTMLInputElement>(
      '.subject-card .checklist-checkbox',
    )[1];
    expect(secondCheckbox).toBeDefined();
    if (secondCheckbox) {
      secondCheckbox.checked = true;
      secondCheckbox.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const countBadge = getRequiredElement('.subject-card .subject-checklist-count');
    expect(countBadge.textContent).toBe('2/2 itens');
    expect(countBadge.classList.contains('all-done')).toBe(true);

    // Edit first item: validate empty, cancel with Escape, then save valid text
    document
      .querySelectorAll<HTMLButtonElement>('.subject-card [data-checklist-action="edit"]')[0]
      ?.click();
    const editInput = getRequiredElement<HTMLInputElement>('.subject-card .checklist-edit-input');
    const editForm = getRequiredElement<HTMLFormElement>('.subject-card .checklist-edit-form');
    editInput.value = '   ';
    editForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(
      getRequiredElement<HTMLElement>('.subject-card .checklist-edit-form .checklist-error')
        .textContent,
    ).toBe('O texto da tarefa não pode ficar vazio.');

    editInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(document.querySelectorAll('.subject-card .checklist-item-label')[0]?.textContent).toBe(
      'Assistir aula de limites',
    );

    document
      .querySelectorAll<HTMLButtonElement>('.subject-card [data-checklist-action="edit"]')[0]
      ?.click();
    const editInputAgain = getRequiredElement<HTMLInputElement>(
      '.subject-card .checklist-edit-input',
    );
    editInputAgain.value = 'Revisar aula de limites';
    getRequiredElement<HTMLFormElement>('.subject-card .checklist-edit-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    expect(document.querySelectorAll('.subject-card .checklist-item-label')[0]?.textContent).toBe(
      'Revisar aula de limites',
    );

    // Remove second item
    document
      .querySelectorAll<HTMLButtonElement>('.subject-card [data-checklist-action="remove"]')[1]
      ?.click();
    expect(document.querySelectorAll('.subject-card .checklist-item')).toHaveLength(1);
    expect(getRequiredElement('.subject-card .subject-checklist-count').textContent).toBe(
      '1/1 item',
    );

    // Reload app and confirm persistence
    app.destroy();
    document.body.innerHTML = bodyMarkup;
    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    const reloadedDetails = getRequiredElement<HTMLDetailsElement>(
      '.subject-card details.subject-checklist',
    );
    expect(reloadedDetails.querySelector('.subject-checklist-count')?.textContent).toBe('1/1 item');
    expect(reloadedDetails.querySelector('.checklist-item-label')?.textContent).toBe(
      'Revisar aula de limites',
    );
    expect(reloadedDetails.querySelector<HTMLInputElement>('.checklist-checkbox')?.checked).toBe(
      true,
    );

    // Reset week preserves checklist items while clearing studied time
    getRequiredElement<HTMLButtonElement>('#btn-reset-week').click();
    getRequiredElement<HTMLButtonElement>('#btn-confirm-reset').click();
    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('0min');
    expect(getRequiredElement('.subject-card .subject-checklist-count').textContent).toBe(
      '1/1 item',
    );
  });

  it('syncs Pomodoro checklist with dashboard, preserves draft input during ticks, and handles Escape safely', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 5,
        subjects: [
          {
            id: 's1',
            name: 'Direito Civil',
            difficulty: 'medium',
            weight: 2,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#0d9488',
            checklist: [{ id: 'c1', text: 'Ler artigo 1º ao 10º', done: false }],
          },
        ],
        theme: 'dark',
        pomodoroConfig: {
          focusMin: 1,
          shortBreakMin: 1,
          longBreakMin: 2,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    getRequiredElement<HTMLButtonElement>('.btn-study').click();
    const modal = getRequiredElement('#pomodoro-modal');
    const pomoDetails = getRequiredElement<HTMLDetailsElement>(
      '#pomo-checklist-container details.subject-checklist',
    );
    expect(pomoDetails.open).toBe(false);
    expect(pomoDetails.querySelector('.subject-checklist-count')?.textContent).toBe('0/1 item');

    pomoDetails.open = true;
    pomoDetails.dispatchEvent(new Event('toggle'));

    // Start Pomodoro timer and verify draft text is NOT wiped by timer ticks
    const draftInput = getRequiredElement<HTMLInputElement>(
      '#pomo-checklist-container .checklist-add-input',
    );
    draftInput.value = 'Fazer resumo';
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(5_000);
    expect(getRequiredElement('#pomo-clock').textContent).toBe('00:55');
    expect(
      getRequiredElement<HTMLInputElement>('#pomo-checklist-container .checklist-add-input').value,
    ).toBe('Fazer resumo');

    // Submit the draft item inside Pomodoro and check dashboard sync
    getRequiredElement<HTMLFormElement>(
      '#pomo-checklist-container .checklist-add-form',
    ).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(
      getRequiredElement('#pomo-checklist-container .subject-checklist-count').textContent,
    ).toBe('0/2 itens');
    expect(getRequiredElement('.subject-card .subject-checklist-count').textContent).toBe(
      '0/2 itens',
    );

    // Toggle item inside Pomodoro and verify dashboard sync
    const firstPomoCheckbox = document.querySelectorAll<HTMLInputElement>(
      '#pomo-checklist-container .checklist-checkbox',
    )[0];
    expect(firstPomoCheckbox).toBeDefined();
    if (firstPomoCheckbox) {
      firstPomoCheckbox.checked = true;
      firstPomoCheckbox.dispatchEvent(new Event('change', { bubbles: true }));
    }
    expect(getRequiredElement('.subject-card .subject-checklist-count').textContent).toBe(
      '1/2 itens',
    );

    // Start inline edit and press Escape: must cancel edit WITHOUT closing modal
    document
      .querySelectorAll<HTMLButtonElement>(
        '#pomo-checklist-container [data-checklist-action="edit"]',
      )[0]
      ?.click();
    const pomoEditInput = getRequiredElement<HTMLInputElement>(
      '#pomo-checklist-container .checklist-edit-input',
    );
    pomoEditInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(document.querySelector('#pomo-checklist-container .checklist-edit-form')).toBeNull();

    // Pause, save focus, or press Escape again -> now closes/triggers unsaved bar
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(getRequiredElement('#pomo-unsaved-bar').classList.contains('hidden')).toBe(false);

    // Discard unsaved and close; verify dashboard keeps checklist updates
    getRequiredElement<HTMLButtonElement>('#btn-unsaved-discard').click();
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('.subject-card .subject-checklist-count').textContent).toBe(
      '1/2 itens',
    );
  });

  it('renders checklist item text safely without HTML injection and works across theme toggles', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 4,
        subjects: [
          {
            id: 's1',
            name: 'Segurança',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#059669',
            checklist: [],
          },
        ],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    const payload = '<img src=x onerror=alert(1)>';
    const addInput = getRequiredElement<HTMLInputElement>('.subject-card .checklist-add-input');
    addInput.value = payload;
    getRequiredElement<HTMLFormElement>('.subject-card .checklist-add-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );

    const label = getRequiredElement('.subject-card .checklist-item-label');
    expect(label.textContent).toBe(payload);
    expect(label.querySelector('img')).toBeNull();

    getRequiredElement<HTMLButtonElement>('#btn-theme-toggle').click();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(getRequiredElement('.subject-card .checklist-item-label').textContent).toBe(payload);
  });

  it('records completed+overtime and partial Pomodoro sessions and displays them in Evolução', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 2,
        subjects: [
          {
            id: 's1',
            name: 'Cálculo',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
            checklist: [],
          },
        ],
        studySessions: [],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 1,
          shortBreakMin: 1,
          longBreakMin: 2,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    // Session 1: complete 1min focus + 30s overtime -> merged single session of 90s ('overtime')
    getRequiredElement<HTMLButtonElement>('.btn-study').click();
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(90_000);
    getRequiredElement<HTMLButtonElement>('#btn-pomo-save-exit').click();

    // Session 2: partial focus of 20s -> separate 'partial' session
    getRequiredElement<HTMLButtonElement>('.btn-study').click();
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(20_000);
    getRequiredElement<HTMLButtonElement>('#btn-pomo-save-exit').click();

    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      studySessions: Array<{ durationSeconds: number; status: string; dateKey: string }>;
    };
    expect(persisted.studySessions).toHaveLength(2);
    expect(persisted.studySessions[0]?.durationSeconds).toBe(90);
    expect(persisted.studySessions[0]?.status).toBe('overtime');
    expect(persisted.studySessions[1]?.durationSeconds).toBe(20);
    expect(persisted.studySessions[1]?.status).toBe('partial');

    // Navigate to Evolução menu
    const evoNavBtn = getRequiredElement<HTMLButtonElement>('#btn-nav-evolution');
    const dashNavBtn = getRequiredElement<HTMLButtonElement>('#btn-nav-dashboard');
    evoNavBtn.click();

    expect(getRequiredElement('#step-evolution').classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#step-dashboard').classList.contains('hidden')).toBe(true);
    expect(evoNavBtn.getAttribute('aria-current')).toBe('page');
    expect(dashNavBtn.hasAttribute('aria-current')).toBe(false);

    // KPIs reflect 110s studied today (1min) and 2 sessions
    expect(getRequiredElement('#evo-kpi-today').textContent).toBe('1min');
    expect(getRequiredElement('#evo-kpi-today-meta').textContent).toBe('2 sessões');
    expect(getRequiredElement('#evo-kpi-week').textContent).toBe('1min');

    // Calendar shows 8 columns (7 weekday headers starting on Sunday + 1 Semana header) and weekly total
    const weekdayHeaders = [...document.querySelectorAll('.calendar-weekday-header')].map(
      (node) => node.textContent,
    );
    expect(weekdayHeaders).toEqual(['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']);
    expect(document.querySelectorAll('.calendar-week-header')).toHaveLength(1);
    const evoRestLabels = [
      ...document.querySelectorAll('#evo-rest-weekdays .rest-weekday-btn'),
    ].map((node) => node.textContent);
    expect(evoRestLabels).toEqual(['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']);
    expect(
      getRequiredElement('.calendar-day-btn.is-today .calendar-day-duration').textContent,
    ).toBe('1m');
    expect(getRequiredElement('.calendar-day-btn.is-today').getAttribute('data-day-status')).toBe(
      'studied',
    );
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-31"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('missed');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2026-01-02"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('default');
    const todayWeekStart = '2025-12-28'; // 2026-01-01 is Thursday (Sun-start week)
    const weekCell = getRequiredElement(
      `.calendar-week-total[data-week-start="${todayWeekStart}"]`,
    );
    expect(weekCell.querySelector('.calendar-week-duration')?.textContent).toBe('1min');

    // Day detail and recent sessions list both sessions cleanly without status badges
    expect(getRequiredElement('#evo-selected-day-content').textContent).toContain('Cálculo');
    expect(getRequiredElement('#evo-selected-day-content').textContent).toContain('1min');
    expect(getRequiredElement('#evo-selected-day-content').textContent).toContain('20s');
    expect(document.querySelectorAll('.evo-session-badge')).toHaveLength(0);
    expect(document.querySelectorAll('#evo-recent-sessions .evo-session-item')).toHaveLength(2);
  });

  it('navigates calendar months, selects days, and switches subject totals scope in Evolução', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'evolution',
        weeklyHours: 4,
        subjects: [
          {
            id: 'math',
            name: 'Matemática',
            difficulty: 'hard',
            weight: 2,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
            checklist: [],
          },
          {
            id: 'hist',
            name: 'História',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#0d9488',
            checklist: [],
          },
        ],
        studySessions: [
          {
            id: 'jan-1',
            subjectId: 'math',
            subjectName: 'Matemática',
            subjectColor: '#4f46e5',
            durationSeconds: 3600,
            mode: 'focus',
            status: 'completed',
            dateKey: '2026-01-01',
            completedAt: '2026-01-01T10:00:00.000Z',
          },
          {
            id: 'dec-1',
            subjectId: 'hist',
            subjectName: 'História',
            subjectColor: '#0d9488',
            durationSeconds: 7200,
            mode: 'focus',
            status: 'completed',
            dateKey: '2025-12-15',
            completedAt: '2025-12-15T10:00:00.000Z',
          },
        ],
        theme: 'dark',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    expect(getRequiredElement('#evo-calendar-month-label').textContent).toBe('Janeiro de 2026');
    // Default scope is 'week' -> only Matemática from 2026-01-01
    expect(getRequiredElement('#evo-subject-totals').textContent).toContain('Matemática');
    expect(getRequiredElement('#evo-subject-totals').textContent).not.toContain('História');

    // Switch scope to 'all' -> both subjects appear
    getRequiredElement<HTMLButtonElement>('[data-evo-scope="all"]').click();
    expect(getRequiredElement('#evo-subject-totals').textContent).toContain('História');
    expect(getRequiredElement('#evo-subject-totals').textContent).toContain('Matemática');

    // Navigate to previous month (Dezembro de 2025) and select 2025-12-15
    getRequiredElement<HTMLButtonElement>('#btn-evo-prev-month').click();
    expect(getRequiredElement('#evo-calendar-month-label').textContent).toBe('Dezembro de 2025');

    getRequiredElement<HTMLButtonElement>('[data-evo-scope="month"]').click();
    expect(getRequiredElement('#evo-subject-totals').textContent).toContain('História');
    expect(getRequiredElement('#evo-subject-totals').textContent).not.toContain('Matemática');

    const dec15Btn = getRequiredElement<HTMLButtonElement>(
      '.calendar-day-btn[data-date-key="2025-12-15"]',
    );
    dec15Btn.click();
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-15"]').getAttribute(
        'aria-pressed',
      ),
    ).toBe('true');
    expect(getRequiredElement('#evo-selected-day-title').textContent).toBe(
      '15 de dezembro de 2025',
    );
    expect(getRequiredElement('#evo-selected-day-total').textContent).toBe('2h 00min');

    // Click 'Hoje' to return to January 2026
    getRequiredElement<HTMLButtonElement>('#btn-evo-today').click();
    expect(getRequiredElement('#evo-calendar-month-label').textContent).toBe('Janeiro de 2026');
    expect(getRequiredElement('#evo-selected-day-title').textContent).toBe('1 de janeiro de 2026');
  });

  it('preserves history on week reset, clears only history on confirm, and renders names safely', () => {
    const xssName = '<script>alert(1)</script>';
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 5,
        subjects: [
          {
            id: 's1',
            name: xssName,
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 1800,
            completedPomodoros: 1,
            color: '#4f46e5',
            checklist: [],
          },
        ],
        studySessions: [
          {
            id: 'hist-1',
            subjectId: 's1',
            subjectName: xssName,
            subjectColor: '#4f46e5',
            durationSeconds: 1800,
            mode: 'focus',
            status: 'completed',
            dateKey: '2026-01-01',
            completedAt: '2026-01-01T09:00:00.000Z',
          },
        ],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    // Reset week clears dashboard studied time but keeps history
    getRequiredElement<HTMLButtonElement>('#btn-reset-week').click();
    getRequiredElement<HTMLButtonElement>('#btn-confirm-reset').click();
    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('0min');

    getRequiredElement<HTMLButtonElement>('#btn-nav-evolution').click();
    expect(document.querySelectorAll('#evo-recent-sessions .evo-session-item')).toHaveLength(1);
    const subjectEl = getRequiredElement('#evo-recent-sessions .evo-session-subject');
    expect(subjectEl.textContent).toBe(xssName);
    expect(subjectEl.querySelector('script')).toBeNull();

    // Wipe all data danger modal: cancel, Escape, then confirm complete wipe
    const wipeBtn = getRequiredElement<HTMLButtonElement>('#btn-wipe-all-data');
    expect(wipeBtn.textContent).toBe('Apagar todos os dados');
    expect(wipeBtn.disabled).toBe(false);

    wipeBtn.click();
    const wipeModal = getRequiredElement('#wipe-data-modal');
    expect(wipeModal.classList.contains('hidden')).toBe(false);
    expect(wipeModal.querySelector('.confirm-dialog--danger')).not.toBeNull();
    expect(wipeModal.textContent).toContain('Apagar todos os seus dados?');
    expect(wipeModal.textContent).toContain('permanente');

    getRequiredElement<HTMLButtonElement>('#btn-cancel-wipe-data').click();
    expect(wipeModal.classList.contains('hidden')).toBe(true);
    expect(document.querySelectorAll('#evo-recent-sessions .evo-session-item')).toHaveLength(1);

    wipeBtn.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(wipeModal.classList.contains('hidden')).toBe(true);
    expect(document.querySelectorAll('#evo-recent-sessions .evo-session-item')).toHaveLength(1);

    // Theme toggle works in Evolução before wipe
    getRequiredElement<HTMLButtonElement>('#btn-theme-toggle').click();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    wipeBtn.click();
    getRequiredElement<HTMLButtonElement>('#btn-confirm-wipe-data').click();
    expect(wipeModal.classList.contains('hidden')).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(getRequiredElement('#step-hours').classList.contains('hidden')).toBe(false);
    expect(getRequiredElement<HTMLInputElement>('#weekly-hours-input').value).toBe('20');
    expect(getRequiredElement('#evo-kpi-today').textContent).toBe('0min');
    expect(document.querySelectorAll('#evo-recent-sessions .evo-session-item')).toHaveLength(0);
    // Return to dashboard is blocked because subjects were wiped
    expect(getRequiredElement<HTMLButtonElement>('[data-step-nav="dashboard"]').disabled).toBe(
      true,
    );
  });

  it('defaults day and weekly summary charts to pie, switches to bar, and selects weeks from calendar', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'evolution',
        weeklyHours: 6,
        subjects: [
          {
            id: 'math',
            name: 'Matemática',
            difficulty: 'hard',
            weight: 2,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
            checklist: [],
          },
          {
            id: 'hist',
            name: 'História',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#0d9488',
            checklist: [],
          },
          {
            id: 'phys',
            name: 'Física',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#d97706',
            checklist: [],
          },
        ],
        studySessions: [
          // Today (2026-01-01): 2 subjects -> pie has 2 <path> slices
          {
            id: 's-jan-1a',
            subjectId: 'math',
            subjectName: 'Matemática',
            subjectColor: '#4f46e5',
            durationSeconds: 3600,
            mode: 'focus',
            status: 'completed',
            dateKey: '2026-01-01',
            completedAt: '2026-01-01T09:00:00.000Z',
          },
          {
            id: 's-jan-1b',
            subjectId: 'hist',
            subjectName: 'História',
            subjectColor: '#0d9488',
            durationSeconds: 1800,
            mode: 'focus',
            status: 'completed',
            dateKey: '2026-01-01',
            completedAt: '2026-01-01T11:00:00.000Z',
          },
          // Earlier week (2026-01-11 .. 2026-01-17): 1 subject -> pie has <circle>
          {
            id: 's-jan-14',
            subjectId: 'phys',
            subjectName: 'Física',
            subjectColor: '#d97706',
            durationSeconds: 5400,
            mode: 'focus',
            status: 'completed',
            dateKey: '2026-01-14',
            completedAt: '2026-01-14T15:00:00.000Z',
          },
        ],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    // Day card defaults to Pizza with 2 path slices
    const dayPieBtn = getRequiredElement<HTMLButtonElement>('[data-day-chart-mode="pie"]');
    const dayBarBtn = getRequiredElement<HTMLButtonElement>('[data-day-chart-mode="bar"]');
    expect(dayPieBtn.getAttribute('aria-pressed')).toBe('true');
    expect(
      document.querySelectorAll('#evo-selected-day-content svg.evo-pie-svg path.evo-pie-slice'),
    ).toHaveLength(2);

    // Switch day card to Barras
    dayBarBtn.click();
    expect(dayBarBtn.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('#evo-selected-day-content svg.evo-pie-svg')).toBeNull();
    expect(
      document.querySelectorAll('#evo-selected-day-content .evo-bar-chart .evo-bar-row'),
    ).toHaveLength(2);

    // Weekly summary card defaults to Pizza with 2 path slices
    const periodPieBtn = getRequiredElement<HTMLButtonElement>('[data-period-chart-mode="pie"]');
    const periodBarBtn = getRequiredElement<HTMLButtonElement>('[data-period-chart-mode="bar"]');
    expect(periodPieBtn.getAttribute('aria-pressed')).toBe('true');
    expect(
      document.querySelectorAll('#evo-subject-totals svg.evo-pie-svg path.evo-pie-slice'),
    ).toHaveLength(2);
    expect(getRequiredElement('#evo-period-total').textContent).toBe('1h 30min');

    // Click week cell for 2026-01-11..2026-01-17 -> left card becomes week detail, right card defaults to month
    const weekBtn = getRequiredElement<HTMLButtonElement>(
      '.calendar-week-total[data-week-start="2026-01-11"]',
    );
    weekBtn.click();
    expect(
      getRequiredElement('.calendar-week-total[data-week-start="2026-01-11"]').getAttribute(
        'aria-pressed',
      ),
    ).toBe('true');
    expect(getRequiredElement('#evo-selected-day-title').textContent).toBe('Semana 11/01 – 17/01');
    expect(getRequiredElement('#evo-selected-day-total').textContent).toBe('1h 30min');
    // Left card preserves user's chosen 'bar' mode until switched back to 'pie'
    expect(
      document.querySelectorAll('#evo-selected-day-content .evo-bar-chart .evo-bar-row'),
    ).toHaveLength(1);
    getRequiredElement<HTMLButtonElement>('[data-day-chart-mode="pie"]').click();
    expect(
      document.querySelectorAll('#evo-selected-day-content svg.evo-pie-svg circle.evo-pie-slice'),
    ).toHaveLength(1);
    expect(getRequiredElement('#evo-selected-day-content').textContent).toContain(
      'Sessões da semana',
    );

    // Right card defaults to Mês while keeping Semana option available
    expect(getRequiredElement('[data-evo-scope="month"]').getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(getRequiredElement('[data-evo-scope="week"]').getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(getRequiredElement('#evo-period-subtitle').textContent).toBe('Janeiro de 2026');
    expect(getRequiredElement('#evo-period-total').textContent).toBe('3h 00min');
    expect(
      document.querySelectorAll('#evo-subject-totals svg.evo-pie-svg path.evo-pie-slice'),
    ).toHaveLength(3);

    // Switch right card to Barras
    periodBarBtn.click();
    expect(periodBarBtn.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('#evo-subject-totals svg.evo-pie-svg')).toBeNull();
    expect(
      document.querySelectorAll('#evo-subject-totals .evo-bar-chart .evo-bar-row'),
    ).toHaveLength(3);

    // Semana option on right card remains clickable and scopes to selected week
    getRequiredElement<HTMLButtonElement>('[data-evo-scope="week"]').click();
    expect(getRequiredElement('#evo-period-subtitle').textContent).toBe('Semana 11/01 – 17/01');
    expect(getRequiredElement('#evo-period-total').textContent).toBe('1h 30min');

    // Clicking a day switches left card back to day detail and defaults right card back to Semana
    getRequiredElement<HTMLButtonElement>('.calendar-day-btn[data-date-key="2026-01-01"]').click();
    expect(getRequiredElement('#evo-selected-day-title').textContent).toBe('1 de janeiro de 2026');
    expect(getRequiredElement('#evo-selected-day-content').textContent).toContain('Sessões do dia');
    expect(getRequiredElement('[data-evo-scope="week"]').getAttribute('aria-pressed')).toBe('true');
    expect(getRequiredElement('#evo-period-subtitle').textContent).toBe('Semana 28/12 – 03/01');

    // Quick navigation buttons step by 1 day in day mode and 1 week in week mode
    getRequiredElement<HTMLButtonElement>('#btn-evo-detail-next').click();
    expect(getRequiredElement('#evo-selected-day-title').textContent).toBe('2 de janeiro de 2026');
    getRequiredElement<HTMLButtonElement>('#btn-evo-detail-prev').click();
    expect(getRequiredElement('#evo-selected-day-title').textContent).toBe('1 de janeiro de 2026');

    getRequiredElement<HTMLButtonElement>(
      '.calendar-week-total[data-week-start="2026-01-11"]',
    ).click();
    expect(getRequiredElement('#btn-evo-detail-prev').getAttribute('aria-label')).toBe(
      'Semana anterior',
    );
    getRequiredElement<HTMLButtonElement>('#btn-evo-detail-next').click();
    expect(getRequiredElement('#evo-selected-day-title').textContent).toBe('Semana 18/01 – 24/01');
    getRequiredElement<HTMLButtonElement>('#btn-evo-detail-prev').click();
    expect(getRequiredElement('#evo-selected-day-title').textContent).toBe('Semana 11/01 – 17/01');
  });

  it('validates custom cycle multipliers/weights, applies recalculation across views, restores defaults, and persists', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'subjects',
        weeklyHours: 10,
        subjects: [
          {
            id: 's1',
            name: 'Direito',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
            checklist: [],
          },
          {
            id: 's2',
            name: 'Matemática',
            difficulty: 'medium',
            weight: 2,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#0d9488',
            checklist: [],
          },
          {
            id: 's3',
            name: 'Física',
            difficulty: 'hard',
            weight: 3,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#d97706',
            checklist: [],
          },
        ],
        studySessions: [],
        theme: 'light',
        pomodoroConfig: { focusMin: 25, shortBreakMin: 5, longBreakMin: 15, soundEnabled: true },
      }),
    );

    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    const openBtn = getRequiredElement<HTMLButtonElement>('#btn-open-cycle-config');
    openBtn.focus();
    openBtn.click();

    const modal = getRequiredElement<HTMLElement>('#cycle-config-modal');
    const appShell = getRequiredElement<HTMLElement>('.app-shell');
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(appShell.hasAttribute('inert')).toBe(true);

    const easyInput = getRequiredElement<HTMLInputElement>('#cfg-diff-easy');
    const mediumInput = getRequiredElement<HTMLInputElement>('#cfg-diff-medium');
    const hardInput = getRequiredElement<HTMLInputElement>('#cfg-diff-hard');
    const w2Input = getRequiredElement<HTMLInputElement>('#cfg-weight-2');
    const w3Input = getRequiredElement<HTMLInputElement>('#cfg-weight-3');
    const w4Input = getRequiredElement<HTMLInputElement>('#cfg-weight-4');
    const w5Input = getRequiredElement<HTMLInputElement>('#cfg-weight-5');
    const form = getRequiredElement<HTMLFormElement>('#cycle-config-form');
    const errorEl = getRequiredElement<HTMLElement>('#cycle-config-error');

    // Reject 0, negative, non-numeric, and > 100
    for (const [input, badValue, expectedMsg] of [
      [easyInput, '0', 'Informe apenas números positivos maiores que zero.'],
      [mediumInput, '-2', 'Informe apenas números positivos maiores que zero.'],
      [w3Input, 'abc', 'Informe apenas números positivos maiores que zero.'],
      [hardInput, '150', 'Use valores de até 100 para multiplicadores e pesos.'],
    ] as const) {
      input.value = badValue;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      expect(errorEl.classList.contains('hidden')).toBe(false);
      expect(errorEl.textContent).toBe(expectedMsg);
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(input);
      // Editing clears error state
      input.value = '1';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      expect(input.hasAttribute('aria-invalid')).toBe(false);
      expect(errorEl.classList.contains('hidden')).toBe(true);
    }

    // Apply custom multipliers & weights: easy=1, medium=2,5, hard=5 | weights=1, 2, 4, 6, 8
    easyInput.value = '1';
    mediumInput.value = '2,5';
    hardInput.value = '5';
    w2Input.value = '2';
    w3Input.value = '4';
    w4Input.value = '6';
    w5Input.value = '8';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    expect(modal.classList.contains('hidden')).toBe(true);
    expect(appShell.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(openBtn);

    // Step 2 previews recalculate immediately (600min split across scores 1, 5, 20 -> 23, 115, 462)
    const previews = [...document.querySelectorAll('.setup-subject-preview strong')].map(
      (n) => n.textContent,
    );
    expect(previews).toEqual(['23min', '1h 55min', '7h 42min']);
    // Weight buttons display updated values
    const addWeightLabels = [...document.querySelectorAll('#add-weight-control [data-weight]')].map(
      (n) => n.textContent,
    );
    expect(addWeightLabels).toEqual(['1', '2', '4', '6', '8']);

    // Go to Dashboard and confirm badges and Pomodoro badge reflect custom config
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();
    const weightBadges = [...document.querySelectorAll('.subject-card .weight-badge')].map(
      (n) => n.textContent,
    );
    expect(weightBadges).toEqual(['Peso 1', 'Peso 2', 'Peso 4']);

    document.querySelectorAll<HTMLButtonElement>('.subject-card .btn-study')[2]?.click();
    expect(getRequiredElement('#pomo-subject-weight').textContent).toBe('Peso 4');
    getRequiredElement<HTMLButtonElement>('#btn-pomo-close').click();

    // Reload app and verify persistence
    app.destroy();
    document.body.innerHTML = bodyMarkup;
    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });
    expect(
      [...document.querySelectorAll('.subject-card .weight-badge')].map((n) => n.textContent),
    ).toEqual(['Peso 1', 'Peso 2', 'Peso 4']);
    expect(
      [...document.querySelectorAll('.subject-card .subject-card-hours')].map((n) => n.textContent),
    ).toEqual(['23min', '1h 55min', '7h 42min']);

    // Open modal from Dashboard and restore defaults
    getRequiredElement<HTMLButtonElement>('#btn-dashboard-cycle-config').click();
    const reloadedModal = getRequiredElement<HTMLElement>('#cycle-config-modal');
    const reloadedAppShell = getRequiredElement<HTMLElement>('.app-shell');
    expect(reloadedModal.classList.contains('hidden')).toBe(false);
    getRequiredElement<HTMLButtonElement>('#btn-reset-cycle-config').click();
    expect(getRequiredElement<HTMLInputElement>('#cfg-diff-medium').value).toBe('2');
    expect(getRequiredElement<HTMLInputElement>('#cfg-diff-hard').value).toBe('3');
    expect(getRequiredElement<HTMLInputElement>('#cfg-weight-3').value).toBe('3');
    expect(getRequiredElement<HTMLElement>('#cycle-config-status').textContent).toBe(
      'Valores padrão restaurados.',
    );
    expect(
      [...document.querySelectorAll('.subject-card .weight-badge')].map((n) => n.textContent),
    ).toEqual(['Peso 1', 'Peso 2', 'Peso 3']);

    // Close modal via Escape
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(reloadedModal.classList.contains('hidden')).toBe(true);
    expect(reloadedAppShell.hasAttribute('inert')).toBe(false);

    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      profiles: Array<{
        cycleConfig: {
          difficultyMultipliers: { easy: number; medium: number; hard: number };
          weightValues: number[];
        };
      }>;
    };
    expect(persisted.profiles[0]?.cycleConfig).toEqual({
      difficultyMultipliers: { easy: 1, medium: 2, hard: 3 },
      weightValues: [1, 2, 3, 4, 5],
    });
  });

  it('supports choosing a color from the 16-color palette when adding and editing subjects across all views', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'subjects',
        weeklyHours: 4,
        subjects: [],
        studySessions: [],
        theme: 'light',
        pomodoroConfig: { focusMin: 1, shortBreakMin: 1, longBreakMin: 2, soundEnabled: true },
      }),
    );

    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    const addSwatches = document.querySelectorAll<HTMLButtonElement>(
      '#add-color-control .color-swatch-btn',
    );
    expect(addSwatches).toHaveLength(16);

    // Pick Royal Blue (#2563eb) when adding the first subject
    const royalBlueBtn = getRequiredElement<HTMLButtonElement>(
      '#add-color-control [data-color="#2563eb"]',
    );
    royalBlueBtn.click();
    expect(
      getRequiredElement('#add-color-control [data-color="#2563eb"]').getAttribute('aria-checked'),
    ).toBe('true');

    const nameInput = getRequiredElement<HTMLInputElement>('#subject-name-input');
    const subjectForm = getRequiredElement<HTMLFormElement>('#subject-form');
    nameInput.value = 'Biologia';
    subjectForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    // Next-add selection auto-advances to an unused color (not #2563eb)
    expect(
      getRequiredElement('#add-color-control [data-color="#2563eb"]').getAttribute('aria-checked'),
    ).toBe('false');
    expect(
      getRequiredElement('#add-color-control [data-color="#4f46e5"]').getAttribute('aria-checked'),
    ).toBe('true');

    // Change Biology color in Step 2 to Lime Green (#65a30d)
    getRequiredElement<HTMLButtonElement>('.setup-subject-row .subject-color-btn').click();
    expect(
      getRequiredElement<HTMLButtonElement>('.setup-subject-row .subject-color-btn').getAttribute(
        'aria-expanded',
      ),
    ).toBe('true');
    const step2Lime = getRequiredElement<HTMLButtonElement>(
      '.setup-subject-row .subject-color-tray [data-color="#65a30d"]',
    );
    step2Lime.click();
    expect(document.querySelector('.setup-subject-row .subject-color-tray')).toBeNull();
    expect(
      getRequiredElement<HTMLElement>('.setup-subject-row .subject-dot').style.backgroundColor,
    ).toBe('#65a30d');

    // Record a session from Dashboard to verify color updates in Evolution too
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();
    getRequiredElement<HTMLButtonElement>('.subject-card .btn-study').click();
    expect(getRequiredElement<HTMLElement>('#pomo-subject-dot').style.backgroundColor).toBe(
      '#65a30d',
    );
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(30_000);
    getRequiredElement<HTMLButtonElement>('#btn-pomo-save-exit').click();

    // Dashboard does not display the inline color picker button
    expect(document.querySelector('.subject-card .subject-color-btn')).toBeNull();

    // Test Escape closes an open color tray in Step 2 without affecting anything else
    getRequiredElement<HTMLButtonElement>('#btn-edit-cycle').click();
    getRequiredElement<HTMLButtonElement>('.setup-subject-row .subject-color-btn').click();
    expect(document.querySelector('.setup-subject-row .subject-color-tray')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('.setup-subject-row .subject-color-tray')).toBeNull();

    // Reopen in Step 2 and switch Biology to Pink (#db2777), then return to Dashboard
    getRequiredElement<HTMLButtonElement>('.setup-subject-row .subject-color-btn').click();
    getRequiredElement<HTMLButtonElement>(
      '.setup-subject-row .subject-color-tray [data-color="#db2777"]',
    ).click();
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();

    expect(
      getRequiredElement<HTMLElement>('.subject-card .subject-card-accent').style.backgroundColor,
    ).toBe('#db2777');
    expect(
      getRequiredElement<HTMLElement>('.subject-card .progress-fill').style.backgroundColor,
    ).toBe('#db2777');
    expect(getRequiredElement<HTMLElement>('.distribution-segment').style.backgroundColor).toBe(
      '#db2777',
    );
    expect(
      getRequiredElement<HTMLElement>('.distribution-legend .subject-dot').style.backgroundColor,
    ).toBe('#db2777');

    // Pomodoro reflects updated color immediately
    getRequiredElement<HTMLButtonElement>('.subject-card .btn-study').click();
    expect(getRequiredElement<HTMLElement>('#pomo-subject-dot').style.backgroundColor).toBe(
      '#db2777',
    );
    getRequiredElement<HTMLButtonElement>('#btn-pomo-close').click();

    // Evolution charts and sessions reflect updated color immediately
    getRequiredElement<HTMLButtonElement>('#btn-nav-evolution').click();
    expect(
      getRequiredElement<SVGElement>('#evo-selected-day-content svg.evo-pie-svg .evo-pie-slice')
        .getAttribute('fill')
        ?.toLowerCase(),
    ).toBe('#db2777');
    expect(
      getRequiredElement<HTMLElement>('#evo-recent-sessions .evo-session-item .subject-dot').style
        .backgroundColor,
    ).toBe('#db2777');

    // Reload app and confirm persisted color
    app.destroy();
    document.body.innerHTML = bodyMarkup;
    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });
    expect(
      getRequiredElement<HTMLElement>('#evo-recent-sessions .evo-session-item .subject-dot').style
        .backgroundColor,
    ).toBe('#db2777');
  });

  it('reorders subjects in step 2 with drag handle keyboard arrows, Alt+Arrows, focus management, persistence, and live announcements', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'subjects',
        weeklyHours: 6,
        subjects: [
          {
            id: 's1',
            name: 'Português',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
            checklist: [],
          },
          {
            id: 's2',
            name: 'Matemática',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#0d9488',
            checklist: [],
          },
          {
            id: 's3',
            name: 'Direito',
            difficulty: 'hard',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#d97706',
            checklist: [],
          },
        ],
        studySessions: [],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    const getOrder = () =>
      [...document.querySelectorAll('.setup-subject-row .setup-subject-name')].map(
        (el) => el.textContent,
      );

    expect(getOrder()).toEqual(['Português', 'Matemática', 'Direito']);
    expect(document.querySelectorAll('.reorder-btn, [data-reorder-direction]')).toHaveLength(0);
    expect(document.querySelectorAll('.subject-drag-handle')).toHaveLength(3);

    // Move Matemática up to position 1 via ArrowUp on its drag handle button
    const s2Handle = getRequiredElement<HTMLButtonElement>(
      '.setup-subject-row[data-subject-id="s2"] [data-reorder-handle-id="s2"]',
    );
    s2Handle.focus();
    s2Handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));

    expect(getOrder()).toEqual(['Matemática', 'Português', 'Direito']);
    expect(getRequiredElement('#reorder-status').textContent).toBe(
      'Matemática movida para a posição 1 de 3.',
    );

    const movedS2Handle = getRequiredElement<HTMLButtonElement>(
      '.setup-subject-row[data-subject-id="s2"] [data-reorder-handle-id="s2"]',
    );
    expect(document.activeElement).toBe(movedS2Handle);

    // Verify order persists across reload
    app.destroy();
    document.body.innerHTML = bodyMarkup;
    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });
    expect(getOrder()).toEqual(['Matemática', 'Português', 'Direito']);

    // Use Alt+ArrowDown on s2 handle to move back to index 1
    const reloadedS2Handle = getRequiredElement<HTMLButtonElement>(
      '.setup-subject-row[data-subject-id="s2"] [data-reorder-handle-id="s2"]',
    );
    reloadedS2Handle.focus();
    reloadedS2Handle.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
    );

    expect(getOrder()).toEqual(['Português', 'Matemática', 'Direito']);
    expect(getRequiredElement('#reorder-status').textContent).toBe(
      'Matemática movida para a posição 2 de 3.',
    );
    expect(document.activeElement).toBe(
      getRequiredElement<HTMLButtonElement>(
        '.setup-subject-row[data-subject-id="s2"] [data-reorder-handle-id="s2"]',
      ),
    );

    // Alt+ArrowUp inside text input must NOT reorder subjects
    const nameInput = getRequiredElement<HTMLInputElement>('#subject-name-input');
    nameInput.focus();
    nameInput.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }),
    );
    expect(getOrder()).toEqual(['Português', 'Matemática', 'Direito']);
  });

  it('renders subject card header without color trigger or drag handle on dashboard', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 10,
        subjects: [
          {
            id: 's1',
            name: 'Segurança de redes, identidades e sistemas operacionais',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
          },
          {
            id: 's2',
            name: 'Criptografia',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#0d9488',
          },
        ],
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    const card = getRequiredElement<HTMLElement>('.subject-card[data-subject-id="s1"]');
    const titleWrap = card.querySelector('.subject-card-top > .subject-card-title-wrap');
    expect(titleWrap).not.toBeNull();

    const titleRow = titleWrap?.querySelector(':scope > .subject-card-title-row');
    expect(titleRow).not.toBeNull();
    expect(titleRow?.querySelector('.subject-color-btn')).toBeNull();
    const titleEl = titleRow?.querySelector<HTMLElement>('.subject-card-name');
    expect(titleEl?.textContent).toBe('Segurança de redes, identidades e sistemas operacionais');
    expect(titleEl?.title).toBe('Segurança de redes, identidades e sistemas operacionais');
    expect(titleRow?.querySelector('.subject-drag-handle')).toBeNull();

    const badgesWrap = titleWrap?.querySelector(':scope > .subject-badges');
    expect(badgesWrap?.querySelector('.difficulty-badge')).not.toBeNull();
    expect(badgesWrap?.querySelector('.weight-badge')).not.toBeNull();
    expect(card.querySelector('.subject-card-top > .subject-card-allocation')).not.toBeNull();

    expect(card.querySelector('.subject-drag-handle')).toBeNull();
    expect(card.querySelector('[data-reorder-handle-id]')).toBeNull();

    const footerMeta = card.querySelector('.subject-card-footer-meta');
    expect(footerMeta?.querySelector(':scope > .subject-pomo-info')).not.toBeNull();

    card.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
    );
    expect(
      [...document.querySelectorAll('.subject-card .subject-card-name')].map(
        (el) => el.textContent,
      ),
    ).toEqual(['Segurança de redes, identidades e sistemas operacionais', 'Criptografia']);
  });

  it('highlights next suggested subject, opens Pomodoro via quick Estudar button, updates on progress/reorder, and hides when all complete', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 8,
        subjects: [
          {
            id: 'a',
            name: 'Português',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
            checklist: [],
          },
          {
            id: 'b',
            name: 'Matemática',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#0d9488',
            checklist: [],
          },
          {
            id: 'c',
            name: 'Ética',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 3600,
            completedPomodoros: 2,
            color: '#d97706',
            checklist: [],
          },
        ],
        studySessions: [],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 1,
          shortBreakMin: 1,
          longBreakMin: 2,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    const callout = getRequiredElement<HTMLElement>('#next-subject-callout');
    const quickStudyBtn = getRequiredElement<HTMLButtonElement>('#btn-next-subject-study');

    // A=2h (0%), B=4h (0%), C=2h (50%) -> B wins by largest remainingSeconds
    expect(callout.classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#next-subject-name').textContent).toBe('Matemática');
    expect(getRequiredElement('#next-subject-meta').textContent).toContain('Maior saldo pendente');
    expect(document.querySelectorAll('.subject-card.is-suggested')).toHaveLength(1);
    expect(
      getRequiredElement<HTMLElement>('.subject-card[data-subject-id="b"]').getAttribute(
        'data-suggested',
      ),
    ).toBe('true');
    expect(
      document.querySelector('.subject-card[data-subject-id="b"] .suggested-badge')?.textContent,
    ).toBe('Próxima sugerida');

    // Quick Estudar button opens Pomodoro for suggested subject B
    quickStudyBtn.click();
    expect(getRequiredElement('#pomodoro-modal').classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#pomo-subject-name').textContent).toBe('Matemática');

    // Log 30s on B so B > 0% while A is still 0% -> suggestion switches to A (lowest-progress)
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(30_000);
    getRequiredElement<HTMLButtonElement>('#btn-pomo-save-exit').click();

    expect(getRequiredElement('#next-subject-name').textContent).toBe('Português');
    expect(getRequiredElement('#next-subject-meta').textContent).toContain(
      'Menor progresso no ciclo',
    );
    expect(
      getRequiredElement<HTMLElement>('.subject-card[data-subject-id="a"]').classList.contains(
        'is-suggested',
      ),
    ).toBe(true);
    expect(
      getRequiredElement<HTMLElement>('.subject-card[data-subject-id="b"]').classList.contains(
        'is-suggested',
      ),
    ).toBe(false);

    // Tied subjects reorder -> suggestion follows new cycle order
    app.destroy();
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 4,
        subjects: [
          {
            id: 't1',
            name: 'Alfa',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
            checklist: [],
          },
          {
            id: 't2',
            name: 'Beta',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#0d9488',
            checklist: [],
          },
        ],
        studySessions: [],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );
    document.body.innerHTML = bodyMarkup;
    app = createApp({ alarmService });

    expect(getRequiredElement('#next-subject-name').textContent).toBe('Alfa');
    expect(getRequiredElement('#next-subject-meta').textContent).toContain(
      'Próxima na ordem do ciclo',
    );

    getRequiredElement<HTMLButtonElement>('#btn-edit-cycle').click();
    getRequiredElement<HTMLButtonElement>(
      '.setup-subject-row[data-subject-id="t2"] [data-reorder-handle-id="t2"]',
    ).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();
    expect(getRequiredElement('#next-subject-name').textContent).toBe('Beta');

    // All completed -> callout hidden and no card highlighted
    app.destroy();
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 2,
        subjects: [
          {
            id: 'done1',
            name: 'Concluída',
            difficulty: 'easy',
            weight: 1,
            studiedSeconds: 7200,
            completedPomodoros: 4,
            color: '#4f46e5',
            checklist: [],
          },
        ],
        studySessions: [],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );
    document.body.innerHTML = bodyMarkup;
    app = createApp({ alarmService });

    expect(getRequiredElement('#next-subject-callout').classList.contains('hidden')).toBe(true);
    expect(document.querySelectorAll('.subject-card.is-suggested')).toHaveLength(0);
  });

  it('configures recurring rest weekdays, preserves streaks, and persists across reloads', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'evolution',
        weeklyHours: 5,
        subjects: [
          {
            id: 'math',
            name: 'Matemática',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
            checklist: [],
          },
        ],
        studySessions: [
          {
            id: 's-mon',
            subjectId: 'math',
            subjectName: 'Matemática',
            subjectColor: '#4f46e5',
            durationSeconds: 3600,
            mode: 'focus',
            status: 'completed',
            dateKey: '2025-12-29',
            completedAt: '2025-12-29T10:00:00.000Z',
          },
          {
            id: 's-thu',
            subjectId: 'math',
            subjectName: 'Matemática',
            subjectColor: '#4f46e5',
            durationSeconds: 3600,
            mode: 'focus',
            status: 'completed',
            dateKey: '2026-01-01',
            completedAt: '2026-01-01T10:00:00.000Z',
          },
        ],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    // Before rest days: Tue (2025-12-30) and Wed (2025-12-31) are missed, breaking streak to 1
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-30"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('missed');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-31"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('missed');
    expect(getRequiredElement('#evo-kpi-month-meta').textContent).toBe('1 dia ativo • 1 sessão');
    expect(getRequiredElement('#evo-kpi-streak-value').textContent).toBe('1 dia');

    // Toggle Tue (1) and Wed (2) as recurring rest days (applying to all days via modal)
    const tueBtn = getRequiredElement<HTMLButtonElement>(
      '#evo-rest-weekdays [data-rest-weekday="1"]',
    );
    const wedBtn = getRequiredElement<HTMLButtonElement>(
      '#evo-rest-weekdays [data-rest-weekday="2"]',
    );
    toggleWeekdayWithModal('#evo-rest-weekdays [data-rest-weekday="1"]', 'all');
    toggleWeekdayWithModal('#evo-rest-weekdays [data-rest-weekday="2"]', 'all');

    expect(tueBtn.getAttribute('aria-pressed')).toBe('true');
    expect(tueBtn.classList.contains('active')).toBe(true);
    expect(wedBtn.getAttribute('aria-pressed')).toBe('true');

    const tueCell = getRequiredElement('.calendar-day-btn[data-date-key="2025-12-30"]');
    expect(tueCell.getAttribute('data-day-status')).toBe('rest');
    expect(tueCell.querySelector('.calendar-day-duration')?.textContent).toBe('Folga');
    expect(tueCell.getAttribute('aria-label')).toContain('dia de folga');

    const wedCell = getRequiredElement('.calendar-day-btn[data-date-key="2025-12-31"]');
    expect(wedCell.getAttribute('data-day-status')).toBe('rest');
    expect(getRequiredElement('#evo-kpi-streak-value').textContent).toBe('2 dias');

    // Persisted and restored on reload
    const raw = localStorage.getItem(STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw as string) as {
      restDays: { weekdays: number[]; dates: string[]; excludedDates: string[] };
    };
    expect(parsed.restDays).toEqual({ weekdays: [1, 2], dates: [], excludedDates: [] });

    app.destroy();
    document.body.innerHTML = bodyMarkup;
    app = createApp({ alarmService });

    expect(
      getRequiredElement('#evo-rest-weekdays [data-rest-weekday="1"]').getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      getRequiredElement('#evo-rest-weekdays [data-rest-weekday="2"]').getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-31"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('rest');
    expect(getRequiredElement('#evo-kpi-streak-value').textContent).toBe('2 dias');
  });

  it('toggles specific rest dates, excludes recurring occurrences, and hides rest bar in week mode', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'evolution',
        weeklyHours: 5,
        subjects: [
          {
            id: 'math',
            name: 'Matemática',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
            checklist: [],
          },
        ],
        studySessions: [],
        restDays: { weekdays: [2], dates: [], excludedDates: [] }, // Wednesdays recurring
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    // Select a missed non-recurring date (2025-12-30 Tuesday) and mark it as rest
    getRequiredElement<HTMLButtonElement>('.calendar-day-btn[data-date-key="2025-12-30"]').click();
    const toggleBtn = getRequiredElement<HTMLButtonElement>('#btn-evo-toggle-rest-day');
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');
    expect(toggleBtn.textContent).toBe('Marcar como folga');
    expect(getRequiredElement('#evo-selected-day-rest-badge').classList.contains('hidden')).toBe(
      true,
    );

    toggleBtn.click();
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('true');
    expect(toggleBtn.textContent).toBe('Remover folga deste dia');
    expect(getRequiredElement('#evo-selected-day-rest-badge').classList.contains('hidden')).toBe(
      false,
    );
    expect(getRequiredElement('.evo-rest-note').textContent).toContain('Dia de folga planejado');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-30"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('rest');

    // Unmark reverts to missed
    toggleBtn.click();
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-30"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('missed');

    // Select a recurring Wednesday (2025-12-31) and remove rest for only that occurrence
    getRequiredElement<HTMLButtonElement>('.calendar-day-btn[data-date-key="2025-12-31"]').click();
    expect(getRequiredElement('#evo-selected-day-rest-hint').textContent).toBe(
      'Folga semanal recorrente',
    );
    toggleBtn.click();

    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-31"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('missed');
    expect(getRequiredElement('#evo-selected-day-rest-hint').textContent).toBe(
      'Folga semanal removida nesta data',
    );
    // Other Wednesday (2025-12-24) remains rest
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-24"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('rest');

    // Selecting a week hides the day rest bar
    getRequiredElement<HTMLButtonElement>(
      '.calendar-week-total[data-week-start="2025-12-28"]',
    ).click();
    expect(getRequiredElement('#evo-day-rest-bar').classList.contains('hidden')).toBe(true);
  });

  it('preserves specific rest dates independently when toggling recurring weekdays on and off', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'evolution',
        weeklyHours: 5,
        subjects: [
          {
            id: 'math',
            name: 'Matemática',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
            checklist: [],
          },
        ],
        studySessions: [],
        restDays: { weekdays: [], dates: [], excludedDates: [] },
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    const sundayDayBtn = getRequiredElement<HTMLButtonElement>(
      '.calendar-day-btn[data-date-key="2025-12-28"]',
    );
    const toggleDayBtn = getRequiredElement<HTMLButtonElement>('#btn-evo-toggle-rest-day');
    const hint = getRequiredElement('#evo-selected-day-rest-hint');

    // 1. Mark specific Sunday 2025-12-28 as rest
    sundayDayBtn.click();
    toggleDayBtn.click();
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-28"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('rest');
    expect(hint.textContent).toBe('Folga marcada para esta data');

    // 2. Enable recurring Sunday -> both 2025-12-28 and 2025-12-21 (in December grid) are rest
    toggleWeekdayWithModal('#evo-rest-weekdays [data-rest-weekday="6"]', 'all');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-28"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('rest');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-21"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('rest');
    expect(hint.textContent).toBe('Folga individual (prioritária sobre a semanal)');

    // 3. Disable recurring Sunday -> specific Sunday stays rest, other Sunday reverts
    toggleWeekdayWithModal('#evo-rest-weekdays [data-rest-weekday="6"]', 'all');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-28"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('rest');
    expect(hint.textContent).toBe('Folga marcada para esta data');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-21"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('missed');

    // 4. Enable recurring Sunday again and explicitly remove 2025-12-28 -> becomes missed and stays missed when recurring is disabled
    toggleWeekdayWithModal('#evo-rest-weekdays [data-rest-weekday="6"]', 'all');
    toggleDayBtn.click();
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-28"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('missed');
    expect(hint.textContent).toBe('Folga semanal removida nesta data');

    toggleWeekdayWithModal('#evo-rest-weekdays [data-rest-weekday="6"]', 'all');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-28"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('missed');

    // 5. Order independence: enable recurring Sunday -> unmark 2025-12-28 -> re-mark 2025-12-28 -> disable recurring Sunday
    toggleWeekdayWithModal('#evo-rest-weekdays [data-rest-weekday="6"]', 'all');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-28"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('rest');
    toggleDayBtn.click();
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-28"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('missed');
    toggleDayBtn.click();
    expect(hint.textContent).toBe('Folga individual (prioritária sobre a semanal)');

    toggleWeekdayWithModal('#evo-rest-weekdays [data-rest-weekday="6"]', 'all');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-28"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('rest');
    expect(hint.textContent).toBe('Folga marcada para esta data');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-21"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('missed');
  });

  it('pins a recurring rest day as individual and handles rest-weekday confirmation modal choices and streak warnings', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'evolution',
        weeklyHours: 5,
        subjects: [
          {
            id: 'math',
            name: 'Matemática',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
            checklist: [],
          },
        ],
        // System clock is Thu 2026-01-01; studied Mon 2025-12-29 & Thu 2026-01-01
        studySessions: [
          {
            id: 's-mon',
            subjectId: 'math',
            subjectName: 'Matemática',
            subjectColor: '#4f46e5',
            durationSeconds: 3600,
            mode: 'focus',
            status: 'completed',
            dateKey: '2025-12-29',
            completedAt: '2025-12-29T10:00:00.000Z',
          },
          {
            id: 's-thu',
            subjectId: 'math',
            subjectName: 'Matemática',
            subjectColor: '#4f46e5',
            durationSeconds: 3600,
            mode: 'focus',
            status: 'completed',
            dateKey: '2026-01-01',
            completedAt: '2026-01-01T10:00:00.000Z',
          },
        ],
        restDays: { weekdays: [1, 2], dates: [], excludedDates: [] }, // Tue & Wed recurring
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });
    expect(getRequiredElement('#evo-kpi-streak-value').textContent).toBe('2 dias');

    // 1. Select recurring Tuesday 2025-12-30 -> pin button is visible; click it to promote to individual
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-30"]').getAttribute(
        'data-rest-kind',
      ),
    ).toBe('recurring');
    getRequiredElement<HTMLButtonElement>('.calendar-day-btn[data-date-key="2025-12-30"]').click();
    const pinBtn = getRequiredElement<HTMLButtonElement>('#btn-evo-pin-rest-day');
    expect(pinBtn.classList.contains('hidden')).toBe(false);
    pinBtn.click();
    expect(pinBtn.classList.contains('hidden')).toBe(true);
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-30"]').getAttribute(
        'data-rest-kind',
      ),
    ).toBe('individual');
    expect(getRequiredElement('#evo-selected-day-rest-hint').textContent).toBe(
      'Folga individual (prioritária sobre a semanal)',
    );

    // 2. Click recurring Tue button -> modal warns about streak impact; Cancel & Escape make no change
    const modal = getRequiredElement('#rest-weekday-modal');
    const tueBtn = getRequiredElement<HTMLButtonElement>(
      '#evo-rest-weekdays [data-rest-weekday="1"]',
    );
    tueBtn.click();
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#rest-weekday-modal-title').textContent).toBe(
      'Remover folga fixa das terças-feiras?',
    );
    expect(getRequiredElement('#rest-weekday-warning-title').textContent).toContain('sequência');
    // 2025-12-30 is pinned, so removing recurring Tue does NOT break streak (stays 2 dias)
    expect(getRequiredElement('#rest-weekday-impact').classList.contains('hidden')).toBe(true);

    getRequiredElement<HTMLButtonElement>('#btn-cancel-rest-weekday').click();
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(tueBtn.getAttribute('aria-pressed')).toBe('true');

    // 3. Click recurring Wed (2) -> unpinned, so modal displays exact streak impact delta
    const wedBtn = getRequiredElement<HTMLButtonElement>(
      '#evo-rest-weekdays [data-rest-weekday="2"]',
    );
    wedBtn.click();
    expect(getRequiredElement('#rest-weekday-impact').classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#rest-weekday-impact').textContent).toContain('2 dias → 1 dia');

    // Escape closes without changing state
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(wedBtn.getAttribute('aria-pressed')).toBe('true');

    // 4. Confirm 'Manter anteriores' on Wed -> past Wed stays rest & streak stays 2 dias
    wedBtn.click();
    expect(getRequiredElement('#btn-rest-weekday-future-only').textContent).toBe(
      'Manter anteriores',
    );
    getRequiredElement<HTMLButtonElement>('#btn-rest-weekday-future-only').click();
    expect(wedBtn.getAttribute('aria-pressed')).toBe('false');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-31"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('rest');
    expect(getRequiredElement('#evo-kpi-streak-value').textContent).toBe('2 dias');

    // 5. Remove recurring Tue with 'Remover de todos os dias' -> pinned 2025-12-30 stays rest, unpinned 2025-12-23 becomes missed
    tueBtn.click();
    expect(getRequiredElement('#btn-rest-weekday-all').textContent).toBe(
      'Remover de todos os dias',
    );
    getRequiredElement<HTMLButtonElement>('#btn-rest-weekday-all').click();
    expect(tueBtn.getAttribute('aria-pressed')).toBe('false');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-30"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('rest');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-23"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('missed');

    // 6. Add recurring Sunday (6) with 'Só a partir de hoje' vs 'Aplicar em todos os dias'
    const sunBtn = getRequiredElement<HTMLButtonElement>(
      '#evo-rest-weekdays [data-rest-weekday="6"]',
    );
    sunBtn.click();
    expect(getRequiredElement('#rest-weekday-modal-title').textContent).toBe(
      'Ativar folga fixa aos domingos?',
    );
    expect(getRequiredElement('#btn-rest-weekday-future-only').textContent).toBe(
      'Só a partir de hoje',
    );
    expect(getRequiredElement('#btn-rest-weekday-all').textContent).toBe(
      'Aplicar em todos os dias',
    );
    getRequiredElement<HTMLButtonElement>('#btn-rest-weekday-future-only').click();
    expect(sunBtn.getAttribute('aria-pressed')).toBe('true');
    // Past Sunday 2025-12-28 remains missed (not retroactively changed)
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-28"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('missed');

    // Remove and re-add with 'Aplicar em todos os dias' -> past Sunday 2025-12-28 becomes rest
    toggleWeekdayWithModal('#evo-rest-weekdays [data-rest-weekday="6"]', 'all');
    toggleWeekdayWithModal('#evo-rest-weekdays [data-rest-weekday="6"]', 'all');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2025-12-28"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('rest');
  });

  it('keeps studied status with rest indicator on planned rest days and preserves rest config on history clear', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'evolution',
        weeklyHours: 5,
        subjects: [
          {
            id: 'math',
            name: 'Matemática',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
            checklist: [],
          },
        ],
        studySessions: [
          {
            id: 's-rest-study',
            subjectId: 'math',
            subjectName: 'Matemática',
            subjectColor: '#4f46e5',
            durationSeconds: 3600,
            mode: 'focus',
            status: 'completed',
            dateKey: '2026-01-01', // Thursday (weekday 3)
            completedAt: '2026-01-01T10:00:00.000Z',
          },
        ],
        restDays: { weekdays: [3], dates: ['2025-12-30'], excludedDates: [] },
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    const todayCell = getRequiredElement('.calendar-day-btn[data-date-key="2026-01-01"]');
    expect(todayCell.getAttribute('data-day-status')).toBe('studied');
    expect(todayCell.getAttribute('data-rest-day')).toBe('true');
    expect(todayCell.querySelector('.calendar-day-rest-dot')).not.toBeNull();
    expect(todayCell.querySelector('.calendar-day-duration')?.textContent).toBe('1h');
    expect(todayCell.getAttribute('aria-label')).toContain('(dia de folga)');

    // Selected day panel shows badge, extra study hint, and session content
    expect(getRequiredElement('#evo-selected-day-rest-badge').classList.contains('hidden')).toBe(
      false,
    );
    expect(getRequiredElement('#evo-selected-day-rest-hint').textContent).toBe(
      'Estudo extra contabilizado normalmente',
    );
    expect(getRequiredElement('#evo-selected-day-content').textContent).toContain('Matemática');

    // Wiping all data clears sessions, restDays config, subjects, and localStorage
    const wipeBtn = getRequiredElement<HTMLButtonElement>('#btn-wipe-all-data');
    expect(wipeBtn.disabled).toBe(false);
    wipeBtn.click();
    getRequiredElement<HTMLButtonElement>('#btn-confirm-wipe-data').click();

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(getRequiredElement('#step-hours').classList.contains('hidden')).toBe(false);
    expect(
      getRequiredElement('#hours-rest-weekdays [data-rest-weekday="3"]').getAttribute(
        'aria-pressed',
      ),
    ).toBe('false');
    expect(
      getRequiredElement('.calendar-day-btn[data-date-key="2026-01-01"]').getAttribute(
        'data-day-status',
      ),
    ).toBe('default');
    expect(wipeBtn.disabled).toBe(false);
  });

  it('triggers Pomodoro notifications on completion and persists notification toggle', async () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    const notificationService = {
      isDesktopRuntime: vi.fn(() => false),
      getPermissionStatus: vi.fn(() => 'default' as const),
      requestPermission: vi.fn(async () => 'granted' as const),
      notify: vi.fn(async () => true),
      notifyPomodoroComplete: vi.fn(async () => true),
    };

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 5,
        subjects: [
          {
            id: 's1',
            name: 'Física',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
          },
        ],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 1,
          shortBreakMin: 1,
          longBreakMin: 2,
          soundEnabled: true,
          notificationsEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService, notificationService });
    getRequiredElement<HTMLButtonElement>('.btn-study').click();

    // Starting with default permission requests permission under user gesture
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    expect(notificationService.requestPermission).toHaveBeenCalledTimes(1);

    // Completing focus block dispatches notification
    vi.advanceTimersByTime(60_000);
    expect(notificationService.notifyPomodoroComplete).toHaveBeenCalledWith(
      {
        mode: 'focus',
        subjectName: 'Física',
        creditedSeconds: 60,
        suggestedNextMode: 'shortBreak',
        subjectGoalCompleted: false,
      },
      true,
    );

    // Toggling checkbox off persists notificationsEnabled: false
    getRequiredElement<HTMLButtonElement>('#btn-pomo-settings').click();
    const checkbox = getRequiredElement<HTMLInputElement>('#cfg-pomo-notifications');
    expect(checkbox.checked).toBe(true);
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));

    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      pomodoroConfig: { notificationsEnabled: boolean };
    };
    expect(persisted.pomodoroConfig.notificationsEnabled).toBe(false);

    // Switching to shortBreak and completing sends enabled = false
    getRequiredElement<HTMLButtonElement>('#btn-pomo-next-action').click();
    vi.advanceTimersByTime(60_000);
    expect(notificationService.notifyPomodoroComplete).toHaveBeenLastCalledWith(
      {
        mode: 'shortBreak',
        subjectName: 'Física',
        creditedSeconds: 0,
        suggestedNextMode: 'focus',
      },
      false,
    );
  });

  it('configures recurring rest weekdays on step 1 with live daily hint, unsaved input preservation, and evolution sync', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'hours',
        weeklyHours: 20,
        subjects: [
          {
            id: 'math',
            name: 'Matemática',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#4f46e5',
            checklist: [],
          },
        ],
        studySessions: [
          // 2025-12-29 Mon and 2026-01-01 Thu (system clock is Thu 2026-01-01)
          {
            id: 's-mon',
            subjectId: 'math',
            subjectName: 'Matemática',
            subjectColor: '#4f46e5',
            durationSeconds: 3600,
            mode: 'focus',
            status: 'completed',
            dateKey: '2025-12-29',
            completedAt: '2025-12-29T10:00:00.000Z',
          },
          {
            id: 's-thu',
            subjectId: 'math',
            subjectName: 'Matemática',
            subjectColor: '#4f46e5',
            durationSeconds: 3600,
            mode: 'focus',
            status: 'completed',
            dateKey: '2026-01-01',
            completedAt: '2026-01-01T10:00:00.000Z',
          },
        ],
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    const hoursInput = getRequiredElement<HTMLInputElement>('#weekly-hours-input');
    const hint = getRequiredElement('#hours-rest-hint');
    const hoursRestLabels = [
      ...document.querySelectorAll('#hours-rest-weekdays .rest-weekday-btn'),
    ].map((node) => node.textContent);
    expect(hoursRestLabels).toEqual(['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']);
    const tueBtn = getRequiredElement<HTMLButtonElement>(
      '#hours-rest-weekdays [data-rest-weekday="1"]',
    );
    const wedBtn = getRequiredElement<HTMLButtonElement>(
      '#hours-rest-weekdays [data-rest-weekday="2"]',
    );

    expect(hint.textContent).toContain('Dias de folga não quebram sua sequência de estudos.');

    // Type unsaved hours value, then toggle rest weekdays -> must NOT clobber input
    hoursInput.value = '10';
    hoursInput.dispatchEvent(new Event('input', { bubbles: true }));
    toggleWeekdayWithModal('#hours-rest-weekdays [data-rest-weekday="1"]', 'all');
    toggleWeekdayWithModal('#hours-rest-weekdays [data-rest-weekday="2"]', 'all');

    expect(hoursInput.value).toBe('10');
    expect(tueBtn.getAttribute('aria-pressed')).toBe('true');
    expect(wedBtn.getAttribute('aria-pressed')).toBe('true');
    // 10h / 5 study days = 2h 00min/day
    expect(hint.textContent).toBe(
      '5 dias de estudo por semana (~2h 00min/dia). Dias de folga não quebram sua sequência.',
    );

    // Preset chip updates live hint as well (15h / 5 = 3h 00min/day)
    getRequiredElement<HTMLButtonElement>('[data-hours-preset="15"]').click();
    expect(hint.textContent).toBe(
      '5 dias de estudo por semana (~3h 00min/dia). Dias de folga não quebram sua sequência.',
    );

    // All 7 days selected shows all-rest hint
    for (const day of [0, 3, 4, 5, 6]) {
      toggleWeekdayWithModal(`#hours-rest-weekdays [data-rest-weekday="${day}"]`, 'all');
    }
    expect(hint.textContent).toBe(
      'Todos os dias estão marcados como folga. Dias de folga não quebram sua sequência.',
    );

    // Toggle back to just Tue (1) and Wed (2)
    for (const day of [0, 3, 4, 5, 6]) {
      toggleWeekdayWithModal(`#hours-rest-weekdays [data-rest-weekday="${day}"]`, 'all');
    }

    // Submit hours and verify rest days protect streak on Dashboard and sync to Evolution
    getRequiredElement<HTMLFormElement>('#hours-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();

    expect(getRequiredElement('#kpi-streak-card').getAttribute('data-streak-status')).toBe(
      'active-today',
    );
    expect(getRequiredElement('#kpi-streak-value').textContent).toBe('2 dias');
    expect(getRequiredElement('#kpi-streak-badge').textContent).toBe('Hoje ✓');
    expect(getRequiredElement('#kpi-streak-meta').textContent).toBe('Seu recorde!');

    // Navigate to Evolution -> buttons stay synced and toggle back syncs to Step 1
    getRequiredElement<HTMLButtonElement>('#btn-nav-evolution').click();
    expect(
      getRequiredElement('#evo-rest-weekdays [data-rest-weekday="1"]').getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      getRequiredElement('#evo-rest-weekdays [data-rest-weekday="2"]').getAttribute('aria-pressed'),
    ).toBe('true');
    expect(getRequiredElement('#evo-kpi-streak-value').textContent).toBe('2 dias');

    // Toggle Wednesday off from Evolution, reload on step 1 and verify sync
    toggleWeekdayWithModal('#evo-rest-weekdays [data-rest-weekday="2"]', 'all');
    expect(getRequiredElement('#evo-kpi-streak-value').textContent).toBe('1 dia');

    app.destroy();
    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      step: string;
      profiles: Array<{ weeklyHours: number }>;
      restDays: { weekdays: number[] };
    };
    expect(persisted.profiles[0]?.weeklyHours).toBe(15);
    expect(persisted.restDays.weekdays).toEqual([1]);

    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...persisted, step: 'hours' }));
    document.body.innerHTML = bodyMarkup;
    app = createApp({ alarmService });

    expect(
      getRequiredElement('#hours-rest-weekdays [data-rest-weekday="1"]').getAttribute(
        'aria-pressed',
      ),
    ).toBe('true');
    expect(
      getRequiredElement('#hours-rest-weekdays [data-rest-weekday="2"]').getAttribute(
        'aria-pressed',
      ),
    ).toBe('false');
  });

  it('updates dashboard streak KPI live on Pomodoro completion and renders inactive, at-risk, and rest-day states', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    // 1. Inactive state -> live update to active-today on Pomodoro completion
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 5,
        subjects: [
          {
            id: 's1',
            name: 'Biologia',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#10b981',
          },
        ],
        studySessions: [],
        restDays: { weekdays: [], dates: [], excludedDates: [] },
        theme: 'light',
        pomodoroConfig: {
          focusMin: 1,
          shortBreakMin: 1,
          longBreakMin: 2,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });
    expect(getRequiredElement('#kpi-streak-card').getAttribute('data-streak-status')).toBe(
      'inactive',
    );
    expect(getRequiredElement('#kpi-streak-value').textContent).toBe('0 dias');
    expect(getRequiredElement('#kpi-streak-badge').classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#kpi-streak-meta').textContent).toBe('Estude hoje para começar');

    // Complete a 1-min Pomodoro block -> streak updates immediately on Dashboard
    getRequiredElement<HTMLButtonElement>('.btn-study').click();
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(60_000);

    expect(getRequiredElement('#kpi-streak-card').getAttribute('data-streak-status')).toBe(
      'active-today',
    );
    expect(getRequiredElement('#kpi-streak-value').textContent).toBe('1 dia');
    expect(getRequiredElement('#kpi-streak-badge').textContent).toBe('Hoje ✓');
    expect(getRequiredElement('#kpi-streak-meta').textContent).toBe('Recorde: 1 dia');

    // 2. At-risk state with longer historical record
    app.destroy();
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 5,
        subjects: [
          {
            id: 's1',
            name: 'Biologia',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 0,
            completedPomodoros: 0,
            color: '#10b981',
          },
        ],
        studySessions: [
          {
            id: 'old-1',
            subjectId: 's1',
            subjectName: 'Biologia',
            subjectColor: '#10b981',
            durationSeconds: 1500,
            mode: 'focus',
            status: 'completed',
            dateKey: '2025-12-10',
            completedAt: '2025-12-10T10:00:00.000Z',
          },
          {
            id: 'old-2',
            subjectId: 's1',
            subjectName: 'Biologia',
            subjectColor: '#10b981',
            durationSeconds: 1500,
            mode: 'focus',
            status: 'completed',
            dateKey: '2025-12-11',
            completedAt: '2025-12-11T10:00:00.000Z',
          },
          {
            id: 'old-3',
            subjectId: 's1',
            subjectName: 'Biologia',
            subjectColor: '#10b981',
            durationSeconds: 1500,
            mode: 'focus',
            status: 'completed',
            dateKey: '2025-12-12',
            completedAt: '2025-12-12T10:00:00.000Z',
          },
          {
            id: 'yday',
            subjectId: 's1',
            subjectName: 'Biologia',
            subjectColor: '#10b981',
            durationSeconds: 1500,
            mode: 'focus',
            status: 'completed',
            dateKey: '2025-12-31',
            completedAt: '2025-12-31T10:00:00.000Z',
          },
        ],
        restDays: { weekdays: [], dates: [], excludedDates: [] },
        theme: 'light',
        pomodoroConfig: {
          focusMin: 25,
          shortBreakMin: 5,
          longBreakMin: 15,
          soundEnabled: true,
        },
      }),
    );
    document.body.innerHTML = bodyMarkup;
    app = createApp({ alarmService });

    expect(getRequiredElement('#kpi-streak-card').getAttribute('data-streak-status')).toBe(
      'at-risk',
    );
    expect(getRequiredElement('#kpi-streak-value').textContent).toBe('1 dia');
    expect(getRequiredElement('#kpi-streak-badge').textContent).toBe('Falta hoje');
    expect(getRequiredElement('#kpi-streak-meta').textContent).toBe(
      'Estude hoje para manter • Recorde: 3 dias',
    );

    // 3. Rest-day state when today (2026-01-01 Thursday = weekday 3) is a rest day
    getRequiredElement<HTMLButtonElement>('#btn-nav-evolution').click();
    toggleWeekdayWithModal('#evo-rest-weekdays [data-rest-weekday="3"]', 'all');

    expect(getRequiredElement('#evo-kpi-streak-card').getAttribute('data-streak-status')).toBe(
      'rest-day',
    );
    expect(getRequiredElement('#evo-kpi-streak-value').textContent).toBe('1 dia');
    expect(getRequiredElement('#evo-kpi-streak-badge').textContent).toBe('Folga');
    expect(getRequiredElement('#evo-kpi-streak-meta').textContent).toBe(
      'Protegida pela folga • Recorde: 3 dias',
    );

    getRequiredElement<HTMLButtonElement>('#btn-nav-dashboard').click();
    expect(getRequiredElement('#kpi-streak-card').getAttribute('data-streak-status')).toBe(
      'rest-day',
    );
    expect(getRequiredElement('#kpi-streak-badge').textContent).toBe('Folga');
    expect(getRequiredElement('#kpi-streak-meta').textContent).toBe(
      'Protegida pela folga • Recorde: 3 dias',
    );
  });

  it('shows congratulations modal and persistent banner when all subjects complete, deferring until Pomodoro closes', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 1, // 60min total -> 30min each
        subjects: [
          {
            id: 's1',
            name: 'Matemática',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 1800,
            completedPomodoros: 1,
            color: '#4f46e5',
          },
          {
            id: 's2',
            name: 'História',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 1740, // 29min -> needs 1min
            completedPomodoros: 1,
            color: '#0d9488',
          },
        ],
        studySessions: [
          {
            id: 'sess-prev',
            subjectId: 's1',
            subjectName: 'Matemática',
            subjectColor: '#4f46e5',
            durationSeconds: 1800,
            mode: 'focus',
            status: 'completed',
            dateKey: '2025-12-31',
            completedAt: '2025-12-31T10:00:00.000Z',
          },
        ],
        restDays: { weekdays: [], dates: [], excludedDates: [] },
        theme: 'light',
        pomodoroConfig: {
          focusMin: 1,
          shortBreakMin: 1,
          longBreakMin: 2,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    const modal = getRequiredElement('#cycle-complete-modal');
    const banner = getRequiredElement('#cycle-complete-banner');
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(banner.classList.contains('hidden')).toBe(true);

    // Complete last pending subject via Pomodoro with 10s overtime
    getRequiredElement<HTMLButtonElement>('#btn-next-subject-study').click();
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(60_000);

    // Banner updates behind modal, but celebration modal MUST wait until Pomodoro closes
    expect(banner.classList.contains('hidden')).toBe(false);
    expect(modal.classList.contains('hidden')).toBe(true);

    vi.advanceTimersByTime(10_000);
    getRequiredElement<HTMLButtonElement>('#btn-pomo-next-action').click();
    expect(getRequiredElement('#pomodoro-modal').classList.contains('hidden')).toBe(true);
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#cycle-complete-studied').textContent).toBe('1h 00min');
    expect(getRequiredElement('#cycle-complete-subjects').textContent).toBe('2 / 2');
    expect(getRequiredElement('#cycle-complete-streak').textContent).toBe('2 dias');

    // Escape / 'Agora não' dismisses modal while keeping banner visible
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(banner.classList.contains('hidden')).toBe(false);

    // Reloading an already-completed cycle does NOT reopen modal, but keeps banner visible
    app.destroy();
    document.body.innerHTML = bodyMarkup;
    app = createApp({ alarmService });
    expect(getRequiredElement('#cycle-complete-modal').classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#cycle-complete-banner').classList.contains('hidden')).toBe(false);

    // Banner 'Editar / replanejar' navigates to subjects step without losing progress
    getRequiredElement<HTMLButtonElement>('#btn-banner-replan').click();
    expect(getRequiredElement('#step-subjects').classList.contains('hidden')).toBe(false);
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();
    expect(getRequiredElement('#kpi-subject-count').textContent).toBe('2 / 2 concluídas');

    // Reset week from banner -> modal -> confirm -> hides banner and resets progress (keeps history & streak)
    getRequiredElement<HTMLButtonElement>('#btn-banner-reset-week').click();
    expect(getRequiredElement('#reset-week-modal').classList.contains('hidden')).toBe(false);
    getRequiredElement<HTMLButtonElement>('#btn-confirm-reset').click();
    expect(getRequiredElement('#cycle-complete-banner').classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('0min');
    expect(getRequiredElement('#kpi-streak-value').textContent).toBe('2 dias');
  });

  it('allows resetting week or replanning directly from the cycle complete celebration modal', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'dashboard',
        weeklyHours: 0.5, // 30min
        subjects: [
          {
            id: 's1',
            name: 'Redação',
            difficulty: 'medium',
            weight: 1,
            studiedSeconds: 1740, // 29min
            completedPomodoros: 1,
            color: '#e11d48',
          },
        ],
        studySessions: [],
        restDays: { weekdays: [], dates: [], excludedDates: [] },
        theme: 'light',
        pomodoroConfig: {
          focusMin: 1,
          shortBreakMin: 1,
          longBreakMin: 2,
          soundEnabled: true,
        },
      }),
    );

    app = createApp({ alarmService });

    // Complete -> close Pomodoro -> click 'Editar / replanejar semana'
    getRequiredElement<HTMLButtonElement>('.btn-study').click();
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(60_000);
    getRequiredElement<HTMLButtonElement>('#btn-pomo-next-action').click();
    expect(getRequiredElement('#cycle-complete-modal').classList.contains('hidden')).toBe(false);

    getRequiredElement<HTMLButtonElement>('#btn-cycle-complete-replan').click();
    expect(getRequiredElement('#cycle-complete-modal').classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#step-subjects').classList.contains('hidden')).toBe(false);

    // Increase hours to 1h -> go dashboard (not completed), then reduce back to 0.5h -> completes again
    getRequiredElement<HTMLButtonElement>('#btn-change-hours').click();
    getRequiredElement<HTMLInputElement>('#weekly-hours-input').value = '1';
    getRequiredElement<HTMLFormElement>('#hours-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();
    expect(getRequiredElement('#cycle-complete-banner').classList.contains('hidden')).toBe(true);

    getRequiredElement<HTMLButtonElement>('#btn-dashboard-edit-hours').click();
    getRequiredElement<HTMLInputElement>('#weekly-hours-input').value = '0.5';
    getRequiredElement<HTMLFormElement>('#hours-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();
    expect(getRequiredElement('#cycle-complete-modal').classList.contains('hidden')).toBe(false);

    // Click 'Resetar semana' directly in celebration modal -> resets progress and hides banner
    getRequiredElement<HTMLButtonElement>('#btn-cycle-complete-reset').click();
    expect(getRequiredElement('#cycle-complete-modal').classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#cycle-complete-banner').classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('0min');
    expect(getRequiredElement('#kpi-subject-count').textContent).toBe('0 / 1 concluídas');
  });

  it('detects duplicate subject names after 80-char truncation and enforces MAX_STORED_SUBJECTS', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'subjects',
        weeklyHours: 20,
        subjects: [],
      }),
    );

    app = createApp();

    const nameInput = getRequiredElement<HTMLInputElement>('#subject-name-input');
    const addForm = getRequiredElement<HTMLFormElement>('#subject-form');
    const errorEl = getRequiredElement('#subject-error');

    const base80 = 'A'.repeat(80);
    nameInput.value = base80;
    addForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(errorEl.textContent).toBe('');

    nameInput.value = `${base80}X`;
    addForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(errorEl.textContent).toContain('Essa matéria já está na sua lista.');

    app.destroy();

    const fullSubjects = Array.from({ length: MAX_STORED_SUBJECTS }, (_, idx) => ({
      id: `s-${idx}`,
      name: `Matéria ${idx}`,
      difficulty: 'medium',
      weight: 1,
      studiedSeconds: 0,
      completedPomodoros: 0,
      color: '#4f46e5',
      checklist: [],
    }));
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        step: 'subjects',
        weeklyHours: 20,
        subjects: fullSubjects,
      }),
    );

    app = createApp();
    const cappedNameInput = getRequiredElement<HTMLInputElement>('#subject-name-input');
    const cappedForm = getRequiredElement<HTMLFormElement>('#subject-form');
    const cappedErrorEl = getRequiredElement('#subject-error');

    cappedNameInput.value = 'Nova Matéria Extra';
    cappedForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(cappedErrorEl.textContent).toContain(String(MAX_STORED_SUBJECTS));
  });

  it('creates, isolates, renames, switches, and deletes study profiles while preserving Evolution history', () => {
    const alarmService = { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) };
    app = createApp({ alarmService });

    // Set up first profile with 10h and 1 subject
    getRequiredElement<HTMLInputElement>('#weekly-hours-input').value = '10';
    getRequiredElement<HTMLFormElement>('#hours-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    getRequiredElement<HTMLInputElement>('#subject-name-input').value = 'Direito';
    getRequiredElement<HTMLFormElement>('#subject-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();

    // Record a session on profile 1
    getRequiredElement<HTMLButtonElement>('.subject-card .btn-study').click();
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(60_000);
    getRequiredElement<HTMLButtonElement>('#btn-pomo-save-exit').click();
    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('1min');

    // Open profile switcher -> Gerenciar perfis...
    getRequiredElement<HTMLButtonElement>('#btn-profile-switcher').click();
    expect(getRequiredElement('#profile-switcher-menu').classList.contains('hidden')).toBe(false);
    getRequiredElement<HTMLButtonElement>('#btn-manage-profiles').click();
    expect(getRequiredElement('#profile-manager-modal').classList.contains('hidden')).toBe(false);

    // Only 1 profile exists -> delete button is disabled
    const firstDeleteBtn = getRequiredElement<HTMLButtonElement>(
      '.profile-manager-row .btn-danger-text',
    );
    expect(firstDeleteBtn.disabled).toBe(true);

    // Create second profile
    getRequiredElement<HTMLInputElement>('#new-profile-name-input').value = 'Faculdade';
    getRequiredElement<HTMLFormElement>('#create-profile-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    expect(getRequiredElement('#profile-switcher-name').textContent).toBe('Faculdade');
    getRequiredElement<HTMLButtonElement>('#btn-done-profile-manager').click();

    // Second profile is isolated on step 1 with default 20h
    expect(getRequiredElement('#step-hours').classList.contains('hidden')).toBe(false);
    expect(getRequiredElement<HTMLInputElement>('#weekly-hours-input').value).toBe('20');

    getRequiredElement<HTMLInputElement>('#weekly-hours-input').value = '16';
    getRequiredElement<HTMLFormElement>('#hours-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    getRequiredElement<HTMLInputElement>('#subject-name-input').value = 'Cálculo';
    getRequiredElement<HTMLFormElement>('#subject-form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();
    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('0min');
    expect(getRequiredElement('.subject-card-name').textContent).toBe('Cálculo');

    // Record a session on profile 2
    getRequiredElement<HTMLButtonElement>('.subject-card .btn-study').click();
    getRequiredElement<HTMLButtonElement>('#btn-pomo-toggle').click();
    vi.advanceTimersByTime(120_000);
    getRequiredElement<HTMLButtonElement>('#btn-pomo-save-exit').click();
    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('2min');

    // Evolution unifies both profiles by default (1min + 2min = 3min) and filters per profile
    getRequiredElement<HTMLButtonElement>('#btn-nav-evolution').click();
    expect(getRequiredElement('#evo-kpi-today').textContent).toBe('3min');

    const filterSelect = getRequiredElement<HTMLSelectElement>('#evo-profile-filter');
    const facOption = Array.from(filterSelect.options).find((opt) => opt.text === 'Faculdade');
    expect(facOption).toBeDefined();
    filterSelect.value = facOption?.value ?? 'all';
    filterSelect.dispatchEvent(new Event('change'));
    expect(getRequiredElement('#evo-kpi-today').textContent).toBe('2min');

    // Switch back to all and delete profile 1 -> its session stays in Evolution
    filterSelect.value = 'all';
    filterSelect.dispatchEvent(new Event('change'));
    getRequiredElement<HTMLButtonElement>('#btn-profile-switcher').click();
    getRequiredElement<HTMLButtonElement>('#btn-manage-profiles').click();
    const deleteButtons = document.querySelectorAll<HTMLButtonElement>(
      '.profile-manager-row .btn-danger-text',
    );
    deleteButtons[0]?.click();
    getRequiredElement<HTMLButtonElement>('.profile-delete-confirm .btn-danger').click();
    getRequiredElement<HTMLButtonElement>('#btn-done-profile-manager').click();

    expect(getRequiredElement('#evo-kpi-today').textContent).toBe('3min');
    expect(document.querySelectorAll('.evo-session-item').length).toBeGreaterThanOrEqual(2);
  });

  it('exports valid JSON backup and merges Linux + Windows backups via preview without duplicating IDs', async () => {
    const exported: Array<{ filename: string; content: string }> = [];
    const backupIoService = {
      exportBackupFile: vi.fn(async (filename: string, content: string) => {
        exported.push({ filename, content });
        return { method: 'browser' as const };
      }),
      readBackupFile: vi.fn(async (file: File) => file.text()),
    };

    const sharedSession = {
      id: 'sess-shared',
      profileId: 'prof-win-lin',
      profileName: 'Concurso',
      cycleId: 'cycle-1',
      subjectId: 'subj-const',
      subjectName: 'Constitucional',
      subjectColor: '#4f46e5',
      durationSeconds: 1500,
      completedPomodoros: 1,
      mode: 'focus' as const,
      status: 'completed' as const,
      dateKey: '2026-01-01',
      completedAt: '2026-01-01T09:00:00.000Z',
      updatedAt: '2026-01-01T09:00:00.000Z',
    };

    const windowsState = {
      schemaVersion: 2 as const,
      step: 'dashboard' as const,
      activeProfileId: 'prof-win-lin',
      profiles: [
        {
          id: 'prof-win-lin',
          name: 'Concurso',
          weeklyHours: 20,
          subjects: [
            {
              id: 'subj-const',
              name: 'Constitucional',
              difficulty: 'medium' as const,
              weight: 2,
              studiedSeconds: 2100,
              completedPomodoros: 1,
              color: '#4f46e5',
              checklist: [],
              updatedAt: '2026-01-01T10:00:00.000Z',
            },
          ],
          cycleConfig: {
            difficultyMultipliers: { easy: 1, medium: 2, hard: 3 },
            weightValues: [1, 2, 3, 4, 5],
          },
          currentCycleId: 'cycle-1',
          cycleResetAt: '2026-01-01T00:00:00.000Z',
          subjectOrderUpdatedAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T10:00:00.000Z',
        },
      ],
      studySessions: [
        sharedSession,
        {
          ...sharedSession,
          id: 'sess-windows',
          durationSeconds: 600,
          completedPomodoros: 0,
          status: 'partial' as const,
          completedAt: '2026-01-01T11:00:00.000Z',
          updatedAt: '2026-01-01T11:00:00.000Z',
        },
      ],
      restDays: { weekdays: [], dates: [], excludedDates: [] },
      restDaysUpdatedAt: '2026-01-01T00:00:00.000Z',
      theme: null,
      themeUpdatedAt: '2026-01-01T00:00:00.000Z',
      pomodoroConfig: {
        focusMin: 25,
        shortBreakMin: 5,
        longBreakMin: 15,
        soundEnabled: true,
        notificationsEnabled: true,
      },
      pomodoroConfigUpdatedAt: '2026-01-01T00:00:00.000Z',
      tombstones: { profiles: [], subjects: [], checklistItems: [] },
    };

    localStorage.setItem(STORAGE_KEY, JSON.stringify(windowsState));
    app = createApp({ backupIoService });

    // Open backup modal and test export
    getRequiredElement<HTMLButtonElement>('#btn-open-backup').click();
    getRequiredElement<HTMLButtonElement>('#btn-export-backup').click();
    await Promise.resolve();
    await Promise.resolve();
    expect(exported).toHaveLength(1);
    expect(exported[0]?.filename).toMatch(/^ciclo-de-estudos-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(getRequiredElement('#backup-status').textContent).toContain('exportado com sucesso');

    // Reject invalid JSON file with clear pt-BR error
    const badFile = new File(['{bad-json'], 'bad.json', { type: 'application/json' });
    const fileInput = getRequiredElement<HTMLInputElement>('#backup-file-input');
    Object.defineProperty(fileInput, 'files', {
      configurable: true,
      value: [badFile],
    });
    fileInput.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      expect(getRequiredElement('#backup-error').classList.contains('hidden')).toBe(false);
    });
    expect(getRequiredElement('#backup-error').textContent).toContain('JSON válido');

    // Import Linux backup containing shared session + 1 unique Linux session (1800s)
    const linuxBackup = {
      format: 'study-cycle-backup',
      schemaVersion: 2,
      exportedAt: '2026-01-01T15:00:00.000Z',
      data: {
        activeProfileId: 'prof-win-lin',
        profiles: windowsState.profiles,
        studySessions: [
          sharedSession,
          {
            ...sharedSession,
            id: 'sess-linux',
            durationSeconds: 1800,
            completedPomodoros: 1,
            completedAt: '2026-01-01T14:00:00.000Z',
            updatedAt: '2026-01-01T14:00:00.000Z',
          },
        ],
        restDays: windowsState.restDays,
        restDaysUpdatedAt: windowsState.restDaysUpdatedAt,
        theme: windowsState.theme,
        themeUpdatedAt: windowsState.themeUpdatedAt,
        pomodoroConfig: windowsState.pomodoroConfig,
        pomodoroConfigUpdatedAt: windowsState.pomodoroConfigUpdatedAt,
        tombstones: windowsState.tombstones,
      },
    };
    const validFile = new File([JSON.stringify(linuxBackup)], 'linux.json', {
      type: 'application/json',
    });
    Object.defineProperty(fileInput, 'files', {
      configurable: true,
      value: [validFile],
    });
    fileInput.dispatchEvent(new Event('change'));

    await vi.waitFor(() => {
      expect(getRequiredElement('#backup-merge-preview').classList.contains('hidden')).toBe(false);
    });
    expect(getRequiredElement('#backup-preview-list').textContent).toContain('1 sessão');
    expect(getRequiredElement('#backup-preview-list').textContent).toContain('duplicada');

    // Confirm merge -> total studied = 1500 + 600 + 1800 = 3900s (1h 05min), 2 pomodoros
    getRequiredElement<HTMLButtonElement>('#btn-confirm-backup-merge').click();
    getRequiredElement<HTMLButtonElement>('#btn-done-backup').click();

    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('1h 05min');
    expect(getRequiredElement('#kpi-pomodoro-total').textContent).toBe('2 pomodoros concluídos');

    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      studySessions: Array<{ id: string }>;
    };
    expect(persisted.studySessions.map((s) => s.id)).toEqual([
      'sess-shared',
      'sess-windows',
      'sess-linux',
    ]);
  });

  it('imports a syllabus via BYO-AI JSON, edits preview, shows Step 2 badges, and cascades hierarchical checklist items', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    // Step 1: set 24h and open import view
    const hoursInput = getRequiredElement<HTMLInputElement>('#weekly-hours-input');
    hoursInput.value = '24';
    hoursInput.dispatchEvent(new Event('input'));
    getRequiredElement<HTMLButtonElement>('#btn-open-import-syllabus').click();

    expect(getRequiredElement('#step-import-syllabus').classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#import-hours-display').textContent).toBe('24h 00min');
    expect(getRequiredElement('#btn-header-edit').classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#stepper').classList.contains('hidden')).toBe(false);

    // Copy prompt with visual feedback
    getRequiredElement<HTMLButtonElement>('#btn-copy-syllabus-prompt').click();
    await Promise.resolve();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(getRequiredElement('#import-copy-status').textContent).toContain('Prompt copiado');

    // Paste Markdown-fenced BACEN JSON and parse
    const jsonTextarea = getRequiredElement<HTMLTextAreaElement>('#syllabus-json-input');
    jsonTextarea.value = `Aqui está:\n\`\`\`json\n${JSON.stringify(BACEN_SYLLABUS_JSON)}\n\`\`\``;
    jsonTextarea.dispatchEvent(new Event('input'));
    getRequiredElement<HTMLButtonElement>('#btn-parse-syllabus-json').click();

    expect(getRequiredElement('#syllabus-preview-section').classList.contains('hidden')).toBe(
      false,
    );
    expect(getRequiredElement('#syllabus-preview-summary').textContent).toBe(
      '12 matérias selecionadas • 142 tópicos',
    );

    // Rename cycle draft
    const draftNameInput = getRequiredElement<HTMLInputElement>('#syllabus-draft-name');
    draftNameInput.value = 'BACEN Segurança';
    draftNameInput.dispatchEvent(new Event('input'));

    // Uncheck the last subject (7 topics) -> 11 subjects, 135 topics
    const subjectCards = Array.from(document.querySelectorAll('.syllabus-preview-subject'));
    expect(subjectCards).toHaveLength(12);
    const lastCheckbox =
      subjectCards[11]?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    lastCheckbox?.click();
    expect(getRequiredElement('#syllabus-preview-summary').textContent).toBe(
      '11 matérias selecionadas • 135 tópicos',
    );

    // Expand Língua Portuguesa and edit first topic + add a topic
    const firstExpandBtn = document.querySelector<HTMLButtonElement>(
      '.syllabus-preview-expand-btn',
    );
    firstExpandBtn?.click();
    const firstTopicInput = document.querySelector<HTMLInputElement>(
      '.syllabus-preview-topic-input',
    );
    expect(firstTopicInput).not.toBeNull();
    if (firstTopicInput) {
      firstTopicInput.value = '1. Interpretação de textos (revisado)';
      firstTopicInput.dispatchEvent(new Event('input'));
    }

    const addTopicInput = document.querySelector<HTMLInputElement>(
      '.syllabus-preview-add-topic-input',
    );
    const addTopicForm = document.querySelector<HTMLFormElement>(
      '.syllabus-preview-add-topic-form',
    );
    if (addTopicInput && addTopicForm) {
      addTopicInput.value = '7. Revisão final';
      addTopicForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    }
    expect(getRequiredElement('#syllabus-preview-summary').textContent).toBe(
      '11 matérias selecionadas • 136 tópicos',
    );

    // Confirm import -> navigates to Step 2 with topic count badges and renamed active profile
    getRequiredElement<HTMLButtonElement>('#btn-confirm-syllabus-import').click();
    expect(getRequiredElement('#step-subjects').classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#profile-switcher-name').textContent).toBe('BACEN Segurança');
    expect(getRequiredElement('#setup-hours-display').textContent).toBe('24h 00min');
    expect(getRequiredElement('#setup-subject-count').textContent).toBe('11');
    const firstBadge = document.querySelector('.setup-subject-topics-badge');
    expect(firstBadge?.textContent).toBe('21 tópicos');

    // Navigate to Dashboard and verify header visibility
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();
    expect(getRequiredElement('#step-dashboard').classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#stepper').classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#header-actions').classList.contains('hidden')).toBe(false);
    expect(getRequiredElement('#btn-header-edit').classList.contains('hidden')).toBe(false);

    // Open Língua Portuguesa checklist and verify hierarchical indent + cascading checkbox + indeterminate
    const firstChecklist = document.querySelector<HTMLDetailsElement>('.subject-checklist--card');
    expect(firstChecklist).not.toBeNull();
    if (!firstChecklist) {
      return;
    }
    firstChecklist.open = true;
    const getFirstItems = () =>
      Array.from(
        document
          .querySelector<HTMLDetailsElement>('.subject-checklist--card')
          ?.querySelectorAll<HTMLElement>('.checklist-item') ?? [],
      );
    const items = getFirstItems();
    expect(items).toHaveLength(21);
    expect(items[0]?.getAttribute('data-indent')).toBe('0');
    expect(items[4]?.getAttribute('data-indent')).toBe('1'); // 4.1
    expect(items[5]?.getAttribute('data-indent')).toBe('1'); // 4.2

    // Check child 4.1 -> parent 4 becomes indeterminate
    const child41Checkbox = items[4]?.querySelector<HTMLInputElement>('.checklist-checkbox');
    child41Checkbox?.click();
    const updatedItems1 = getFirstItems();
    const parent4Checkbox =
      updatedItems1[3]?.querySelector<HTMLInputElement>('.checklist-checkbox');
    expect(parent4Checkbox?.checked).toBe(false);
    expect(parent4Checkbox?.indeterminate).toBe(true);

    // Toggle indeterminate parent 4 -> checks parent 4 and all children (4.1, 4.2)
    parent4Checkbox?.click();
    const updatedItems2 = getFirstItems();
    expect(updatedItems2[3]?.querySelector<HTMLInputElement>('.checklist-checkbox')?.checked).toBe(
      true,
    );
    expect(updatedItems2[4]?.querySelector<HTMLInputElement>('.checklist-checkbox')?.checked).toBe(
      true,
    );
    expect(updatedItems2[5]?.querySelector<HTMLInputElement>('.checklist-checkbox')?.checked).toBe(
      true,
    );

    // Test manual indent button on item 1 (index 1) -> becomes indent 1
    const indentBtn = updatedItems2[1]?.querySelector<HTMLButtonElement>(
      '[data-checklist-action="indent"]',
    );
    indentBtn?.click();
    const updatedItems3 = getFirstItems();
    expect(updatedItems3[1]?.getAttribute('data-indent')).toBe('1');

    // Verify Tab / Shift+Tab while editing indents/outdents item 1
    const editBtn = updatedItems3[1]?.querySelector<HTMLButtonElement>(
      '[data-checklist-action="edit"]',
    );
    editBtn?.click();
    const editInput = document
      .querySelector<HTMLDetailsElement>('.subject-checklist--card')
      ?.querySelector<HTMLInputElement>('.checklist-edit-input');
    expect(editInput).not.toBeNull();
    editInput?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    );
    const editForm = document
      .querySelector<HTMLDetailsElement>('.subject-checklist--card')
      ?.querySelector<HTMLElement>('.checklist-edit-form');
    expect(editForm?.getAttribute('data-indent')).toBe('0');
  });

  it('creates a new profile on syllabus import when the active profile already has subjects', () => {
    app = createApp({
      alarmService: { unlockAudio: vi.fn(), playChime: vi.fn(async () => {}) },
    });

    // Populate initial profile
    getRequiredElement<HTMLButtonElement>('#hours-form button[type="submit"]').click();
    const nameInput = getRequiredElement<HTMLInputElement>('#subject-name-input');
    nameInput.value = 'Matéria Original';
    getRequiredElement<HTMLButtonElement>('#btn-add-subject').click();
    getRequiredElement<HTMLButtonElement>('#btn-go-dashboard').click();

    // Navigate back to Step 1 and import syllabus with 30h (without mutating original 20h profile)
    getRequiredElement<HTMLButtonElement>('#btn-dashboard-edit-hours').click();
    const hoursInput = getRequiredElement<HTMLInputElement>('#weekly-hours-input');
    hoursInput.value = '30';
    hoursInput.dispatchEvent(new Event('input'));
    getRequiredElement<HTMLButtonElement>('#btn-open-import-syllabus').click();

    expect(getRequiredElement('#syllabus-target-info').textContent).toBe('');
    const jsonTextarea = getRequiredElement<HTMLTextAreaElement>('#syllabus-json-input');
    jsonTextarea.value = JSON.stringify({
      format: 'study-cycle-syllabus',
      version: 1,
      name: 'Novo Concurso',
      subjects: [{ name: 'Direito Administrativo', weight: 2, topics: ['1. Atos'] }],
    });
    getRequiredElement<HTMLButtonElement>('#btn-parse-syllabus-json').click();
    expect(getRequiredElement('#syllabus-target-info').textContent).toContain(
      'um novo perfil será criado automaticamente',
    );

    getRequiredElement<HTMLButtonElement>('#btn-confirm-syllabus-import').click();
    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      profiles: Array<{ name: string; weeklyHours: number; subjects: Array<{ name: string }> }>;
      activeProfileId: string;
    };
    expect(persisted.profiles).toHaveLength(2);
    expect(persisted.profiles[0]?.weeklyHours).toBe(20);
    expect(persisted.profiles[0]?.subjects.map((s) => s.name)).toEqual(['Matéria Original']);
    expect(persisted.profiles[1]?.name).toBe('Novo Concurso');
    expect(persisted.profiles[1]?.weeklyHours).toBe(30);
    expect(persisted.profiles[1]?.subjects.map((s) => s.name)).toEqual(['Direito Administrativo']);
  });
});
