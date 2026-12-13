import { expect, test } from '@playwright/test';
import { render } from '@adlucem/gnomonics';
import type { DialDocument } from '@adlucem/document';
import { canonicalStringify, type DrawingIR } from '@adlucem/drawing';
import { compareDxfToIr, parseDxf } from '../../../tools/validation/src/gate3-parsers.ts';
import { documentOfPage, download, endScreenshot, engineOf, irOfPage, saveArtifact, typePlace, watchConsole } from './journey-helpers.ts';
import { fresh } from './helpers.ts';

/**
 * J2: a wall dial that declines 25 degrees west, with analemmas, civil time and daylight-saving numerals, exported to DXF.
 * With civil time and daylight saving on in a zone with summer time, the numerals carry the civil clock hour (conventions.md section 7),
 * checked against an expectation computed in the test from Intl; the civil analemmas also change with the option.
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
  await page.getByTestId('orient-method-declination').click();
  await page.locator('input[id^="decl-"]').fill('25');
  await page.getByTestId('step-lines').click();
  await expect(page.getByTestId('step-title')).toContainText('Which lines should the dial carry?');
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

  // Rule (docs/conventions.md section 7, "Civil clock labels"): with civil time and daylight saving on, in a zone with a summer shift d > 0,
  // the numeral of the hour line at apparent hour t is the watch hour c(t) = t - (lon - zm) / 15 + d (t + d when longitude corrected),
  // rounded to the nearest whole hour (half rounds up). The expectation below is computed here from Intl alone: the zone offsets of
  // the epoch year give the standard meridian zm and the summer shift d. Nothing of the renderer is reused.
  const zone = doc.place.timeZone;
  const offsetHours = (month: number): number => {
    const when = new Date(Date.UTC(doc.time.epochYear, month, 15, 12));
    const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(when).find((p) => p.type === 'timeZoneName')!.value;
    const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) + Number(m[3]) / 60) : 0;
  };
  const offsets = Array.from({ length: 12 }, (_, m) => offsetHours(m));
  const standard = Math.min(...offsets);
  const summerShift = Math.max(...offsets) - standard;
  expect(summerShift).toBe(1); // Paris has summer time: the rule applies
  const zoneMeridianDeg = standard * 15;
  const lonShiftHours = doc.lines.hours.longitudeCorrected ? 0 : (doc.place.longitudeDeg - zoneMeridianDeg) / 15;
  const roman = (n: number): string => {
    const table: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    let rest = n;
    let out = '';
    for (const [v, r] of table) while (rest >= v) { out += r; rest -= v; }
    return out;
  };
  const expectedCivilNumeral = (t: number): string => roman(Math.floor(t - lonShiftHours + summerShift + 0.5));
  const apparentNumeral = (t: number): string => roman(Math.round(t));
  const numeralEntities = (d: DrawingIR): { t: number; text: string }[] =>
    d.entities.flatMap((e) => (e.type === 'text' && e.provenance.kind === 'numeral' ? [{ t: e.provenance.hours as number, text: e.text }] : []));
  const shown = numeralEntities(ir);
  expect(shown.length).toBeGreaterThan(5);
  expect(shown.map((n) => n.text)).toEqual(shown.map((n) => expectedCivilNumeral(n.t)));
  // the same dial with the option off keeps the apparent hour, so the option is what changes the numerals, and the analemmas
  const without = render({ ...doc, time: { ...doc.time, daylightSaving: false } } as DialDocument);
  const shownWithout = numeralEntities(without);
  expect(shownWithout.map((n) => n.text)).toEqual(shownWithout.map((n) => apparentNumeral(n.t)));
  expect(shown.map((n) => n.text)).not.toEqual(shownWithout.map((n) => n.text));
  const analemmaOf = (d: DrawingIR): string => canonicalStringify(d.entities.filter((e) => e.layer === 'analemma'));
  expect(analemmaOf(ir)).not.toEqual(analemmaOf(without));
  info.annotations.push({ type: 'daylight-saving', description: `civil numerals ${shown.slice(0, 4).map((n) => n.text).join(' ')} (apparent ${shownWithout.slice(0, 4).map((n) => n.text).join(' ')} without the option), zone shift ${summerShift} h, zone meridian ${zoneMeridianDeg} deg; analemma geometry also changes` });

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
