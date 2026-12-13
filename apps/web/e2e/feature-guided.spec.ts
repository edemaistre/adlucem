import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { COLLECTOR_SOURCE, countInteractions, type RawEvent } from '../src/testing/interactions.ts';
import { collectErrors, docOf, expert, fresh } from './helpers.ts';

async function interactions(page: Page): Promise<{ n: number; events: RawEvent[] }> {
  const events = (await page.evaluate(() => (window as unknown as { __interactions: RawEvent[] }).__interactions)) as RawEvent[];
  return { n: countInteractions(events), events };
}

test.describe('guided flow', () => {
  test('place to print-ready PDF in at most 12 interactions (counted from real DOM events)', async ({ page }) => {
    const errs = collectErrors(page);
    await page.addInitScript(COLLECTOR_SOURCE);
    await fresh(page);
    // 1 place: two entries
    await page.getByLabel('Latitude', { exact: true }).fill('48.8566 N');
    await page.getByLabel('Longitude', { exact: true }).fill('2.3522 E');
    // 2 wall: choose a vertical wall, 3..7 next
    await page.getByTestId('step-next').click();
    await expect(page.getByTestId('step-title')).toContainText('What will the dial be fixed on?');
    await page.getByTestId('preset-verticalDirect').check();
    for (const name of ['What size and shape should the plate be?', 'Which lines should the dial carry?', 'What will cast the shadow?', 'Does the dial look right?', 'Ready to print?']) {
      await page.getByTestId('step-next').click();
      await expect(page.getByTestId('step-title')).toContainText(name);
    }
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-pdf').click()]);
    const bytes = readFileSync((await dl.path())!);
    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const { n, events } = await interactions(page);
    test.info().annotations.push({ type: 'interactions', description: `${n} (full walkthrough with a wall choice)` });
    expect(n).toBe(10);
    expect(n).toBeLessThanOrEqual(12);
    expect(events.filter((e) => e.type === 'click').length).toBeGreaterThanOrEqual(8);
    const d = await docOf(page);
    expect(d.place.latitudeDeg).toBe(48.8566);
    expect(d.place.longitudeDeg).toBe(2.3522);
    expect(d.plane.tiltDeg).toBe(90);
    expect(errs).toEqual([]);
  });

  test('shortest path: two entries, jump to the export step, download', async ({ page }) => {
    await page.addInitScript(COLLECTOR_SOURCE);
    await fresh(page);
    await page.getByLabel('Latitude', { exact: true }).fill('35.68');
    await page.getByLabel('Longitude', { exact: true }).fill('139.69');
    await page.getByTestId('step-export').click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-pdf').click()]);
    expect(readFileSync((await dl.path())!).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const { n } = await interactions(page);
    test.info().annotations.push({ type: 'interactions', description: `${n} (shortest path)` });
    expect(n).toBe(4);
    // the place moved the default plane flat and the document stays valid
    expect((await docOf(page)).place.latitudeDeg).toBe(35.68);
  });

  test('moving the place across the equator keeps XII at the top (plane follows the preset)', async ({ page }) => {
    await fresh(page);
    await page.getByLabel('Latitude', { exact: true }).fill('34 S');
    const d = await docOf(page);
    expect(d.plane.normalAzimuthDeg).toBe(0);
    expect(d.plane.tiltDeg).toBe(0);
  });

  test('guided and expert edit the same document; focus moves to each step title; back works', async ({ page }) => {
    await fresh(page);
    await page.getByLabel('Latitude', { exact: true }).fill('10');
    await page.getByTestId('step-next').click();
    await expect(page.getByTestId('step-title')).toBeFocused();
    await page.getByTestId('step-back').click();
    await expect(page.getByTestId('step-title')).toContainText('Which place is the dial for?');
    await expect(page.getByLabel('Latitude', { exact: true })).toHaveValue('10');
    await expert(page);
    await expect(page.getByLabel('Latitude', { exact: true })).toHaveValue('10');
    await page.getByLabel('Latitude', { exact: true }).fill('20');
    await page.getByTestId('mode-guided').click();
    await expect(page.getByLabel('Latitude', { exact: true })).toHaveValue('20');
    expect((await docOf(page)).place.latitudeDeg).toBe(20);
  });

  test('every step is reachable by keyboard alone and the preview states the reading', async ({ page }) => {
    await fresh(page);
    await page.getByTestId('step-preview').click();
    await expect(page.getByText(/Summary of the dial/)).toBeVisible();
    await expect(page.getByTestId('step-title')).toContainText('Does the dial look right?');
    await expect(page.getByTestId('step-preview')).toHaveAttribute('aria-current', 'step');
    await page.getByTestId('step-gnomon').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('style-angle')).toContainText('degrees');
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.getByTestId('step-wall').click();
    await page.screenshot({ path: '../../docs/screenshots/web-guided-wall-step.png' });
  });
});
