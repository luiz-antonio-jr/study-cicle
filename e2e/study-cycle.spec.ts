import { expect, type Page, test } from '@playwright/test';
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

  test('keeps top header aligned in a single horizontal row at 1100x780 across all views', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 780 });
    await page.goto('/');

    const assertSingleRowHeader = async () => {
      const headerBox = await page.locator('.app-header').boundingBox();
      const leftBox = await page.locator('.header-left').boundingBox();
      const centerBox = await page.locator('.header-center').boundingBox();
      const rightBox = await page.locator('.header-right').boundingBox();

      expect(headerBox).not.toBeNull();
      expect(leftBox).not.toBeNull();
      expect(centerBox).not.toBeNull();
      expect(rightBox).not.toBeNull();
      if (!headerBox || !leftBox || !centerBox || !rightBox) {
        return;
      }

      const leftMid = leftBox.y + leftBox.height / 2;
      const centerMid = centerBox.y + centerBox.height / 2;
      const rightMid = rightBox.y + rightBox.height / 2;
      expect(Math.abs(leftMid - centerMid)).toBeLessThan(8);
      expect(Math.abs(centerMid - rightMid)).toBeLessThan(8);

      // Right utility zone sits near the right inner edge of the header
      expect(headerBox.x + headerBox.width - (rightBox.x + rightBox.width)).toBeLessThan(24);
      // No horizontal overflow
      expect(rightBox.x + rightBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width);
    };

    // Step 1
    await assertSingleRowHeader();
    await expect(page.locator('#btn-header-edit')).toBeHidden();

    // Step 2 (Subjects / Editar ciclo)
    await submitWeeklyHours(page, '20');
    await expect(page.locator('#step-subjects')).toBeVisible();
    await assertSingleRowHeader();
    await expect(page.locator('#btn-header-edit')).toBeHidden();

    await addSubject(page, { name: 'Português', difficulty: 'medium', weight: 1 });
    await page.locator('#btn-go-dashboard').click();
    await expect(page.locator('#step-dashboard')).toBeVisible();
    await assertSingleRowHeader();
    await expect(page.locator('#btn-header-edit')).toBeVisible();

    // Evolution
    await page.locator('#btn-nav-evolution').click();
    await expect(page.locator('#step-evolution')).toBeVisible();
    await assertSingleRowHeader();
    await expect(page.locator('#btn-header-edit')).toBeVisible();

    // Click header "Editar ciclo" -> Step 2 single row
    await page.locator('#btn-header-edit').click();
    await expect(page.locator('#step-subjects')).toBeVisible();
    await assertSingleRowHeader();
  });

  test('imports syllabus JSON, shows Step 2 badges, cascades parent/child checkboxes, and persists across reload', async ({
    page,
  }) => {
    await page.goto('/');
    await page.locator('#weekly-hours-input').fill('16');
    await page.locator('#btn-open-import-syllabus').click();
    await expect(page.locator('#step-import-syllabus')).toBeVisible();

    const payload = {
      format: 'study-cycle-syllabus',
      version: 1,
      name: 'Edital E2E',
      subjects: [
        {
          name: 'Língua Portuguesa',
          weight: 2,
          topics: [
            {
              text: '1. Coesão textual',
              subtopics: ['1.1 Referenciação', '1.2 Conectores'],
            },
          ],
        },
        {
          name: 'Inglês',
          weight: 1,
          topics: ['1. Leitura instrumental'],
        },
      ],
    };

    await page
      .locator('#syllabus-json-input')
      .fill(`Resposta:\n\`\`\`json\n${JSON.stringify(payload)}\n\`\`\``);
    await page.locator('#btn-parse-syllabus-json').click();

    await expect(page.locator('#syllabus-preview-section')).toBeVisible();
    await expect(page.locator('#syllabus-preview-summary')).toHaveText(
      '2 matérias selecionadas • 4 tópicos',
    );

    await page.locator('#btn-confirm-syllabus-import').click();
    await expect(page.locator('#step-subjects')).toBeVisible();
    await expect(page.locator('#setup-hours-display')).toHaveText('16h 00min');
    await expect(page.locator('.setup-subject-topics-badge').first()).toHaveText('3 tópicos');

    await page.locator('#btn-go-dashboard').click();
    await expect(page.locator('#step-dashboard')).toBeVisible();

    const ptCard = page.locator('#dashboard-subjects-list .subject-card', {
      hasText: 'Língua Portuguesa',
    });
    await ptCard.locator('.subject-checklist-summary').click();

    const items = ptCard.locator('.checklist-item');
    await expect(items).toHaveCount(3);
    await expect(items.nth(0)).toHaveAttribute('data-indent', '0');
    await expect(items.nth(1)).toHaveAttribute('data-indent', '1');
    await expect(items.nth(2)).toHaveAttribute('data-indent', '1');

    // Check first child -> parent becomes indeterminate
    await items.nth(1).locator('.checklist-checkbox').click();
    const isParentIndeterminate = await items
      .nth(0)
      .locator('.checklist-checkbox')
      .evaluate((el) => (el as HTMLInputElement).indeterminate);
    expect(isParentIndeterminate).toBe(true);

    // Click parent -> checks all descendants
    await items.nth(0).locator('.checklist-checkbox').click();
    await expect(items.nth(0).locator('.checklist-checkbox')).toBeChecked();
    await expect(items.nth(1).locator('.checklist-checkbox')).toBeChecked();
    await expect(items.nth(2).locator('.checklist-checkbox')).toBeChecked();

    // Reload preserves indent and checked states
    await page.reload();
    await expect(page.locator('#step-dashboard')).toBeVisible();
    const reloadedPtCard = page.locator('#dashboard-subjects-list .subject-card', {
      hasText: 'Língua Portuguesa',
    });
    await reloadedPtCard.locator('.subject-checklist-summary').click();
    const reloadedItems = reloadedPtCard.locator('.checklist-item');
    await expect(reloadedItems.nth(1)).toHaveAttribute('data-indent', '1');
    await expect(reloadedItems.nth(0).locator('.checklist-checkbox')).toBeChecked();
    await expect(reloadedItems.nth(2).locator('.checklist-checkbox')).toBeChecked();
  });

  test('renders long setup subject names without overlapping controls or preview on desktop and mobile', async ({
    page,
  }) => {
    const rectsDoNotOverlap = (
      a: { x: number; y: number; width: number; height: number },
      b: { x: number; y: number; width: number; height: number },
    ): boolean =>
      a.x + a.width <= b.x + 1 ||
      b.x + b.width <= a.x + 1 ||
      a.y + a.height <= b.y + 1 ||
      b.y + b.height <= a.y + 1;

    const assertSetupRowsDoNotOverlap = async (
      targetPage: Page,
      options: { expectSingleRowDesktop: boolean },
    ): Promise<void> => {
      const rows = targetPage.locator('#setup-subjects-list li.setup-subject-row');
      const count = await rows.count();
      expect(count).toBe(4);

      for (let i = 0; i < count; i += 1) {
        const row = rows.nth(i);
        const mainEl = row.locator('.setup-subject-main');
        const nameEl = row.locator('.setup-subject-name');
        const controlsEl = row.locator('.setup-subject-controls');
        const previewEl = row.locator('.setup-subject-preview');
        const removeEl = row.locator('.icon-btn.danger');

        const [rowBox, mainBox, nameBox, controlsBox, previewBox, removeBox] = await Promise.all([
          row.boundingBox(),
          mainEl.boundingBox(),
          nameEl.boundingBox(),
          controlsEl.boundingBox(),
          previewEl.boundingBox(),
          removeEl.boundingBox(),
        ]);

        expect(rowBox).not.toBeNull();
        expect(mainBox).not.toBeNull();
        expect(nameBox).not.toBeNull();
        expect(controlsBox).not.toBeNull();
        expect(previewBox).not.toBeNull();
        expect(removeBox).not.toBeNull();

        if (!rowBox || !mainBox || !nameBox || !controlsBox || !previewBox || !removeBox) {
          continue;
        }

        expect(nameBox.x).toBeGreaterThanOrEqual(rowBox.x - 1);
        expect(nameBox.x + nameBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width + 1);
        expect(nameBox.x + nameBox.width).toBeLessThanOrEqual(mainBox.x + mainBox.width + 1);
        expect(rectsDoNotOverlap(nameBox, controlsBox)).toBe(true);
        expect(rectsDoNotOverlap(nameBox, previewBox)).toBe(true);
        expect(rectsDoNotOverlap(nameBox, removeBox)).toBe(true);

        const truncationInfo = await nameEl.evaluate((el) => {
          const style = window.getComputedStyle(el);
          return {
            overflowX: style.overflowX,
            textOverflow: style.textOverflow,
            whiteSpace: style.whiteSpace,
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            text: el.textContent ?? '',
            title: el.getAttribute('title') ?? '',
          };
        });

        expect(truncationInfo.overflowX).toBe('hidden');
        expect(truncationInfo.textOverflow).toBe('ellipsis');
        expect(truncationInfo.whiteSpace).toBe('nowrap');
        expect(truncationInfo.title).toBe(truncationInfo.text);

        if (options.expectSingleRowDesktop) {
          expect(nameBox.x + nameBox.width).toBeLessThanOrEqual(controlsBox.x + 1);
          if (i >= 1) {
            expect(truncationInfo.scrollWidth).toBeGreaterThan(truncationInfo.clientWidth);
          }
        }
      }
    };

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.locator('#weekly-hours-input').fill('16');
    await page.locator('#btn-open-import-syllabus').click();
    await expect(page.locator('#step-import-syllabus')).toBeVisible();

    const payload = {
      format: 'study-cycle-syllabus',
      version: 1,
      name: 'Edital Layout',
      subjects: [
        {
          name: 'Língua Portuguesa',
          weight: 2,
          topics: ['1. Interpretação', '2. Coesão', '3. Sintaxe'],
        },
        {
          name: '1. Gestão de ameaças, vulnerabilidades e incidentes cibernéticos',
          weight: 2,
          topics: ['1.1 Análise de risco', '1.2 Resposta a incidentes'],
        },
        {
          name: '2. Defesa cibernética, inteligência de ameaças e resposta a incidentes',
          weight: 2,
          topics: ['2.1 Monitoramento contínuo', '2.2 Forense digital'],
        },
        {
          name: 'SegurancaDeAplicacoesDesenvolvimentoSeguroECodigoMaliciosoSemEspacosNoTitulo',
          weight: 1,
          topics: ['1. Revisão de código seguro'],
        },
      ],
    };

    await page.locator('#syllabus-json-input').fill(JSON.stringify(payload));
    await page.locator('#btn-parse-syllabus-json').click();
    await expect(page.locator('#syllabus-preview-section')).toBeVisible();
    await page.locator('#btn-confirm-syllabus-import').click();
    await expect(page.locator('#step-subjects')).toBeVisible();

    await assertSetupRowsDoNotOverlap(page, { expectSingleRowDesktop: true });

    // Open color picker tray on the first row and ensure it renders cleanly below the row content
    const firstRow = page.locator('#setup-subjects-list li.setup-subject-row').first();
    await firstRow.locator('.subject-color-btn').click();
    const colorTray = firstRow.locator('.subject-color-tray');
    await expect(colorTray).toBeVisible();

    const [trayBox, firstControlsBox, firstPreviewBox] = await Promise.all([
      colorTray.boundingBox(),
      firstRow.locator('.setup-subject-controls').boundingBox(),
      firstRow.locator('.setup-subject-preview').boundingBox(),
    ]);
    expect(trayBox).not.toBeNull();
    expect(firstControlsBox).not.toBeNull();
    expect(firstPreviewBox).not.toBeNull();
    if (trayBox && firstControlsBox && firstPreviewBox) {
      expect(trayBox.y).toBeGreaterThanOrEqual(firstControlsBox.y + firstControlsBox.height - 1);
      expect(trayBox.y).toBeGreaterThanOrEqual(firstPreviewBox.y + firstPreviewBox.height - 1);
      expect(rectsDoNotOverlap(trayBox, firstControlsBox)).toBe(true);
      expect(rectsDoNotOverlap(trayBox, firstPreviewBox)).toBe(true);
    }

    await firstRow.locator('.subject-color-btn').click();
    await expect(colorTray).toBeHidden();

    await page.setViewportSize({ width: 390, height: 844 });
    await assertSetupRowsDoNotOverlap(page, { expectSingleRowDesktop: false });
  });
});
