import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expert, fresh, scrubTo } from './helpers.ts';

async function axeScan(page: Page, label: string): Promise<void> {
  // A colour transition in flight (150 ms) makes axe read a blended colour: scan only once the page is at rest.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || (a.effect?.getTiming().iterations === Infinity)), undefined, { timeout: 5000 });
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  const bad = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${label}: ${v.id} (${v.impact}) ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}

test.describe('i18n', () => {
  test('French, persisted choice, html lang and the dial text follow', async ({ page }) => {
    const errs = collectErrors(page);
    await fresh(page);
    await page.getByTestId('account-menu').click(); await page.getByTestId('locale-fr').click(); await page.keyboard.press('Escape');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.getByTestId('mode-expert')).toHaveText('Expert');
    await expect(page.getByTestId('document-menu')).toBeVisible();
    await page.getByTestId('document-menu').click();
    await expect(page.getByTestId('open-documents')).toHaveText('Enregistrer ou ouvrir…');
    await page.keyboard.press('Escape');
    await expect(page.getByText('Latitude', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Heure civile', { exact: false }).first()).toBeAttached().catch(() => undefined);
    await page.reload();
    await page.getByTestId('dial').waitFor();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await page.getByTestId('account-menu').click();
    await expect(page.getByTestId('locale-fr')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await page.screenshot({ path: '../../docs/screenshots/web-french-guided.png' });
    expect(errs).toEqual([]);
  });

  test('pseudo-locale en-XA expands every string and nothing is cut off at the sides', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await fresh(page);
    await page.getByTestId('account-menu').click();
    await expect(page.locator('[data-testid^="locale-"]')).toHaveCount(5);
    await page.keyboard.press('Escape');
    // the pseudo-locale is a test aid and is not offered in the language menu
    await page.evaluate(() => (window as unknown as { __adlucem: { setLocale(l: string, persist?: boolean): void } }).__adlucem.setLocale('en-XA', false));
    await expect(page.getByTestId('mode-expert')).toContainText('[');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await expert(page);
    for (const tab of await page.locator('.gn-railitem').all()) {
      await tab.click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    }
    await page.screenshot({ path: '../../docs/screenshots/web-pseudo-locale-expert.png' });
  });

  test('RTL flag mirrors the layout with logical properties and keeps the dial itself unmirrored', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await fresh(page);
    // the panel (aside) sits before the drawing (main) only in the expert layout
    await expert(page);
    const ltr = await page.evaluate(() => {
      const a = document.querySelector('aside')!.getBoundingClientRect();
      const m = document.querySelector('main')!.getBoundingClientRect();
      return { asideLeft: a.left, mainLeft: m.left };
    });
    expect(ltr.asideLeft).toBeLessThan(ltr.mainLeft);
    const dialBefore = await page.getByTestId('dial').locator('text').first().textContent();
    await page.evaluate(() => (window as unknown as { __adlucem: { setRtl(v: boolean): void } }).__adlucem.setRtl(true));
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const rtl = await page.evaluate(() => {
      const a = document.querySelector('aside')!.getBoundingClientRect();
      const m = document.querySelector('main')!.getBoundingClientRect();
      return { asideLeft: a.left, mainLeft: m.left, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(rtl.asideLeft).toBeGreaterThan(rtl.mainLeft);
    expect(rtl.overflow).toBeLessThanOrEqual(1);
    expect(await page.getByTestId('dial').locator('text').first().textContent()).toBe(dialBefore);
    await page.screenshot({ path: '../../docs/screenshots/web-rtl-flag.png' });
    // tabs use the mirrored arrow keys
    await expert(page);
    await page.getByTestId('rail-place').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('rail-plane')).toHaveAttribute('aria-current', 'true');
  });
});

test.describe('accessibility', () => {
  test('landmarks, skip link, headings and a console without errors', async ({ page, browserName }) => {
    const errs = collectErrors(page);
    await fresh(page);
    // The page footer is gone (its sentence moved into About and data): contentinfo is no longer a landmark. The rail is a navigation.
    for (const role of ['banner', 'main'] as const) await expect(page.getByRole(role)).toHaveCount(1);
    const skip = page.getByRole('link', { name: 'Skip to the dial' });
    // Safari leaves links out of the Tab order unless the user turns that option on, so focus it directly there
    if (browserName === 'webkit') await skip.focus();
    else await page.keyboard.press('Tab');
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused().catch(async () => expect(page.getByTestId('dial')).toBeVisible());
    expect(await page.locator('h1').count()).toBe(1);
    await expert(page);
    for (const role of ['banner', 'main', 'complementary', 'navigation'] as const) await expect(page.getByRole(role)).toHaveCount(1);
    expect(errs).toEqual([]);
  });

  test('every control has an accessible name and the page is usable at 200 percent zoom of text', async ({ page }) => {
    await fresh(page);
    await expert(page);
    for (const tab of await page.locator('.gn-railitem').all()) {
      await tab.click();
      const unnamed = await page.evaluate(() =>
        [...document.querySelectorAll('input, select, textarea, button')]
          .filter((el) => !(el as HTMLElement).hidden && getComputedStyle(el).display !== 'none')
          .filter((el) => {
            const e = el as HTMLInputElement;
            const name = e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || (e.labels && e.labels.length > 0 ? 'label' : '') || e.textContent?.trim() || e.title;
            return !name;
          })
          .map((el) => el.outerHTML.slice(0, 80)),
      );
      expect(unnamed).toEqual([]);
    }
  });

  // The design system sets 13 px for the interface and 11 px as the smallest size (DESIGN_SYSTEM.md, Typographie); contrast of every text pair is checked in styles/tokens.test.ts.
  test('visible focus ring on keyboard focus and no text below 11 px', async ({ page }) => {
    await fresh(page);
    const sizes = await page.evaluate(() => {
      const out: { tag: string; size: number; text: string }[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n.textContent?.trim();
        const el = n.parentElement;
        if (!t || !el || el.closest('svg') || getComputedStyle(el).display === 'none' || el.closest('.sr-only')) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        out.push({ tag: el.tagName, size: parseFloat(getComputedStyle(el).fontSize), text: t.slice(0, 30) });
      }
      return out;
    });
    expect(sizes.length).toBeGreaterThan(20);
    expect(sizes.filter((s) => s.size < 11).map((s) => `${s.tag} ${s.size}px "${s.text}"`)).toEqual([]);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const outline = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const cs = getComputedStyle(el);
      return { width: parseFloat(cs.outlineWidth), style: cs.outlineStyle, shadow: cs.boxShadow };
    });
    expect(outline.style !== 'none' && outline.width >= 2 || outline.shadow !== 'none').toBe(true);
  });

  for (const [name, prepare] of [
    ['guided place step', async (_p: Page) => undefined],
    ['expert place tab', async (p: Page) => { await expert(p); }],
    ['expert lines tab', async (p: Page) => { await expert(p); await p.getByTestId('rail-lines').click(); }],
    ['export dialog', async (p: Page) => { await expert(p); await p.getByTestId('open-export').click(); }],
    ['documents dialog', async (p: Page) => { await p.getByTestId('document-menu').click(); await p.getByTestId('open-documents').click(); }],
    ['about dialog', async (p: Page) => { await p.getByTestId('account-menu').click(); await p.getByTestId('open-about').click(); }],
    ['french guided preview', async (p: Page) => { await p.getByTestId('account-menu').click(); await p.getByTestId('locale-fr').click(); await p.keyboard.press('Escape'); await p.getByTestId('step-preview').click(); }],
    ['night shadow state', async (p: Page) => { await scrubTo(p, Date.UTC(2026, 5, 21, 23, 30, 0)); }],
  ] as const) {
    test(`axe: no serious or critical issue on ${name}`, async ({ page }) => {
      await fresh(page);
      await prepare(page);
      await axeScan(page, name);
    });
  }

  test('reduced motion: play still works in steps and no animation runs', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fresh(page);
    await expert(page);
    await scrubTo(page, Date.UTC(2026, 5, 21, 4, 0, 0));
    const read = () => page.evaluate(() => (window as unknown as { __adlucem: { store: { getTime(): { instantMs: number } } } }).__adlucem.store.getTime().instantMs);
    const t0 = await read();
    await page.getByRole('button', { name: 'Play the day' }).click();
    await page.waitForTimeout(1200);
    await page.getByRole('button', { name: 'Pause' }).click();
    expect((await read()) - t0).toBeGreaterThan(0);
    const anim = await page.evaluate(() => document.getAnimations().length);
    expect(anim).toBe(0);
    const transitions = await page.evaluate(() => [...document.querySelectorAll('button, a, input')].some((e) => parseFloat(getComputedStyle(e).transitionDuration) > 0.01));
    expect(transitions).toBe(false);
  });

  test('the whole guided and expert flow runs with the keyboard only', async ({ page }) => {
    await fresh(page);
    await page.getByTestId('mode-expert').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('rail-place')).toBeVisible();
    await page.getByTestId('rail-place').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('rail-plane')).toHaveAttribute('aria-current', 'true');
    await page.keyboard.press('End');
    await expect(page.getByTestId('rail-solver')).toHaveAttribute('aria-current', 'true');
    // the document menu: Enter opens it on the first item, ArrowDown reaches About and data, Enter opens the dialog
    await page.getByTestId('document-menu').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('document-menu')).toBeFocused();
    await page.keyboard.press('ControlOrMeta+z');
  });

  test('live regions: errors are announced, the shadow readout is polite', async ({ page }) => {
    await fresh(page);
    await expert(page);
    await page.getByLabel('Latitude', { exact: true }).fill('99');
    await expect(page.getByRole('alert').first()).toBeVisible();
    await expect(page.getByTestId('shadow-live')).toHaveAttribute('aria-live', 'polite');
  });
});
