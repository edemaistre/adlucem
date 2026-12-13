/**
 * Gate 2 self-audit: independent re-derivation of dial lines by a physical ray cast, and mirror tests.
 * Written from docs/conventions.md definitions only (plane described physically, Sun built from the
 * equatorial triad), without importing any kernel helper except render().
 *  - Plane: outward normal n of azimuth An (from North, clockwise), tilted tau from the horizontal.
 *    Viewer faces the plane (looks along -n), up on the plane is the steepest ascent, right is f x up.
 *  - Sun: s = cosd cosH m + cosd sinH w + sind a, with m = meridian equator point, w = west, a = pole.
 *  - Shadow of a point P: P - (n.P / n.s) s (point on the plane n.X = 0).
 */
import { describe, expect, it } from 'vitest';
import { render } from '../src/index.ts';
import { baseDoc, mulberry32 } from './helpers.ts';
import type { DialDocument } from '@adlucem/document';

const R = Math.PI / 180;
type V = [number, number, number];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a: V, b: V, k = 1): V => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const scale = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];

function sun(latDeg: number, decDeg: number, Hdeg: number): V {
  const p = latDeg * R, d = decDeg * R, H = Hdeg * R;
  const m: V = [0, -Math.sin(p), Math.cos(p)];
  const w: V = [-1, 0, 0];
  const a: V = [0, Math.cos(p), Math.sin(p)];
  return add(add(scale(m, Math.cos(d) * Math.cos(H)), w, Math.cos(d) * Math.sin(H)), a, Math.sin(d));
}

interface Frame { n: V; right: V; up: V }
function frame(An: number, tau: number): Frame {
  const A = An * R, t = tau * R;
  const n: V = [Math.sin(t) * Math.sin(A), Math.sin(t) * Math.cos(A), Math.cos(t)];
  // up on the plane: the component of world-up along the plane (steepest ascent); horizontal plane: away from the normal's azimuth
  let up: V = [0, 0, 1];
  up = add(up, n, -dot(up, n));
  const len = Math.hypot(...up);
  up = len > 1e-12 ? scale(up, 1 / len) : [-Math.sin(A), -Math.cos(A), 0];
  const f = scale(n, -1);
  const right = cross(f, up);
  return { n, right, up };
}
const toWorld = (fr: Frame, p: [number, number, number]): V => add(add(scale(fr.right, p[0]), fr.up, p[1]), fr.n, p[2]);
const toPlanar = (fr: Frame, X: V): [number, number] => [dot(X, fr.right), dot(X, fr.up)];

function castShadow(fr: Frame, P: V, s: V): [number, number] | null {
  const ns = dot(fr.n, s);
  if (ns <= 1e-9 || s[2] <= 0) return null;
  return toPlanar(fr, add(P, s, -dot(fr.n, P) / ns));
}

/** Distance from point p to the polyline. */
function distPoly(p: [number, number], pts: [number, number][]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy;
    const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
    best = Math.min(best, Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)));
  }
  return best;
}

const MIRROR_DEC_PAIR_DEG = 0.002;
function mk(lat: number, An: number, tau: number, foot: [number, number], standOff: number, along: number, size = 600): DialDocument {
  const d = baseDoc({ lat, An, tau, caster: { kind: 'polarStyle', footMm: foot, standOffMm: standOff, nodusAlongStyleMm: along }, outline: { kind: 'rect', widthMm: size, heightMm: size, centerMm: [0, 0] } });
  d.lines.hours = { enabled: true, firstHour: 4, lastHour: 20, stepMinutes: 60, longitudeCorrected: false };
  d.lines.declination = { enabled: true, sets: ['solstices', 'equinoxes', 'zodiac'] };
  return d;
}

