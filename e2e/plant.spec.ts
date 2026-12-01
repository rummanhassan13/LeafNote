import { DEMO, expect, openTab, screen, startDemo, test, ZONES, type Page } from './fixtures';

async function openPlant(page: Page, id: string) {
  await openTab(page, 'plants');
  await page.getByTestId(`plant-card-${id}`).click();
  const plant = screen(page, 'plant-screen');
  await expect(plant.getByTestId('plant-name')).toBeVisible();
  return plant;
}

test('regenerate the plan → new version, Undo restores the old one', async ({ page }) => {
  await startDemo(page);
  const plant = await openPlant(page, DEMO.aloe);
  await expect(plant.getByTestId('plan-meta')).toHaveText(/^Plan v1 · mock/);
  await plant.getByTestId('regenerate-plan').click();
  await expect(plant.getByTestId('plan-meta')).toHaveText(/^Plan v2 · mock · 2026-12-01$/);
  await page.getByTestId('receipt-undo').click();
  await expect(plant.getByTestId('plan-meta')).toHaveText(/^Plan v1 · mock/);
});

test('edit placement → moves the plant and replans; Undo moves it back', async ({ page }) => {
  await startDemo(page);
  let plant = await openPlant(page, DEMO.snake);
  await expect(plant.getByText('Bedroom', { exact: true })).toBeVisible();
  await plant.getByTestId('edit-placement').click();

  // The quiz starts from the current answers: Next walks through without re-answering.
  await expect(page.getByTestId('quiz-question-setting')).toBeVisible();
  await page.getByTestId('quiz-setting-indoor_window').click();
  await page.getByTestId('quiz-direction-S').click();
  await page.getByTestId('quiz-distance-sill').click();
  await page.getByTestId('quiz-sun-3_6').click();
  await page.getByTestId('quiz-next').click(); // nearby: kept
  await page.getByTestId('quiz-next').click(); // pot size: kept
  await page.getByTestId('quiz-next').click(); // material: kept
  await page.getByTestId('quiz-next').click(); // drainage: kept
  await expect(page.getByTestId('quiz-question-zone')).toBeVisible();
  await page.getByTestId(`quiz-zone-${ZONES.living}`).click();
  await page.getByTestId('quiz-submit').click();

  await expect(page.getByTestId('placement-quiz')).toBeHidden();
  plant = screen(page, 'plant-screen');
  await expect(plant.getByText('Living room', { exact: true })).toBeVisible();
  await expect(plant).toContainText('south-facing');
  await expect(plant.getByTestId('plan-meta')).toHaveText(/^Plan v2/);

  await page.getByTestId('receipt-undo').click();
  await expect(plant.getByText('Bedroom', { exact: true })).toBeVisible();
  await expect(plant.getByTestId('plan-meta')).toHaveText(/^Plan v1/);
});

test('archive → leaves the grid and Today; Undo restores it', async ({ page }) => {
  await startDemo(page);
  const plant = await openPlant(page, DEMO.basil);
  await plant.getByTestId('archive-plant').click();
  await expect(screen(page, 'plants-screen')).toBeVisible();
  await expect(page.getByTestId(`plant-card-${DEMO.basil}`)).toBeHidden();
  await page.getByTestId('receipt-undo').click();
  await expect(page.getByTestId(`plant-card-${DEMO.basil}`)).toBeVisible();
  await openTab(page, 'index');
  await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeVisible();
});

test('an archived plant can be restored from its page', async ({ page }) => {
  await startDemo(page);
  let plant = await openPlant(page, DEMO.basil);
  await plant.getByTestId('archive-plant').click();
  await expect(page.getByTestId(`plant-card-${DEMO.basil}`)).toBeHidden();
  await openTab(page, 'index');
  await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeHidden();

  // NB: the Plants grid lists active plants only, so the page is reached by URL here.
  await page.goto(`/plant/${DEMO.basil}`);
  plant = screen(page, 'plant-screen');
  await expect(plant).toContainText('Archived');
  await expect(plant.getByTestId('archive-plant')).toHaveCount(0);
  await plant.getByRole('button', { name: 'Restore' }).click();
  await expect(plant.getByTestId('archive-plant')).toBeVisible();
  // Deep-linked page: Back has no history and falls back to the tabs.
  await plant.getByTestId('plant-back').click();
  await openTab(page, 'index');
  await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeVisible();
});

test('log care from the plant page shows in history', async ({ page }) => {
  await startDemo(page);
  const plant = await openPlant(page, DEMO.rose);
  await plant.getByTestId('log-fertilized').click();
  await expect(plant.getByTestId('history')).toContainText(/Fed\s*Today/);
  await page.getByTestId('receipt-undo').click();
  await expect(plant.getByTestId('history')).not.toContainText(/Fed\s*Today/);
});
