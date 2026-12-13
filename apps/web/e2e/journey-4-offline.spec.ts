import { expect, test } from '@playwright/test';
import { parsePdf, rulerFromPdfjs } from '../../../tools/validation/src/gate3-parsers.ts';
import { watchExternalRequests } from './network-watch.ts';
import { PAPER_SELECT, download, endScreenshot, engineOf, saveArtifact, typePlace, GL_DRIVER_NOTE, watchConsole } from './journey-helpers.ts';

/**
 * J4: an offline reload. Load the production build once, wait until the service worker controls the page and has cached the
 * shell, set the context offline, reload, then build a dial from scratch and export PDF, SVG and DXF without a network.
 */
test('J4 offline reload, then build and export a dial', async ({ page, context }, info) => {
  const engine = engineOf(info);
  const errs = watchConsole(page, [GL_DRIVER_NOTE]);
  await page.goto('/');
  await page.getByTestId('dial').waitFor();
  expect(await page.evaluate(() => 'serviceWorker' in navigator)).toBe(true);

  // the application registers its own worker on window load in production
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistrations()).length > 0, undefined, { timeout: 15_000 });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 20_000 });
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
    { timeout: 30_000 },
  );
  await page.waitForTimeout(1000);
  const cached = await page.evaluate(async () => {
    const out: Record<string, number> = {};
    for (const name of await caches.keys()) out[name] = (await (await caches.open(name)).keys()).length;
    return out;
  });
  info.annotations.push({ type: 'cache', description: JSON.stringify(cached) });

  // every request of the page from here on, offline included, is checked against the app origin (see journey-4-network-guard.spec.ts for the proof that this can fail)
  const network = watchExternalRequests(page, new URL(page.url()).origin);
  await context.setOffline(true);
  try {
    await page.reload();
    await page.getByTestId('dial').waitFor();
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    await expect(page).toHaveTitle(/AdLucem/);

    // build and export a dial, offline: the first screen is the start of the guided flow
    await typePlace(page, '64.1466 N', '21.9426 W');
    await page.getByTestId('step-next').click();
    await page.getByTestId('preset-verticalDirect').check();
    await page.getByTestId('step-lines').click();
    await page.locator('[data-path="lines.analemmas.enabled"]').check();
    await page.getByTestId('step-export').click();
    await page.locator(PAPER_SELECT).selectOption('A4');
    const pdf = await download(page, 'export-pdf');
    expect(pdf.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const pdfPath = saveArtifact(engine, 'j4.pdf', pdf.bytes);
    const svg = await download(page, 'export-svg');
    const dxf = await download(page, 'export-dxf');
    saveArtifact(engine, 'j4.svg', svg.bytes);
    saveArtifact(engine, 'j4.dxf', dxf.bytes);
    expect(svg.bytes.toString('utf8')).toContain('<polyline');
    expect(dxf.bytes.toString('utf8')).toContain('ENTITIES');
    const pages = await parsePdf(new Uint8Array(pdf.bytes));
    const rulers = pages.map(rulerFromPdfjs);
    expect(pages.length).toBeGreaterThanOrEqual(1);
    for (const r of rulers) expect(Math.abs(r.baselineMm - 100)).toBeLessThanOrEqual(0.05);
    info.annotations.push({ type: 'offline', description: `offline export: PDF ${pdf.bytes.length} bytes, ${pages.length} sheets (${pdfPath.split('/').pop()}), SVG ${svg.bytes.length} bytes, DXF ${dxf.bytes.length} bytes` });

    // the lazily loaded 3D chunk comes from the cache too: the tab shows the canvas or the no-WebGL message, never a load failure
    await page.getByRole('tab', { name: '3D' }).click();
    const failed = page.getByText('The 3D view could not start');
    const ok = page.locator('canvas').or(page.getByText('This browser cannot show 3D graphics'));
    await expect(ok.first().or(failed)).toBeVisible({ timeout: 15_000 });
    const threeState = (await failed.count()) > 0 ? 'failed to start' : (await page.locator('canvas').count()) > 0 ? 'canvas shown' : 'no WebGL message';
    info.annotations.push({ type: 'view3d-offline', description: threeState });
    expect(threeState).not.toBe('failed to start');
    await page.getByRole('tab', { name: 'Dial', exact: true }).click();
    await endScreenshot(page, 4, engine);
  } finally {
    await context.setOffline(false);
  }
  info.annotations.push({ type: 'network', description: `external requests attempted offline: ${network.attempted().length}, failed: ${network.failed().length}` });
  expect(network.external()).toEqual([]);
  if (errs.warnings.length > 0) info.annotations.push({ type: 'console-warnings', description: [...new Set(errs.warnings)].join(' | ').slice(0, 400) });
  expect(errs()).toEqual([]);
});
