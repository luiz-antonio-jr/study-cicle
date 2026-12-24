import { expect, test } from '@playwright/test';
import {
  addSubject,
  attachPageErrorTracker,
  submitWeeklyHours,
  sumDurationLabels,
} from './helpers';

test.describe('Study Cycle E2E flows', () => {
  let pageErrors: string[];

  test.beforeEach(({ page }) => {
    pageErrors = attachPageErrorTracker(page);
  });

  test.afterEach(() => {
    expect(pageErrors).toEqual([]);
  });

  test('defines weekly hours with validation, presets, fractional input, and reload persistence', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.locator('#step-hours')).toBeVisible();
    await expect(page.locator('#step-subjects')).toBeHidden();
    await expect(page.locator('#step-dashboard')).toBeHidden();

    await submitWeeklyHours(page, '0');
    await expect(page.locator('#hours-error')).toBeVisible();
    await expect(page.locator('#hours-error')).toHaveText(
      'Informe um valor entre 0,5 e 168 horas semanais.',
    );
    await expect(page.locator('#step-hours')).toBeVisible();

    await submitWeeklyHours(page, '200');
    await expect(page.locator('#hours-error')).toHaveText('Uma semana tem no máximo 168 horas.');

    const preset30 = page.locator('[data-hours-preset="30"]');
    await preset30.click();
    await expect(page.locator('#weekly-hours-input')).toHaveValue('30');
    await expect(preset30).toHaveClass(/\bactive\b/);

    await submitWeeklyHours(page, '12.5');
    await expect(page.locator('#step-subjects')).toBeVisible();
    await expect(page.locator('#setup-hours-display')).toHaveText('12h 30min');

    await page.reload();
    await expect(page.locator('#step-subjects')).toBeVisible();
    await expect(page.locator('#setup-hours-display')).toHaveText('12h 30min');
  });

  test('adds, edits, and removes subjects while maintaining exact cycle sum and persisting across reload', async ({
    page,
  }) => {
    await page.goto('/');
    await submitWeeklyHours(page, '10');
    await expect(page.locator('#step-subjects')).toBeVisible();

    await page.locator('#btn-add-subject').click();
    await expect(page.locator('#subject-error')).toBeVisible();
    await expect(page.locator('#subject-error')).toHaveText(
      'Digite o nome da matéria antes de adicionar.',
    );

    await addSubject(page, {
      name: 'Direito Constitucional',
      difficulty: 'hard',
      weight: 3,
    });
    await addSubject(page, {
      name: 'Português',
      difficulty: 'medium',
      weight: 2,
    });
    await addSubject(page, {
      name: 'Raciocínio Lógico',
      difficulty: 'easy',
      weight: 1,
    });

    await addSubject(page, {
      name: 'português',
      difficulty: 'easy',
      weight: 1,
    });
    await expect(page.locator('#subject-error')).toHaveText('Essa matéria já está na sua lista.');

    await expect(page.locator('#setup-subject-count')).toHaveText('3');
    await expect(page.locator('#setup-total-preview')).toHaveText('Total distribuído: 10h 00min');

    const setupPreviews = page.locator('#setup-subjects-list .setup-subject-preview strong');
    await expect(setupPreviews).toHaveText(['6h 26min', '2h 51min', '43min']);
    expect(sumDurationLabels(await setupPreviews.allTextContents())).toBe(600);

    const portugueseRow = page.locator('#setup-subjects-list li.setup-subject-row', {
      hasText: 'Português',
    });
    const hardBtn = portugueseRow.locator('.inline-diff-group [data-difficulty="hard"]');
    const weight4Btn = portugueseRow.locator('.inline-weight-group [data-weight="4"]');
    await hardBtn.click();
    await expect(hardBtn).toHaveAttribute('aria-pressed', 'true');
    await weight4Btn.click();
    await expect(weight4Btn).toHaveAttribute('aria-pressed', 'true');
    expect(sumDurationLabels(await setupPreviews.allTextContents())).toBe(600);

    await page.locator('button[aria-label="Remover Raciocínio Lógico"]').click();
    await expect(page.locator('#setup-subject-count')).toHaveText('2');
    await expect(
      page.locator('#setup-subjects-list li.setup-subject-row', {
        hasText: 'Raciocínio Lógico',
      }),
    ).toHaveCount(0);
    expect(sumDurationLabels(await setupPreviews.allTextContents())).toBe(600);

    await page.locator('#btn-go-dashboard').click();
    await expect(page.locator('#step-dashboard')).toBeVisible();
    await expect(page.locator('#kpi-weekly-goal')).toHaveText('10h 00min');
    await expect(page.locator('#kpi-subject-count')).toContainText('0 / 2');
    await expect(page.locator('#distribution-bar .distribution-segment')).toHaveCount(2);

    const dashboardHours = page.locator('#dashboard-subjects-list .subject-card-hours');
    expect(sumDurationLabels(await dashboardHours.allTextContents())).toBe(600);

    await page.reload();
    await expect(page.locator('#step-dashboard')).toBeVisible();
    await expect(page.locator('#kpi-weekly-goal')).toHaveText('10h 00min');

    const dashboardCards = page.locator('#dashboard-subjects-list .subject-card');
    await expect(dashboardCards).toHaveCount(2);
    await expect(dashboardCards.filter({ hasText: 'Direito Constitucional' })).toBeVisible();

    const portugueseCard = dashboardCards.filter({ hasText: 'Português' });
    await expect(portugueseCard).toBeVisible();
    await expect(portugueseCard).toContainText('Difícil');
    await expect(portugueseCard).toContainText('Peso 4');
    expect(sumDurationLabels(await dashboardHours.allTextContents())).toBe(600);
  });

  test('toggles dark and light themes and persists preference across reload', async ({ page }) => {
    await page.goto('/');

    const html = page.locator('html');
    const toggleBtn = page.locator('#btn-theme-toggle');
    const toggleLabel = page.locator('#theme-toggle-label');

    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(toggleLabel).toHaveText('Escuro');

    await toggleBtn.click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(toggleLabel).toHaveText('Claro');

    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(toggleLabel).toHaveText('Claro');

    await toggleBtn.click();
    await expect(html).toHaveAttribute('data-theme', 'light');

    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(toggleLabel).toHaveText('Escuro');
  });

  test('executes Pomodoro focus sessions with partial save and full completion and persists after reload', async ({
    page,
  }) => {
    const startTime = new Date('2026-06-15T12:00:00');
    await page.clock.install({ time: startTime });

    await page.goto('/');
    await submitWeeklyHours(page, '10');
    await addSubject(page, { name: 'Matemática', difficulty: 'hard', weight: 2 });
    await addSubject(page, { name: 'História', difficulty: 'easy', weight: 1 });
    await page.locator('#btn-go-dashboard').click();
    await expect(page.locator('#step-dashboard')).toBeVisible();

    const mathCard = page.locator('#dashboard-subjects-list .subject-card', {
      hasText: 'Matemática',
    });

    // Partial focus session save
    await mathCard.getByRole('button', { name: 'Estudar' }).click();
    await expect(page.locator('#pomodoro-modal')).toBeVisible();
    await expect(page.locator('#pomo-subject-name')).toHaveText('Matemática');
    await expect(page.locator('#pomo-clock')).toHaveText('25:00');
    await expect(page.locator('#btn-pomo-save-exit')).toBeDisabled();

    const pauseTime = (await page.evaluate(() => Date.now())) + 1_000;
    await page.clock.pauseAt(pauseTime);
    await page.locator('#btn-pomo-toggle').click();
    await expect(page.locator('#pomo-status')).toHaveText('Focando...');
    await expect(page.locator('#btn-pomo-toggle')).toHaveText('Pausar');

    await page.clock.fastForward(120_000);
    await expect(page.locator('#pomo-clock')).toHaveText('23:00');
    await expect(page.locator('#btn-pomo-save-exit')).toBeEnabled();
    await expect(page.locator('#btn-pomo-save-exit')).toHaveText('Salvar 02:00 e sair');

    await page.locator('#btn-pomo-save-exit').click();
    await expect(page.locator('#pomodoro-modal')).toBeHidden();
    await expect(page.locator('#kpi-studied-time')).toHaveText('2min');
    await expect(page.locator('#kpi-pomodoro-total')).toHaveText('0 pomodoros concluídos');
    await expect(mathCard).toContainText('Estudado: 2min /');

    // Full focus block completion with custom settings
    await mathCard.getByRole('button', { name: 'Estudar' }).click();
    await page.locator('#btn-pomo-settings').click();
    await page.locator('#cfg-focus-min').fill('1');
    await page.locator('#cfg-short-min').fill('1');
    await page.locator('#cfg-long-min').fill('2');
    await page.locator('#btn-save-pomo-config').click();
    await expect(page.locator('#pomo-clock')).toHaveText('01:00');

    await page.locator('#btn-pomo-toggle').click();
    await page.clock.fastForward(60_000);

    await expect(page.locator('#pomo-complete-banner')).toBeVisible();
    await expect(page.locator('#pomo-complete-banner')).toContainText(
      'Pomodoro concluído! +1min registrados em Matemática',
    );
    await expect(page.locator('#pomo-session-count')).toHaveText('1 pomodoro nesta sessão');
    await expect(page.locator('#pomo-overtime-badge')).toBeVisible();
    await expect(page.locator('#pomo-overtime-badge')).toHaveText('Tempo extra');

    await page.locator('#btn-pomo-next-action').click();
    await expect(page.locator('[data-pomo-mode="shortBreak"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.locator('#pomo-complete-banner')).toBeHidden();

    await page.locator('#btn-pomo-close').click();
    await expect(page.locator('#pomodoro-modal')).toBeHidden();
    await expect(page.locator('#kpi-studied-time')).toHaveText('3min');
    await expect(page.locator('#kpi-pomodoro-total')).toHaveText('1 pomodoro concluído');
    await expect(mathCard).toContainText('Estudado: 3min /');
    await expect(mathCard).toContainText('1 pomodoro concluído');

    // Reload persistence and Evolution view
    await page.clock.resume();
    await page.reload();
    await expect(page.locator('#step-dashboard')).toBeVisible();
    await expect(page.locator('#kpi-weekly-goal')).toHaveText('10h 00min');
    await expect(page.locator('#kpi-studied-time')).toHaveText('3min');
    await expect(page.locator('#kpi-pomodoro-total')).toHaveText('1 pomodoro concluído');
    await expect(mathCard).toContainText('Estudado: 3min /');
    await expect(mathCard).toContainText('1 pomodoro concluído');

    await mathCard.getByRole('button', { name: 'Estudar' }).click();
    await expect(page.locator('#pomo-clock')).toHaveText('01:00');
    await page.locator('#btn-pomo-close').click();

    await page.locator('#btn-nav-evolution').click();
    await expect(page.locator('#step-evolution')).toBeVisible();
    await expect(page.locator('#evo-kpi-today')).toHaveText('3min');
    await expect(page.locator('#evo-recent-sessions')).toContainText('Matemática');
  });
});