/** Hour line check: shadow of the style line (two points of it) for the hour angle. */
function checkHourLines(lat: number, An: number, tau: number, foot: [number, number], standOff: number, along: number, hours: number[]): { worst: number; n: number } {
  const doc = mk(lat, An, tau, foot, standOff, along);
  const ir = render(doc);
  const fr = frame(An, tau);
  let a: V = [0, Math.cos(lat * R), Math.sin(lat * R)];
  if (dot(fr.n, a) < 0) a = scale(a, -1); // the physical style points away from the surface
  const base = toWorld(fr, [foot[0], foot[1], standOff]);
  let worst = 0, n = 0;
  for (const e of ir.entities) {
    if (e.type !== 'polyline' || e.provenance.kind !== 'hour') continue;
    const h = e.provenance.hours!;
    if (!hours.some((x) => Math.abs(x - h) < 1e-9)) continue;
    const Hdeg = (h - 12) * 15;
    const s = sun(lat, 0, Hdeg);
    // two points of the style line, cast along the Sun ray onto the plane
    const p1 = castShadow(fr, add(base, a, 10), s);
    const p2 = castShadow(fr, add(base, a, 120), s);
    if (!p1 || !p2) continue;
    // every rendered point must lie on the line p1-p2
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
    const L = Math.hypot(dx, dy);
    for (const q of e.points) {
      const gap = Math.abs((q[0] - p1[0]) * dy - (q[1] - p1[1]) * dx) / L;
      worst = Math.max(worst, gap);
    }
    // side check: the physical shadow of a style point at positive height lies on the rendered line (when inside the plate)
    for (const t of [10, 40, 120]) {
      const q = castShadow(fr, add(base, a, t), s);
      if (!q || Math.abs(q[0]) > 290 || Math.abs(q[1]) > 290) continue;
      expect(distPoly(q, e.points)).toBeLessThan(1e-6);
    }
    n++;
  }
  return { worst, n };
}

describe('independent ray-cast re-derivation of hour lines', () => {
  it('horizontal dial, lat 48.85, hour lines', () => {
    const r = checkHourLines(48.85, 180, 0, [3, -2], 15, 40, [6, 8, 10, 12, 13, 15, 17]);
    console.log('AUDIT horizontal 48.85 worst gap mm', r.worst, 'lines', r.n);
    expect(r.n).toBeGreaterThanOrEqual(5);
    expect(r.worst).toBeLessThan(1e-6);
  });
  it('vertical declining wall (A_n=215, D=35 W), lat 45', () => {
    const r = checkHourLines(45, 215, 90, [10, -5], 25, 30, [8, 9, 10, 12, 14, 15, 16]);
    console.log('AUDIT vertical declining 35W lat 45 worst gap mm', r.worst, 'lines', r.n);
    expect(r.n).toBeGreaterThanOrEqual(4);
    expect(r.worst).toBeLessThan(1e-6);
  });
  it('inclined declining plane south hemisphere (An=20, tau=70, lat -35)', () => {
    const r = checkHourLines(-35, 20, 70, [-12, 6], 22, 35, [7, 9, 11, 12, 14, 16]);
    console.log('AUDIT inclined south worst gap mm', r.worst, 'lines', r.n);
    expect(r.n).toBeGreaterThanOrEqual(4);
    expect(r.worst).toBeLessThan(1e-6);
  });
  it('textbook numbers: horizontal lat 48.85, 3 pm line is 0.5*... atan(sin(lat) tan 45)', () => {
    // by-hand: sin(48.85 deg) = 0.75336..., theta = atan(0.75336) = 37.0 deg (from noon line, east positive)
    const doc = mk(48.85, 180, 0, [0, 0], 15, 40);
    const ir = render(doc);
    const line = ir.entities.find((e) => e.type === 'polyline' && e.provenance.kind === 'hour' && e.provenance.hours === 15)!;
    if (line.type !== 'polyline') throw new Error();
    const [a, b] = [line.points[0]!, line.points[line.points.length - 1]!];
    // direction of the segment (the line does not pass through the plate origin: the style stands 15 mm off)
    const far = [b[0] - a[0], b[1] - a[1]];
    if (far[1]! < 0) { far[0] = -far[0]!; far[1] = -far[1]!; }
    const thetaDeg = Math.atan2(far[0]!, far[1]!) / R;
    console.log('AUDIT 15h line direction', far, 'theta from +y (deg, +x=east)', thetaDeg, 'expected', Math.atan(Math.sin(48.85 * R)) / R);
    // afternoon, Sun in the west, shadow falls east of north on a north-hemisphere horizontal dial: +theta
    expect(thetaDeg).toBeCloseTo(Math.atan(Math.sin(48.85 * R)) / R, 6);
  });
});

