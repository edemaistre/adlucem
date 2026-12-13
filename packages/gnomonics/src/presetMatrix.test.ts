/**
 * FIX-EQ: every preset gives lines on the plate at every latitude, and the equatorial preset reads exactly like an equatorial dial.
 * Oracles: a physical ray cast written here (Sun vector from conventions.md section 4, plane axes from section 5, nodus at the end
 * of a style along the plane normal), and the analytic identities of the equatorial dial (radial hour lines 15 degrees apart,
 * declination circles of radius z cot(delta)). Nothing here calls the kernel's own shadow or frame functions.
 */
import { describe, expect, it } from 'vitest';
import { createDocument, PRESET_IDS, type DialDocument, type PresetId } from '@adlucem/document';
import { checkInvariants, type Entity } from '@adlucem/drawing';
import { outlineRegion, renderDetailed } from './index.ts';

type Poly = Extract<Entity, { type: 'polyline' }>;
const polys = (es: Entity[], kind: string): Poly[] => es.filter((e): e is Poly => e.type === 'polyline' && e.provenance.kind === kind);
const LATS = [-60, -33.9, 0, 10, 30, 45.76, 60];
const RAD = Math.PI / 180;
const doc = (preset: PresetId, lat: number, sizeMm = 300): DialDocument =>
  createDocument({ preset, place: { latitudeDeg: lat, longitudeDeg: 4.84, timeZone: 'Europe/Paris' }, epochYear: 2026, sizeMm });

describe('every preset renders lines on the plate at every latitude', () => {
  for (const preset of PRESET_IDS) {
    for (const lat of [-66, ...LATS, 66]) {
      it(`${preset} at latitude ${lat}`, () => {
        const d = doc(preset, lat);
        const { ir, info } = renderDetailed(d);
        expect(checkInvariants(ir, outlineRegion(d.outline))).toEqual([]);
        const hours = polys(ir.entities, 'hour');
        const decl = polys(ir.entities, 'declination');
        if (d.lines.hours.enabled) {
          expect(hours.length, 'hour lines').toBeGreaterThanOrEqual(5);
          expect(ir.entities.filter((e) => e.type === 'text' && e.provenance.kind === 'numeral').length, 'numerals').toBeGreaterThanOrEqual(1);
        } else {
          // The meridian preset reads local noon only: no hour lines by design, the noon mark and its analemma instead.
          expect(hours.length).toBe(0);
          expect(ir.entities.some((e) => e.provenance.kind === 'noon')).toBe(true);
          expect(ir.entities.some((e) => e.provenance.kind === 'analemma')).toBe(true);
        }
        expect(decl.length, 'declination lines').toBeGreaterThanOrEqual(1);
        expect(info.warnings).toEqual([]);
      });
    }
  }
});

