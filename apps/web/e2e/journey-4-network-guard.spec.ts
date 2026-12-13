import { expect, test } from '@playwright/test';
import { watchExternalRequests } from './network-watch.ts';

/**
 * Proof that the J4 no-external-request assertion can fail: the helper must flag a fetch to a foreign origin that the page
 * issues itself, online (the request is attempted and fails to resolve) and offline (the request fails at once). The host
 * name uses the reserved .invalid top level domain, so nothing real is contacted.
 */
test('network watch flags an external fetch, online and offline', async ({ page, context }) => {
  await page.goto('/');
  await page.getByTestId('dial').waitFor();
  const origin = new URL(page.url()).origin;
  const watch = watchExternalRequests(page, origin);

  // same-origin traffic is not flagged
  await page.evaluate(() => fetch('/index.html').then((r) => r.status));
  expect(watch.external()).toEqual([]);

  await page.evaluate(() => fetch('https://adlucem-negative-test.invalid/online').then(() => 'ok', () => 'failed'));
  await expect.poll(() => watch.external()).toContain('https://adlucem-negative-test.invalid/online');
  expect(watch.attempted()).toContain('https://adlucem-negative-test.invalid/online');

  await context.setOffline(true);
  try {
    await page.evaluate(() => fetch('https://adlucem-negative-test.invalid/offline').then(() => 'ok', () => 'failed'));
    await expect.poll(() => watch.failed()).toContain('https://adlucem-negative-test.invalid/offline');
  } finally {
    await context.setOffline(false);
  }
  expect(watch.external().length).toBeGreaterThanOrEqual(2);
});
