import { DEMO, expect, openTab, screen, startDemo, test } from './fixtures';

test('demo loads and every tab renders', async ({ page, weatherRequests }) => {
  await page.goto('/');
  await expect(page.getByTestId('onboarding-screen')).toBeVisible();
  await page.getByTestId('onboarding-demo').click();

  await expect(page.getByTestId('brief-headline')).toBeVisible();
  await expect(page.getByTestId('brief-headline')).not.toBeEmpty();
  // Live weather comes from the stubbed (recorded) Open-Meteo forecast for Lisbon.
  await expect(page.getByTestId('weather-strip')).toBeVisible();
  await expect(page.getByTestId('brief-body')).toContainText('Lisbon');
  expect(weatherRequests.some((u) => u.includes('api.open-meteo.com/v1/forecast'))).toBe(true);

  await openTab(page, 'plants');
  await expect(screen(page, 'plants-screen')).toBeVisible();
  for (const id of Object.values(DEMO)) {
    await expect(page.getByTestId(`plant-card-${id}`)).toBeVisible();
  }

  await openTab(page, 'assistant');
  await expect(screen(page, 'assistant-screen')).toBeVisible();
  await expect(page.getByTestId('assistant-input')).toBeVisible();

  await openTab(page, 'settings');
  await expect(screen(page, 'settings-screen')).toBeVisible();
  await expect(page.getByTestId('settings-ai')).toContainText('Mock');

  await openTab(page, 'index');
  await expect(page.getByTestId('brief-headline')).toBeVisible();
});

test('reload keeps the demo garden (local persistence)', async ({ page }) => {
  await startDemo(page);
  await page.reload();
  await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeVisible();
});
