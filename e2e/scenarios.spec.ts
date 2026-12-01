import { addIndoorPlantByName, DEMO, expect, setScenario, startDemo, test } from './fixtures';

const alertCards = (page: import('@playwright/test').Page) => page.locator('[data-testid^="alert-card-"]');

test('Normal weather is quiet', async ({ page }) => {
  await startDemo(page, 'normal');
  await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeVisible();
  await expect(alertCards(page)).toHaveCount(0);
});

test('Heatwave → heat alert and the brief talks about heat', async ({ page }) => {
  await startDemo(page, 'heatwave');
  await expect(page.getByTestId('alert-card-heatwave')).toBeVisible();
  await expect(page.getByTestId('alert-card-heatwave')).toContainText('Basil');
  await expect(page.getByTestId('brief-headline')).toContainText(/heat|hot/i);
  await expect(page.getByTestId('weather-strip')).toContainText('39');
});

test('Storm → heavy rain and strong wind alerts; rain waters the open-air rose', async ({ page }) => {
  await startDemo(page, 'storm');
  await expect(page.getByTestId('alert-card-heavy_rain')).toBeVisible();
  await expect(page.getByTestId('alert-card-strong_wind')).toBeVisible();
  await expect(page.getByTestId('brief-headline')).toContainText(/storm|rain|wind/i);
  // Rain credit: Rosie (outdoor pot) is skipped; Basil on the sheltered balcony still needs water.
  await expect(page.getByTestId(`skip-row-${DEMO.rose}`)).toContainText('Rain did the job');
  await expect(page.getByTestId('brief-body')).toContainText('Rosie can wait');
  await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeVisible();
});

test('Cold snap → cold alert and the brief warns about cold', async ({ page }) => {
  await startDemo(page, 'cold_snap');
  await expect(page.getByTestId('alert-card-cold_snap').first()).toBeVisible();
  await expect(page.getByTestId('brief-headline')).toContainText(/cold|frost/i);
});

test('Dry air → alert for a high-humidity plant (none in the demo garden)', async ({ page }) => {
  await startDemo(page, 'dry_air');
  // The demo's six plants all have low/medium humidity needs: the engine raises nothing,
  // but the brief still follows the weather (27°, dry) — not the earlier normal day's.
  await expect(alertCards(page)).toHaveCount(0);
  await expect(page.getByTestId('brief-body')).toContainText('27°/20°, dry');

  await addIndoorPlantByName(page, 'boston fern', 'Boston Fern');
  await setScenario(page, 'dry_air');
  const card = page.getByTestId('alert-card-dry_air');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Boston Fern');
  await expect(card).toContainText('22');
  await expect(page.getByTestId('brief-body')).toContainText(/dry/i);

  // Back to normal: the alert goes away.
  await setScenario(page, 'normal');
  await expect(alertCards(page)).toHaveCount(0);
});
