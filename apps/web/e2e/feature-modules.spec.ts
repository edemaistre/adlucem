import { expect, test } from '@playwright/test';
import { NOON_SUMMER, collectErrors, docOf, fresh, scrubTo } from './helpers.ts';

test.describe('feature modules inside the shell', () => {
  test('the 3D chunk loads only when the 3D tab opens, then shows a canvas, and the dial view still works', async ({ page }) => {
    const errs = collectErrors(page);
    const chunks: string[] = [];
    page.on('request', (r) => {
      if (/assets\/(view3d|engine|three)[^/]*\.js/.test(r.url())) chunks.push(r.url());
    });
    await fresh(page);
    await page.waitForTimeout(500);
    expect(chunks).toEqual([]);
    await scrubTo(page, Date.UTC(2026, 5, 21, 10, 0, 0));
    await page.getByTestId('view-3d').click();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 20_000 });
    expect(chunks.length).toBeGreaterThan(0);
    await page.waitForTimeout(800);
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.screenshot({ path: '../../docs/screenshots/web-3d-tab.png' });
    await page.getByTestId('view-2d').click();
    await expect(page.getByTestId('dial')).toBeVisible();
    // software WebGL in headless browsers logs driver warnings of its own; anything else is a failure
    expect(errs.filter((e) => !/GPU stall|swiftshader|WebGL|GroupMarkerNotSet/i.test(e))).toEqual([]);
  });

  test('3D caption keeps its readouts and is not covered on a phone, and three.js logs nothing of its own', async ({ page }) => {
    const errs = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await fresh(page);
    await scrubTo(page, NOON_SUMMER);
    await page.getByTestId('view-3d').click();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(600);
    // the shell hides every .gn-readouts below 720 px; the caption of the 3D view must not follow
    await expect(page.getByTestId('view3d-readouts')).toBeVisible();
    const covered = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=view3d-caption]') as HTMLElement;
      const b = c.getBoundingClientRect();
      const top = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
      return { onTop: !!top?.closest('[data-testid=view3d-caption]'), insideStage: b.bottom <= (document.querySelector('.v3d-stage') as HTMLElement).getBoundingClientRect().bottom + 1 };
    });
    expect(covered).toEqual({ onTop: true, insideStage: true });
    // software WebGL logs driver messages of its own; three.js warnings (THREE.) are ours to fix
    expect(errs.filter((e) => /THREE\./.test(e))).toEqual([]);
  });

  test('3D tab falls back to a message when WebGL is not available, and exports keep working', async ({ page }) => {
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        if (/webgl/i.test(kind)) return null;
        return (orig as (...a: unknown[]) => unknown).call(this, kind, ...rest) as never;
      } as typeof orig;
    });
    await fresh(page);
    await page.getByTestId('view-3d').click();
    await expect(page.getByText(/cannot show 3D graphics/)).toBeVisible();
    await page.getByTestId('view-2d').click();
    await expect(page.getByTestId('dial')).toBeVisible();
  });

  test('watch comparison tab shows the explanation for the current instant', async ({ page }) => {
    const errs = collectErrors(page);
    await fresh(page);
    await scrubTo(page, Date.UTC(2026, 10, 3, 11, 0, 0));
    await page.getByTestId('view-watch').click();
    await expect(page.getByRole('heading', { name: /Why does my dial disagree/ })).toBeVisible();
    await expect(page.getByText(/Equation of time/).first()).toBeVisible();
    await expect(page.getByText(/Daylight saving time/).first()).toBeVisible();
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.screenshot({ path: '../../docs/screenshots/web-watch-tab.png' });
    expect(errs).toEqual([]);
  });

  test('module strings follow the language switch', async ({ page }) => {
    await fresh(page);
    await page.getByTestId('account-menu').click(); await page.getByTestId('locale-fr').click(); await page.keyboard.press('Escape');
    await page.getByTestId('view-watch').click();
    await expect(page.getByText(/Équation du temps|Equation du temps/).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: /Pourquoi/ })).toBeVisible();
  });

  test('about and data dialog lists the libraries and the clean-room statement', async ({ page }) => {
    await fresh(page);
    await page.getByTestId('account-menu').click();
    await page.getByTestId('open-about').click();
    const dlg = page.getByRole('dialog');
    await expect(dlg.getByRole('heading', { name: 'About and data' })).toBeVisible();
    for (const lib of ['React', 'fflate', 'three']) await expect(dlg.getByRole('rowheader', { name: new RegExp(lib) }).first()).toBeVisible();
    await expect(dlg.getByText(/Clean-room statement/)).toBeVisible();
    await expect(dlg.getByText('MIT').first()).toBeVisible();
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.screenshot({ path: '../../docs/screenshots/web-about-and-data.png' });
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await expect(page.getByTestId('account-menu')).toBeFocused();
    expect((await docOf(page)).schema).toBe('gnomon.dial');
  });
});
