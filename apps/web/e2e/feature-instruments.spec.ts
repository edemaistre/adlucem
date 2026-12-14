import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import * as Astronomy from 'astronomy-engine';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, docOf, expert, fresh } from './helpers.ts';

const SHOT = '../../docs/screenshots';

async function download(page: Page, testId: string): Promise<{ name: string; text: string }> {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()]);
  return { name: dl.suggestedFilename(), text: readFileSync((await dl.path())!, 'utf8') };
}

async function openInstruments(page: Page): Promise<void> {
  await expert(page);
  await page.getByTestId('rail-instruments').click();
  await page.getByTestId('instrument-stage').waitFor();
}
async function openSolver(page: Page): Promise<void> {
  await expert(page);
  await page.getByTestId('rail-solver').click();
  await page.getByTestId('solver-stage').waitFor();
}

/** Every number of every polyline of an exported SVG must be finite, and the drawing must have real extent. */
function svgGeometry(svg: string): { polylines: number; circles: number; width: number; height: number } {
  const xs: number[] = [];
  const ys: number[] = [];
  let polylines = 0;
  for (const m of svg.matchAll(/<polyline[^>]*\spoints="([^"]+)"/g)) {
    polylines++;
    for (const pair of m[1]!.trim().split(/\s+/)) {
      const [x, y] = pair.split(',').map(Number);
      expect(Number.isFinite(x) && Number.isFinite(y), `bad point ${pair}`).toBe(true);
      xs.push(x!);
      ys.push(y!);
    }
  }
  const circles = (svg.match(/<circle\b/g) ?? []).length;
  expect(svg).not.toMatch(/NaN|Infinity/);
  return { polylines, circles, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

const KINDS = [
  { value: 'analemmatic', stem: 'analemmatic-dial', title: 'Analemmatic dial' },
  { value: 'shepherd', stem: 'shepherd-dial', title: "Shepherd's dial" },
  { value: 'bifilar', stem: 'bifilar-dial', title: 'Bifilar dial' },
  { value: 'equatorialRing', stem: 'equatorial-ring', title: 'Equatorial ring dial' },
] as const;

test.describe('instruments area', () => {
  for (const k of KINDS) {
    test(`${k.value}: previews, exports an SVG whose geometry parses, takes a screenshot`, async ({ page, browserName }) => {
      const errs = collectErrors(page);
      await page.setViewportSize({ width: 1366, height: 900 });
      await fresh(page);
      await openInstruments(page);
      await page.getByTestId(`instrument-${k.value}`).click();
      await expect(page.getByTestId('instrument-stage')).toHaveAttribute('data-instrument', k.value);
      await expect(page.getByTestId('dial')).toBeVisible();
      expect(await page.locator('[data-testid="dial"] [data-eid]').count()).toBeGreaterThan(10);
      if (k.value === 'shepherd' || k.value === 'equatorialRing') await expect(page.getByTestId('unrolled-note')).toContainText('laid flat');
      await page.screenshot({ path: `${SHOT}/instruments-${k.value}-${browserName}.png` });
      const svg = await download(page, 'export-svg');
      expect(svg.name).toBe(`${k.stem}.svg`);
      const g = svgGeometry(svg.text);
      expect(g.polylines).toBeGreaterThan(5);
      expect(g.width).toBeGreaterThan(20);
      expect(g.height).toBeGreaterThan(20);
      const dxf = await download(page, 'export-dxf');
      expect(dxf.text).toContain('ENTITIES');
      const csv = await download(page, 'export-csv');
      expect(csv.text.split('\n').length).toBeGreaterThan(10);
      await expect(page.getByTestId('export-pdf')).toBeEnabled();
      expect(errs).toEqual([]);
    });
  }

  test('a tiled PDF is produced for an instrument', async ({ page }) => {
    await fresh(page);
    await openInstruments(page);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-pdf').click()]);
    expect(readFileSync((await dl.path())!).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(dl.suggestedFilename()).toBe('analemmatic-dial.pdf');
  });

  test('analemmatic stake-out table on screen and as CSV, with the place of the document', async ({ page }) => {
    await fresh(page);
    await openInstruments(page);
    await expect(page.getByTestId('instrument-place')).toContainText('Lyon');
    const table = page.getByTestId('stakeout');
    await expect(table).toBeVisible();
    const csv = await download(page, 'stakeout-csv');
    expect(csv.name).toBe('analemmatic-stake-out.csv');
    const rows = csv.text.trim().split('\n');
    // header + 13 hour rows + date rows + 3 summary rows; the screen shows the same rows plus one header per table
    await expect(table.getByRole('row')).toHaveCount(rows.length - 1 - 3 + 2);
    expect(rows.filter((r) => r.startsWith('hour,')).length).toBe(13);
    expect(rows[0]).toContain('x_mm_east');
    // the 12:00 point is on the north-south axis, at a sin(latitude) from the centre
    const noon = rows.find((r) => r.startsWith('hour,12:00,'))!.split(',');
    expect(Number(noon[2])).toBeCloseTo(0, 6);
    expect(Number(noon[3])).toBeCloseTo(300 * Math.sin((45.76 * Math.PI) / 180), 2);
  });

  test('a value the kernel rejects is explained and blocks the exports; the number fields stay editable', async ({ page }) => {
    await fresh(page);
    await openInstruments(page);
    await page.getByLabel('Half width of the ellipse', { exact: false }).and(page.locator('input')).fill('-5');
    await expect(page.getByTestId('instrument-errors')).toBeVisible();
    await expect(page.getByTestId('export-svg')).toHaveCount(0);
    await page.getByLabel('Half width of the ellipse', { exact: false }).and(page.locator('input')).fill('250');
    await expect(page.getByTestId('instrument-errors')).toHaveCount(0);
    await expect(page.getByTestId('export-svg')).toBeEnabled();
  });

  test('the instruments code is a separate chunk loaded only when the tab opens', async ({ page }) => {
    const scripts: string[] = [];
    page.on('request', (r) => {
      if (r.resourceType() === 'script') scripts.push(r.url());
    });
    await fresh(page);
    const before = scripts.length;
    await openInstruments(page);
    await page.getByTestId('dial').waitFor();
    expect(scripts.length).toBeGreaterThan(before);
  });
});

/** Independent physical model: the Sun from astronomy-engine, a ray from the tip of the stick to the plane. */
function castTip(lat: number, lon: number, normalAzimuthDeg: number, tiltDeg: number, heightMm: number, instantMs: number): { x: number; y: number; lit: boolean } {
  const date = new Date(instantMs);
  const obs = new Astronomy.Observer(lat, lon, 0);
  const eq = Astronomy.Equator(Astronomy.Body.Sun, date, obs, true, true);
  const hor = Astronomy.Horizon(date, obs, eq.ra, eq.dec);
  const az = (hor.azimuth * Math.PI) / 180;
  const alt = (hor.altitude * Math.PI) / 180;
  const s = [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)] as const;
  const A = (normalAzimuthDeg * Math.PI) / 180;
  const T = (tiltDeg * Math.PI) / 180;
  const n = [Math.sin(T) * Math.sin(A), Math.sin(T) * Math.cos(A), Math.cos(T)] as const;
  // steepest ascent: straight up, projected onto the plane (the horizontal axis when the plane is flat is taken as -azimuth direction)
  const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const up = [0, 0, 1] as const;
  let v = [up[0] - n[2] * n[0], up[1] - n[2] * n[1], up[2] - n[2] * n[2]];
  const vl = Math.hypot(v[0]!, v[1]!, v[2]!);
  v = v.map((c) => c / vl);
  // a viewer on the normal side looks along -n with v up: right = (-n) x v
  const u = [-(n[1] * v[2]! - n[2] * v[1]!), -(n[2] * v[0]! - n[0] * v[2]!), -(n[0] * v[1]! - n[1] * v[0]!)];
  const ns = dot(n, s);
  const t = heightMm / ns;
  const X = [heightMm * n[0] - t * s[0], heightMm * n[1] - t * s[1], heightMm * n[2] - t * s[2]];
  return { x: dot(X, u), y: dot(X, v), lit: ns > 0.05 && alt > 0 };
}

const r2 = (x: number): string => (Math.round(x * 100) / 100).toString();
const LAT = 45.76;
const LON = 4.84;

async function enterRows(page: Page, rows: { date: string; time: string; x: number; y: number }[]): Promise<void> {
  while ((await page.locator('[data-testid^="obs-"]:not([data-testid="obs-add"])').count()) < rows.length) await page.getByTestId('obs-add').click();
  for (const [i, r] of rows.entries()) {
    await page.locator(`#obs-${i}-date`).fill(r.date);
    await page.locator(`#obs-${i}-time`).fill(r.time);
    await page.locator(`#obs-${i}-x`).fill(r2(r.x));
    await page.locator(`#obs-${i}-y`).fill(r2(r.y));
  }
}

test.describe('Find my wall orientation', () => {
  const A_N = 205; // wall declination 25 degrees west of south
  const times = [
    { time: '12:00', utc: Date.UTC(2026, 5, 21, 10, 0, 0) },
    { time: '14:00', utc: Date.UTC(2026, 5, 21, 12, 0, 0) },
    { time: '16:30', utc: Date.UTC(2026, 5, 21, 14, 30, 0) },
    { time: '17:30', utc: Date.UTC(2026, 5, 21, 15, 30, 0) },
  ];
  const rowsFor = (tilt: number, h: number): { date: string; time: string; x: number; y: number }[] =>
    times.map((t) => {
      const c = castTip(LAT, LON, A_N, tilt, h, t.utc);
      expect(c.lit, `the plane is lit at ${t.time}`).toBe(true);
      return { date: '2026-06-21', time: t.time, x: c.x, y: c.y };
    });

  test('recovers a vertical wall from synthetic observations (known height), applies it, and Undo reverts', async ({ page, browserName }) => {
    const errs = collectErrors(page);
    await page.setViewportSize({ width: 1366, height: 900 });
    await fresh(page);
    const before = (await docOf(page))['plane'];
    await openSolver(page);
    await expect(page.getByTestId('solver-diagram')).toBeVisible();
    await page.locator('#solver-height').fill('100');
    await enterRows(page, rowsFor(90, 100));
    await page.getByTestId('solver-run').click();
    await expect(page.getByTestId('solver-results')).toBeVisible();
    const decl = parseFloat((await page.getByTestId('res-declination').textContent())!);
    const recl = parseFloat((await page.getByTestId('res-reclination').textContent())!);
    expect(Math.abs(decl - 25)).toBeLessThan(0.1);
    expect(Math.abs(recl)).toBeLessThan(0.1);
    expect(await page.getByTestId('residuals').getByRole('row').count()).toBe(1 + 4);
    await page.screenshot({ path: `${SHOT}/instruments-solver-${browserName}.png` });
    await page.getByTestId('solver-apply').click();
    await expect(page.getByTestId('solver-status')).toContainText('Undo brings back');
    const after = (await docOf(page))['plane'];
    expect(after.normalAzimuthDeg).toBeCloseTo(A_N, 1);
    expect(after.tiltDeg).toBeCloseTo(90, 1);
    expect(after).not.toEqual(before);
    await page.getByTestId('undo').click();
    expect((await docOf(page))['plane']).toEqual(before);
    await page.getByTestId('redo').click();
    expect((await docOf(page))['plane'].normalAzimuthDeg).toBeCloseTo(A_N, 1);
    expect(errs).toEqual([]);
  });

  test('recovers an inclined plane with the height unknown', async ({ page }) => {
    await fresh(page);
    await openSolver(page);
    await enterRows(page, rowsFor(70, 120));
    await page.getByTestId('solver-run').click();
    await expect(page.getByTestId('solver-results')).toBeVisible();
    // declination within 0.1 degree: A_n - 180 for any tilt, reclination 90 - tilt = 20
    const decl = parseFloat((await page.getByTestId('res-declination').textContent())!);
    expect(Math.abs(decl - 25)).toBeLessThan(0.1);
    const recl = parseFloat((await page.getByTestId('res-reclination').textContent())!);
    expect(Math.abs(recl - 20)).toBeLessThan(0.1);
  });

  test('incomplete entries are reported on the fields and the kernel explains a Sun below the horizon', async ({ page }) => {
    await fresh(page);
    await openSolver(page);
    await page.getByTestId('solver-run').click();
    await expect(page.getByTestId('solver-input-error')).toBeVisible();
    await expect(page.locator('#obs-0-date')).toHaveAttribute('aria-invalid', 'true');
    await enterRows(page, [
      { date: '2026-06-21', time: '23:30', x: 10, y: 10 },
      { date: '2026-06-21', time: '23:45', x: 12, y: 10 },
      { date: '2026-06-21', time: '23:50', x: 14, y: 10 },
    ]);
    await page.getByTestId('solver-run').click();
    await expect(page.getByTestId('solver-kernel-error')).toBeVisible();
  });

  test('French: the tab, the explanation and the result are in French', async ({ page }) => {
    await fresh(page);
    await page.getByTestId('account-menu').click(); await page.getByTestId('locale-fr').click(); await page.keyboard.press('Escape');
    await expert(page);
    await page.getByTestId('rail-solver').click();
    await expect(page.getByText('Que mesurer')).toBeVisible();
    await page.getByTestId('rail-instruments').click();
    await expect(page.getByText('Quatre autres types de cadrans solaires')).toBeVisible();
    await expect(page.getByTestId('stakeout')).toContainText('Tableau de tracé au sol');
  });
});

test.describe('instruments: accessibility and pseudo-locale', () => {
  const scan = async (page: Page, label: string): Promise<void> => {
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
    const bad = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${label}: ${v.id} (${v.impact}) ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  };
  for (const k of KINDS) {
    test(`axe: ${k.value}`, async ({ page }) => {
      await fresh(page);
      await openInstruments(page);
      await page.getByTestId(`instrument-${k.value}`).click();
      await page.getByTestId('dial').waitFor();
      await scan(page, k.value);
    });
  }
  test('axe: solver form with results, in English and in French', async ({ page }) => {
    await fresh(page);
    await openSolver(page);
    await scan(page, 'solver empty');
    await page.locator('#solver-height').fill('100');
    await enterRows(page, [
      { date: '2026-06-21', time: '12:00', ...castTip(LAT, LON, 205, 90, 100, Date.UTC(2026, 5, 21, 10, 0, 0)) },
      { date: '2026-06-21', time: '14:00', ...castTip(LAT, LON, 205, 90, 100, Date.UTC(2026, 5, 21, 12, 0, 0)) },
      { date: '2026-06-21', time: '16:00', ...castTip(LAT, LON, 205, 90, 100, Date.UTC(2026, 5, 21, 14, 0, 0)) },
    ]);
    await page.getByTestId('solver-run').click();
    await page.getByTestId('solver-results').waitFor();
    await scan(page, 'solver results');
    await page.getByTestId('account-menu').click(); await page.getByTestId('locale-fr').click(); await page.keyboard.press('Escape');
    await scan(page, 'solver results fr');
  });
  test('pseudo-locale: the instruments panel does not overflow its column', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await fresh(page, 'test=1&locale=en-XA');
    await expert(page);
    await page.getByTestId('rail-instruments').click();
    await page.getByTestId('instruments-panel').waitFor();
    const overflow = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="instruments-panel"]') as HTMLElement;
      return el.scrollWidth - el.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
