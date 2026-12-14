import { expect, test, type Page } from '@playwright/test';
import { collectErrors, docOf, expert, fresh } from './helpers.ts';

const esc = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A field by its label text; the visible label carries the unit in brackets after the name. */
const field = (page: Page, label: string) => page.getByLabel(new RegExp(`^${esc(label)}( \\([^()]*\\))?$`));

test.describe('state, expert panel and place input', () => {
  test('numeric fields validate inline, step with arrow keys and keep the document valid', async ({ page }) => {
    const errs = collectErrors(page);
    await fresh(page);
    await expert(page);
    await page.getByTestId('rail-plane').click();
    const tilt = field(page, 'Tilt from the horizontal');
    await tilt.fill('200');
    await expect(page.getByRole('alert').filter({ hasText: /Not accepted/ })).toBeVisible();
    expect((await docOf(page)).plane.tiltDeg).toBe(0);
    await tilt.fill('abc');
    await expect(page.getByRole('alert').filter({ hasText: /not a number/i })).toBeVisible();
    await tilt.fill('');
    await expect(page.getByRole('alert').filter({ hasText: /Enter a number/ })).toBeVisible();
    await tilt.fill('5');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect((await docOf(page)).plane.tiltDeg).toBe(5);
    await tilt.press('ArrowUp');
    expect((await docOf(page)).plane.tiltDeg).toBe(6);
    await tilt.press('Shift+ArrowUp');
    expect((await docOf(page)).plane.tiltDeg).toBe(16);
    await tilt.press('Alt+ArrowDown');
    expect((await docOf(page)).plane.tiltDeg).toBeCloseTo(15.9, 9);
    await tilt.fill('179.5');
    await tilt.press('ArrowUp');
    await tilt.press('ArrowUp');
    expect((await docOf(page)).plane.tiltDeg).toBe(180);
    // slider
    const slider = page.getByRole('slider', { name: /^Tilt from the horizontal.*slider$/ });
    await slider.focus();
    await slider.press('Home');
    expect((await docOf(page)).plane.tiltDeg).toBe(0);
    await slider.press('ArrowRight');
    expect((await docOf(page)).plane.tiltDeg).toBe(1);
    expect(errs).toEqual([]);
  });

  test('undo and redo through buttons and keyboard, coalesced typing is one step', async ({ page }) => {
    await fresh(page);
    await expert(page);
    await page.getByTestId('rail-plane').click();
    const rot = field(page, 'Rotation of the drawing');
    await expect(page.getByTestId('undo')).toBeDisabled();
    await rot.focus();
    await rot.press('ControlOrMeta+a');
    await rot.pressSequentially('123');
    expect((await docOf(page)).plane.rotationDeg).toBe(123);
    await rot.blur();
    await page.getByTestId('undo').click();
    expect((await docOf(page)).plane.rotationDeg).toBe(0);
    await expect(page.getByTestId('redo')).toBeEnabled();
    await page.getByTestId('redo').click();
    expect((await docOf(page)).plane.rotationDeg).toBe(123);
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Control+z');
    expect((await docOf(page)).plane.rotationDeg).toBe(0);
    await page.keyboard.press('Control+Shift+z');
    expect((await docOf(page)).plane.rotationDeg).toBe(123);
    await page.keyboard.press('Control+z');
    await expect(rot).toHaveValue('0');
  });

  test('place: friendly coordinates, errors, time zone search', async ({ page }) => {
    await fresh(page);
    await expert(page);
    const lat = field(page, 'Latitude');
    const lon = field(page, 'Longitude');
    await lat.fill('33.9 S');
    await lon.fill('18,42 E');
    const d = await docOf(page);
    expect(d.place.latitudeDeg).toBe(-33.9);
    expect(d.place.longitudeDeg).toBe(18.42);
    await lat.fill(`45°45'36" N`);
    expect((await docOf(page)).place.latitudeDeg).toBeCloseTo(45.76, 9);
    await lon.fill('74 W');
    expect((await docOf(page)).place.longitudeDeg).toBe(-74);
    await lat.fill('95');
    await expect(page.getByRole('alert').filter({ hasText: 'between 90 S and 90 N' })).toBeVisible();
    await lat.fill('12 E');
    await expect(page.getByRole('alert').filter({ hasText: 'Use N or S' })).toBeVisible();
    expect((await docOf(page)).place.latitudeDeg).toBeCloseTo(45.76, 9);
    // time zone pre-filled from the browser (context zone Europe/Paris), editable through search
    await expect(page.getByTestId('timezone-current')).toContainText('Europe/Paris');
    await page.getByLabel('Search time zones').fill('tokyo');
    await page.getByLabel(/Time zone list/).selectOption('Asia/Tokyo');
    expect((await docOf(page)).place.timeZone).toBe('Asia/Tokyo');
    await page.getByRole('button', { name: /Use the browser zone/ }).click();
    expect((await docOf(page)).place.timeZone).toBe('Europe/Paris');
    await page.getByRole('button', { name: /Use the zone of the longitude/ }).click();
    expect((await docOf(page)).place.timeZone).toBe('Etc/GMT+5');
  });

  test('geolocation: success, denied, and unavailable are handled', async ({ browser }) => {
    const ctx = await browser.newContext({ geolocation: { latitude: 48.8566, longitude: 2.3522 }, permissions: ['geolocation'], locale: 'en-US', timezoneId: 'Europe/Paris' });
    const page = await ctx.newPage();
    await fresh(page);
    await expert(page);
    await page.getByRole('button', { name: 'Use my location' }).click();
    await expect(page.getByText('Position set from the browser.')).toBeVisible();
    const d = await docOf(page);
    expect(d.place.latitudeDeg).toBe(48.8566);
    expect(d.place.longitudeDeg).toBe(2.3522);
    await ctx.close();

    const denied = await browser.newContext({ permissions: [], locale: 'en-US', timezoneId: 'Europe/Paris' });
    const p2 = await denied.newPage();
    await p2.addInitScript(() => {
      Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: (_ok: unknown, err: (e: { code: number }) => void) => err({ code: 1 }) }, configurable: true });
    });
    await fresh(p2);
    await expert(p2);
    await p2.getByRole('button', { name: 'Use my location' }).click();
    await expect(p2.getByText(/not allowed to share the position/)).toBeVisible();
    expect((await docOf(p2)).place.latitudeDeg).toBe(45.76);
    await denied.close();

    const none = await browser.newContext({ locale: 'en-US', timezoneId: 'Europe/Paris' });
    const p3 = await none.newPage();
    await p3.addInitScript(() => {
      Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true });
    });
    await fresh(p3);
    await expert(p3);
    await expect(p3.getByText(/cannot give a position/)).toBeVisible();
    await p3.getByRole('button', { name: 'Use my location' }).click();
    await expect(p3.getByText(/cannot give a position/)).toBeVisible();
    await none.close();
  });

  test('wall orientation helper: one direction field at a time, bearing and declination stay consistent', async ({ page }) => {
    await fresh(page);
    await expert(page);
    await page.getByTestId('rail-plane').click();
    await page.getByTestId('orient-method-declination').click();
    await field(page, 'Wall declination (from south, west positive)').fill('30');
    let d = await docOf(page);
    expect(d.plane.normalAzimuthDeg).toBe(210);
    await field(page, 'Tilt from the horizontal').fill('70');
    d = await docOf(page);
    expect(d.plane.tiltDeg).toBe(70);
    await page.getByTestId('orient-method-bearing').click();
    await expect(field(page, 'Compass bearing of the wall normal')).toHaveValue('210');
    await field(page, 'Compass bearing of the wall normal').fill('90');
    await page.getByTestId('orient-method-declination').click();
    await expect(field(page, 'Wall declination (from south, west positive)')).toHaveValue('-90');
    await expect(page.locator('svg.topview')).toBeVisible();
    // southern hemisphere uses the other rule
    await page.getByTestId('rail-place').click();
    await field(page, 'Latitude').fill('34 S');
    await page.getByTestId('rail-plane').click();
    await page.getByTestId('orient-method-declination').click();
    await expect(field(page, 'Wall declination (from north, east positive)')).toHaveValue('90');
  });

  test('autosave survives a reload, and garbage in storage falls back with a message', async ({ page }) => {
    await fresh(page);
    await expert(page);
    await field(page, 'Place name').fill('Reload test');
    await page.waitForTimeout(700);
    await page.reload();
    await page.getByTestId('dial').waitFor();
    expect((await docOf(page)).place.name).toBe('Reload test');
    await expect(page.getByTestId('mode-expert')).toHaveAttribute('aria-pressed', 'true');
  });

  test('garbage autosave is set aside, the app starts and shows a notice', async ({ browser }) => {
    const ctx = await browser.newContext({ locale: 'en-US', timezoneId: 'Europe/Paris' });
    const page = await ctx.newPage();
    const errs = collectErrors(page);
    await page.addInitScript(() => localStorage.setItem('adlucem.doc.v1', '{"schema":"gnomon.dial","version":1,"place":42'));
    await page.goto('/?test=1');
    await page.getByTestId('dial').waitFor();
    await expect(page.getByTestId('notice')).toContainText('could not be read');
    expect(await page.evaluate(() => localStorage.getItem('adlucem.doc.v1.rejected'))).toContain('"place":42');
    expect(errs).toEqual([]);
    await ctx.close();
  });
  test('lines: hiding the hour lines outside the solstice lines is a document option that the drawing follows and a reload keeps', async ({ page }) => {
    const errs = collectErrors(page);
    await fresh(page);
    await expert(page);
    await page.getByTestId('rail-lines').click();
    const box = page.getByRole('checkbox', { name: 'Hide hour lines outside the solstice lines' });
    await expect(box).not.toBeChecked();
    await expect(box).toBeEnabled();
    expect((await docOf(page)).lines.hours.hideOutsideSolstices).toBeUndefined();
    const noonLength = (): Promise<number> =>
      page.getByTestId('dial').evaluate((svg) => {
        const el = [...svg.querySelectorAll('polyline')].find((p) => p.getAttribute('data-eid') === 'hour-12:00')!;
        const pts = el.getAttribute('points')!.trim().split(/\s+/).map((q) => q.split(',').map(Number) as [number, number]);
        return Math.hypot(pts[pts.length - 1]![0] - pts[0]![0], pts[pts.length - 1]![1] - pts[0]![1]);
      });
    const full = await noonLength();
    await box.check();
    expect((await docOf(page)).lines.hours.hideOutsideSolstices).toBe(true);
    await expect.poll(noonLength).toBeLessThan(full - 1);
    await page.waitForTimeout(700);
    await page.reload();
    await page.getByTestId('dial').waitFor();
    expect((await docOf(page)).lines.hours.hideOutsideSolstices).toBe(true);
    await page.getByTestId('rail-lines').click();
    await expect(box).toBeChecked();
    await box.uncheck();
    expect((await docOf(page)).lines.hours.hideOutsideSolstices).toBe(false);
    await expect.poll(noonLength).toBeCloseTo(full, 6);
    // the Guided flow offers the same check box on step 4
    await page.getByTestId('mode-guided').click();
    await page.getByTestId('step-lines').click();
    await expect(page.getByRole('checkbox', { name: 'Hide hour lines outside the solstice lines' })).not.toBeChecked();
    expect(errs).toEqual([]);
  });
});
