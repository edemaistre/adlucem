/**
 * Reading edges of a style with thickness (docs/conventions.md section 7, "Reading edges of a style with thickness").
 * The oracle is a brute-force physical slab: the plate is a solid between the dial plane and the style line, |lateral| <= t/2,
 * and a plane point is in shadow when its ray towards the Sun crosses the plate. It uses its own plane axes and the altitude/azimuth Sun
 * of test/helpers.ts, and shares nothing with general.ts.
 */
import { describe, expect, it } from 'vitest';
import type { DialDocument } from '@adlucem/document';
import type { Entity } from '@adlucem/drawing';
import { closedFormCentre, closedFormNodus, generalHourLines, buildContext, render } from './index.ts';
import { baseDoc, sunEnuByAltAz } from '../test/helpers.ts';

const D2R = Math.PI / 180;
type P2 = [number, number];
type Poly = Extract<Entity, { type: 'polyline' }>;

interface Setup { lat: number; An: number; tau: number; rho: number; foot: P2; standOff: number; t: number }

/** Plane axes in ENU from the conventions, own code. */
function axes(An: number, tau: number, rho: number): { n: number[]; X: number[]; Y: number[] } {
  const A = An * D2R;
  const tt = tau * D2R;
  const r = rho * D2R;
  const n = [Math.sin(tt) * Math.sin(A), Math.sin(tt) * Math.cos(A), Math.cos(tt)];
  const v = [-Math.cos(tt) * Math.sin(A), -Math.cos(tt) * Math.cos(A), Math.sin(tt)];
  const u = [v[1]! * n[2]! - v[2]! * n[1]!, v[2]! * n[0]! - v[0]! * n[2]!, v[0]! * n[1]! - v[1]! * n[0]!];
  return { n, X: [0, 1, 2].map((i) => Math.cos(r) * u[i]! - Math.sin(r) * v[i]!), Y: [0, 1, 2].map((i) => Math.sin(r) * u[i]! + Math.cos(r) * v[i]!) };
}
const dot3 = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

function makeDoc(c: Setup, thickness: number | undefined): DialDocument {
  const d = baseDoc({ lat: c.lat, An: c.An, tau: c.tau, rho: c.rho, outline: { kind: 'rect', widthMm: 600, heightMm: 600, centerMm: [0, 0] },
    caster: { kind: 'polarStyle', footMm: c.foot, standOffMm: c.standOff, nodusAlongStyleMm: 40, ...(thickness === undefined ? {} : { thicknessMm: thickness }) } });
  d.lines.hours = { enabled: true, firstHour: 4, lastHour: 20, stepMinutes: 60, longitudeCorrected: false };
  d.lines.declination = { enabled: true, sets: ['solstices', 'equinoxes'] };
  return d;
}

/** The physical plate of the style in plane coordinates, and the Sun, for the shadow membership test. */
function physical(c: Setup): { w: P2; b: P2; sunPlane: (dec: number, H: number) => number[]; inShadow: (p: P2, s: number[]) => boolean; centre: P2 | null } {
  const ax = axes(c.An, c.tau, c.rho);
  const a = [0, Math.cos(c.lat * D2R), Math.sin(c.lat * D2R)];
  const dir = [dot3(a, ax.X), dot3(a, ax.Y), dot3(a, ax.n)];
  const up = dir[2]! < -1e-9 ? -1 : 1;
  const d3 = dir.map((x) => x * up);
  const bl = Math.hypot(d3[0]!, d3[1]!);
  const b: P2 = [d3[0]! / bl, d3[1]! / bl];
  const w: P2 = [-b[1], b[0]];
  const tanSH = d3[2]! / bl;
  // Plate: lateral coordinate (along w, relative to the foot) in [-t/2, t/2]; e (along b from the foot) in [-6000, 6000];
  // height z from 0 up to the style line z = standOff + e tanSH.
  const sunPlane = (dec: number, H: number): number[] => {
    const e = sunEnuByAltAz(c.lat * D2R, dec, H);
    return [dot3(e, ax.X), dot3(e, ax.Y), dot3(e, ax.n)];
  };
  const inShadow = (p: P2, s: number[]): boolean => {
    // Parametrise the ray p + lam s (lam > 0); each condition is linear in lam, intersect the intervals.
    let lo = 1e-9;
    let hi = Infinity;
    const cut = (k0: number, k1: number): void => {
      // k0 + k1 lam >= 0
      if (Math.abs(k1) < 1e-15) {
        if (k0 < 0) hi = -Infinity;
        return;
      }
      const r = -k0 / k1;
      if (k1 > 0) lo = Math.max(lo, r);
      else hi = Math.min(hi, r);
    };
    const l0 = (p[0] - c.foot[0]) * w[0] + (p[1] - c.foot[1]) * w[1];
    const l1 = s[0]! * w[0] + s[1]! * w[1];
    cut(l0 + c.t / 2, l1);
    cut(c.t / 2 - l0, -l1);
    const e0 = (p[0] - c.foot[0]) * b[0] + (p[1] - c.foot[1]) * b[1];
    const e1 = s[0]! * b[0] + s[1]! * b[1];
    cut(e0 + 6000, e1); // the plate runs from far below the foot (where its top meets the plane) to far above
    cut(6000 - e0, -e1);
    cut(0, s[2]!); // z >= 0
    cut(c.standOff + e0 * tanSH, e1 * tanSH - s[2]!); // z <= standOff + e tanSH
    return lo <= hi;
  };
  const centre = closedFormCentre({ normalAzimuthDeg: c.An, tiltDeg: c.tau, rotationDeg: c.rho }, c.lat * D2R, closedFormNodus({ kind: 'polarStyle', footMm: c.foot, standOffMm: c.standOff, nodusAlongStyleMm: 40 }, { normalAzimuthDeg: c.An, tiltDeg: c.tau, rotationDeg: c.rho }, c.lat * D2R));
  return { w, b, sunPlane, inShadow, centre };
}

