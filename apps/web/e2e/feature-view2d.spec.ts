import { expect, test } from '@playwright/test';
import { NOON_SUMMER, collectErrors, fresh, scrubTo } from './helpers.ts';

test.describe('live 2D view', () => {
  test('draws the dial from the IR with provenance, layers, zoom, pan and fit', async ({ page }) => {
    const errs = collectErrors(page);
    await fresh(page);
    const dial = page.getByTestId('dial');
    expect(await dial.locator('polyline').count()).toBeGreaterThan(5);
    expect(await dial.locator('text').count()).toBeGreaterThan(3);

    // provenance on hover: move the mouse onto an hour line near the centre of the drawing
    const hit = await page.evaluate(() => {
      const svg = document.querySelector('[data-testid=dial]') as SVGSVGElement;
      const el = [...svg.querySelectorAll('polyline')].find((p) => p.getAttribute('data-eid') === 'hour-10:00') as SVGPolylineElement;
      const pts = (el.getAttribute('points') ?? '').trim().split(/\s+/).map((s) => s.split(',').map(Number));
      const a = pts[0]!;
      const z = pts[pts.length - 1]!;
      const mid = [(a[0]! + z[0]!) / 2, (a[1]! + z[1]!) / 2];
      const m = svg.getScreenCTM()!;
      const p = new DOMPoint(mid[0]!, mid[1]!).matrixTransform(m);
      return { x: p.x, y: p.y, id: el.getAttribute('data-eid') };
    });
    await page.mouse.move(hit.x, hit.y);
    const card = page.getByTestId('provenance');
    await expect(card).toBeVisible();
    await expect(card).toContainText(/apparent|hour/i);

    // layers
    const hoursBefore = await dial.locator('[data-eid^=hour]').count();
    expect(hoursBefore).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Hours', exact: true, pressed: true }).click();
    await expect(dial.locator('[data-eid^=hour]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Hours', exact: true, pressed: false }).click();
    await expect(dial.locator('[data-eid^=hour]')).toHaveCount(hoursBefore);

    // zoom buttons change the viewBox width, fit restores it
    const vb = async () => (await dial.getAttribute('viewBox'))!.split(' ').map(Number);
    const w0 = (await vb())[2]!;
    await page.getByRole('button', { name: 'Zoom in' }).click();
    const w1 = (await vb())[2]!;
    expect(w1).toBeLessThan(w0);
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await page.getByRole('button', { name: 'Zoom out' }).click();
    expect((await vb())[2]!).toBeGreaterThan(w0);
    await page.getByRole('button', { name: 'Fit' }).click();
    expect(Math.abs((await vb())[2]! - w0)).toBeLessThan(1e-6);

    // wheel zoom and drag pan (the stage may have moved since the first measure: measure again)
    const box = (await dial.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -300);
    // the wheel event is delivered asynchronously (Firefox): wait for the view to react
    await expect.poll(async () => (await vb())[2]!).toBeLessThan(w0);
    const x0 = (await vb())[0]!;
    await page.mouse.move(box.x + 200, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 260, box.y + 200, { steps: 4 });
    await page.mouse.up();
    expect((await vb())[0]!).toBeLessThan(x0);

    // keyboard: focus the canvas, +, arrows, 0
    await page.getByRole('group', { name: /Dial canvas/ }).focus();
    await page.keyboard.press('0');
    expect(Math.abs((await vb())[2]! - w0)).toBeLessThan(1e-6);
    await page.keyboard.press('+');
    expect((await vb())[2]!).toBeLessThan(w0);
    const x1 = (await vb())[0]!;
    await page.keyboard.press('ArrowRight');
    expect((await vb())[0]!).toBeGreaterThan(x1);

    // keyboard inspection of the lines
    await page.getByRole('button', { name: 'Next line' }).click();
    await expect(page.getByTestId('provenance')).toBeVisible();
    expect(errs).toEqual([]);
  });

  test('the shadow moves with the instant and disappears at night', async ({ page }) => {
    await fresh(page);
    await scrubTo(page, NOON_SUMMER);
    const tip = async () => {
      const c = page.locator('[data-testid=shadow] circle');
      await expect(c).toHaveCount(1);
      return [Number(await c.getAttribute('cx')), Number(await c.getAttribute('cy'))] as const;
    };
    const a = await tip();
    await scrubTo(page, NOON_SUMMER + 2 * 3_600_000);
    const b = await tip();
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(5);
    await scrubTo(page, Date.UTC(2026, 5, 21, 23, 30, 0));
    await expect(page.locator('[data-testid=shadow]')).toHaveCount(0);
  });

  test('drag redraw in a real browser: edit to committed DOM at most 20 ms at the 95th percentile', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'timing is measured on Chromium');
    await fresh(page);
    const res = await page.evaluate(async () => {
      const g = (window as unknown as { __adlucem: { store: { set(p: string, v: number, o: { coalesceKey: string }): unknown; flushFrame(): void } } }).__adlucem;
      const dial = document.querySelector('[data-testid=dial]')!;
      const times: number[] = [];
      for (let i = 0; i < 120; i++) {
        const done = new Promise<void>((resolve) => {
          const mo = new MutationObserver(() => {
            mo.disconnect();
            resolve();
          });
          mo.observe(dial, { childList: true, subtree: true, attributes: true });
        });
        const t0 = performance.now();
        g.store.set('caster.nodusAlongStyleMm', 60 + i, { coalesceKey: 'drag' });
        g.store.flushFrame();
        await done;
        times.push(performance.now() - t0);
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      return times.slice(20).sort((a, b) => a - b);
    });
    const p95 = res[Math.ceil(0.95 * res.length) - 1]!;
    test.info().annotations.push({ type: 'drag-p95', description: `p50 ${res[Math.floor(res.length / 2)]!.toFixed(2)} ms, p95 ${p95.toFixed(2)} ms over ${res.length} drags (Chromium, real render and commit)` });
    console.info(`[perf] drag redraw in Chromium: p50 ${res[Math.floor(res.length / 2)]!.toFixed(2)} ms, p95 ${p95.toFixed(2)} ms over ${res.length} drags`);
    expect(p95).toBeLessThanOrEqual(20);
  });
});
