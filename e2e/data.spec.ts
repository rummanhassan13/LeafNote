import { readFileSync } from 'node:fs';

import { DEMO, expect, openTab, screen, startDemo, test, type Page } from './fixtures';

async function skipOnboarding(page: Page) {
  await page.getByTestId('onboarding-start').click();
  await page.getByTestId('onboarding-location-skip').click();
  await page.getByTestId('onboarding-time-next').click();
  await page.getByTestId('onboarding-finish').click();
  await expect(page.getByTestId('today-empty')).toBeVisible();
}

test('export → reset → import restores plants, history and settings', async ({ page }) => {
  await startDemo(page);
  // A change worth round-tripping: Basil watered with a "bone dry" reading.
  await page.getByTestId(`watered-${DEMO.basil}`).click();
  await page.getByTestId('soil-option-bone_dry').click();
  await page.getByTestId('quick-care-done').click();
  await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeHidden();

  // Export (web: a JSON file download).
  await openTab(page, 'settings');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('export-data').click(),
  ]);
  expect(download.suggestedFilename()).toBe('leafnote-export-2026-12-01.json');
  const file = await download.path();
  const exported = JSON.parse(readFileSync(file, 'utf8'));
  expect(exported.plants).toHaveLength(6);
  expect(exported.settings.weatherScenario).toBe('normal');
  expect(
    exported.events.some(
      (e: { plantId: string; type: string; soilReading: string | null }) =>
        e.plantId === DEMO.basil && e.type === 'watered' && e.soilReading === 'bone_dry',
    ),
  ).toBe(true);

  // Reset everything → back to onboarding.
  await page.getByTestId('reset-all').click();
  await page.getByTestId('confirm-action').click();
  await expect(page.getByTestId('onboarding-screen')).toBeVisible();
  await skipOnboarding(page);

  // Import the file (web: a file chooser).
  await openTab(page, 'settings');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByTestId('import-data').click(),
  ]);
  await chooser.setFiles(file);
  await expect(page.getByText('Imported your Leafnote data')).toBeVisible();

  await openTab(page, 'plants');
  for (const id of Object.values(DEMO)) await expect(page.getByTestId(`plant-card-${id}`)).toBeVisible();
  await openTab(page, 'index');
  await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeHidden();
  await openTab(page, 'plants');
  await page.getByTestId(`plant-card-${DEMO.basil}`).click();
  await expect(screen(page, 'plant-screen').getByTestId('why-schedule')).toContainText('×0.74');
});

for (const [label, body, message] of [
  ['not an export', '{"hello":"world"}', 'That file doesn’t look like a Leafnote export.'],
  [
    'a plant without a placement',
    '{"plants":[{"id":"x","nickname":"X"}]}',
    'That file doesn’t look like a Leafnote export (plant 1 is incomplete).',
  ],
  ['not JSON', 'plants: yes', 'That file isn’t valid JSON.'],
] as const) {
  test(`import refuses ${label} and keeps the garden`, async ({ page }) => {
    await startDemo(page);
    await openTab(page, 'settings');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByTestId('import-data').click(),
    ]);
    await chooser.setFiles({ name: 'nope.json', mimeType: 'application/json', buffer: Buffer.from(body) });
    await expect(page.getByText(message)).toBeVisible();
    await page.reload();
    await openTab(page, 'plants');
    await expect(page.getByTestId(`plant-card-${DEMO.basil}`)).toBeVisible();
  });
}

test('Load demo from Settings replaces the garden', async ({ page }) => {
  await page.goto('/');
  await skipOnboarding(page);
  await openTab(page, 'settings');
  await page.getByTestId('load-demo').click();
  await page.getByTestId('confirm-action').click();
  await expect(page.getByText('Demo plants planted')).toBeVisible();
  await openTab(page, 'plants');
  await expect(page.getByTestId(`plant-card-${DEMO.monstera}`)).toBeVisible();
});

test('°F and dark theme from Settings', async ({ page }) => {
  await startDemo(page);
  await openTab(page, 'settings');
  await page.getByTestId('settings-units').getByTestId('segment-F').click();
  await page.getByTestId('settings-theme').getByTestId('segment-dark').click();
  // Dark paper background on the app root.
  await expect
    .poll(() =>
      page.evaluate(
        () => getComputedStyle(document.querySelector('[data-testid="settings-screen"]')!).backgroundColor,
      ),
    )
    .toBe('rgb(18, 26, 21)');
  await openTab(page, 'index');
  // Normal scenario: 22 °C high → 72 °F.
  await expect(page.getByTestId('weather-strip')).toContainText('72');
  await expect(page.getByTestId('brief-body')).toContainText('72°');
});
