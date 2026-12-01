import { DEMO, expect, openTab, screen, startDemo, test, type Page } from './fixtures';

async function say(page: Page, text: string) {
  await openTab(page, 'assistant');
  const input = page.getByTestId('assistant-input');
  await input.fill(text);
  await page.getByTestId('assistant-send').click();
  await expect(page.getByTestId('chat-user').last()).toContainText(text);
}

async function plantZone(page: Page, id: string) {
  await openTab(page, 'plants');
  await page.getByTestId(`plant-card-${id}`).click();
  const plant = screen(page, 'plant-screen');
  await expect(plant.getByTestId('plant-name')).toBeVisible();
  return plant;
}

test('chat: move the monstera to the bedroom, then Undo', async ({ page }) => {
  await startDemo(page);
  await say(page, 'I moved the monstera to the bedroom');
  const receipt = page.getByTestId('chat-receipt').last();
  await expect(receipt).toBeVisible();
  await expect(receipt).toContainText('Monty');
  await expect(receipt).toContainText(/Living room.* → Bedroom/);

  // The zone is the page's overline; the move is also in the history and the plan is redone.
  let plant = await plantZone(page, DEMO.monstera);
  await expect(plant.getByText('Bedroom', { exact: true })).toBeVisible();
  await expect(plant.getByText('Living room', { exact: true })).toHaveCount(0);
  await expect(plant.getByTestId('history')).toContainText('Living room → Bedroom');
  await expect(plant.getByTestId('plan-meta')).toContainText('Plan v2');
  await page.getByTestId('plant-back').click();

  await openTab(page, 'assistant');
  await receipt.getByTestId('receipt-undo').click();
  await expect(receipt).toContainText('Undone');
  await expect(receipt.getByTestId('receipt-undo')).toHaveCount(0);

  plant = await plantZone(page, DEMO.monstera);
  await expect(plant.getByText('Living room', { exact: true })).toBeVisible();
  await expect(plant.getByText('Bedroom', { exact: true })).toHaveCount(0);
  await expect(plant.getByTestId('plan-meta')).toContainText('Plan v1');
});

test('chat: "Watered all balcony plants" logs both and shows a receipt', async ({ page }) => {
  await startDemo(page);
  await say(page, 'Watered all balcony plants');
  const receipt = page.getByTestId('chat-receipt').last();
  await expect(receipt).toBeVisible();
  await expect(receipt).toContainText(/Basil/);
  await expect(receipt).toContainText(/Rosie/);
  await expect(receipt.getByTestId('receipt-undo')).toBeVisible();

  // Basil was overdue; now nothing on the balcony needs water today.
  await openTab(page, 'index');
  await expect(page.getByTestId(`due-row-${DEMO.basil}`)).toBeHidden();
});

test('chat: a question gets an answer and no action', async ({ page }) => {
  await startDemo(page);
  await say(page, 'Why is Goldie on a soil check?');
  await expect(page.getByTestId('chat-assistant').last()).not.toBeEmpty();
  await expect(page.getByTestId('chat-assistant').last()).toContainText(/Goldie/);
  await expect(page.getByTestId('chat-receipt')).toHaveCount(0);
});
