import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, docOf, expert, fresh } from './helpers.ts';

async function openDocs(page: Page): Promise<void> {
  await page.getByTestId('document-menu').click();
  await page.getByTestId('open-documents').click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

test.describe('save, open, share, gallery, new', () => {
  test('save a .adlucem.json file and open it back; invalid files list their errors', async ({ page }, info) => {
    const errs = collectErrors(page);
    await fresh(page);
    await expert(page);
    await page.getByLabel('Place name', { exact: true }).fill('Roundtrip');
    await openDocs(page);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save-file').click()]);
    expect(dl.suggestedFilename()).toMatch(/\.adlucem\.json$/);
    const path = await dl.path();
    const saved = JSON.parse(readFileSync(path!, 'utf8'));
    expect(saved).toEqual(await docOf(page));
    await page.keyboard.press('Escape');
    // change the document, then open the saved file: the saved state returns and undo brings the edit back
    await page.getByLabel('Place name', { exact: true }).fill('Changed');
    await openDocs(page);
    await page.getByTestId('open-input').setInputFiles(path!);
    await expect.poll(async () => (await docOf(page)).place.name).toBe('Roundtrip');
    await page.getByTestId('undo').click();
    expect((await docOf(page)).place.name).toBe('Changed');
    // invalid: not JSON, then JSON that breaks validation with a path
    await openDocs(page);
    await page.getByTestId('open-input').setInputFiles({ name: 'bad.adlucem.json', mimeType: 'application/json', buffer: Buffer.from('not json') });
    await expect(page.getByTestId('open-errors')).toBeVisible();
    const broken = { ...saved, place: { ...saved.place, latitudeDeg: 123 } };
    await page.getByTestId('open-input').setInputFiles({ name: 'broken.adlucem.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(broken)) });
    await expect(page.getByTestId('open-errors')).toContainText('place.latitudeDeg');
    expect((await docOf(page)).place.name).toBe('Changed');
    await page.screenshot({ path: '../../docs/screenshots/web-documents-open-errors.png' });
    info.annotations.push({ type: 'console', description: errs.join(' | ') });
    expect(errs.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });

  test('share by link: the fragment holds the dial, a new page opens it, the size note and copy button work', async ({ page, context, browser }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined);
    await fresh(page);
    await expert(page);
    await page.getByLabel('Place name', { exact: true }).fill('Shared one');
    await openDocs(page);
    const url = await page.getByTestId('share-url').inputValue();
    expect(url).toMatch(/#g1\./);
    expect(url.length).toBeLessThan(32768 + 200);
    await expect(page.getByTestId('share-size')).toContainText('characters');
    await expect(page.getByTestId('share-size')).toContainText('Nothing is uploaded');
    await page.getByTestId('copy-link').click();
    await expect(page.getByTestId('copy-link')).toHaveText('Copied');
    const doc = await docOf(page);
    const ctx2 = await browser.newContext({ locale: 'en-US', timezoneId: 'Europe/Paris' });
    const p2 = await ctx2.newPage();
    await p2.goto(`/?test=1${url.slice(url.indexOf('#'))}`);
    await p2.getByTestId('dial').waitFor();
    expect(await docOf(p2)).toEqual(doc);
    await expect(p2.getByTestId('notice')).toContainText('shared link is open');
    await p2.getByTestId('undo').click();
    expect((await docOf(p2)).place.name).not.toBe('Shared one');
    await p2.getByTestId('redo').click();
    // the fragment is cleared from the address once loaded
    expect(p2.url()).not.toContain('#g1.');
    await ctx2.close();
  });

  test('a damaged or hostile share fragment is refused safely and the app starts', async ({ browser }) => {
    for (const frag of ['g1.AAAA', 'g1.' + 'x'.repeat(40000), 'g1.%E0%A4%A', 'g2.whatever', 'g1.' + Buffer.from('{"__proto__":{"polluted":1}}').toString('base64url')]) {
      const ctx = await browser.newContext({ locale: 'en-US', timezoneId: 'Europe/Paris' });
      const page = await ctx.newPage();
      const errs = collectErrors(page);
      await page.goto(`/?test=1#${frag}`);
      await page.getByTestId('dial').waitFor();
      await expect(page.getByTestId('notice')).toContainText('could not be opened');
      expect(await page.evaluate(() => ({}) as Record<string, unknown>).then((o) => 'polluted' in o)).toBe(false);
      expect(errs).toEqual([]);
      await ctx.close();
    }
  });

  test('gallery lists every example in English and French and opens one', async ({ page }) => {
    await fresh(page);
    await openDocs(page);
    const items = page.getByTestId('gallery').getByRole('listitem');
    const n = await items.count();
    expect(n).toBeGreaterThanOrEqual(10);
    const enTitles = await items.locator('button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    await page.keyboard.press('Escape');
    await page.getByTestId('account-menu').click(); await page.getByTestId('locale-fr').click(); await page.keyboard.press('Escape');
    await openDocs(page);
    const frTitles = await page.getByTestId('gallery').getByRole('listitem').locator('button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    expect(frTitles).toHaveLength(n);
    expect(frTitles).not.toEqual(enTitles);
    expect(frTitles[0]).toMatch(/^Ouvrir l.exemple/);
    await page.getByTestId('gallery').getByRole('listitem').last().locator('button').click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.getByTestId('undo').click();
    await expect(page.getByTestId('redo')).toBeEnabled();
    await page.getByTestId('account-menu').click(); await page.getByTestId('locale-en').click(); await page.keyboard.press('Escape');
    await page.getByTestId('redo').click();
    await expect(page.getByTestId('dial').locator('polyline').first()).toBeVisible();
  });

  test('new dial from a preset starts from the default place and the previous dial returns with undo', async ({ page }) => {
    await fresh(page);
    await expert(page);
    await page.getByLabel('Latitude', { exact: true }).fill('-33.9');
    const before = await docOf(page);
    await page.getByTestId('document-menu').click();
    await page.getByTestId('menu-new').click();
    await page.getByTestId('new-type-polar').click();
    await page.getByTestId('new-start').click();
    await expect(page.getByRole('dialog')).toBeHidden();
    const d = await docOf(page);
    expect(d.place).not.toEqual(before.place);
    expect(d.plane).not.toEqual(before.plane);
    await page.getByTestId('undo').click();
    expect(await docOf(page)).toEqual(before);
  });
});
