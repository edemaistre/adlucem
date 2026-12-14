import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { GL_DRIVER_NOTE, PAPER_SELECT, T, download, endScreenshot, englishLeaks, engineOf, saveArtifact, typePlace, visibleUiStrings, watchConsole } from './journey-helpers.ts';
import { fresh } from './helpers.ts';

/**
 * J7: the whole flow in German, from the start screen to a PDF. A German browser (de-DE) opens the application; at every step
 * the German strings of that step must be on screen and no visible text may be an English catalogue string whose German
 * counterpart is different. The PDF is read with pdftotext: its labels are German too.
 */
test.use({ locale: 'de-DE' });

const STEPS = ['place', 'wall', 'size', 'lines', 'gnomon', 'preview', 'export'] as const;

async function germanOnly(page: Page, where: string, looseLeaks: string[]): Promise<number> {
  const strings = await visibleUiStrings(page);
  const leaks = englishLeaks(strings, 'de');
  looseLeaks.push(...leaks.map((l) => `${where}: ${l}`));
  return strings.length;
}

test('J7 the whole flow in German, start screen to PDF', async ({ page }, info) => {
  const engine = engineOf(info);
  const errs = watchConsole(page, [GL_DRIVER_NOTE]);
  const leaks: string[] = [];
  // canary: the detector flags English catalogue text and lets German text through
  expect(englishLeaks([T('en', 'export.pdf'), T('en', 'guided.step.wall'), T('en', 'export.sheets.other', { count: 4 })], 'de').length).toBe(3);
  expect(englishLeaks([T('de', 'export.pdf'), T('de', 'guided.step.wall')], 'de')).toEqual([]);
  await fresh(page);

  // start screen
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await page.getByTestId('account-menu').click();
  await expect(page.getByTestId('locale-de')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(T('de', 'app.title'));
  await expect(page.getByTestId('mode-guided')).toHaveText(T('de', 'mode.guided'));
  await expect(page.getByTestId('mode-expert')).toHaveText(T('de', 'mode.expert'));
  let counted = await germanOnly(page, 'start screen', leaks);

  await typePlace(page, '45.764 N', '4.8357 E', T('de', 'f.place.latitudeDeg'), T('de', 'f.place.longitudeDeg'));
  await page.getByLabel(T('de', 'f.place.name'), { exact: true }).fill('Lyon');

  for (let i = 0; i < STEPS.length; i++) {
    const id = STEPS[i]!;
    if (i > 0) await page.getByTestId(`step-${id}`).click();
    await expect(page.getByTestId('step-title')).toHaveText(`${T('de', 'guided.stepOf', { n: i + 1, total: STEPS.length })}. ${T('de', `guided.q.${id}`)}`);
    await expect(page.getByText(T('de', `guided.intro.${id}`), { exact: true })).toBeVisible();
    if (i < STEPS.length - 1) await expect(page.getByTestId('step-next')).toHaveText(T('de', 'guided.next', { name: T('de', `guided.step.${STEPS[i + 1]!}`) }));
    await expect(page.getByTestId('step-back')).toHaveText(T('de', 'guided.back'));
    if (id === 'wall') await page.getByTestId('preset-horizontal').check();
    if (id === 'size') {
      await page.locator('[data-path="outline.widthMm"]').fill('420');
      await page.locator('[data-path="outline.heightMm"]').fill('300');
    }
    if (id === 'lines') {
      await page.locator('[data-path="lines.analemmas.enabled"]').check();
      await page.locator('[data-path="layout.numerals.style"]').selectOption('roman');
    }
    counted += await germanOnly(page, `step ${i + 1} ${id}`, leaks);
  }

  // export step: German paper and export labels, then the PDF
  await expect(page.getByTestId('export-pdf')).toHaveText(T('de', 'export.pdf'));
  await expect(page.getByTestId('export-svg')).toHaveText(T('de', 'export.svg'));
  await expect(page.getByTestId('scale-statement')).toContainText(T('de', 'export.scaleStatement'));
  await page.locator(PAPER_SELECT).selectOption('A4');
  const pdf = await download(page, 'export-pdf');
  const path = saveArtifact(engine, 'j7-de.pdf', pdf.bytes);
  expect(pdf.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  await expect(page.getByTestId('export-status')).toContainText(T('de', 'export.done', { name: pdf.name, size: '' }).split(' (')[0]!);
  counted += await germanOnly(page, 'after export', leaks);
  await endScreenshot(page, 7, engine);

  // views and dialogs reached from the same screens
  for (const tab of ['3d', 'watch', '2d'] as const) {
    await page.getByTestId(`view-${tab}`).click();
    if (tab === '3d') await page.locator('canvas').or(page.getByText(T('de', 'view.3dNoWebgl'))).first().waitFor({ timeout: 15_000 });
    counted += await germanOnly(page, `view ${tab}`, leaks);
  }
  // the provenance card of a line (kernel labels are English; the application words them again in German)
  for (let k = 0; k < 4; k++) await page.getByRole('button', { name: T('de', 'view.nextLine'), exact: true }).click();
  counted += await germanOnly(page, 'provenance card', leaks);
  await page.getByTestId('document-menu').click();
  await page.getByTestId('open-documents').click();
  counted += await germanOnly(page, 'documents dialog', leaks);
  await page.keyboard.press('Escape');
  await page.getByTestId('account-menu').click();
  await page.getByTestId('open-about').click();
  counted += await germanOnly(page, 'about dialog', leaks);
  await page.keyboard.press('Escape');
  await page.getByTestId('mode-expert').click();
  for (const tab of await page.locator('.gn-railitem').all()) {
    await tab.click();
    counted += await germanOnly(page, `expert tab ${(await tab.textContent()) ?? ''}`, leaks);
  }
  info.annotations.push({ type: 'german', description: `${counted} visible strings checked against the English catalogue; English leaks: ${leaks.length}` });
  expect(leaks).toEqual([]);

  // the PDF printed German labels
  const text = execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
  const deRuler = T('de', 'pdf.ruler').replace(/\s+/g, ' ');
  expect(text).toContain(deRuler);
  expect(text).toContain(T('de', 'pdf.scale'));
  const tileText = T('de', 'pdf.tile', { index: 1, count: '@@', column: 1, row: 1 }).replace(/\s+/g, ' ');
  expect(text).toMatch(new RegExp(tileText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('@@', '\\d+')));
  expect(text).not.toContain(T('en', 'pdf.ruler').slice(0, 20));
  expect(text).not.toMatch(/\bSheet \d+ of\b/);

  if (errs.warnings.length > 0) info.annotations.push({ type: 'console-warnings', description: [...new Set(errs.warnings)].join(' | ').slice(0, 400) });
  expect(errs()).toEqual([]);
});