const hourPolys = (doc: DialDocument): Poly[] => render(doc).entities.filter((e): e is Poly => e.type === 'polyline' && e.provenance.kind === 'hour');

const CASES: Setup[] = [
  { lat: 45, An: 180, tau: 0, rho: 0, foot: [0, 0], standOff: 0, t: 6 },
  { lat: 45.76, An: 195, tau: 90, rho: 0, foot: [3, -2], standOff: 0, t: 5 },
  { lat: -34, An: 20, tau: 70, rho: 10, foot: [-5, 4], standOff: 8, t: 8 },
  { lat: 33, An: 250, tau: 60, rho: -20, foot: [0, 0], standOff: 0, t: 4 },
  { lat: 52, An: 180, tau: 52, rho: 0, foot: [0, 10], standOff: 12, t: 6 },
];

describe('thick style: the hour line is the outer boundary of the shadow region (physical slab oracle)', () => {
  it('the rendered reading line is the outer boundary of the slab shadow, on 5 planes and every hour of the day (including past 6 h)', () => {
    let checked = 0;
    for (const c of CASES) {
      const phys = physical(c);
      const doc = makeDoc(c, c.t);
      for (const h of hourPolys(doc)) {
        const H = (h.provenance.hours! - 12) * 15 * D2R;
        const pts = h.points as P2[];
        // A point of the rendered line about 40 mm from the dial centre, and its unit normal.
        const a = pts[0]!;
        const e = pts[pts.length - 1]!;
        const len = Math.hypot(e[0] - a[0], e[1] - a[1]);
        if (len < 20) continue;
        const dir: P2 = [(e[0] - a[0]) / len, (e[1] - a[1]) / len];
        const X0: P2 = [a[0] + dir[0] * Math.min(len * 0.5, 40), a[1] + dir[1] * Math.min(len * 0.5, 40)];
        const nu: P2 = [-dir[1], dir[0]];
        // The Sun for some lit declination.
        let s: number[] | null = null;
        for (const dec of [0.1, -0.1, 0.3, -0.3, 0, 0.4, -0.4]) {
          const cand = phys.sunPlane(dec, H);
          if (cand[2]! > 1e-3 && sunUp(c, dec, H)) {
            s = cand;
            break;
          }
        }
        if (!s) continue;
        const eps = 0.01;
        const plus = phys.inShadow([X0[0] + eps * nu[0], X0[1] + eps * nu[1]], s);
        const minus = phys.inShadow([X0[0] - eps * nu[0], X0[1] - eps * nu[1]], s);
        // Not too close to the central direction, where the band is a sliver whose two boundaries are within 2 eps.
        const across = Math.abs(nu[0] * phys.w[0] + nu[1] * phys.w[1]);
        if (across < 0.15) continue;
        const tag = `${c.lat}/${c.An}/${c.tau} hour ${h.provenance.hours}`;
        // The line is a boundary of the shadow region: shadow on exactly one side.
        expect(plus !== minus, `${tag}: the line must be a shadow boundary`).toBe(true);
        // And it is the OUTER boundary: beyond it, on the side without shadow, nothing is shadowed within 1 and 5 mm.
        const out = plus ? -1 : 1;
        for (const dist of [1, 5]) expect(phys.inShadow([X0[0] + out * dist * nu[0], X0[1] + out * dist * nu[1]], s), `${tag}: outside at ${dist} mm`).toBe(false);
        // The shadow region lies on the strip side: the strip (centre + k b, k > 0) is on the inward side of the line.
        const ink = (plus ? 1 : -1);
        const stripSide = (phys.b[0] * nu[0] + phys.b[1] * nu[1]) * ink;
        // (The line of the substyle hour runs along the strip: the strip is neither side of it; the noon test covers that case.)
        if (Math.abs(nu[0] * phys.b[0] + nu[1] * phys.b[1]) > 1e-6) expect(stripSide, `${tag}: strip on the shadow side`).toBeGreaterThan(0);
        // The reading edge: e = sign((b x d)(b . d)) with d the outward direction of the line, and the ray origin is the centre shifted by e (t/2) w.
        const edge = h.provenance.readingEdge;
        if (edge && phys.centre) {
          const eSign = edge === 'plus' ? 1 : -1;
          const cr = phys.b[0] * dir[1] - phys.b[1] * dir[0];
          const dt = phys.b[0] * dir[0] + phys.b[1] * dir[1];
          // At the substyle hour (cr = 0) both edges are drawn; the noon test covers it.
          if (Math.abs(cr) > 1e-9) expect(eSign, `${tag}: edge side`).toBe(Math.sign(cr * dt));
          const C2: P2 = [phys.centre[0] + eSign * (c.t / 2) * phys.w[0], phys.centre[1] + eSign * (c.t / 2) * phys.w[1]];
          // C2 lies on the rendered line (clipped pieces are collinear with it).
          expect(Math.abs((C2[0] - a[0]) * dir[1] - (C2[1] - a[1]) * dir[0]), `${tag}: origin`).toBeLessThan(1e-6);
        }
        checked++;
      }
    }
    process.stdout.write(`thick style: ${checked} hour lines checked against the physical slab\n`);
    expect(checked).toBeGreaterThan(40);
  });

  function sunUp(c: Setup, dec: number, H: number): boolean {
    return sunEnuByAltAz(c.lat * D2R, dec, H)[2] > 1e-3;
  }

  it('noon gap: at the substyle hour both edges are drawn, t apart on the substyle line, and the shadow band fills the gap', () => {
    const c: Setup = { lat: 45, An: 180, tau: 0, rho: 0, foot: [0, 0], standOff: 0, t: 6 };
    const doc = makeDoc(c, 6);
    const noon = hourPolys(doc).filter((h) => h.provenance.hours === 12);
    expect(noon.length).toBe(2);
    expect(new Set(noon.map((h) => h.provenance.readingEdge))).toEqual(new Set(['plus', 'minus']));
    const [p, q] = noon as [Poly, Poly];
    const dp: P2 = [p.points[p.points.length - 1]![0] - p.points[0]![0], p.points[p.points.length - 1]![1] - p.points[0]![1]];
    const lp = Math.hypot(dp[0], dp[1]);
    const dq: P2 = [q.points[q.points.length - 1]![0] - q.points[0]![0], q.points[q.points.length - 1]![1] - q.points[0]![1]];
    // Parallel (the noon line of a horizontal dial), t apart.
    expect(Math.abs(dp[0] * dq[1] - dp[1] * dq[0]) / (lp * Math.hypot(dq[0], dq[1]))).toBeLessThan(1e-12);
    const gap = Math.abs((q.points[0]![0] - p.points[0]![0]) * dp[1] / lp - (q.points[0]![1] - p.points[0]![1]) * dp[0] / lp);
    expect(Math.abs(gap - 6)).toBeLessThan(1e-9);
    // Physical: Sun on the meridian; a point between the lines is shadowed, points just outside are not.
    const phys = physical(c);
    const s = phys.sunPlane(0.2, 0);
    const mid: P2 = [(p.points[0]![0] + q.points[0]![0]) / 2 + (dp[0] / lp) * 50, (p.points[0]![1] + q.points[0]![1]) / 2 + (dp[1] / lp) * 50];
    const nu: P2 = [-dp[1] / lp, dp[0] / lp];
    expect(phys.inShadow(mid, s)).toBe(true);
    expect(phys.inShadow([mid[0] + (3 + 0.02) * nu[0], mid[1] + (3 + 0.02) * nu[1]], s)).toBe(false);
    expect(phys.inShadow([mid[0] - (3 + 0.02) * nu[0], mid[1] - (3 + 0.02) * nu[1]], s)).toBe(false);
    expect(phys.inShadow([mid[0] + (3 - 0.02) * nu[0], mid[1] + (3 - 0.02) * nu[1]], s)).toBe(true);
  });

  it('the noon gap is t / |w x d| wide for a declining wall at the substyle hour', () => {
    // Vertical wall declining 30 degrees: the substyle hour is not a whole hour, so the gap is the distance between the
    // two edge lines at their hour angle Hs, found from generalHourLines at that angle.
    const c: Setup = { lat: 45, An: 210, tau: 90, rho: 0, foot: [0, 0], standOff: 0, t: 6 };
    const ctx = buildContext(makeDoc(c, 6));
    // Hs: the hour angle at which the Sun lies in the central plane, found by bisection on s0 . w with our own physical Sun.
    const phys = physical(c);
    const f = (H: number): number => { const s = phys.sunPlane(0, H); return s[0]! * phys.w[0] + s[1]! * phys.w[1]; };
    let lo = -1.2;
    let hi = 1.2;
    expect(Math.sign(f(lo))).not.toBe(Math.sign(f(hi)));
    for (let i = 0; i < 80; i++) {
      const m = (lo + hi) / 2;
      if (Math.sign(f(m)) === Math.sign(f(lo))) lo = m;
      else hi = m;
    }
    const Hs = (lo + hi) / 2;
    const two = generalHourLines(ctx, Hs);
    expect(two.length).toBe(2);
    const g0 = two[0]!.geom;
    const g1 = two[1]!.geom;
    expect(g0.kind === 'ray' && g1.kind === 'ray').toBe(true);
    if (g0.kind === 'ray' && g1.kind === 'ray') {
      const d = g0.dir;
      const gap = Math.abs((g1.origin[0] - g0.origin[0]) * d[1] - (g1.origin[1] - g0.origin[1]) * d[0]);
      const wxd = Math.abs(phys.w[0] * d[1] - phys.w[1] * d[0]);
      expect(Math.abs(gap - 6 * wxd)).toBeLessThan(1e-9);
      // At the substyle hour the two lines are parallel.
      expect(Math.abs(g1.dir[0] * d[1] - g1.dir[1] * d[0])).toBeLessThan(1e-9);
    }
  });
});

