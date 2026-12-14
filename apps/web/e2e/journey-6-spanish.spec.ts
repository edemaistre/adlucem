import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { GL_DRIVER_NOTE, PAPER_SELECT, T, download, endScreenshot, englishLeaks, engineOf, saveArtifact, typePlace, visibleUiStrings, watchConsole } from './journey-helpers.ts';
import { fresh } from './helpers.ts';

/**
 * J6: the whole flow in Spanish, from the start screen to a PDF. A Spanish browser (es-ES) opens the application; at every step
 * the Spanish strings of that step must be on screen and no visible text may be an English catalogue string whose Spanish
 * counterpart is different. The PDF is read with pdftotext: its labels are Spanish too.
 */
test.use({ locale: 'es-ES' });

const STEPS = ['place', 'wall', 'size', 'lines', 'gnomon', 'preview', 'export'] as const;

async function spanishOnly(page: Page, where: string, looseLeaks: string[]): Promise<number> {
  const strings = await visibleUiStrings(page);
  const leaks = englishLeaks(strings, 'es');
  looseLeaks.push(...leaks.map((l) => `${where}: ${l}`));
  return strings.length;
}

test('J6 the whole flow in Spanish, start screen to PDF', async ({ page }, info) => {
  const engine = engineOf(info);
  const errs = watchConsole(page, [GL_DRIVER_NOTE]);
  const leaks: string[] = [];
  // canary: the detector flags English catalogue text and lets Spanish text through
  expect(englishLeaks([T('en', 'export.pdf'), T('en', 'guided.step.wall'), T('en', 'export.sheets.other', { count: 4 })], 'es').length).toBe(3);
  expect(englishLeaks([T('es', 'export.pdf'), T('es', 'guided.step.wall')], 'es')).toEqual([]);
  await fresh(page);

  // start screen
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await page.getByTestId('account-menu').click();
  await expect(page.getByTestId('locale-es')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(T('es', 'app.title'));
  await expect(page.getByTestId('mode-guided')).toHaveText(T('es', 'mode.guided'));
  await expect(page.getByTestId('mode-expert')).toHaveText(T('es', 'mode.expert'));
  let counted = await spanishOnly(page, 'start screen', leaks);

  await typePlace(page, '45.764 N', '4.8357 E', T('es', 'f.place.latitudeDeg'), T('es', 'f.place.longitudeDeg'));
  await page.getByLabel(T('es', 'f.place.name'), { exact: true }).fill('Lyon');

  for (let i = 0; i < STEPS.length; i++) {
    const id = STEPS[i]!;
    if (i > 0) await page.getByTestId(`step-${id}`).click();
    await expect(page.getByTestId('step-title')).toHaveText(`${T('es', 'guided.stepOf', { n: i + 1, total: STEPS.length })}. ${T('es', `guided.q.${id}`)}`);
    await expect(page.getByText(T('es', `guided.intro.${id}`), { exact: true })).toBeVisible();
    if (i < STEPS.length - 1) await expect(page.getByTestId('step-next')).toHaveText(T('es', 'guided.next', { name: T('es', `guided.step.${STEPS[i + 1]!}`) }));
    await expect(page.getByTestId('step-back')).toHaveText(T('es', 'guided.back'));
    if (id === 'wall') await page.getByTestId('preset-horizontal').check();
    if (id === 'size') {
      await page.locator('[data-path="outline.widthMm"]').fill('420');
      await page.locator('[data-path="outline.heightMm"]').fill('300');
    }
    if (id === 'lines') {
      await page.locator('[data-path="lines.analemmas.enabled"]').check();
      await page.locator('[data-path="layout.numerals.style"]').selectOption('roman');
    }
    counted += await spanishOnly(page, `step ${i + 1} ${id}`, leaks);
  }

  // export step: Spanish paper and export labels, then the PDF
  await expect(page.getByTestId('export-pdf')).toHaveText(T('es', 'export.pdf'));
  await expect(page.getByTestId('export-svg')).toHaveText(T('es', 'export.svg'));
  await expect(page.getByTestId('scale-statement')).toContainText(T('es', 'export.scaleStatement'));
  await page.locator(PAPER_SELECT).selectOption('A4');
  const pdf = await download(page, 'export-pdf');
  const path = saveArtifact(engine, 'j6-es.pdf', pdf.bytes);
  expect(pdf.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  await expect(page.getByTestId('export-status')).toContainText(T('es', 'export.done', { name: pdf.name, size: '' }).split(' (')[0]!);
  counted += await spanishOnly(page, 'after export', leaks);
  await endScreenshot(page, 6, engine);

  // views and dialogs reached from the same screens
  for (const tab of ['3d', 'watch', '2d'] as const) {
    await page.getByTestId(`view-${tab}`).click();
    if (tab === '3d') await page.locator('canvas').or(page.getByText(T('es', 'view.3dNoWebgl'))).first().waitFor({ timeout: 15_000 });
    counted += await spanishOnly(page, `view ${tab}`, leaks);
  }
  // the provenance card of a line (kernel labels are English; the application words them again in Spanish)
  for (let k = 0; k < 4; k++) await page.getByRole('button', { name: T('es', 'view.nextLine'), exact: true }).click();
  counted += await spanishOnly(page, 'provenance card', leaks);
  await page.getByTestId('document-menu').click();
  await page.getByTestId('open-documents').click();
  counted += await spanishOnly(page, 'documents dialog', leaks);
  await page.keyboard.press('Escape');
  await page.getByTestId('account-menu').click();
  await page.getByTestId('open-about').click();
  counted += await spanishOnly(page, 'about dialog', leaks);
  await page.keyboard.press('Escape');
  await page.getByTestId('mode-expert').click();
  for (const tab of await page.locator('.gn-railitem').all()) {
    await tab.click();
    counted += await spanishOnly(page, `expert tab ${(await tab.textContent()) ?? ''}`, leaks);
  }
  info.annotations.push({ type: 'spanish', description: `${counted} visible strings checked against the English catalogue; English leaks: ${leaks.length}` });
  expect(leaks).toEqual([]);

  // the PDF printed Spanish labels
  const text = execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
  const esRuler = T('es', 'pdf.ruler').replace(/\s+/g, ' ');
  expect(text).toContain(esRuler);
  expect(text).toContain(T('es', 'pdf.scale'));
  expect(text).toMatch(/Hoja 1 de \d+ \(columna 1, fila 1\)/);
  expect(text).not.toContain(T('en', 'pdf.ruler').slice(0, 20));
  expect(text).not.toMatch(/\bSheet \d+ of\b/);

  if (errs.warnings.length > 0) info.annotations.push({ type: 'console-warnings', description: [...new Set(errs.warnings)].join(' | ').slice(0, 400) });
  expect(errs()).toEqual([]);
});
