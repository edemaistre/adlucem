import { expect, test } from '@playwright/test';
import { collectErrors, docOf, expert, fresh, scrubTo } from './helpers.ts';

const hms = (s: string): number => {
  const [h, m, sec] = s.split(':').map(Number);
  return h! + m! / 60 + (sec ?? 0) / 3600;
};

test.describe('time scrubber, date, now and play', () => {
  test('date and slider set the instant in the place time zone; the three times obey the longitude identity', async ({ page }) => {
    const errs = collectErrors(page);
    await fresh(page);
    await expert(page);
    await page.getByLabel('Date', { exact: true }).fill('2026-01-15');
    await page.getByRole('slider', { name: /Clock time in/ }).fill('720');
    await expect(page.getByTestId('time-local')).toHaveText('12:00');
    await expect(page.getByTestId('time-date')).toContainText('2026');
    const lon = (await docOf(page)).place.longitudeDeg as number;
    const mean = hms((await page.getByTestId('t-mean').textContent())!);
    const civil = hms((await page.getByTestId('t-civil').textContent())!);
    // winter in Paris: civil = UTC + 1 h and mean solar = UTC + lon / 15, so mean - civil = lon / 15 - 1 (hours)
    expect(Math.abs(mean - civil - (lon / 15 - 1))).toBeLessThan(3 / 3600);
    expect(Math.abs(civil - 12)).toBeLessThan(2 / 3600);
    // equation of time in mid January is about -9 min: apparent is behind mean
    const apparent = hms((await page.getByTestId('t-apparent').textContent())!);
    const eotMin = (apparent - mean) * 60;
    expect(eotMin).toBeGreaterThan(-11);
    expect(eotMin).toBeLessThan(-8);
    // early November: apparent is ahead of mean by about 16 min
    await page.getByLabel('Date', { exact: true }).fill('2026-11-03');
    const a2 = hms((await page.getByTestId('t-apparent').textContent())!);
    const m2 = hms((await page.getByTestId('t-mean').textContent())!);
    expect((a2 - m2) * 60).toBeGreaterThan(15);
    expect((a2 - m2) * 60).toBeLessThan(17.5);
    expect(errs).toEqual([]);
  });

  test('keyboard on the slider steps the minute; the live region announces the reading after a pause', async ({ page }) => {
    await fresh(page);
    await expert(page);
    await scrubTo(page, Date.UTC(2026, 5, 21, 10, 0, 0));
    const slider = page.getByRole('slider', { name: /Clock time in/ });
    await slider.focus();
    const before = Number(await slider.inputValue());
    await slider.press('ArrowRight');
    expect(Number(await slider.inputValue())).toBe(before + 1);
    await slider.press('PageUp');
    expect(Number(await slider.inputValue())).toBeGreaterThan(before + 1);
    await expect(page.getByTestId('shadow-live')).toContainText(/apparent solar time/, { timeout: 4000 });
  });

  test('Now follows the clock in the place time zone', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-03-15T10:00:00Z') });
    await fresh(page);
    await expert(page);
    await page.getByRole('button', { name: 'Play the day' }).click();
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('button', { name: 'Now' }).click();
    await expect(page.getByTestId('time-local')).toHaveText('11:00');
    await expect(page.getByTestId('time-date')).toContainText('following the clock');
    await page.clock.fastForward(61_000);
    await expect(page.getByTestId('time-local')).toHaveText('11:01');
    // moving the slider leaves clock mode
    await page.getByRole('slider', { name: /Clock time in/ }).fill('600');
    await expect(page.getByTestId('time-date')).not.toContainText('following the clock');
  });

  test('play the day advances the shadow and pauses; play the year advances the date', async ({ page }) => {
    await fresh(page);
    await expert(page);
    await scrubTo(page, Date.UTC(2026, 5, 21, 4, 0, 0));
    const read = async () => page.evaluate(() => (window as unknown as { __adlucem: { store: { getTime(): { instantMs: number } } } }).__adlucem.store.getTime().instantMs);
    const t0 = await read();
    await page.getByRole('button', { name: 'Play the day' }).click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.waitForTimeout(900);
    const t1 = await read();
    expect(t1).toBeGreaterThan(t0 + 20 * 60_000);
    await page.getByRole('button', { name: 'Pause' }).click();
    const t2 = await read();
    await page.waitForTimeout(300);
    expect(await read()).toBe(t2);
    await scrubTo(page, Date.UTC(2026, 0, 1, 10, 0, 0));
    const y0 = await read();
    await page.getByRole('button', { name: 'Play the year' }).click();
    await page.waitForTimeout(900);
    await page.getByRole('button', { name: 'Pause' }).click();
    expect((await read()) - y0).toBeGreaterThan(5 * 86_400_000);
  });

  test('screenshot: dial with moving shadow and time bar', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await fresh(page);
    await expert(page);
    await scrubTo(page, Date.UTC(2026, 5, 21, 10, 0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: '../../docs/screenshots/web-dial-shadow-timebar.png' });
  });
});