describe('thick style: what does not change', () => {
  it('thickness 0 or absent gives the same drawing as before, byte for byte', () => {
    for (const c of CASES) {
      const none = JSON.stringify(render(makeDoc(c, undefined)));
      const zero = JSON.stringify(render(makeDoc(c, 0)));
      expect(zero).toBe(none);
    }
  });

  it('a thick style only moves hour lines: declination lines and the dial centre are identical, hour lines are the thin lines shifted by (t/2) w', () => {
    for (const c of CASES) {
      const thin = render(makeDoc(c, undefined));
      const thick = render(makeDoc(c, c.t));
      const decl = (ir: { entities: Entity[] }): string => JSON.stringify(ir.entities.filter((e) => e.provenance.kind === 'declination'));
      expect(decl(thick)).toBe(decl(thin));
      const phys = physical(c);
      const thinBy = new Map(thin.entities.filter((e): e is Poly => e.type === 'polyline' && e.provenance.kind === 'hour').map((e) => [e.provenance.hours!, e]));
      let n = 0;
      for (const h of thick.entities.filter((e): e is Poly => e.type === 'polyline' && e.provenance.kind === 'hour' && !e.id.endsWith('-b'))) {
        const t0 = thinBy.get(h.provenance.hours!);
        if (!t0) continue;
        // Distance from a thin-line point shifted by e (t/2) w to the thick line is zero; e = +1 for 'plus'.
        const eSign = h.provenance.readingEdge === 'plus' ? 1 : h.provenance.readingEdge === 'minus' ? -1 : 0;
        const q = t0.points[0]!;
        const shifted: P2 = [q[0] + eSign * (c.t / 2) * phys.w[0], q[1] + eSign * (c.t / 2) * phys.w[1]];
        const a = h.points[0]!;
        const b = h.points[h.points.length - 1]!;
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l < 1) continue;
        expect(Math.abs((shifted[0] - a[0]) * (b[1] - a[1]) - (shifted[1] - a[1]) * (b[0] - a[0])) / l).toBeLessThan(1e-9);
        n++;
      }
      expect(n).toBeGreaterThan(5);
    }
  });

  it('a perpendicular style (equatorial plane) or a nodus has no reading edge and thickness changes nothing', () => {
    const doc = baseDoc({ lat: 41.9, An: 0, tau: 48.1, caster: { kind: 'polarStyle', footMm: [0, 0], standOffMm: 30, nodusAlongStyleMm: 20 } });
    const thick = JSON.parse(JSON.stringify(doc)) as DialDocument;
    if (thick.caster.kind === 'polarStyle') thick.caster.thicknessMm = 6;
    // The style is perpendicular to the plane: the furniture footprint is the only difference allowed (a style footprint, drawn only with styleOutline).
    expect(JSON.stringify(render(thick))).toBe(JSON.stringify(render(doc)));
  });
});
