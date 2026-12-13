/**
 * Browser check of the 3D view against the kernel (run by hand with the harness server on 5199):
 *   node apps/web/src/modules/harness/check3d.mjs
 * For each scenario it renders the three.js shadow, finds the far edge of the shadow of the nodus along the shadow direction in the
 * pixels, and compares it with the position the kernel gives (projected through the same camera). Saves screenshots to docs/screenshots/.
 */
/* global process, URL, console, window, document */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.HARNESS ?? 'http://127.0.0.1:5199/';
const OUT = fileURLToPath(new URL('../../../../../docs/screenshots/', import.meta.url));
mkdirSync(OUT, { recursive: true });

const scenarios = [
  { name: 'horizontal-lyon-morning', q: 'preset=horizontal&t=2026-06-21T07:30:00Z' },
  { name: 'horizontal-lyon-afternoon', q: 'preset=horizontal&t=2026-03-20T13:00:00Z' },
  { name: 'vertical-declining-lyon', q: 'preset=verticalDeclining&dec=30&t=2026-09-22T11:00:00Z' },
  { name: 'horizontal-sydney', q: 'preset=horizontal&lat=-33.87&lon=151.21&zone=Australia/Sydney&name=Sydney&t=2026-12-21T01:30:00Z' },
];

const browser = await chromium.launch();
let failures = 0;
for (const sc of scenarios) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${BASE}?${sc.q}&panel=view3d&lines=0&markers=0`);
  await page.waitForSelector('[data-testid=view3d][data-status=ready]', { timeout: 20000 });
  const res = await page.evaluate(() => {
    const eng = window.__adlucem3d;
    const scene = window.__scene;
    eng.renderNow();
    const src = eng.canvas;
    const c2 = document.createElement('canvas');
    c2.width = src.width;
    c2.height = src.height;
    const g = c2.getContext('2d');
    g.drawImage(src, 0, 0);
    const k = src.width / src.getBoundingClientRect().width;
    const img = g.getImageData(0, 0, c2.width, c2.height);
    const luma = (x, y) => {
      const ix = Math.round(x * k), iy = Math.round(y * k);
      if (ix < 0 || iy < 0 || ix >= img.width || iy >= img.height) return null;
      const o = (iy * img.width + ix) * 4;
      return 0.2126 * img.data[o] + 0.7152 * img.data[o + 1] + 0.0722 * img.data[o + 2];
    };
    if (!scene.shadowTip || !scene.styleShadow) return { skipped: true, sunlit: scene.sunlit };
    const n = scene.frame.n, s = scene.sunDirection;
    const sinE = n[0] * s[0] + n[1] * s[1] + n[2] * s[2];
    const R = scene.plate.radiusMm;
    const rSphere = Math.max(scene.gnomon.thicknessMm / 2, R * 0.008) * 1.8;
    const tip = scene.shadowTip, from = scene.styleShadow.from;
    const d = [tip[0] - from[0], tip[1] - from[1], tip[2] - from[2]];
    const dl = Math.hypot(...d);
    const dir = d.map((x) => x / dl);
    const semi = rSphere / sinE;
    const far = [tip[0] + dir[0] * semi, tip[1] + dir[1] * semi, tip[2] + dir[2] * semi];
    const pTip = eng.project(tip), pFar = eng.project(far);
    const ux = pFar.x - pTip.x, uy = pFar.y - pTip.y;
    const expected = Math.hypot(ux, uy);
    const nx = ux / expected, ny = uy / expected;
    const dark = luma(pTip.x, pTip.y);
    const lightPt = { x: pTip.x + nx * (expected + 45), y: pTip.y + ny * (expected + 45) };
    const light = luma(lightPt.x, lightPt.y);
    const mid = (dark + light) / 2;
    let edge = null;
    for (let t = 0; t < expected + 40; t += 0.25) {
      const v = luma(pTip.x + nx * t, pTip.y + ny * t);
      if (v !== null && v > mid) { edge = t; break; }
    }
    // Contrast between shadow and lit plate, and the size of the tip marker region for the log.
    return { dark, light, edgePx: edge, expectedPx: expected, errPx: edge === null ? null : edge - expected, sinE, canvasPx: [src.width, src.height], tipPx: pTip };
  });
  console.log(sc.name, JSON.stringify(res));
  if (!res.skipped) {
    const ok = res.edgePx !== null && Math.abs(res.errPx) <= 4 && res.light - res.dark > 25;
    if (!ok) { failures++; console.log('  FAIL', sc.name); }
  }
  // Screenshot with markers for the record.
  await page.goto(`${BASE}?${sc.q}&panel=both`);
  await page.waitForSelector('[data-testid=view3d][data-status=ready]', { timeout: 20000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}module-view3d-${sc.name}.png`, fullPage: true });
  if (errors.length) { failures++; console.log('  console errors', errors); }
  await page.close();
}

// Keyboard and pointer interaction, and disposal.
{
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  await page.goto(`${BASE}?panel=view3d`);
  await page.waitForSelector('[data-testid=view3d][data-status=ready]');
  const before = await page.evaluate(() => { const e = window.__adlucem3d; return e.project([0, 0, 100]); });
  await page.locator('[role=group]').focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  const afterKey = await page.evaluate(() => window.__adlucem3d.project([0, 0, 100]));
  const box = await page.locator('[role=img]').boundingBox();
  await page.mouse.move(box.x + 300, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 380, box.y + 230, { steps: 5 });
  await page.mouse.up();
  const afterDrag = await page.evaluate(() => window.__adlucem3d.project([0, 0, 100]));
  await page.mouse.move(box.x + 300, box.y + 200);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(100);
  const afterWheel = await page.evaluate(() => window.__adlucem3d.project([150, 0, 0]));
  await page.keyboard.press('Home');
  const reset = await page.evaluate(() => window.__adlucem3d.project([0, 0, 100]));
  const moved = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  console.log('interaction', JSON.stringify({ key: moved(before, afterKey), drag: moved(afterKey, afterDrag), wheelChangesScale: afterWheel.x !== before.x, resetBack: moved(before, reset) }));
  if (moved(before, afterKey) < 5 || moved(afterKey, afterDrag) < 5 || moved(before, reset) > 1) { failures++; console.log('  FAIL interaction'); }
  await page.evaluate(() => window.__adlucem3d.dispose());
  const canvases = await page.locator('canvas').count();
  console.log('canvases after dispose', canvases);
  if (canvases !== 0) failures++;
  await page.close();
}
await browser.close();
console.log(failures === 0 ? 'ALL OK' : `FAILURES ${failures}`);
process.exit(failures === 0 ? 0 : 1);
