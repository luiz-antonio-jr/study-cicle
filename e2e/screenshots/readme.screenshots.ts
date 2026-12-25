import { type Page, test } from '@playwright/test';

/**
 * Generates the README screenshots in `docs/screenshots/`.
 * Run with: npm run docs:screenshots
 */

const STORAGE_KEY = 'study-cycle-mvp:v1';
const OUTPUT_DIR = 'docs/screenshots';
const FIXED_NOW = new Date('2026-12-18T15:00:00-03:00');

interface SeedSubject {
  id: string;
  name: string;
  difficulty: 'easy' | 'medium' | 'hard';
  weight: number;
  color: string;
  studiedSeconds: number;
  completedPomodoros: number;
  checklist: { id: string; text: string; done: boolean }[];
}

const SUBJECTS: SeedSubject[] = [
  {
    id: 'sub-constitutional',
    name: 'Direito Constitucional',
    difficulty: 'hard',
    weight: 5,
    color: '#4f46e5',
    studiedSeconds: 3 * 3600 + 20 * 60,
    completedPomodoros: 8,
    checklist: [
      { id: 'chk-1', text: 'Direitos e garantias fundamentais', done: true },
      { id: 'chk-2', text: 'Organização do Estado', done: true },
      { id: 'chk-3', text: 'Controle de constitucionalidade', done: false },
    ],
  },
  {
    id: 'sub-portuguese',
    name: 'Língua Portuguesa',
    difficulty: 'medium',
    weight: 4,
    color: '#0d9488',
    studiedSeconds: 2 * 3600 + 30 * 60,
    completedPomodoros: 6,
    checklist: [],
  },
  {
    id: 'sub-logic',
    name: 'Raciocínio Lógico',
    difficulty: 'hard',
    weight: 3,
    color: '#d97706',
    studiedSeconds: 1 * 3600 + 15 * 60,
    completedPomodoros: 3,
    checklist: [],
  },
  {
    id: 'sub-administrative',
    name: 'Direito Administrativo',
    difficulty: 'medium',
    weight: 3,
    color: '#e11d48',
    studiedSeconds: 2 * 3600 + 5 * 60,
    completedPomodoros: 5,
    checklist: [],
  },
  {
    id: 'sub-it',
    name: 'Informática',
    difficulty: 'easy',
    weight: 2,
    color: '#059669',
    studiedSeconds: 40 * 60,
    completedPomodoros: 2,
    checklist: [],
  },
];

function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildStudySessions(): unknown[] {
  const sessions: unknown[] = [];
  // Deterministic pattern of daily focus blocks (in minutes) for the past four weeks
  const dailyPattern = [[50, 25], [25, 25, 50], [50], [25, 50, 25], [25, 25], [50, 50], [25]];

  for (let daysAgo = 27; daysAgo >= 0; daysAgo -= 1) {
    const day = new Date(FIXED_NOW);
    day.setDate(day.getDate() - daysAgo);
    if (day.getDay() === 0) {
      continue; // Sunday is a rest day
    }
    const blocks = dailyPattern[daysAgo % dailyPattern.length] ?? [];
    blocks.forEach((minutes, blockIndex) => {
      const subject = SUBJECTS[(daysAgo + blockIndex) % SUBJECTS.length];
      if (!subject) {
        return;
      }
      const completedAt = new Date(day);
      completedAt.setHours(9 + blockIndex * 2, 30, 0, 0);
      sessions.push({
        id: `sess-${daysAgo}-${blockIndex}`,
        subjectId: subject.id,
        subjectName: subject.name,
        subjectColor: subject.color,
        durationSeconds: minutes * 60,
        mode: 'focus',
        status: 'completed',
        dateKey: toDateKey(day),
        completedAt: completedAt.toISOString(),
      });
    });
  }
  return sessions;
}

function buildState(theme: 'light' | 'dark', step: string): string {
  return JSON.stringify({
    step,
    weeklyHours: 20,
    subjects: SUBJECTS,
    studySessions: buildStudySessions(),
    restDays: { weekdays: [6], dates: [], excludedDates: [] }, // 6 = Sunday
    theme,
    pomodoroConfig: {
      focusMin: 25,
      shortBreakMin: 5,
      longBreakMin: 15,
      soundEnabled: true,
      notificationsEnabled: true,
    },
  });
}

async function openWithState(page: Page, state: string | null): Promise<void> {
  await page.clock.install({ time: FIXED_NOW });
  await page.addInitScript(
    ([key, value]) => {
      if (value === null) {
        window.localStorage.removeItem(key ?? '');
      } else if (key) {
        window.localStorage.setItem(key, value);
      }
    },
    [STORAGE_KEY, state] as const,
  );
  await page.goto('/');
}

async function capture(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${OUTPUT_DIR}/${name}.png`, fullPage: false });
}

test.use({
  viewport: { width: 1280, height: 860 },
  deviceScaleFactor: 1,
  timezoneId: 'America/Sao_Paulo',
});

test('weekly hours step', async ({ page }) => {
  await openWithState(page, null);
  await page.locator('[data-hours-preset="20"]').click();
  await capture(page, 'hours-step');
});

test('subjects step', async ({ page }) => {
  await openWithState(page, buildState('light', 'subjects'));
  await page.locator('#step-subjects').waitFor();
  await capture(page, 'subjects-step');
});

test('dashboard in light theme', async ({ page }) => {
  await openWithState(page, buildState('light', 'dashboard'));
  await page.locator('#step-dashboard').waitFor();
  await capture(page, 'dashboard-light');
});

test('dashboard in dark theme', async ({ page }) => {
  await openWithState(page, buildState('dark', 'dashboard'));
  await page.locator('#step-dashboard').waitFor();
  await capture(page, 'dashboard-dark');
});

test('pomodoro timer', async ({ page }) => {
  await openWithState(page, buildState('light', 'dashboard'));
  await page.locator('#step-dashboard .btn-study').first().click();
  await page.locator('#pomodoro-modal').waitFor();
  await page.locator('#btn-pomo-toggle').click();
  await page.clock.runFor(7 * 60 * 1000 + 18 * 1000);
  await capture(page, 'pomodoro');
});

test('evolution view', async ({ page }) => {
  await openWithState(page, buildState('light', 'evolution'));
  await page.locator('#step-evolution').waitFor();
  await capture(page, 'evolution');
});
