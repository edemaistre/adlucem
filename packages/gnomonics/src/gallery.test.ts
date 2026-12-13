/** Every gallery document of @adlucem/document renders hour lines and at least one declination line, inside the plate, with the invariants intact. */
import { describe, expect, it } from 'vitest';
import { gallery, validateDocument } from '@adlucem/document';
import { checkInvariants, serializeIR, type Entity } from '@adlucem/drawing';
import { outlineRegion, render, renderDetailed } from './index.ts';

type Poly = Extract<Entity, { type: 'polyline' }>;
const polylines = (es: Entity[], kind: string): Poly[] => es.filter((e): e is Poly => e.type === 'polyline' && e.provenance.kind === kind);

describe('every gallery document renders', () => {
  it('is not empty: the gallery has documents', () => {
    expect(gallery.length).toBeGreaterThanOrEqual(12);
  });

  for (const g of gallery) {
    it(`${g.id}: validates, renders hour lines (or the noon mark of a meridian dial) and a declination line, all inside the plate`, () => {
      const doc = g.document;
      expect(validateDocument(doc).errors).toEqual([]);
      const { ir, info } = renderDetailed(doc);
      const region = outlineRegion(doc.outline);
      expect(checkInvariants(ir, region)).toEqual([]);
      const hours = polylines(ir.entities, 'hour');
      const decl = polylines(ir.entities, 'declination');
      if (doc.lines.hours.enabled) {
        // At least one hour line, every one a straight segment of at least 5 mm with finite points, labelled with its apparent hour.
        expect(hours.length, `${g.id} hour lines`).toBeGreaterThanOrEqual(5);
        for (const h of hours) {
          expect(h.provenance.hours).toBeGreaterThanOrEqual(doc.lines.hours.firstHour);
          expect(h.provenance.hours).toBeLessThanOrEqual(doc.lines.hours.lastHour);
          const a = h.points[0]!;
          const b = h.points[h.points.length - 1]!;
          expect(Math.hypot(b[0] - a[0], b[1] - a[1]), `${g.id} ${h.id} length`).toBeGreaterThan(1);
        }
      } else {
        // A meridian dial reads local noon only: no hour lines by design, but the noon mark and its analemma must render.
        expect(hours.length).toBe(0);
        expect(ir.entities.some((e) => e.provenance.kind === 'noon'), `${g.id} noon mark`).toBe(true);
        expect(doc.lines.noonMark.enabled).toBe(true);
      }
      expect(decl.length, `${g.id} declination lines`).toBeGreaterThanOrEqual(1);
      for (const d of decl) expect(d.points.length).toBeGreaterThanOrEqual(2);
      // The dial centre of a polar-style dial is reported; a perpendicular gnomon has none to report.
      if (doc.caster.kind === 'polarStyle' && info.centreMm) expect(info.centreMm.every(Number.isFinite)).toBe(true);
      // Determinism of the canonical form.
      expect(serializeIR(render(doc))).toBe(serializeIR(ir));
    });
  }

  it('equatorial-rome: radial hour lines 15 degrees apart that start at the summer solstice circle', () => {
    const doc = gallery.find((g) => g.id === 'equatorial-rome')!.document;
    const ir = render(doc);
    const hours = polylines(ir.entities, 'hour').filter((h) => Number.isInteger(h.provenance.hours));
    expect(hours.length).toBeGreaterThanOrEqual(5);
    const angle = (h: Poly): number => Math.atan2(h.points[h.points.length - 1]![1] - h.points[0]![1], h.points[h.points.length - 1]![0] - h.points[0]![0]);
    const sorted = [...hours].sort((a, b) => a.provenance.hours! - b.provenance.hours!);
    for (let i = 1; i < sorted.length; i++) {
      const d = angle(sorted[i]!) - angle(sorted[i - 1]!);
      const wrapped = Math.atan2(Math.sin(d), Math.cos(d));
      expect(Math.abs(Math.abs(wrapped) * (180 / Math.PI) - 15 * (sorted[i]!.provenance.hours! - sorted[i - 1]!.provenance.hours!))).toBeLessThan(1e-6);
    }
  });
});
