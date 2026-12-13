/**
 * FIX-NUM: numeral placement uses the estimated text width (0.6 x height per character, Helvetica average advance), keeps every numeral
 * inside the outline, avoids overlap between numerals, and the 12 hour style (fold12) labels 13 to 24 as 1 to 12.
 * The box rule and the roman table are written here again, independently of render.ts.
 */
import { describe, expect, it } from 'vitest';
import { createDocument, gallery, validateDocument, type DialDocument, type PresetId, PRESET_IDS } from '@adlucem/document';
import { pointInRegion, type Entity } from '@adlucem/drawing';
import { outlineRegion, renderDetailed } from './index.ts';

type Text = Extract<Entity, { type: 'text' }>;
const numeralsOf = (es: Entity[]): Text[] => es.filter((e): e is Text => e.type === 'text' && e.provenance.kind === 'numeral');
const ROMAN12 = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const ROMAN_TO_19 = [...ROMAN12, 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX'];
const doc = (preset: PresetId, lat: number, sizeMm = 300): DialDocument =>
  createDocument({ preset, place: { latitudeDeg: lat, longitudeDeg: 4.84, timeZone: 'Europe/Paris' }, epochYear: 2026, sizeMm });

/** The independent rule: box centred on x, 0.2 h below to h above the position, width 0.6 h per character. */
function box(t: Text): [number, number, number, number] {
  const w = 0.6 * t.heightMm * t.text.length;
  return [t.position[0] - w / 2, t.position[1] - 0.2 * t.heightMm, t.position[0] + w / 2, t.position[1] + t.heightMm];
}
const overlap = (a: number[], b: number[]): boolean => a[0]! < b[2]! && b[0]! < a[2]! && a[1]! < b[3]! && b[1]! < a[3]!;

function checkNumerals(d: DialDocument, label: string): { count: number; warnings: string[] } {
  const { ir, info } = renderDetailed(d);
  const region = outlineRegion(d.outline);
  const ns = numeralsOf(ir.entities);
  const boxes = ns.map(box);
  boxes.forEach((b, i) => {
    const corners: [number, number][] = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
    for (const c of corners) expect(pointInRegion(c, region, 1e-9), `${label}: numeral ${ns[i]!.text} corner ${c} inside the outline`).toBe(true);
    expect(ns[i]!.heightMm, `${label}: height not above the request`).toBeLessThanOrEqual(d.layout.numerals.heightMm + 1e-9);
    expect(ns[i]!.heightMm, `${label}: height not below 60 percent`).toBeGreaterThanOrEqual(0.6 * d.layout.numerals.heightMm - 1e-9);
  });
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i]!, boxes[j]!), `${label}: numerals ${ns[i]!.text} and ${ns[j]!.text} overlap`).toBe(false);
  // Every whole hour line has a numeral or a warning.
  const wholeLines = new Set(ir.entities.filter((e) => e.type === 'polyline' && e.provenance.kind === 'hour' && !e.id.endsWith('-b') && Number.isInteger(e.provenance.hours)).map((e) => e.provenance.hours));
  if (d.layout.numerals.enabled) expect(ns.length + info.warnings.length, `${label}: numerals plus warnings`).toBe(wholeLines.size);
  return { count: ns.length, warnings: info.warnings };
}

