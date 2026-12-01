import { addIndoorPlantByName, expect, openTab, screen, test } from './fixtures';

test('set up with a city search, then add the first plant', async ({ page, weatherRequests }) => {
  await page.goto('/');
  await page.getByTestId('onboarding-start').click();

  // Location: debounced Open-Meteo geocoding (stubbed with the recorded "Lisbon" response).
  await page.getByTestId('city-search-input').fill('Lisb');
  const first = page.getByTestId('city-result-0');
  await expect(first).toContainText('Lisbon');
  await expect(first).toContainText('Portugal');
  expect(weatherRequests.some((u) => u.includes('geocoding-api.open-meteo.com'))).toBe(true);
  await first.click();
  await page.getByTestId('onboarding-location-next').click();

  // Morning brief time, then notifications ("Not now").
  await expect(page.getByTestId('brief-time-value')).toBeVisible();
  await page.getByTestId('brief-time-later').click();
  await expect(page.getByTestId('brief-time-value')).toContainText('8:15');
  await page.getByTestId('onboarding-time-next').click();
  await page.getByTestId('onboarding-finish').click();

  // Empty Today, live (stubbed) Lisbon weather.
  await expect(page.getByTestId('today-empty')).toBeVisible();
  await expect(page.getByTestId('today-empty')).toContainText('Your windowsill is waiting.');

  await openTab(page, 'settings');
  await expect(page.getByTestId('settings-location')).toContainText('Lisbon, Portugal');
  await expect(page.getByTestId('settings-brief-time')).toContainText('8:15');

  await addIndoorPlantByName(page, 'peace lily', 'Peace Lily');
  await openTab(page, 'index');
  await expect(screen(page, 'today-screen').getByTestId('brief-headline')).toBeVisible();
  await expect(page.getByTestId('brief-body')).toContainText('Lisbon');
});

test('a city with no match explains itself', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('onboarding-start').click();
  await page.getByTestId('city-search-input').fill('Qwxz');
  await expect(page.getByText('No places called “Qwxz”. Try a nearby city.')).toBeVisible();
  await page.getByTestId('onboarding-location-skip').click();
  await page.getByTestId('onboarding-time-next').click();
  await page.getByTestId('onboarding-finish').click();
  await expect(page.getByTestId('today-empty')).toBeVisible();
});
