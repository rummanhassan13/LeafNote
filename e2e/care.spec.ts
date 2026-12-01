import { DEMO, expect, openTab, screen, startDemo, test } from './fixtures';

test.describe('mark watered + soil feedback', () => {
  test('watered → receipt → "Bone dry" → confirmation → explanation learns', async ({ page }) => {
    await startDemo(page);

    // Before: Basil's learned factor comes from two seeded readings (dry, slightly damp).
    await page.getByTestId(`due-row-${DEMO.basil}`).getByRole('link', { name: 'Open Basil' }).click();
    const plant = screen(page, 'plant-screen');
    await expect(plant.getByTestId('why-schedule')).toContainText('×0.92');
    await page.getByTestId('plant-back').click();

    await page.getByTestId(`watered-${DEMO.basil}`).click();
    await expect(page.getByTestId('receipt-undo')).toBeVisible();

    const sheet = page.getByTestId('quick-care-sheet');
    await expect(sheet).toContainText('How was the soil?');
    await page.getByTestId('soil-option-bone_dry').click();
    await expect(page.getByTestId('quick-care-confirmation')).toHaveText(/^Got it — next drink .+\.$/);
    await page.getByTestId('quick-care-done').click();
    await expect(sheet).toBeHidden();

    // Basil is no longer due today.
    await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeHidden();

    // The plant page explains the change: learned factor ×0.92 → ×0.74 (bone dry ×0.8).
    await openTab(page, 'plants');
    await page.getByTestId(`plant-card-${DEMO.basil}`).click();
    const why = screen(page, 'plant-screen').getByTestId('why-schedule');
    await expect(why).toContainText('Your soil checks say it dries out fast');
    await expect(why).toContainText('×0.74');
    await expect(screen(page, 'plant-screen').getByTestId('history')).toContainText(/bone dry/i);
  });

  test('Undo on the receipt removes the watering', async ({ page }) => {
    await startDemo(page);
    await page.getByTestId(`watered-${DEMO.basil}`).click();
    await expect(page.getByTestId('quick-care-sheet')).toContainText('How was the soil?');
    // The modal sheet covers the floating receipt; it offers its own undo.
    await page.getByRole('button', { name: 'Undo watering Basil' }).click();
    await expect(page.getByTestId('quick-care-sheet')).toBeHidden();
    await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeVisible();
  });

  test('Undo from the receipt after skipping the soil question', async ({ page }) => {
    await startDemo(page);
    await page.getByTestId(`watered-${DEMO.basil}`).click();
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeHidden();
    await page.getByTestId('receipt-undo').click();
    await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeVisible();
  });
});
