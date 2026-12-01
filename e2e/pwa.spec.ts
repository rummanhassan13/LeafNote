import { expect, startDemo, test } from './fixtures';

test('manifest.json is valid and its icons load', async ({ request }) => {
  const res = await request.get('/manifest.json');
  expect(res.ok()).toBe(true);
  const manifest = await res.json();
  expect(manifest).toMatchObject({
    name: 'Leafnote',
    short_name: 'Leafnote',
    start_url: '/',
    display: 'standalone',
  });
  expect(manifest.theme_color).toMatch(/^#[0-9A-F]{6}$/i);
  expect(manifest.background_color).toMatch(/^#[0-9A-F]{6}$/i);
  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
  for (const icon of manifest.icons as { src: string; type: string }[]) {
    const r = await request.get(icon.src);
    expect(r.ok(), icon.src).toBe(true);
    expect(r.headers()['content-type']).toContain('image/png');
  }
  const sw = await request.get('/sw.js');
  expect(sw.ok()).toBe(true);
  expect(sw.headers()['content-type']).toMatch(/javascript/);
});

test('the page links the manifest and registers the service worker', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.json');
  await expect(page.locator('meta[name="theme-color"]').first()).toHaveAttribute('content', /^#/);
  await expect(page.locator('script#leafnote-sw')).toBeAttached();
  expect(await page.locator('script#leafnote-sw').textContent()).toContain("register('/sw.js'");
});

test.describe('offline', () => {
  test.use({ serviceWorkers: 'allow' });

  test('after one visit the app shell loads offline, on every tab', async ({
    page,
    context,
    consoleErrors,
  }) => {
    await startDemo(page);
    // Wait until the service worker controls the page and has precached the shell.
    // `ready` resolves once the worker is active, i.e. after its install step precached
    // the shell, the bundles and the lazy route chunks.
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>((resolve) =>
          navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }),
        );
      }
    });

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByTestId('brief-headline')).toBeVisible();
    await expect(page.getByRole('heading').first()).toBeVisible();
    await expect(page.getByTestId('tab-plants')).toBeVisible();

    // Tabs never opened online still work: their lazy chunks were precached.
    await page.getByTestId('tab-plants').click();
    await expect(page.getByTestId('add-plant-button')).toBeVisible();

    // A deep link that was never visited falls back to the cached shell.
    await page.goto('/settings');
    await expect(page.getByTestId('settings-screen').filter({ visible: true })).toBeVisible();

    // Requests the app makes while offline (AI brief → local mock fallback) fail at the
    // network layer; Chrome logs those as console errors. Nothing else is tolerated.
    const offlineNoise = /net::ERR_INTERNET_DISCONNECTED/;
    const unexpected = consoleErrors.filter((e) => !offlineNoise.test(e));
    consoleErrors.length = 0;
    expect(unexpected).toEqual([]);
  });
});
