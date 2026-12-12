import { expect, test } from '@playwright/test';
import { render } from '@gnomon/gnomonics';
import type { DialDocument } from '@gnomon/document';
import { canonicalStringify, type DrawingIR } from '@gnomon/drawing';
import { compareDxfToIr, parseDxf } from '../../../tools/validation/src/gate3-parsers.ts';
import { documentOfPage, download, endScreenshot, engineOf, irOfPage, saveArtifact, typePlace, watchConsole } from './journey-helpers.ts';
import { fresh } from './helpers.ts';

/**
 * J2: a wall dial that declines 25 degrees west, with analemmas, civil time and daylight-saving numerals, exported to DXF.
 */
test('J2 declining wall dial with analemmas and daylight-saving numerals to DXF', async ({ page }, info) => {
  const engine = engineOf(info);
  const errs = watchConsole(page);
  await fresh(page);
  await typePlace(page, '48.8566 N', '2.3522 E');
  await page.getByLabel('Place name', { exact: true }).fill('Paris');
  await page.getByTestId('step-next').click();
  await page.getByTestId('preset-verticalDeclining').check();
  // the wall declination field of the orientation panel (from the south, west positive)
  await page.locator('input[id^="decl-"]').fill('25');
  await page.getByTestId('step-lines').click();
  await expect(page.getByTestId('step-title')).toContainText('Lines');
  await page.locator('[data-path="lines.analemmas.enabled"]').check();
  await page.locator('[data-path="time.basis"]').selectOption('civil');
  await page.locator('[data-path="time.daylightSaving"]').check();
  await page.locator('[data-path="layout.numerals.enabled"]').check();
  await page.getByTestId('step-export').click();

  const doc = (await documentOfPage(page)) as DialDocument;
  expect(doc.plane.tiltDeg).toBe(90);
  expect(doc.plane.normalAzimuthDeg).toBeCloseTo(205, 6);
  expect(doc.lines.analemmas.enabled).toBe(true);
  expect(doc.time.basis).toBe('civil');
  expect(doc.time.daylightSaving).toBe(true);
  expect(doc.layout.numerals.enabled).toBe(true);

  const ir = await irOfPage(page);
  const analemmas = ir.entities.filter((e) => e.layer === 'analemma');
  const hours = ir.entities.filter((e) => e.layer === 'hours');
  const numerals = ir.entities.filter((e) => e.type === 'text' && e.layer === 'text');
  expect(analemmas.length).toBeGreaterThan(0);
  expect(hours.length).toBeGreaterThan(5);
  expect(analemmas.every((e) => e.provenance.timeBasis === 'civil')).toBe(true);
  expect(numerals.length).toBeGreaterThan(5);

  // daylight saving changes the civil analemmas (a summer branch one hour later) and nothing else: the kernel numbers the
  // hour lines of apparent time with the same numerals either way. Both facts are asserted so that a change shows up.
  const without = render({ ...doc, time: { ...doc.time, daylightSaving: false } } as DialDocument);
  const textsOf = (d: DrawingIR): string[] => d.entities.flatMap((e) => (e.type === 'text' ? [`${e.text}@${e.position.map((v) => v.toFixed(3)).join(',')}`] : []));
  const analemmaOf = (d: DrawingIR): string => canonicalStringify(d.entities.filter((e) => e.layer === 'analemma'));
  expect(analemmaOf(ir)).not.toEqual(analemmaOf(without));
  expect(textsOf(ir)).toEqual(textsOf(without));
  info.annotations.push({ type: 'daylight-saving', description: `numerals ${textsOf(ir).slice(0, 4).join(' ')} unchanged by the option; analemma geometry changes with it` });

  const nodeIr = render(doc);
  const same = canonicalStringify(ir) === canonicalStringify(nodeIr);
  info.annotations.push({ type: 'ir', description: `page IR equals the Node IR byte for byte: ${same}; ${ir.entities.length} entities, ${analemmas.length} analemma entities` });

  const dxfFile = await download(page, 'export-dxf');
  expect(dxfFile.name).toMatch(/\.dxf$/);
  const text = dxfFile.bytes.toString('utf8');
  saveArtifact(engine, 'j2.dxf', dxfFile.bytes);
  saveArtifact(engine, 'j2-document.json', JSON.stringify(doc, null, 2));
  saveArtifact(engine, 'j2-ir.json', JSON.stringify(ir));
  const dxf = parseDxf(text);
  expect(dxf.version).toBe('AC1009');
  expect(dxf.insUnits).toBe(4);
  expect(dxf.endsWithEof).toBe(true);
  expect(dxf.layers).toEqual(expect.arrayContaining(['0', 'HOURS', 'ANALEMMA', 'TEXT']));
  const cmp = compareDxfToIr(ir, dxf);
  info.annotations.push({ type: 'dxf', description: `${dxf.entities.length} entities, layers ${dxf.layers.join(' ')}, worst coordinate error against the IR ${cmp.maxErrMm.toExponential(2)} mm` });
  expect(cmp.problems).toEqual([]);
  expect(cmp.maxErrMm).toBeLessThanOrEqual(1e-4);
  expect(dxf.entities.filter((e) => e.layer === 'ANALEMMA').length).toBe(analemmas.filter((e) => !(e.type === 'polyline' && e.points.length < 2)).length);
  const dxfTexts = dxf.entities.filter((e) => e.kind === 'TEXT').map((e) => e.text);
  expect(dxfTexts.length).toBe(numerals.length + ir.entities.filter((e) => e.type === 'text' && e.layer !== 'text').length);

  expect(errs()).toEqual([]);
  await endScreenshot(page, 2, engine);
});
