import { addIndoorPlantByName, expect, openTab, screen, startDemo, test } from './fixtures';

test('add a plant with the mock AI: photo → species → name → quiz → reveal → card', async ({ page }) => {
  await startDemo(page);
  await openTab(page, 'plants');
  await page.getByTestId('add-plant-button').click();

  // 1. Photo: a sample photo stands in for the camera.
  await expect(page.getByTestId('add-photo-screen')).toBeVisible();
  await page.getByTestId('sample-photo-monstera').click();

  // 2. Identify: the mock returns three candidates, the sample's species first.
  await expect(page.getByTestId('candidate-2')).toBeVisible();
  await expect(page.getByTestId('candidate-0')).toContainText('Monstera');
  await page.getByTestId('candidate-0').click();

  // 3. Nickname.
  const nickname = page.getByTestId('nickname-input');
  await expect(nickname).toBeVisible();
  await nickname.fill('Marge');
  await page.getByTestId('nickname-continue').click();

  // 4. Placement quiz — every question (window → direction → distance → sun → nearby → pot ×3 → spot).
  const quiz = page.getByTestId('placement-quiz');
  await expect(quiz).toBeVisible();
  const answer = async (question: string, value: string) => {
    await expect(page.getByTestId(`quiz-question-${question}`)).toBeVisible();
    await page.getByTestId(`quiz-${question}-${value}`).click();
  };
  await answer('setting', 'indoor_window');
  await answer('direction', 'E');
  // Back and Next keep the answer.
  await page.getByTestId('quiz-back').click();
  await expect(page.getByTestId('quiz-question-direction')).toBeVisible();
  await page.getByTestId('quiz-next').click();
  await answer('distance', 'within_1m');
  await answer('sun', '3_6');
  await answer('nearby', 'heater');
  await answer('potSize', 'L');
  await answer('material', 'ceramic');
  await answer('drainage', 'yes');
  await expect(page.getByTestId('quiz-question-zone')).toBeVisible();
  await page.getByTestId('quiz-zone-name').fill('Study');
  await page.getByTestId('quiz-submit').click();

  // 5. Reveal: the generated plan.
  await expect(page.getByTestId('add-reveal-screen')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('reveal-title')).toHaveText('Meet Marge.');
  const reveal = screen(page, 'add-reveal-screen');
  await expect(reveal).toContainText('Study');
  await expect(reveal).toContainText('Between drinks');
  await expect(reveal).toContainText('First drink');
  await expect(reveal).toContainText('Toxic to cats and dogs');
  await page.getByTestId('reveal-done').click();

  // 6. The new plant card is in the grid, in its new spot.
  await expect(screen(page, 'plants-screen')).toBeVisible();
  const card = page.locator('[data-testid^="plant-card-"]').filter({ hasText: 'Marge' });
  await expect(card).toHaveCount(1);
  await expect(card).toBeVisible();
  await card.click();
  const plant = screen(page, 'plant-screen');
  await expect(plant.getByTestId('plant-name')).toHaveText('Marge');
  await expect(plant).toContainText('Study');
  await expect(plant.getByTestId('plan-meta')).toBeVisible();
});

test('add a plant by typing its name (no photo)', async ({ page }) => {
  await startDemo(page);
  await addIndoorPlantByName(page, 'boston fern', 'Boston Fern');
});
