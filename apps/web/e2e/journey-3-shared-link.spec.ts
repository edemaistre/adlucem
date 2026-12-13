import { expect, test, type Browser, type Page } from '@playwright/test';
import { render } from '@adlucem/gnomonics';
import { decodeShare, type DialDocument } from '@adlucem/document';
import { canonicalStringify, type DrawingIR } from '@adlucem/drawing';
import { documentOfPage, download, endScreenshot, engineOf, irOfPage, saveArtifact, typePlace, watchConsole } from './journey-helpers.ts';
import { fresh } from './helpers.ts';

/**
 * J3: a shared link reproduces an identical IR. Context A builds a dial and copies the share link. Context B is a fresh browser
 * context that opens the link (with the read-only test hook switched on before load, to read the IR out of the page). Context C
 * opens the link exactly as copied. The IR of A and B must serialise to the same canonical bytes, a recomputation from the
 * decoded fragment in Node must give the same IR, and the SVG and DXF files exported by A, B and C must be byte for byte equal.
 */
async function exportBoth(page: Page): Promise<{ svg: Buffer; dxf: Buffer }> {
  await page.getByTestId('mode-expert').click();
  await page.getByTestId('open-export').click();
  const svg = await download(page, 'export-svg');
  const dxf = await download(page, 'export-dxf');
  return { svg: svg.bytes, dxf: dxf.bytes };
}

async function openLink(browser: Browser, baseURL: string, link: string, withHook: boolean): Promise<{ page: Page; errs: () => string[]; close: () => Promise<void> }> {
  const ctx = await browser.newContext({ baseURL, locale: 'en-GB', timezoneId: 'Europe/Paris', viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errs = watchConsole(page);
  if (withHook) await page.addInitScript(() => history.replaceState(null, '', `/?test=1${location.hash}`));
  await page.goto(link);
  await page.getByTestId('dial').waitFor();
  return { page, errs, close: () => ctx.close() };
}

function maxCoordinateDifference(a: DrawingIR, b: DrawingIR): number {
  if (a.entities.length !== b.entities.length) return Infinity;
  let m = 0;
  for (let i = 0; i < a.entities.length; i++) {
    const x = a.entities[i]!;
    const y = b.entities[i]!;
    if (x.id !== y.id || x.type !== y.type) return Infinity;
    const pts = (e: typeof x): [number, number][] => (e.type === 'polyline' ? e.points : e.type === 'circle' ? [e.center, [e.radiusMm, 0]] : [e.position, [e.heightMm, 0]]);
    const p = pts(x);
    const q = pts(y);
    if (p.length !== q.length) return Infinity;
    for (let k = 0; k < p.length; k++) m = Math.max(m, Math.abs(p[k]![0] - q[k]![0]), Math.abs(p[k]![1] - q[k]![1]));
  }
  return m;
}

test('J3 a shared link reproduces an identical Drawing IR and identical exports', async ({ page, browser, context }, info) => {
  const engine = engineOf(info);
  const baseURL = info.project.use.baseURL!;
  const errs = watchConsole(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined);
  await fresh(page);

  // build a dial in A
  await typePlace(page, '43.2965 N', '5.3698 E');
  await page.getByLabel('Place name', { exact: true }).fill('Marseille');
  await page.getByTestId('step-next').click();
  await page.getByTestId('preset-verticalDeclining').check();
  await page.getByTestId('orient-method-declination').click();
  await page.locator('input[id^="decl-"]').fill('-18');
  await page.getByTestId('step-size').click();
  await page.locator('[data-path="meta.title"]').fill('Shared dial journey');
  await page.getByTestId('step-lines').click();
  await page.locator('[data-path="lines.analemmas.enabled"]').check();
  await page.locator('[data-path="lines.declination.enabled"]').check();
  await page.locator('[data-path="time.basis"]').selectOption('civil');
  await page.locator('[data-path="time.daylightSaving"]').check();
  await page.locator('[data-path="layout.numerals.enabled"]').check();

  // copy the share link
  await page.getByTestId('document-menu').click();
  await page.getByTestId('open-documents').click();
  const link = await page.getByTestId('share-url').inputValue();
  expect(link.startsWith(`${new URL(page.url()).origin}/#g1.`)).toBe(true);
  await page.getByTestId('copy-link').click();
  await expect(page.getByTestId('copy-link')).toHaveText('Copied');
  if (engine === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  await page.keyboard.press('Escape');

  const docA = (await documentOfPage(page)) as DialDocument;
  const irA = await irOfPage(page);
  expect(irA.entities.length).toBeGreaterThan(30);
  const filesA = await exportBoth(page);
  await endScreenshot(page, 3, engine);

  // B: a fresh context opens the link
  const b = await openLink(browser, baseURL, link, true);
  await expect(b.page.getByTestId('notice')).toContainText('shared link is open');
  const docB = (await documentOfPage(b.page)) as DialDocument;
  const irB = await irOfPage(b.page);
  const filesB = await exportBoth(b.page);
  await b.close();

  // C: the link exactly as copied, no hook
  const c = await openLink(browser, baseURL, link, false);
  await expect(c.page.getByTestId('notice')).toContainText('shared link is open');
  await expect(c.page.locator('[data-path="meta.title"]').or(c.page.getByTestId('rail-layout'))).toBeVisible();
  const filesC = await exportBoth(c.page);
  await c.close();

  // 1. same document, same IR bytes (both contexts run the same engine)
  expect(docB).toEqual(docA);
  const canonA = canonicalStringify(irA);
  expect(canonicalStringify(irB)).toBe(canonA);

  // 2. recomputed from the decoded fragment in Node (V8) it is the same IR: byte for byte, or at least to 1e-9 mm
  const decoded = decodeShare(link.slice(link.indexOf('#')));
  expect(decoded.ok).toBe(true);
  const docN = (decoded as { ok: true; document: DialDocument }).document;
  expect(docN).toEqual(docA);
  const irN = render(docN);
  const diff = maxCoordinateDifference(irA, irN);
  const nodeBytes = canonicalStringify(irN) === canonA;
  info.annotations.push({ type: 'ir', description: `${irA.entities.length} entities; A and B canonical IR identical: true; Node recomputation identical byte for byte: ${nodeBytes}; largest coordinate difference ${diff.toExponential(2)} mm` });
  expect(diff).toBeLessThanOrEqual(1e-9);

  // 3. exports byte for byte
  expect(filesB.svg.equals(filesA.svg)).toBe(true);
  expect(filesC.svg.equals(filesA.svg)).toBe(true);
  expect(filesB.dxf.equals(filesA.dxf)).toBe(true);
  expect(filesC.dxf.equals(filesA.dxf)).toBe(true);
  saveArtifact(engine, 'j3.svg', filesA.svg);
  saveArtifact(engine, 'j3.dxf', filesA.dxf);
  saveArtifact(engine, 'j3-link.txt', link + '\n');
  saveArtifact(engine, 'j3-ir-canonical.json', canonA);
  info.annotations.push({ type: 'svg', description: `SVG ${filesA.svg.length} bytes identical in A, B and C; DXF ${filesA.dxf.length} bytes identical` });

  expect(errs()).toEqual([]);
  expect(b.errs()).toEqual([]);
  expect(c.errs()).toEqual([]);
});
