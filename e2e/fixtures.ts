/**
 * Shared Playwright fixtures for the Leafnote smoke suite.
 *
 * - Open-Meteo (forecast + geocoding) is stubbed with the real recordings in
 *   `src/weather/__fixtures__/` — the live API is rate-limited from CI IPs.
 * - The browser clock is pinned to a morning inside the recorded forecast's
 *   range so the demo seed, the "today" date and the forecast always line up.
 * - Any browser console error or uncaught page error fails the test.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { expect, test as base, type Locator, type Page } from '@playwright/test';

export type { Page };

const FIXTURES = path.join(__dirname, '..', 'src', 'weather', '__fixtures__');
const fixture = (name: string) => readFileSync(path.join(FIXTURES, name), 'utf8');

const FORECAST_LISBON = fixture('recorded-forecast-lisbon.json');
const GEOCODING_LISBON = fixture('recorded-geocoding-lisbon.json');
const GEOCODING_SPRINGFIELD = fixture('recorded-geocoding-springfield.json');

/** 09:30 in Lisbon (UTC+0 in winter) — inside the recorded forecast (27 Nov – 6 Dec 2026). */
export const FIXED_NOW = new Date('2026-12-01T09:30:00Z');

/** Demo plant ids from `src/data/seed.ts`. */
export const DEMO = {
  monstera: 'seed_plant_monstera',
  pothos: 'seed_plant_pothos',
  snake: 'seed_plant_snake_plant',
  basil: 'seed_plant_basil',
  aloe: 'seed_plant_aloe',
  rose: 'seed_plant_rose',
} as const;

export const ZONES = {
  living: 'seed_zone_living',
  bedroom: 'seed_zone_bedroom',
  balcony: 'seed_zone_balcony',
} as const;

/** Stubs Open-Meteo on a page's context. Returns the URLs that were requested. */
export async function stubWeather(page: Page): Promise<string[]> {
  const seen: string[] = [];
  await page.context().route(/^https:\/\/(api|geocoding-api)\.open-meteo\.com\//, async (route) => {
    const url = new URL(route.request().url());
    seen.push(url.href);
    if (url.hostname.startsWith('geocoding')) {
      const q = (url.searchParams.get('name') ?? '').toLowerCase();
      const body = q.startsWith('lis')
        ? GEOCODING_LISBON
        : q.startsWith('spring')
          ? GEOCODING_SPRINGFIELD
          : '{"generationtime_ms":0.1}';
      await route.fulfill({ status: 200, contentType: 'application/json', body });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: FORECAST_LISBON });
  });
  return seen;
}

/**
 * Console/page error collector. Nothing is allowlisted: every `console.error`
 * and uncaught exception is a failure.
 */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()} @ ${msg.location().url}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

type Fixtures = {
  /** Errors collected so far; asserted empty after each test. */
  consoleErrors: string[];
  weatherRequests: string[];
};

// Fixture callbacks are named `provide` (not Playwright's usual `use`) so the React
// rules-of-hooks lint doesn't mistake them for hooks.
export const test = base.extend<Fixtures>({
  weatherRequests: async ({ page }, provide) => {
    await provide(await stubWeather(page));
  },
  consoleErrors: [
    async ({ page, weatherRequests }, provide) => {
      void weatherRequests; // ensure stubs are installed before any navigation
      await page.clock.setFixedTime(FIXED_NOW);
      const errors = collectErrors(page);
      await provide(errors);
      expect(errors, 'browser console errors / page errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

type Scenario = 'live' | 'normal' | 'heatwave' | 'storm' | 'cold_snap' | 'dry_air';

/**
 * Fresh install → "Explore with demo plants" → Today, then pins the weather
 * scenario (default `normal`: neutral weather, which is what the demo seed is
 * computed against — Basil overdue, Rosie due tomorrow, …).
 */
export async function startDemo(page: Page, scenario: Scenario = 'normal'): Promise<void> {
  await page.goto('/');
  await page.getByTestId('onboarding-demo').click();
  await expect(page.getByTestId('brief-headline')).toBeVisible();
  if (scenario !== 'live') await setScenario(page, scenario);
  if (scenario === 'normal') await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeVisible();
}

/** Taps a bottom tab. */
export async function openTab(page: Page, route: 'index' | 'plants' | 'assistant' | 'settings') {
  await page.getByTestId(`tab-${route}`).click();
}

/** Settings → developer weather scenario, then back to Today. */
export async function setScenario(page: Page, scenario: Scenario) {
  await openTab(page, 'settings');
  const chip = page.getByTestId(`scenario-${scenario}`);
  await chip.scrollIntoViewIfNeeded();
  await chip.click();
  // Selected chips show a check icon. (No aria-checked to assert: react-native-web 0.21
  // ignores `accessibilityState`, see the QA notes in docs/DECISIONS.md.)
  await expect(chip.getByTestId('icon-check')).toBeVisible();
  await openTab(page, 'index');
  await expect(page.getByTestId('brief-headline')).toBeVisible();
}

/** The visible screen with a given testID (inactive tabs/stack screens stay mounted but hidden). */
export function screen(page: Page, testID: string): Locator {
  return page.getByTestId(testID).filter({ visible: true });
}

/** Plants → Add → "type the name" → indoor quiz (Living room) → reveal → Done. */
export async function addIndoorPlantByName(page: Page, name: string, expectedNickname: string) {
  await openTab(page, 'plants');
  await page.getByTestId('add-plant-button').click();
  await page.getByTestId('skip-photo').click();
  await page.getByTestId('species-input').fill(name);
  await page.getByTestId('species-continue').click();
  await expect(page.getByTestId('nickname-input')).toHaveValue(expectedNickname);
  await page.getByTestId('nickname-continue').click();
  await page.getByTestId('quiz-setting-indoor').click();
  await page.getByTestId('quiz-sun-none').click();
  await page.getByTestId('quiz-nearby-none').click();
  await page.getByTestId('quiz-potSize-M').click();
  await page.getByTestId('quiz-material-plastic').click();
  await page.getByTestId('quiz-drainage-yes').click();
  // Indoors → the existing "Living room" spot is preselected.
  await page.getByTestId('quiz-submit').click();
  await expect(page.getByTestId('reveal-title')).toHaveText(`Meet ${expectedNickname}.`, {
    timeout: 20_000,
  });
  await expect(screen(page, 'add-reveal-screen')).toContainText('Living room');
  await page.getByTestId('reveal-done').click();
  const card = page.locator('[data-testid^="plant-card-"]').filter({ hasText: expectedNickname });
  await expect(card).toBeVisible();
  return card;
}
