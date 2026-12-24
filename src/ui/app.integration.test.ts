import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY } from '../services/storage';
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
      weeklyHours: number;
    };
    expect(persisted.step).toBe('subjects');
    expect(persisted.weeklyHours).toBe(12.5);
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

    // Open confirm bar, cancel, then open and confirm reset
    getRequiredElement<HTMLButtonElement>('#btn-reset-week').click();
    expect(getRequiredElement('#reset-confirm-bar').classList.contains('hidden')).toBe(false);
    getRequiredElement<HTMLButtonElement>('#btn-cancel-reset').click();
    expect(getRequiredElement('#reset-confirm-bar').classList.contains('hidden')).toBe(true);
    expect(getRequiredElement('#kpi-studied-time').textContent).toBe('1h 00min');

    getRequiredElement<HTMLButtonElement>('#btn-reset-week').click();
    getRequiredElement<HTMLButtonElement>('#btn-confirm-reset').click();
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
      };
    };
    expect(persisted.pomodoroConfig).toEqual({
      focusMin: 50,
      shortBreakMin: 10,
      longBreakMin: 20,
      soundEnabled: false,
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
});
