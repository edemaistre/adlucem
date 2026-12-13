/** Curves against the independent ray cast: declination lines, analemmas, and the live shadow tip. */
import { describe, expect, it } from 'vitest';
import { buildContext, hourRayVector, litHourAngles, render, simulate } from './index.ts';
import { declinationAndEotForDate } from '@adlucem/astro';
import { baseDoc, mulberry32, rayCastTip } from '../test/helpers.ts';
import type { Entity } from '@adlucem/drawing';
import type { DialDocument } from '@adlucem/document';

const D2R = Math.PI / 180;
type Poly = Extract<Entity, { type: 'polyline' }>;

function distToPolylines(q: [number, number], polys: Poly[]): number {
  let best = Infinity;
  for (const e of polys) {
    for (let k = 0; k + 1 < e.points.length; k++) {
      const u = e.points[k]!;
      const v = e.points[k + 1]!;
      const dx = v[0] - u[0];
      const dy = v[1] - u[1];
      const l2 = dx * dx + dy * dy;
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((q[0] - u[0]) * dx + (q[1] - u[1]) * dy) / l2));
      best = Math.min(best, Math.hypot(q[0] - (u[0] + t * dx), q[1] - (u[1] + t * dy)));
    }
  }
  return best;
}

const PLANES = [
  { lat: 45, An: 180, tau: 0, rho: 0 },
  { lat: 45, An: 215, tau: 90, rho: 0 },
  { lat: -34, An: 20, tau: 70, rho: 25 },
  { lat: 60, An: 150, tau: 120, rho: -10 },
];

describe('declination lines against the ray cast (tolerance 0.02 mm plus rounding)', () => {
  for (const p of PLANES) {
    it(`lat ${p.lat}, A_n ${p.An}, tilt ${p.tau}`, () => {
      const caster: DialDocument['caster'] = { kind: 'nodus', positionMm: [12, -8, 45] };
      const doc = baseDoc({ ...p, caster, outline: { kind: 'rect', widthMm: 500, heightMm: 500, centerMm: [0, 0] } });
      doc.lines.hours.enabled = false;
      doc.lines.declination = { enabled: true, sets: ['solstices', 'equinoxes', 'zodiac'] };
      const ir = render(doc);
      const ctx = buildContext(doc);
      const lines = ir.entities.filter((e): e is Poly => e.type === 'polyline' && e.provenance.kind === 'declination');
      expect(lines.length).toBeGreaterThan(2);
      let checked = 0;
      for (const l of lines) {
        const dec = l.provenance.declinationDeg! * D2R;
        const mine = lines.filter((x) => x.provenance.declinationDeg === l.provenance.declinationDeg);
        for (const [lo, hi] of litHourAngles(ctx, dec)) {
          for (let k = 1; k < 40; k++) {
            const H = lo + ((hi - lo) * k) / 40;
            const q = rayCastTip({ An: p.An, tau: p.tau, rho: p.rho }, ctx.latRad, ctx.caster.nodus, dec, H);
            if (!q || Math.abs(q[0]) > 249 || Math.abs(q[1]) > 249) continue;
            expect(distToPolylines(q, mine)).toBeLessThan(0.02 + 1e-6);
            checked++;
          }
        }
      }
      expect(checked).toBeGreaterThan(50);
    });
  }
});

describe('analemmas against the ray cast', () => {
  it('mean-time analemma points pass through the cast shadow of (declination, hour angle) of each tabulated date', () => {
    const doc = baseDoc({ lat: 45, lon: 5, An: 190, tau: 80, caster: { kind: 'perpendicular', footMm: [0, 0], heightMm: 60 }, outline: { kind: 'rect', widthMm: 800, heightMm: 800, centerMm: [0, 0] } });
    doc.lines.hours.enabled = false;
    doc.lines.analemmas = { enabled: true, hours: [10, 13], branches: 'full' };
    const ir = render(doc);
    const ctx = buildContext(doc);
    const months = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let checked = 0;
    for (const N of [10, 13]) {
      const polys = ir.entities.filter((e): e is Poly => e.type === 'polyline' && e.provenance.kind === 'analemma' && e.provenance.hours === N);
      for (let doy = 1; doy <= 361; doy += 4) {
        let d = doy;
        let m = 0;
        while (d > months[m]!) d -= months[m++]!;
        const s = declinationAndEotForDate(2026, m + 1, d);
        const H = (N - 12) * 15 * D2R + (s.equationOfTimeSeconds / 240) * D2R;
        const q = rayCastTip({ An: 190, tau: 80, rho: 0 }, ctx.latRad, ctx.caster.nodus, s.declinationRad, H);
        if (!q || Math.abs(q[0]) > 399 || Math.abs(q[1]) > 399) continue;
        expect(distToPolylines(q, polys)).toBeLessThan(0.05);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(60);
  });
});

describe('the live shadow tip lies on the hour line of its own apparent time', () => {
  it('over a year of random instants on four dials', () => {
    const rand = mulberry32(99);
    let checked = 0;
    for (const p of PLANES) {
      const doc = baseDoc({ ...p, lon: 3, caster: { kind: 'polarStyle', footMm: [5, 5], standOffMm: 15, nodusAlongStyleMm: 50 } });
      const ctx = buildContext(doc);
      for (let i = 0; i < 150; i++) {
        const t = Date.UTC(2026, 0, 1) + Math.floor(rand() * 365 * 86_400_000);
        const s = simulate(doc, t);
        if (!s.shadowTipMm || Math.hypot(...s.shadowTipMm) > 5000) continue;
        const r = hourRayVector(doc.plane, ctx.latRad, ctx.caster.styleRef!, s.hourAngleDeg * D2R);
        const o = r.kind === 'ray' ? r.origin : r.point;
        const gap = Math.abs((s.shadowTipMm[0] - o[0]) * r.dir[1] - (s.shadowTipMm[1] - o[1]) * r.dir[0]);
        expect(gap).toBeLessThan(1e-6 * Math.max(1, Math.hypot(...s.shadowTipMm)));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});