describe('equatorial preset: the hour lines are radial and 15 degrees apart (independent identities)', () => {
  const lenOf = (p: Poly): number => Math.hypot(p.points[p.points.length - 1]![0] - p.points[0]![0], p.points[p.points.length - 1]![1] - p.points[0]![1]);

  for (const lat of [-66, ...LATS, 66]) {
    it(`latitude ${lat}: lines through the foot, 15 degrees per hour, physical shadow on the line`, () => {
      const d = doc('equatorial', lat);
      const { ir } = renderDetailed(d);
      const hours = polys(ir.entities, 'hour').filter((h) => !h.id.endsWith('-b'));
      expect(hours.length).toBeGreaterThanOrEqual(5);
      const dirOf = (p: Poly): [number, number] => {
        const a = p.points[0]!;
        const b = p.points[p.points.length - 1]!;
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      };
      for (const h of hours) {
        // Every hour line is a ray that starts at the foot of the style (the dial centre, (0, 0)).
        expect(Math.hypot(h.points[0]![0], h.points[0]![1]), `${h.id} starts at the centre`).toBeLessThan(1e-6);
        expect(lenOf(h)).toBeGreaterThan(20);
      }
      // 15 degrees per hour: the signed angle between two lines is 15 x (difference of the hours), whatever the hours are.
      const sorted = [...hours].sort((a, b) => a.provenance.hours! - b.provenance.hours!);
      const ang = (p: Poly): number => Math.atan2(dirOf(p)[1], dirOf(p)[0]);
      const s0 = sorted[0]!;
      const sign = Math.sign(Math.sin(ang(sorted[1]!) - ang(s0)) * (sorted[1]!.provenance.hours! - s0.provenance.hours!));
      for (const h of sorted) {
        const expected = sign * 15 * (h.provenance.hours! - s0.provenance.hours!) * RAD;
        const got = ang(h) - ang(s0);
        expect(Math.abs(Math.atan2(Math.sin(got - expected), Math.cos(got - expected))) / RAD, `${h.id} against ${s0.id}`).toBeLessThan(1e-6);
      }

      // Physical ray cast. Plane axes from conventions.md section 5, rotation 0. The style is along the plane normal, height z.
      const A = d.plane.normalAzimuthDeg * RAD;
      const t = d.plane.tiltDeg * RAD;
      const n = [Math.sin(t) * Math.sin(A), Math.sin(t) * Math.cos(A), Math.cos(t)];
      const v = [-Math.cos(t) * Math.sin(A), -Math.cos(t) * Math.cos(A), Math.sin(t)];
      const u = [v[1]! * n[2]! - v[2]! * n[1]!, v[2]! * n[0]! - v[0]! * n[2]!, v[0]! * n[1]! - v[1]! * n[0]!];
      const dot = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
      const phi = lat * RAD;
      const z = d.caster.kind === 'polarStyle' ? d.caster.nodusAlongStyleMm : NaN;
      const delta = (lat >= 0 ? 1 : -1) * 20 * RAD; // the declination of the half year in which this face is lit
      const sun = (H: number): number[] => [-Math.cos(delta) * Math.sin(H), Math.sin(delta) * Math.cos(phi) - Math.cos(delta) * Math.sin(phi) * Math.cos(H), Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(H)];
      let checked = 0;
      for (const h of hours) {
        const H = (h.provenance.hours! - 12) * 15 * RAD;
        const s = sun(H);
        if (!(s[2]! > 0.02) || !(dot(s, n) > 0.02)) continue; // below the horizon or the face is not lit: no shadow
        // Nodus at z along the normal; shadow = nodus - s z / (s . n); in-plane coordinates by the plane axes.
        const k = z / dot(s, n);
        const p = [z * n[0]! - k * s[0]!, z * n[1]! - k * s[1]!, z * n[2]! - k * s[2]!];
        const px = dot(p, u);
        const py = dot(p, v);
        const dd = dirOf(h);
        expect(Math.abs(px * dd[1] - py * dd[0]), `${h.id}: physical shadow distance from the line (mm)`).toBeLessThan(1e-6);
        expect(px * dd[0] + py * dd[1], `${h.id}: shadow on the ray side`).toBeGreaterThan(0);
        checked++;
      }
      expect(checked, 'lit hours checked').toBeGreaterThanOrEqual(4);
    });

    it(`latitude ${lat}: the declination line is a circle of radius z cot(delta) about the foot`, () => {
      const d = doc('equatorial', lat);
      const { ir } = renderDetailed(d);
      const decl = polys(ir.entities, 'declination');
      expect(decl.length).toBeGreaterThanOrEqual(1);
      const z = d.caster.kind === 'polarStyle' ? d.caster.nodusAlongStyleMm : NaN;
      for (const c of decl) {
        const r = z / Math.tan(Math.abs(c.provenance.declinationDeg!) * RAD);
        for (const p of c.points) expect(Math.abs(Math.hypot(p[0], p[1]) - r), `${c.id} radius`).toBeLessThan(0.05);
        expect(r).toBeLessThan(150);
      }
    });
  }
});
