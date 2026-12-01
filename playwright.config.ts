import { defineConfig, devices } from '@playwright/test';

/**
 * E2E smoke tests against the production web export (`expo export -p web`),
 * served by `expo serve` (static client + API routes in `dist/server`).
 *
 * - `phone` runs every spec at 390×844.
 * - `desktop` runs the smoke spec at 1280×800.
 * - Set E2E_SKIP_EXPORT=1 to reuse an existing `dist/` (faster local reruns).
 */
const PORT = Number(process.env.E2E_PORT ?? 8091);
const BASE_URL = `http://localhost:${PORT}`;
const build = process.env.E2E_SKIP_EXPORT ? '' : 'npx expo export -p web && ';

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    serviceWorkers: 'block',
    locale: 'en-GB',
    timezoneId: 'Europe/Lisbon',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'phone',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: false,
        hasTouch: true,
      },
    },
    {
      name: 'desktop',
      testMatch: /smoke\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: `${build}npx expo serve --port ${PORT}`,
    cwd: __dirname,
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 600_000,
    stdout: 'ignore',
    stderr: 'pipe',
    env: { AI_PROVIDER: 'mock', CI: '1', EXPO_NO_TELEMETRY: '1' },
  },
});
