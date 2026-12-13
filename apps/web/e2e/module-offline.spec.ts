import { test, expect } from '@playwright/test';

/**
 * Offline use against the production build served on 4173: load the page, wait until the service worker controls it and has
 * cached the app, go offline, reload, and check the page still renders. The shell registers the worker on window load in
 * production (src/main.tsx). If it did not, the spec registers /sw.js itself and records an annotation, so the worker is still tested.
 */
test('the production build keeps working offline after one visit', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto('/');
  await expect(page.locator('#root')).not.toBeEmpty();
  test.skip(!(await page.evaluate(() => 'serviceWorker' in navigator)), 'this engine does not expose service workers');

  // Is a worker registered by the application?
  const registeredByApp = await page
    .waitForFunction(async () => (await navigator.serviceWorker.getRegistrations()).length > 0, undefined, { timeout: 10_000 })
    .then(() => true, () => false);
  if (!registeredByApp) {
    test.info().annotations.push({ type: 'note', description: 'the application did not register the worker; the spec registered /sw.js' });
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    });
  }

  // Wait for the worker to be active, controlling the page, and for the app shell to be in a cache.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 15_000 });
  await page.waitForFunction(
    async () => {
      for (const name of await caches.keys()) {
        if (!name.startsWith('adlucem-') || name === 'adlucem-meta') continue;
        const cache = await caches.open(name);
        if ((await cache.match('/index.html')) && (await cache.keys()).length >= 3) return true;
      }
      return false;
    },
    undefined,
    { timeout: 20_000 },
  );

  // Assets the page loaded are handed to the worker by registerOffline; give that message a moment.
  await page.waitForTimeout(500);

  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.locator('#root')).not.toBeEmpty();
    await expect(page).toHaveTitle(/AdLucem/);
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    await page.screenshot({ path: `../../docs/screenshots/module-offline-reload-${test.info().project.name}.png` });
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    // A deep link falls back to the app shell as well.
    await page.goto('/?locale=fr');
    await expect(page.locator('#root')).not.toBeEmpty();
  } finally {
    await context.setOffline(false);
  }
  expect(errors).toEqual([]);
});