describe('independent ray-cast re-derivation of declination lines (nodus shadow)', () => {
  const cases: [string, number, number, number, [number, number], number, number][] = [
    ['horizontal 48.85', 48.85, 180, 0, [3, -2], 15, 40],
    ['vertical declining 35 W lat 45', 45, 215, 90, [10, -5], 25, 30],
    ['inclined south lat -35', -35, 20, 70, [-12, 6], 22, 35],
  ];
  for (const [name, lat, An, tau, foot, so, along] of cases) {
    it(`${name}: points of the +10 degree and solstice lines lie on the rendered curves`, () => {
      const doc = mk(lat, An, tau, foot, so, along);
      const ir = render(doc);
      const fr = frame(An, tau);
      const a: V = [0, Math.cos(lat * R), Math.sin(lat * R)];
      const sgn = dot(fr.n, a) < 0 ? -1 : 1; // style points away from the surface
      const nodus = add(toWorld(fr, [foot[0], foot[1], so]), a, along * sgn);
      let checked = 0;
      let worst = 0;
      for (const e of ir.entities) {
        if (e.type !== 'polyline' || e.provenance.kind !== 'declination' || e.provenance.declinationDeg === undefined) continue;
        const dec = e.provenance.declinationDeg;
        for (const Hdeg of [-60, -35, -10, 0, 15, 40, 70]) {
          const p = castShadow(fr, nodus, sun(lat, dec, Hdeg));
          if (!p) continue;
          if (Math.abs(p[0]) > 280 || Math.abs(p[1]) > 280) continue; // outside the plate
          const g = distPoly(p, e.points);
          worst = Math.max(worst, g);
          checked++;
        }
      }
      console.log(`AUDIT declination ${name}: checked ${checked} points, worst distance to polyline ${worst} mm`);
      expect(checked).toBeGreaterThan(5);
      expect(worst).toBeLessThan(0.05); // sampling tolerance 0.02 mm stated by the kernel
    });
  }
});

describe('mirror tests written from scratch', () => {
  it('east-west mirror: the dial of a plane with normal azimuth 360 - An and mirrored hours is the x-mirror', () => {
    // Mirror the world east<->west: plane azimuth An -> 360 - An, hour angle H -> -H. Drawing x -> -x (viewer right is mirrored).
    const lat = 51;
    for (const [An, tau] of [[180, 0], [215, 90], [140, 60], [250, 35]] as [number, number][]) {
      const d1 = mk(lat, An, tau, [0, 0], 20, 30);
      const d2 = mk(lat, 360 - An, tau, [0, 0], 20, 30);
      const i1 = render(d1);
      const i2 = render(d2);
      let n = 0;
      for (const e of i1.entities) {
        if (e.type !== 'polyline' || e.provenance.kind !== 'hour') continue;
        const mirrored = i2.entities.find((x) => x.type === 'polyline' && x.provenance.kind === 'hour' && Math.abs(x.provenance.hours! - (24 - e.provenance.hours!)) < 1e-9);
        if (!mirrored || mirrored.type !== 'polyline') continue;
        // every point of the mirrored line, flipped in x, lies on the original line
        for (const q of mirrored.points) expect(distPoly([-q[0], q[1]], e.points)).toBeLessThan(1e-6);
        n++;
      }
      expect(n).toBeGreaterThan(5);
    }
  });
  it('hemisphere mirror by physics: lat -> -lat, normal azimuth An -> An + 180 (horizontal) swaps dec -> -dec', () => {
    // Rotating the world by 180 degrees about the vertical swaps north and south; with the latitude sign flipped
    // the hour angle stays the same only after reflecting the sky north-south; the shadow geometry is then the
    // drawing x-mirror with declination sign swapped. Test on nodus curves with the ray cast.
    const lat = 40;
    const rand = mulberry32(99);
    for (let i = 0; i < 200; i++) {
      const An = rand() * 360, tau = rand() * 180;
      const dec = (rand() * 2 - 1) * 23, H = (rand() * 2 - 1) * 180;
      const P: [number, number, number] = [(rand() - 0.5) * 50, (rand() - 0.5) * 50, 5 + rand() * 40];
      // world: north-south reflection y -> -y maps lat -> -lat, dec -> -dec, azimuth A -> 180 - A (plane normal azimuth likewise)
      const f1 = frame(An, tau);
      const f2 = frame(180 - An, tau);
      const s1 = sun(lat, dec, H);
      const s2 = sun(-lat, -dec, H);
      // reflected sun must equal the reflection of the original sun
      expect(s2[0]).toBeCloseTo(s1[0], 12);
      expect(s2[1]).toBeCloseTo(-s1[1], 12);
      expect(s2[2]).toBeCloseTo(s1[2], 12);
      const p1 = castShadow(f1, toWorld(f1, P), s1);
      const p2 = castShadow(f2, toWorld(f2, [-P[0], P[1], P[2]]), s2);
      expect((p1 === null)).toBe(p2 === null);
      if (p1 && p2) {
        // a reflection flips handedness: viewer right is mirrored, so x -> -x
        expect(p2[0]).toBeCloseTo(-p1[0], 9);
        expect(p2[1]).toBeCloseTo(p1[1], 9);
      }
    }
  });
  // The zodiac lines now use the exact apparent declination at each ingress (astronomy kernel), which is not exactly
  // antisymmetric about the equator (the two halves of the year differ by about 0.0004 degree), so the mirror line is the one
  // within 0.002 degree of the opposite declination; the earlier pairing tolerance of 1e-6 degree relied on the old symmetric formula.
  // The curve distance bound (0.05 mm) is unchanged and the number of mirrored pairs required is raised.
  it('hemisphere mirror through render(): lat -> -lat, An -> 180 - An, declination curves swap sign', () => {
    const lat = 43;
    for (const [An, tau] of [[180, 0], [200, 90], [150, 50]] as [number, number][]) {
      const d1 = mk(lat, An, tau, [0, 0], 20, 30);
      const d2 = mk(-lat, 180 - An, tau, [0, 0], 20, 30);
      const i1 = render(d1);
      const i2 = render(d2);
      let n = 0;
      for (const e of i1.entities) {
        if (e.type !== 'polyline' || e.provenance.kind !== 'declination' || e.provenance.declinationDeg === undefined) continue;
        const m = i2.entities.find((x) => x.type === 'polyline' && x.provenance.kind === 'declination' && x.provenance.declinationDeg !== undefined && Math.abs(x.provenance.declinationDeg + e.provenance.declinationDeg!) < MIRROR_DEC_PAIR_DEG);
        if (!m || m.type !== 'polyline') continue;
        // mirrored curve (x -> -x) lies on the original curve, up to sampling tolerance
        let worst = 0;
        for (const q of m.points) worst = Math.max(worst, distPoly([-q[0], q[1]], e.points));
        expect(worst).toBeLessThan(0.05);
        n++;
      }
      console.log(`hemisphere mirror: An ${An}, tilt ${tau}: ${n} mirrored declination pairs`);
      expect(n).toBeGreaterThanOrEqual(7);
    }
  });
});

