import { expect, test } from '@playwright/test';

/**
 * Largest Contentful Paint on a throttled mid-range profile: CPU slowed 4x and the network at the "slow 4G" figures used by
 * Lighthouse (1.6 Mbps down, 750 kbps up, 150 ms round trip). Runs on Chromium only because it needs the DevTools protocol.
 */
test.describe('performance budgets', () => {
  test('LCP is at most 2.5 s with CPU x4 and a slow 4G network (median of 3 cold loads)', async ({ browser, browserName }) => {
    test.skip(browserName !== 'chromium', 'needs the Chromium DevTools protocol');
    const runs: number[] = [];
    for (let i = 0; i < 3; i++) {
      const ctx = await browser.newContext({ locale: 'en-US', timezoneId: 'Europe/Paris', viewport: { width: 1366, height: 768 } });
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.addInitScript(() => {
        (window as unknown as { __lcp: number }).__lcp = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) (window as unknown as { __lcp: number }).__lcp = e.startTime;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      });
      await page.goto('/');
      await page.getByTestId('dial').waitFor({ timeout: 30_000 });
      await page.waitForTimeout(1500);
      // LCP candidates stop being reported at the first input; a click finalises the value
      await page.mouse.click(5, 5);
      await page.waitForTimeout(200);
      const lcp = await page.evaluate(() => (window as unknown as { __lcp: number }).__lcp);
      runs.push(lcp);
      await ctx.close();
    }
    const sorted = [...runs].sort((a, b) => a - b);
    const median = sorted[1]!;
    const note = `LCP runs (ms): ${runs.map((r) => r.toFixed(0)).join(', ')}; median ${median.toFixed(0)} ms (CPU x4, 1.6 Mbps, 150 ms RTT)`;
    console.info(`[perf] ${note}`);
    test.info().annotations.push({ type: 'lcp', description: note });
    expect(median).toBeGreaterThan(0);
    expect(median).toBeLessThanOrEqual(2500);
  });

  test('no request leaves the origin while the app loads and runs', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (!['127.0.0.1', 'localhost'].includes(u.hostname) && u.protocol.startsWith('http')) external.push(r.url());
    });
    await page.goto('/?test=1');
    await page.getByTestId('dial').waitFor();
    await page.getByTestId('mode-expert').click();
    await page.getByTestId('open-export').click();
    await page.keyboard.press('Escape');
    await page.getByTestId('view-3d').click().catch(() => undefined);
    await page.waitForTimeout(500);
    expect(external).toEqual([]);
  });
});