describe('numerals stay inside the outline and do not overlap', () => {
  it('on every gallery document', () => {
    for (const g of gallery) checkNumerals(g.document, g.id);
  });

  for (const preset of PRESET_IDS) {
    it(`${preset}: latitude matrix, default and large numerals, small and large plates`, () => {
      for (const lat of [-66, -60, -33.9, 0, 10, 30, 45.76, 60, 66]) {
        for (const sizeMm of [120, 300]) {
          const d = doc(preset, lat, sizeMm);
          checkNumerals(d, `${preset} ${lat} ${sizeMm}`);
          const big = doc(preset, lat, sizeMm);
          big.layout.numerals.heightMm = 0.08 * sizeMm;
          checkNumerals(big, `${preset} ${lat} ${sizeMm} big`);
        }
      }
    });
  }

  it('wide numerals (XVI, XVIII) that used to cross the border near latitude 0 and in the polar preset now fit with all numerals kept', () => {
    for (const [preset, lat] of [['horizontal', 0], ['horizontal', 10], ['polar', 45.76], ['polar', 0]] as [PresetId, number][]) {
      const d = doc(preset, lat);
      const r = checkNumerals(d, `${preset} ${lat}`);
      expect(r.warnings, `${preset} ${lat}`).toEqual([]);
      expect(r.count).toBeGreaterThanOrEqual(9);
    }
    const polar = renderDetailed(doc('polar', 45.76)).ir;
    const texts = numeralsOf(polar.entities).map((t) => t.text);
    expect(texts).toContain('XVI');
  });

  it('a plate too small for the numerals drops them with a warning instead of drawing them across the border', () => {
    const d = doc('horizontal', 45.76, 60);
    d.layout.numerals.heightMm = 30;
    const r = checkNumerals(d, 'tiny plate');
    expect(r.warnings.length).toBeGreaterThan(0);
    expect(r.warnings[0]).toMatch(/dropped/);
    // Anchors in RenderInfo are the numerals that were drawn, with the estimated width.
    const { info, ir } = renderDetailed(d);
    expect(info.anchors.length).toBe(numeralsOf(ir.entities).length);
    for (const a of info.anchors) expect(a.widthMm).toBeCloseTo(0.6 * a.heightMm * a.text.length, 9);
  });

  it('a numeral shrinks (never below 60 percent) before it is dropped, all by the same factor', () => {
    const d = doc('polar', 45.76);
    d.layout.numerals.heightMm = 20;
    const hs = new Set(numeralsOf(renderDetailed(d).ir.entities).map((t) => t.heightMm));
    expect(hs.size).toBe(1);
    const h = [...hs][0]!;
    expect(h).toBeLessThan(20);
    expect(h).toBeGreaterThanOrEqual(12 - 1e-9);
  });

  it('arabic numerals are also kept inside', () => {
    const d = doc('horizontal', 10);
    d.layout.numerals.style = 'arabic';
    checkNumerals(d, 'arabic');
  });
});

describe('12 hour numerals (fold12)', () => {
  it('is off by default: hours 13 to 19 are XIII to XIX', () => {
    const d = doc('horizontal', 45.76);
    expect(d.layout.numerals.fold12).toBeUndefined();
    const byHour = new Map(numeralsOf(renderDetailed(d).ir.entities).map((t) => [t.provenance.hours!, t.text]));
    for (let h = 5; h <= 19; h++) expect(byHour.get(h), `hour ${h}`).toBe(ROMAN_TO_19[h - 1]);
  });

  it('fold12 labels 13 to 19 as I to VII and leaves 5 to 12 alone, on every latitude of the matrix', () => {
    for (const lat of [-60, 0, 45.76, 60]) {
      const d = doc('horizontal', lat);
      d.layout.numerals.fold12 = true;
      expect(validateDocument(d).errors).toEqual([]);
      const r = checkNumerals(d, `fold12 ${lat}`);
      expect(r.warnings).toEqual([]);
      const byHour = new Map(numeralsOf(renderDetailed(d).ir.entities).map((t) => [t.provenance.hours!, t.text]));
      for (const [h, text] of byHour) expect(text, `lat ${lat} hour ${h}`).toBe(ROMAN12[((h - 1) % 12 + 12) % 12]);
      expect(byHour.get(13)).toBe('I');
      expect(byHour.get(12)).toBe('XII');
    }
  });

  it('fold12 with arabic numerals writes 1 to 12', () => {
    const d = doc('horizontal', 45.76);
    d.layout.numerals.style = 'arabic';
    d.layout.numerals.fold12 = true;
    const byHour = new Map(numeralsOf(renderDetailed(d).ir.entities).map((t) => [t.provenance.hours!, t.text]));
    expect(byHour.get(15)).toBe('3');
    expect(byHour.get(19)).toBe('7');
    expect(byHour.get(7)).toBe('7');
  });

  it('the document validator accepts a boolean and rejects anything else', () => {
    const d = doc('horizontal', 45.76);
    d.layout.numerals.fold12 = false;
    expect(validateDocument(d).errors).toEqual([]);
    (d.layout.numerals as { fold12?: unknown }).fold12 = 'yes';
    expect(validateDocument(d).errors.length).toBeGreaterThan(0);
  });
});