describe('independent physical oracle on 100,000 random dials (own seed, own plane frame, own Sun construction)', () => {
  it('kernel nodus shadows equal the ray cast within 1e-6 of dial size; coverage of the draw is reported', async () => {
    const { buildContext, nodusShadow } = await import('../src/index.ts');
    const rand = mulberry32(8675309);
    let dialsWithTip = 0, tips = 0, worst = 0, south = 0, tilted = 0, backFacing = 0, rotated = 0;
    for (let i = 0; i < 100_000; i++) {
      const lat = (rand() * 2 - 1) * 90;
      const An = rand() * 360, tau = rand() * 180, rho = rand() < 0.3 ? rand() * 360 - 180 : 0;
      const size = 100 + rand() * 900;
      const foot: [number, number] = [(rand() - 0.5) * size * 0.6, (rand() - 0.5) * size * 0.6];
      const h = 5 + rand() * 60;
      const doc = baseDoc({ lat, An, tau, rho, caster: { kind: 'nodus', positionMm: [foot[0], foot[1], h] }, outline: { kind: 'rect', widthMm: size, heightMm: size, centerMm: [0, 0] } });
      const ctx = buildContext(doc);
      // own frame with in-plane rotation rho (counter-clockwise from u towards v)
      const fr = frame(An, tau);
      const c = Math.cos(rho * R), s_ = Math.sin(rho * R);
      const U: V = add(scale(fr.right, c), fr.up, -s_);
      const Vv: V = add(scale(fr.right, s_), fr.up, c);
      const P: V = add(add(scale(U, foot[0]), Vv, foot[1]), fr.n, h);
      let any = false;
      for (let k = 0; k < 4; k++) {
        const dec = (rand() * 2 - 1) * 23.44, H = (rand() * 2 - 1) * 180;
        const sv = sun(lat, dec, H);
        const ns = dot(fr.n, sv);
        const g = nodusShadow(ctx, dec * R, H * R);
        if (ns <= 1e-9 || sv[2] <= 0) { continue; }
        const X = add(P, sv, -dot(fr.n, P) / ns);
        const ex: [number, number] = [dot(X, U), dot(X, Vv)];
        if (!g) { continue; }
        if (Math.hypot(ex[0], ex[1]) > 20 * size) continue;
        tips++; any = true;
        worst = Math.max(worst, Math.hypot(g[0] - ex[0], g[1] - ex[1]) / size);
      }
      if (any) { dialsWithTip++; if (lat < 0) south++; if (tau > 90) backFacing++; if (tau > 5 && tau < 175) tilted++; if (rho !== 0) rotated++; }
    }
    console.log(`AUDIT oracle100k: dials with a compared tip ${dialsWithTip}, tips ${tips}, south ${south}, tau>90 ${backFacing}, tilted ${tilted}, rotated ${rotated}, worst relative error ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(1e-6);
    expect(dialsWithTip).toBeGreaterThan(50_000);
  });
});
