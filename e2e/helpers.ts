import type { Page } from '@playwright/test';

export type DifficultyKey = 'easy' | 'medium' | 'hard';

export interface SubjectInput {
  name: string;
  difficulty: DifficultyKey;
  weight: number;
}

const HOURS_MINUTES_RE = /^(\d+)h\s*(\d+)min$/;
const MINUTES_ONLY_RE = /^(\d+)min$/;

export function parseDurationLabelToMinutes(text: string): number {
  const normalized = text.trim();
  const hoursMinutesMatch = HOURS_MINUTES_RE.exec(normalized);
  if (hoursMinutesMatch?.[1] && hoursMinutesMatch[2]) {
    return Number(hoursMinutesMatch[1]) * 60 + Number(hoursMinutesMatch[2]);
  }
  const minutesOnlyMatch = MINUTES_ONLY_RE.exec(normalized);
  if (minutesOnlyMatch?.[1]) {
    return Number(minutesOnlyMatch[1]);
  }
  throw new Error(`Could not parse duration label: "${text}"`);
}

export function sumDurationLabels(texts: readonly string[]): number {
  return texts.reduce((total, text) => total + parseDurationLabelToMinutes(text), 0);
}

export async function submitWeeklyHours(page: Page, hours: string): Promise<void> {
  await page.locator('#weekly-hours-input').fill(hours);
  await page.locator('#hours-form button[type="submit"]').click();
}

export async function addSubject(page: Page, input: SubjectInput): Promise<void> {
  await page.locator('#subject-name-input').fill(input.name);
  await page.locator(`#add-difficulty-control [data-difficulty="${input.difficulty}"]`).click();
  await page.locator(`#add-weight-control [data-weight="${input.weight}"]`).click();
  await page.locator('#btn-add-subject').click();
}

export function attachPageErrorTracker(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });
  return errors;
}
