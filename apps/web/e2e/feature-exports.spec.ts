import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, docOf, expert, fresh } from './helpers.ts';

async function download(page: Page, testId: string): Promise<{ name: string; bytes: Buffer }> {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()]);
  const path = await dl.path();
  return { name: dl.suggestedFilename(), bytes: readFileSync(path!) };
}
const pageCount = (pdf: Buffer): number => (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;

async function openExport(page: Page): Promise<void> {
  await expert(page);
  await page.getByRole('tab', { name: 'Export' }).click();
}

test.describe('exports panel', () => {
  test('SVG, DXF and CSV download with the dial title as the file name', async ({ page }) => {
    const errs = collectErrors(page);
    await fresh(page);
    await expert(page);
    await page.getByRole('tab', { name: 'Layout' }).click();
    await field(page, 'Dial title').fill('Cadran de Lyon: test');
    await openExport(page);
    const svg = await download(page, 'export-svg');
    expect(svg.name).toBe('Cadran-de-Lyon-test.svg');
    expect(svg.bytes.toString('utf8')).toMatch(/^<\?xml|^<svg/);
    expect(svg.bytes.toString('utf8')).toContain('<polyline');
    const dxf = await download(page, 'export-dxf');
    expect(dxf.name).toBe('Cadran-de-Lyon-test.dxf');
    expect(dxf.bytes.toString('utf8')).toContain('ENTITIES');
    expect(dxf.bytes.toString('utf8').trim().endsWith('EOF')).toBe(true);
    const csv = await download(page, 'export-csv');
    expect(csv.name).toBe('Cadran-de-Lyon-test.csv');
    expect(csv.bytes.toString('utf8').split('\n').length).toBeGreaterThan(20);
    await expect(page.getByTestId('export-status')).toContainText('Downloaded Cadran-de-Lyon-test.csv');
    expect(errs).toEqual([]);
  });

  test('tiled PDF at true scale: statement on screen, sheet count follows the plan, paper size follows the choice', async ({ page }) => {
    await fresh(page);
    await openExport(page);
    await expect(page.getByTestId('scale-statement')).toContainText('scale 1:1');
    await expect(page.getByTestId('scale-statement')).toContainText('100 percent');
    const sheetsOf = async (): Promise<number> => Number(/needs (\d+) sheet/.exec((await page.getByTestId('scale-statement').textContent())!)![1]);
    // the default follows the browser locale: en-US prints on Letter, so choose A4 explicitly
    await expect(page.getByLabel('Paper size')).toHaveValue('Letter');
    await page.getByLabel('Paper size').selectOption('A4');
    const n4 = await sheetsOf();
    const pdf4 = await download(page, 'export-pdf');
    expect(pdf4.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pageCount(pdf4.bytes)).toBe(n4);
    expect(pdf4.bytes.toString('latin1')).toMatch(/MediaBox\s*\[\s*0\s+0\s+(595\.2\d|841\.8\d)/);
    await page.getByLabel('Paper size').selectOption('A3');
    const n3 = await sheetsOf();
    expect(n3).toBeLessThanOrEqual(n4);
    const pdf3 = await download(page, 'export-pdf');
    expect(pageCount(pdf3.bytes)).toBe(n3);
    expect(pdf3.bytes.toString('latin1')).toMatch(/MediaBox\s*\[\s*0\s+0\s+(841\.8\d|1190\.5\d)/);
    await page.getByLabel('Paper size').selectOption('Letter');
    const pdfL = await download(page, 'export-pdf');
    expect(pdfL.bytes.toString('latin1')).toMatch(/MediaBox\s*\[\s*0\s+0\s+612(\.0+)?\s+792/);
    // custom size and overlap change the plan
    await page.getByLabel('Paper size').selectOption('custom');
    await page.getByLabel(/^Sheet width/).fill('100');
    await page.getByLabel(/^Sheet height/).fill('100');
    // 100 mm is too narrow for the 100 mm ruler: the panel says so and does not offer the download
    await expect(page.getByTestId('scale-statement')).toContainText('cannot be computed');
    await expect(page.getByTestId('export-pdf')).toBeDisabled();
    await page.getByLabel(/^Sheet width/).fill('150');
    await page.getByLabel(/^Sheet height/).fill('150');
    const nSmall = await sheetsOf();
    expect(nSmall).toBeGreaterThan(n4);
    await page.getByLabel(/^Overlap between sheets/).fill('20');
    expect(await sheetsOf()).toBeGreaterThanOrEqual(nSmall);
    const custom = await download(page, 'export-pdf');
    expect(pageCount(custom.bytes)).toBe(await sheetsOf());
  });

  test('gnomon cutting template and installation sheet', async ({ page }) => {
    await fresh(page);
    await openExport(page);
    await expect(page.getByText(/Cutting template for the style plate/)).toBeVisible();
    await page.getByLabel('Paper size').selectOption('A4');
    const tpl = await download(page, 'export-template');
    expect(tpl.name).toMatch(/-gnomon-template\.svg$/);
    const svgText = tpl.bytes.toString('utf8');
    // right triangle of the style plate: tan(style angle) = height / base, and the style height at a horizontal dial equals the latitude
    const pts = /data-id="gnomon-outline" points="([^"]+)"/.exec(svgText)![1]!.split(' ').map((q) => q.split(',').map(Number));
    const base = pts[pts.length - 2]![0]!;
    const height = -pts[pts.length - 1]![1]!;
    const lat = (await docOf(page)).place.latitudeDeg as number;
    expect(Math.abs((Math.atan2(height, base) * 180) / Math.PI - lat)).toBeLessThan(0.01);
    const tplPdf = await download(page, 'export-template-pdf');
    expect(tplPdf.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const inst = page.getByTestId('export-install');
    if (await inst.isDisabled()) {
      await expect(page.getByText('The installation sheet is not part of this build.')).toBeVisible();
      test.info().annotations.push({ type: 'install', description: 'module not present in this build' });
      return;
    }
    const sheet = await download(page, 'export-install');
    expect(sheet.name).toMatch(/-install-sheet\.pdf$/);
    expect(sheet.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(sheet.bytes.length).toBeGreaterThan(3000);
  });

  test('a polar style that cannot make a template says so and disables the buttons', async ({ page }) => {
    await fresh(page);
    await expert(page);
    await page.getByRole('tab', { name: 'Place' }).click();
    await page.getByLabel('Latitude', { exact: true }).fill('0');
    await page.getByRole('tab', { name: 'Export' }).click();
    await expect(page.getByTestId('export-template')).toBeDisabled();
    await expect(page.getByText(/available for a polar style with a style height between/)).toBeVisible();
  });

  test('screenshot: export panel', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await fresh(page);
    await openExport(page);
    await page.screenshot({ path: '../../docs/screenshots/web-export-panel-true-scale.png' });
  });
});

function field(page: Page, label: string) {
  return page.getByLabel(new RegExp(`^${label}( \\([^()]*\\))?$`));
}
