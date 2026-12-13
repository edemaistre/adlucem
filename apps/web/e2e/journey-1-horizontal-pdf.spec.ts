import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { render } from '@adlucem/gnomonics';
import type { DialDocument } from '@adlucem/document';
import { scaleTruth, scaleViolations } from '../../../tools/validation/src/gate3-parsers.ts';
import { PAPER_SELECT, documentOfPage, download, endScreenshot, engineOf, irOfPage, saveArtifact, typePlace, watchConsole } from './journey-helpers.ts';
import { fresh } from './helpers.ts';
import { compareIr } from './ir-compare.ts';

/**
 * J1: a horizontal dial for a place to a tiled PDF, A4 and A3, downloaded in the browser. The files are kept under
 * docs/gates/gate3-artifacts/<engine>/ and measured by independent readers (see tools/validation/src/gate3-parsers.ts).
 */
test('J1 horizontal dial for Lyon to tiled PDFs on A4 and A3, true scale', async ({ page }, info) => {
  const engine = engineOf(info);
  const errs = watchConsole(page);
  await fresh(page);

  // place: typed coordinates
  await typePlace(page, '45.764 N', '4.8357 E');
  await page.getByLabel('Place name', { exact: true }).fill('Lyon');
  await page.getByTestId('step-next').click();
  await expect(page.getByTestId('step-title')).toContainText('What will the dial be fixed on?');
  await page.getByTestId('preset-horizontal').check();
  await page.getByTestId('step-next').click();
  await expect(page.getByTestId('step-title')).toContainText('What size and shape should the plate be?');
  // a dial larger than one sheet, so that tiling is exercised
  await page.locator('[data-path="outline.widthMm"]').fill('520');
  await page.locator('[data-path="outline.heightMm"]').fill('380');
  await page.getByTestId('step-export').click();
  await expect(page.getByTestId('step-title')).toContainText('Ready to print?');

  const doc = (await documentOfPage(page)) as DialDocument;
  expect(doc.plane.tiltDeg).toBe(0);
  expect(doc.place.latitudeDeg).toBe(45.764);
  const pageIr = await irOfPage(page);
  const nodeIr = render(doc);
  // The page and the kernel run in Node draw the same IR. Canonical bytes are compared first; if the engine's own libm (Chromium, Firefox,
  // WebKit) differs from Node's in the last digits, the structure, ids, provenance and strings must still be byte identical and every
  // number within 1e-9 mm (the kernel's own tolerance for this comparison, as in J3).
  const cmp = compareIr(pageIr, nodeIr);
  info.annotations.push({
    type: 'ir',
    description: `page IR against Node IR: ${cmp.identical ? 'identical canonical bytes' : `${cmp.numericDiffs} numbers differ, largest gap ${cmp.maxAbs.toExponential(2)} mm, at ${cmp.samples.slice(0, 3).join(', ')}; every other byte identical`}; ${pageIr.entities.length} entities`,
  });
  expect(cmp.structural).toEqual([]);
  expect(cmp.maxAbs).toBeLessThanOrEqual(1e-9);

  const pdfs: { name: string; path: string; bytes: Uint8Array }[] = [];
  const sheetsOf = async (): Promise<number> => Number(/needs (\d+) sheets/.exec((await page.getByTestId('scale-statement').textContent())!)?.[1] ?? '1');
  const counts: Record<string, number> = {};
  for (const paper of ['A4', 'A3', 'Letter'] as const) {
    await page.locator(PAPER_SELECT).selectOption(paper);
    counts[paper] = await sheetsOf();
    const f = await download(page, 'export-pdf');
    expect(f.name).toMatch(/\.pdf$/);
    expect(f.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const path = saveArtifact(engine, `j1-${paper}.pdf`, f.bytes);
    pdfs.push({ name: paper, path, bytes: new Uint8Array(f.bytes) });
    await expect(page.getByTestId('export-status')).toContainText(`Downloaded ${f.name}`);
  }
  expect(counts['A4']).toBeGreaterThan(1);
  expect(counts['A3']).toBeGreaterThanOrEqual(2);
  expect(counts['A3']).toBeLessThan(counts['A4']!);

  const svg = await download(page, 'export-svg');
  const dxf = await download(page, 'export-dxf');
  saveArtifact(engine, 'j1.svg', svg.bytes);
  saveArtifact(engine, 'j1.dxf', dxf.bytes);
  saveArtifact(engine, 'j1-document.json', JSON.stringify(doc, null, 2));
  saveArtifact(engine, 'j1-ir.json', JSON.stringify(pageIr));

  const report = await scaleTruth({ pdfs, svg: svg.bytes.toString('utf8'), dxf: dxf.bytes.toString('utf8'), ir: pageIr, overlapMm: 10 });
  saveArtifact(engine, 'j1-scale-truth.json', JSON.stringify(report, null, 2));
  for (const p of report.pdfs) {
    const base = p.rulers.map((r) => Math.abs(r.pdfjs.baselineMm - 100));
    const ras = p.rulers.map((r) => Math.abs(r.raster.outerTicksMm - 100));
    info.annotations.push({
      type: 'scale',
      description: `${p.name}: ${p.pages} sheets; ruler error pdfjs max ${Math.max(...base).toFixed(5)} mm, raster max ${Math.max(...ras).toFixed(4)} mm; PDF vs IR ${p.vsIr.maxErrMm.toExponential(2)} mm; reassembly ${p.vsIr.reassemblyMm.toExponential(2)} mm`,
    });
  }
  info.annotations.push({ type: 'scale', description: `SVG vs IR ${report.svg.maxErrMm.toExponential(2)} mm; DXF vs IR ${report.dxf.maxErrMm.toExponential(2)} mm` });
  expect(scaleViolations(report)).toEqual([]);
  // the files on disk are the ones measured
  expect(readFileSync(pdfs[0]!.path).length).toBe(pdfs[0]!.bytes.length);

  expect(errs()).toEqual([]);
  await endScreenshot(page, 1, engine);
});
