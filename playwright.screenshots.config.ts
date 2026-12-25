import { defineConfig, devices } from '@playwright/test';

const PREVIEW_PORT = 4174;
const PREVIEW_URL = `http://127.0.0.1:${PREVIEW_PORT}`;

/**
 * Dedicated config that regenerates the README screenshots in `docs/screenshots/`.
 * Kept separate from the E2E suite so screenshots never run in CI by accident.
 */
export default defineConfig({
  testDir: './e2e/screenshots',
  testMatch: '*.screenshots.ts',
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: PREVIEW_URL,
    locale: 'pt-BR',
    colorScheme: 'light',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `npm run preview -- --host 127.0.0.1 --port ${PREVIEW_PORT} --strictPort`,
    url: PREVIEW_URL,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
