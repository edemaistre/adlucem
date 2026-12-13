/**
 * Oracle tests of the horizontal bifilar dial (see oracle.ts for the method). Tolerance: 1e-9 of the dial size (the larger side of the plate).
 */
import { describe, expect, it } from 'vitest';
import { declinationAndEotForDate } from '@adlucem/astro';
import { checkInvariants, pointInRegion, regionBounds, serializeIR, type ClipRegion, type Entity } from '@adlucem/drawing';
import { outlineRegion } from '../../render.ts';
import {
  buildGeom, classicalBifilar, classicalHourLineAngle, crossingAt, equalSpacingHeightRatio, hourCentre, renderBifilar, renderBifilarDetailed, resolveBifilar,
  simulateBifilar, sunFromPoint, validateBifilar, wireEnds, type BifilarParams,
} from './index.ts';
import { D2R, mulberry32, oracleBackCast, oracleCrossing, oracleCrossingForSun, plateAxes, plateToEnu, skewLineDistance, sunDir, wireLineEnu, type OraclePlate, type P2 } from './oracle.ts';

const SIZE = 300;
const TOL = 1e-9 * SIZE;

type Poly = Extract<Entity, { type: 'polyline' }>;
const polys = (ir: { entities: Entity[] }, layer: string): Poly[] => ir.entities.filter((e): e is Poly => e.type === 'polyline' && e.layer === layer);

function oraclePlate(p: BifilarParams): OraclePlate {
  const r = resolveBifilar(p);
  return { latDeg: r.latitudeDeg, normalAzimuthDeg: r.normalAzimuthDeg, rotationDeg: r.rotationDeg, wires: [r.wires[0], r.wires[1]] };
}

/** Random usable parameter set: both hemispheres, random plate orientation, random wires (classical or general). */
function randomParams(rnd: () => number, kind: 'classical' | 'general'): BifilarParams {
  const lat = (rnd() < 0.5 ? -1 : 1) * (4 + rnd() * 80);
  if (kind === 'classical') return classicalBifilar({ latitudeDeg: lat, longitudeDeg: -180 + rnd() * 360, heightMm: 40 + rnd() * 80, sizeMm: SIZE, equalSpacing: rnd() < 0.5 });
  const b1 = rnd() * 180;
  const b2 = b1 + 25 + rnd() * 130;
  const h1 = 20 + rnd() * 90;
  let h2 = 20 + rnd() * 90;
  if (Math.abs(h2 - h1) < 5) h2 += 10;
  return {
    latitudeDeg: lat, longitudeDeg: 0, normalAzimuthDeg: rnd() * 360, rotationDeg: rnd() * 360,
    wires: [{ footMm: [(rnd() - 0.5) * 80, (rnd() - 0.5) * 80], bearingDeg: b1, heightMm: h1 }, { footMm: [(rnd() - 0.5) * 80, (rnd() - 0.5) * 80], bearingDeg: b2, heightMm: h2 }],
    outline: { kind: 'rect', widthMm: SIZE, heightMm: SIZE, centerMm: [(rnd() - 0.5) * 100, (rnd() - 0.5) * 100] },
  };
}

/** A random date (declination from the astronomy kernel) and an hour angle with the Sun at least 3 degrees up. */
function randomSun(rnd: () => number, latDeg: number): { dec: number; H: number } {
  for (;;) {
    const doy = Math.floor(rnd() * 365);
    const d = declinationAndEotForDate(2026, 1 + Math.floor(doy / 31) % 12, 1 + (doy % 28));
    const H = (rnd() - 0.5) * 2 * Math.PI;
    if (sunDir(latDeg, d.declinationRad, H)[2] > Math.sin(3 * D2R)) return { dec: d.declinationRad, H };
  }
}

/** True when the vertex lies on the plate outline: a clipped end of a sampled curve lies on a chord, within the sampling tolerance of the curve, not on the curve itself. */
function onOutline(p: BifilarParams, v: P2): boolean {
  const r = regionBounds(outlineRegion(p.outline));
  const region = outlineRegion(p.outline);
  if (region.kind === 'rect') return Math.abs(v[0] - r[0]) < 1e-7 || Math.abs(v[0] - r[2]) < 1e-7 || Math.abs(v[1] - r[1]) < 1e-7 || Math.abs(v[1] - r[3]) < 1e-7;
  return !pointInRegion(v, shrink(region), 0);
}
function shrink(region: ClipRegion): ClipRegion {
  if (region.kind === 'circle') return { ...region, r: region.r - 1e-7 };
  if (region.kind === 'ellipse') return { ...region, rx: region.rx - 1e-7, ry: region.ry - 1e-7 };
  return region;
}
/** Distance from point v to the polyline through dense oracle samples of a curve. */
function distToPolyline(v: P2, pts: P2[]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((v[0] - a[0]) * dx + (v[1] - a[1]) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(a[0] + t * dx - v[0], a[1] + t * dy - v[1]));
  }
  return best;
}

const plateOf = (p: BifilarParams) => ({ G: buildGeom(resolveBifilar(p)), O: oraclePlate(p) });
const dist = (a: P2, b: P2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('bifilar: crossing of the wire shadows against the physical ray cast', () => {
  it('closed form equals the oracle to 1e-9 of the dial size, 4000 random cases, both hemispheres, classical and general wires', () => {
    const rnd = mulberry32(20261213);
    let worst = 0;
    let n = 0;
    for (let i = 0; i < 4000; i++) {
      const p = randomParams(rnd, i % 2 === 0 ? 'classical' : 'general');
      const { G, O } = plateOf(p);
      const { dec, H } = randomSun(rnd, p.latitudeDeg);
      const want = oracleCrossing(O, dec, H);
      const got = crossingAt(G, dec, H);
      expect(want).not.toBeNull();
      expect(got).not.toBeNull();
      const d = dist(got!, want!);
      worst = Math.max(worst, d);
      n++;
      expect(d).toBeLessThanOrEqual(TOL);
    }
    console.log(`bifilar crossing vs ray cast: ${n} cases, worst difference ${worst.toExponential(2)} mm (limit ${TOL.toExponential(2)})`);
  });

  it('the Sun ray through the crossing meets both wires (skew-line distance), 3000 cases', () => {
    const rnd = mulberry32(7);
    let worst = 0;
    for (let i = 0; i < 3000; i++) {
      const p = randomParams(rnd, i % 2 === 0 ? 'classical' : 'general');
      const { G, O } = plateOf(p);
      const { dec, H } = randomSun(rnd, p.latitudeDeg);
      const X = crossingAt(G, dec, H)!;
      const s = sunDir(p.latitudeDeg, dec, H);
      const q = plateToEnu(O, X);
      for (const k of [0, 1] as const) {
        const w = wireLineEnu(O, k);
        const dd = skewLineDistance(q, s, w.q, w.d);
        worst = Math.max(worst, dd);
        expect(dd).toBeLessThanOrEqual(TOL);
      }
    }
    console.log(`bifilar ray through both wires: worst skew-line distance ${worst.toExponential(2)} mm`);
  });

  it('inverse reading (cast back through both wires) recovers the Sun: the position at the recovered Sun matches to 1e-9 of the size', () => {
    const rnd = mulberry32(99);
    let worstAng = 0;
    for (let i = 0; i < 2000; i++) {
      const p = randomParams(rnd, i % 2 === 0 ? 'classical' : 'general');
      const { G, O } = plateOf(p);
      const { dec, H } = randomSun(rnd, p.latitudeDeg);
      const X = crossingAt(G, dec, H)!;
      const inv = sunFromPoint(G, X)!;
      const ob = oracleBackCast(O, X)!;
      // the implementation and the oracle back-cast agree, and the forward ray cast at the recovered Sun returns X
      const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
      worstAng = Math.max(worstAng, Math.abs(wrap(inv.hourAngle - H)), Math.abs(inv.declination - dec), Math.abs(wrap(ob.H - H)), Math.abs(ob.dec - dec));
      expect(dist(oracleCrossing(O, inv.declination, inv.hourAngle)!, X)).toBeLessThanOrEqual(TOL);
      expect(dist(oracleCrossing(O, ob.dec, ob.H)!, X)).toBeLessThanOrEqual(TOL);
    }
    console.log(`bifilar inverse: worst angular error ${worstAng.toExponential(2)} rad`);
    expect(worstAng).toBeLessThan(1e-7);
  });
});

describe('bifilar: drawn hour lines and declination curves against the oracle', () => {
  const configs: BifilarParams[] = [];
  const rnd = mulberry32(555);
  for (let i = 0; i < 24; i++) configs.push(randomParams(rnd, i % 3 === 2 ? 'general' : 'classical'));
  configs.push(classicalBifilar({ latitudeDeg: 45, longitudeDeg: 5 }), classicalBifilar({ latitudeDeg: -33.9, longitudeDeg: 18.4 }), classicalBifilar({ latitudeDeg: 64, longitudeDeg: 10 }));

  it('every vertex of every hour line is the oracle crossing at the line hour angle for some declination within the obliquity, Sun up', () => {
    let worst = 0;
    let verts = 0;
    let lines = 0;
    for (const p of configs) {
      const O = oraclePlate(p);
      const r = resolveBifilar(p);
      const ir = renderBifilar(p);
      for (const e of polys(ir, 'hours')) {
        lines++;
        const H = e.provenance.hourAngleDeg! * D2R;
        for (const v of e.points) {
          const b = oracleBackCast(O, v);
          expect(b).not.toBeNull();
          verts++;
          expect(Math.abs(b!.dec)).toBeLessThanOrEqual(r.obliquityDeg * D2R + 1e-9);
          expect(b!.sinAlt).toBeGreaterThanOrEqual(Math.sin(r.minAltitudeDeg * D2R) - 1e-9);
          const fwd = oracleCrossing(O, b!.dec, H);
          expect(fwd).not.toBeNull();
          const d = dist(fwd!, v);
          worst = Math.max(worst, d);
          expect(d).toBeLessThanOrEqual(TOL);
        }
      }
    }
    expect(lines).toBeGreaterThan(200);
    console.log(`bifilar hour lines: ${lines} lines, ${verts} vertices, worst distance to the oracle locus ${worst.toExponential(2)} mm`);
  });

  it('every vertex of every declination curve is the oracle crossing at the curve declination for some hour angle (clipped ends are within the sampling tolerance of the curve)', () => {
    let worst = 0;
    let worstEnd = 0;
    let verts = 0;
    let ends = 0;
    let curves = 0;
    for (const p of configs) {
      const O = oraclePlate(p);
      const tol = resolveBifilar(p).toleranceMm;
      const ir = renderBifilar(p);
      for (const e of polys(ir, 'declination')) {
        curves++;
        const dec = e.provenance.declinationDeg! * D2R;
        let dense: P2[] | null = null;
        for (const v of e.points) {
          const b = oracleBackCast(O, v)!;
          if (onOutline(p, v)) {
            // a clipped end: lies on a chord, so compare with the dense oracle curve instead
            if (!dense) {
              dense = [];
              for (let k = 0; k <= 20000; k++) {
                const H = -Math.PI + (2 * Math.PI * k) / 20000;
                const q = oracleCrossing(O, dec, H);
                if (q && Math.hypot(q[0], q[1]) < 5000) dense.push(q);
              }
            }
            ends++;
            const dd = distToPolyline(v, dense);
            worstEnd = Math.max(worstEnd, dd);
            expect(dd).toBeLessThanOrEqual(tol);
            continue;
          }
          verts++;
          const fwd = oracleCrossing(O, dec, b.H);
          expect(fwd).not.toBeNull();
          const d = dist(fwd!, v);
          worst = Math.max(worst, d);
          expect(d).toBeLessThanOrEqual(TOL);
        }
      }
    }
    expect(curves).toBeGreaterThan(100);
    console.log(`bifilar declination curves: ${curves} curves, ${verts} interior vertices worst distance ${worst.toExponential(2)} mm; ${ends} clipped ends worst distance to the curve ${worstEnd.toExponential(2)} mm (tolerance 0.02)`);
  });

  it('declination curves are drawn at the right declination: the recovered declination equals the entity declination', () => {
    let worst = 0;
    for (const p of configs) {
      const O = oraclePlate(p);
      for (const e of polys(renderBifilar(p), 'declination')) {
        for (const v of e.points) {
          if (onOutline(p, v)) continue;
          const b = oracleBackCast(O, v)!;
          worst = Math.max(worst, Math.abs(b.dec - e.provenance.declinationDeg! * D2R));
        }
      }
    }
    console.log(`bifilar declination recovered vs drawn: worst ${worst.toExponential(2)} rad`);
    expect(worst).toBeLessThan(1e-9);
  });

  it('mean-time analemma vertices lie on the interpolated (declination, equation of time) table of the astronomy kernel', () => {
    const p: BifilarParams = { ...classicalBifilar({ latitudeDeg: 47, longitudeDeg: 7 }), analemmaHours: [9, 12, 15] };
    const O = oraclePlate(p);
    // independent table: the astronomy kernel for every 4th day and both solstices, as the renderer states in its comment
    const doys = new Set<number>([172, 355, 365]);
    for (let d = 1; d <= 365; d += 4) doys.add(d);
    const MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const table = [...doys].sort((a, b) => a - b).map((doy) => {
      let d = doy;
      let m = 0;
      while (d > MONTH[m]!) d -= MONTH[m++]!;
      const x = declinationAndEotForDate(2026, m + 1, d);
      return { dec: x.declinationRad, hAdd: (x.equationOfTimeSeconds / 3600) * 15 * D2R };
    });
    table.push({ ...table[0]! });
    let worst = 0;
    let verts = 0;
    const lines = polys(renderBifilar(p), 'analemma');
    expect(lines.length).toBeGreaterThanOrEqual(3);
    for (const e of lines) {
      const N = e.provenance.hours!;
      for (const v of e.points) {
        if (onOutline(p, v)) continue;
        verts++;
        const b = oracleBackCast(O, v)!;
        const hAdd = Math.atan2(Math.sin(b.H - (N - 12) * 15 * D2R), Math.cos(b.H - (N - 12) * 15 * D2R));
        let best = Infinity;
        for (let i = 0; i + 1 < table.length; i++) {
          const a = table[i]!;
          const c = table[i + 1]!;
          const ddx = c.dec - a.dec;
          const ddy = c.hAdd - a.hAdd;
          const l2 = ddx * ddx + ddy * ddy;
          const f = l2 > 0 ? Math.max(0, Math.min(1, ((b.dec - a.dec) * ddx + (hAdd - a.hAdd) * ddy) / l2)) : 0;
          best = Math.min(best, Math.hypot(a.dec + f * ddx - b.dec, a.hAdd + f * ddy - hAdd));
        }
        worst = Math.max(worst, best);
      }
    }
    console.log(`bifilar analemma: ${verts} vertices, worst distance to the table segments ${worst.toExponential(2)} rad`);
    expect(worst).toBeLessThan(1e-9);
  });
});

describe('bifilar: analytic identities of the classical arrangement', () => {
  it('the hour lines meet at the oracle crossing for the Sun at the pole, which is (0, -h1 cot lat) on the ENU axes', () => {
    const rnd = mulberry32(31);
    for (let i = 0; i < 200; i++) {
      const lat = (rnd() < 0.5 ? -1 : 1) * (3 + rnd() * 85);
      const p = classicalBifilar({ latitudeDeg: lat, longitudeDeg: 0, heightMm: 30 + rnd() * 100, equalSpacing: rnd() < 0.5 });
      const { G, O } = plateOf(p);
      const C = hourCentre(G)!;
      const viaCast = oracleCrossingForSun(O, [0, Math.cos(lat * D2R), Math.sin(lat * D2R)]);
      // sinAlt < 0 in the southern hemisphere (pole below the horizon): cast with the antipodal direction, the line of sight is the same
      const via = viaCast ?? oracleCrossingForSun(O, [0, -Math.cos(lat * D2R), -Math.sin(lat * D2R)]);
      expect(dist(C, via!)).toBeLessThanOrEqual(TOL);
      const { X, Y } = plateAxes(resolveBifilar(p).normalAzimuthDeg, 0);
      const h1 = p.wires[0].heightMm;
      const enu: P2 = [C[0] * X[0] + C[1] * Y[0], C[0] * X[1] + C[1] * Y[1]];
      expect(Math.abs(enu[0])).toBeLessThanOrEqual(TOL);
      expect(Math.abs(enu[1] + h1 / Math.tan(lat * D2R))).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(h1 / Math.tan(lat * D2R))));
    }
  });

  it('hour lines satisfy tan(theta) = (h2 / h1) sin(lat) tan(H) about the centre, and are 15 degrees apart when h1 = h2 |sin lat|', () => {
    let worst = 0;
    for (const lat of [-60, -34, -12, 12, 34, 52, 65]) {
      for (const equal of [false, true]) {
        const p = classicalBifilar({ latitudeDeg: lat, longitudeDeg: 0, heightMm: 70, sizeMm: 400, equalSpacing: equal });
        const G = buildGeom(resolveBifilar(p));
        const C = hourCentre(G)!;
        const h1 = p.wires[0].heightMm;
        const h2 = p.wires[1].heightMm;
        if (equal) expect(h1 / h2).toBeCloseTo(equalSpacingHeightRatio(lat * D2R), 12);
        const { X, Y } = plateAxes(resolveBifilar(p).normalAzimuthDeg, 0);
        for (const e of polys(renderBifilar(p), 'hours')) {
          const H = e.provenance.hourAngleDeg! * D2R;
          if (Math.abs(Math.cos(H)) < 0.05) continue;
          const [a, b] = [e.points[0]!, e.points[e.points.length - 1]!];
          const toEnu = (q: P2): P2 => [q[0] * X[0] + q[1] * Y[0], q[0] * X[1] + q[1] * Y[1]];
          const ea = toEnu(a);
          const eb = toEnu(b);
          const ec = toEnu(C);
          // angle of the drawn line from the meridian (ENU north), modulo 180 degrees
          const drawn = Math.atan2(eb[0] - ea[0], eb[1] - ea[1]);
          const want = classicalHourLineAngle(h1, h2, lat * D2R, H);
          const dAng = Math.atan2(Math.sin(drawn - want), Math.cos(drawn - want));
          const mod = Math.min(Math.abs(dAng), Math.abs(Math.abs(dAng) - Math.PI));
          worst = Math.max(worst, mod);
          expect(mod).toBeLessThanOrEqual(1e-9);
          // both end points on the line through the centre (distance of each end from the line centre-direction)
          const ux = Math.sin(want);
          const uy = Math.cos(want);
          for (const q of [ea, eb]) expect(Math.abs((q[0] - ec[0]) * uy - (q[1] - ec[1]) * ux)).toBeLessThanOrEqual(TOL);
          if (equal) {
            // 15 degrees per hour: |theta| = |H| (modulo the line direction), i.e. tan(theta) = +-tan(H)
            const t = Math.tan(drawn);
            expect(Math.abs(Math.abs(t) - Math.abs(Math.tan(H)))).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(Math.tan(H))));
          }
        }
      }
    }
    console.log(`bifilar hour line angle vs tan(theta) = (h2/h1) sin(lat) tan(H): worst ${worst.toExponential(2)} rad`);
  });

  it('on the equator the hour lines are parallel and there is no centre', () => {
    const p = classicalBifilar({ latitudeDeg: 0, longitudeDeg: 0, heightMm: 70 });
    const G = buildGeom(resolveBifilar(p));
    expect(hourCentre(G)).toBeNull();
    const lines = polys(renderBifilar(p), 'hours');
    expect(lines.length).toBeGreaterThan(5);
    const dirs = lines.map((e) => {
      const a = e.points[0]!;
      const b = e.points[e.points.length - 1]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    });
    for (const d of dirs) expect(Math.abs(d[0]! * dirs[0]![1]! - d[1]! * dirs[0]![0]!)).toBeLessThan(1e-9);
  });
});

describe('bifilar: IR invariants, determinism, validation, limits', () => {
  const outlines: BifilarParams['outline'][] = [
    { kind: 'rect', widthMm: 300, heightMm: 260, centerMm: [10, 20] },
    { kind: 'circle', diameterMm: 280, centerMm: [0, 20] },
    { kind: 'ellipse', widthMm: 320, heightMm: 240, centerMm: [5, 10] },
    { kind: 'polygon', pointsMm: [[-140, -100], [150, -90], [100, 140], [-120, 120]] },
  ];

  it('checkInvariants finds no violation for both hemispheres, every outline shape, rotated plates and analemmas', () => {
    const rnd = mulberry32(4242);
    let total = 0;
    for (let i = 0; i < 40; i++) {
      const base = randomParams(rnd, i % 2 === 0 ? 'classical' : 'general');
      const p: BifilarParams = { ...base, outline: outlines[i % outlines.length]!, analemmaHours: i % 4 === 0 ? [10, 12, 14] : [], rotationDeg: i % 5 === 0 ? 37 : base.rotationDeg ?? 0, hours: { first: 4, last: 20, stepMinutes: 30 } };
      const r = renderBifilarDetailed(p);
      expect(r.errors).toEqual([]);
      const v = checkInvariants(r.ir, outlineRegion(p.outline));
      expect(v).toEqual([]);
      total += r.ir.entities.length;
      const layers = new Set(r.ir.entities.map((e) => e.layer));
      for (const l of ['cut', 'hours', 'declination', 'furniture', 'text']) expect(layers.has(l as never)).toBe(true);
    }
    expect(total).toBeGreaterThan(1000);
  });

  it('is deterministic: canonical serialisation is byte-identical across runs and across cloned parameter objects', () => {
    const p: BifilarParams = { ...classicalBifilar({ latitudeDeg: 48.85, longitudeDeg: 2.35 }), analemmaHours: [9, 12, 15] };
    const a = serializeIR(renderBifilar(p));
    const b = serializeIR(renderBifilar(JSON.parse(JSON.stringify(p)) as BifilarParams));
    const c = serializeIR(renderBifilar(p));
    expect(a).toBe(b);
    expect(a).toBe(c);
    expect(a.length).toBeGreaterThan(10_000);
  });

  it('every entity has provenance and the documented layers; wire footprints and foot marks are furniture', () => {
    const r = renderBifilarDetailed({ ...classicalBifilar({ latitudeDeg: 45, longitudeDeg: 5 }), analemmaHours: [12] });
    for (const e of r.ir.entities) {
      expect(e.provenance.kind.length).toBeGreaterThan(0);
      expect(e.provenance.label.length).toBeGreaterThan(0);
    }
    const kinds = (layer: string): Set<string> => new Set(r.ir.entities.filter((e) => e.layer === layer).map((e) => e.provenance.kind));
    expect(kinds('furniture')).toEqual(new Set(['wireFootprint', 'wireFoot']));
    expect(kinds('construction')).toEqual(new Set(['hourCentre', 'footprintCrossing']));
    expect(kinds('analemma')).toEqual(new Set(['analemma']));
    expect(kinds('cut')).toEqual(new Set(['outline']));
    expect(r.ir.entities.filter((e) => e.provenance.kind === 'wireFoot')).toHaveLength(4);
  });

  it('validation returns errors and never throws on bad input', () => {
    const good = classicalBifilar({ latitudeDeg: 45, longitudeDeg: 5 });
    const bad: [string, unknown][] = [
      ['latitudeDeg', { ...good, latitudeDeg: 91 }],
      ['latitudeDeg', { ...good, latitudeDeg: Number.NaN }],
      ['longitudeDeg', { ...good, longitudeDeg: 400 }],
      ['wires[0].heightMm', { ...good, wires: [{ ...good.wires[0], heightMm: 0 }, good.wires[1]] }],
      ['wires[1].heightMm', { ...good, wires: [good.wires[0], { ...good.wires[1], heightMm: -3 }] }],
      ['wires', { ...good, wires: [good.wires[0], { ...good.wires[1], bearingDeg: 180 }] }],
      ['wires', { ...good, wires: [good.wires[0], { ...good.wires[1], heightMm: good.wires[0].heightMm }] }],
      ['wires', { ...good, wires: [good.wires[0]] }],
      ['outline', { ...good, outline: { kind: 'rect', widthMm: -1, heightMm: 5, centerMm: [0, 0] } }],
      ['outline', { ...good, outline: { kind: 'polygon', pointsMm: [[0, 0], [1, 1]] } }],
      ['hours', { ...good, hours: { first: 10, last: 5, stepMinutes: 60 } }],
      ['declinationsDeg', { ...good, declinationsDeg: [95] }],
      ['minAltitudeDeg', { ...good, minAltitudeDeg: 45 }],
      ['', null],
    ];
    for (const [field, p] of bad) {
      const errs = validateBifilar(p as BifilarParams);
      expect(errs.length, field).toBeGreaterThan(0);
      expect(errs.some((e) => e.field === field), `${field}: ${JSON.stringify(errs)}`).toBe(true);
      const r = renderBifilarDetailed(p as BifilarParams);
      expect(r.ir.entities).toEqual([]);
      expect(r.errors.length).toBeGreaterThan(0);
      expect(simulateBifilar(p as BifilarParams, 0).state).toBeNull();
    }
    expect(validateBifilar(good)).toEqual([]);
  });

  it('limit rules: far crossings are clipped to the plate, hour lines below the horizon are omitted, polar night declinations are omitted, all with notes', () => {
    // small plate: lines are clipped, every vertex inside
    const small: BifilarParams = { ...classicalBifilar({ latitudeDeg: 45, longitudeDeg: 5, heightMm: 80 }), outline: { kind: 'rect', widthMm: 60, heightMm: 60, centerMm: [0, 0] } };
    const rs = renderBifilarDetailed(small);
    expect(checkInvariants(rs.ir, outlineRegion(small.outline))).toEqual([]);
    expect(rs.info!.notes.some((n) => n.includes('does not reach the plate'))).toBe(true);
    // polar night at 80 north, declination -23.44: Sun never up
    const polar: BifilarParams = { ...classicalBifilar({ latitudeDeg: 80, longitudeDeg: 0, heightMm: 60 }), declinationsDeg: [-23.44, 0, 23.44] };
    const rp = renderBifilarDetailed(polar);
    expect(polys(rp.ir, 'declination').some((e) => e.provenance.declinationDeg === -23.44)).toBe(false);
    expect(rp.info!.notes.some((n) => n.includes('never rises'))).toBe(true);
    // midnight hour line at 45 north is below the horizon for the whole year
    const night: BifilarParams = { ...classicalBifilar({ latitudeDeg: 45, longitudeDeg: 5 }), hours: { first: 0, last: 24, stepMinutes: 360 } };
    const rn = renderBifilarDetailed(night);
    expect(polys(rn.ir, 'hours').map((e) => e.provenance.hours)).toEqual([6, 12, 18].filter((h) => polys(rn.ir, 'hours').some((e) => e.provenance.hours === h)));
    expect(rn.info!.notes.some((n) => n.includes('00:00 hour line omitted'))).toBe(true);
    // oracle agrees: for no declination within the obliquity is the Sun above 0.5 degrees at H = 180 degrees at 45 north
    for (let d = -23.44; d <= 23.44; d += 0.5) expect(sunDir(45, d * D2R, Math.PI)[2]).toBeLessThan(0);
  });

  it('feet of spanning wires lie on the plate edge, feet of short wires inside; a wire post beyond the plate gets no foot mark', () => {
    const p = classicalBifilar({ latitudeDeg: 45, longitudeDeg: 5 });
    const r = renderBifilarDetailed(p);
    const region = outlineRegion(p.outline);
    const b = regionBounds(region);
    for (const feet of r.info!.postFeetMm) for (const f of feet) {
      expect(f).not.toBeNull();
      const onEdge = Math.abs(f![0] - b[0]) < 1e-9 || Math.abs(f![0] - b[2]) < 1e-9 || Math.abs(f![1] - b[1]) < 1e-9 || Math.abs(f![1] - b[3]) < 1e-9;
      expect(onEdge).toBe(true);
    }
    const short: BifilarParams = { ...p, wires: [{ ...p.wires[0], lengthMm: 100 }, { ...p.wires[1], lengthMm: 1000 }] };
    const rs = renderBifilarDetailed(short);
    expect(rs.info!.postFeetMm[0].every((f) => f !== null)).toBe(true);
    expect(rs.info!.postFeetMm[1].every((f) => f === null)).toBe(true);
    expect(rs.ir.entities.filter((e) => e.provenance.kind === 'wireFoot')).toHaveLength(2);
  });
});

describe('bifilar: simulate against the ray cast with the Sun of the astronomy kernel', () => {
  it('crossing, wire shadow ends and the time read back from the crossing, 300 random instants', () => {
    const rnd = mulberry32(2026);
    let n = 0;
    let worstPos = 0;
    let worstTime = 0;
    for (let i = 0; i < 300; i++) {
      const lat = (rnd() < 0.5 ? -1 : 1) * (5 + rnd() * 75);
      const lon = -180 + rnd() * 360;
      const p: BifilarParams = { ...randomParams(rnd, i % 2 ? 'general' : 'classical'), latitudeDeg: lat, longitudeDeg: lon };
      const t = Date.UTC(2026, 0, 1) + Math.floor(rnd() * 365 * 86400_000);
      const { state, errors } = simulateBifilar(p, t);
      expect(errors).toEqual([]);
      const st = state!;
      const O = oraclePlate(p);
      const s = sunDir(lat, st.declinationDeg * D2R, st.hourAngleDeg * D2R);
      if (!st.sunlit) {
        expect(st.crossingMm).toBeNull();
        continue;
      }
      if (st.sunAltitudeDeg < 2) continue;
      n++;
      const want = oracleCrossingForSun(O, s)!;
      worstPos = Math.max(worstPos, dist(st.crossingMm!, want));
      expect(dist(st.crossingMm!, want)).toBeLessThanOrEqual(TOL);
      const G = buildGeom(resolveBifilar(p));
      const bounds = regionBounds(outlineRegion(p.outline));
      const diag = Math.hypot(bounds[2] - bounds[0], bounds[3] - bounds[1]);
      const bc: P2 = [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
      for (const k of [0, 1] as const) {
        const ends = wireEnds(G, k, undefined, bc, diag);
        const sh = st.wireShadowsMm[k]!;
        // physical cast of the post-top points of wire k, in ENU, to plate axes
        const w = O.wires[k];
        const { X, Y } = plateAxes(O.normalAzimuthDeg, O.rotationDeg);
        [ends[0], ends[1]].forEach((q, j) => {
          const P: [number, number, number] = [q[0] * X[0] + q[1] * Y[0], q[0] * X[1] + q[1] * Y[1], w.heightMm];
          const lam = P[2] / s[2];
          const e: P2 = [P[0] - lam * s[0], P[1] - lam * s[1]];
          const pl: P2 = [e[0] * X[0] + e[1] * X[1], e[0] * Y[0] + e[1] * Y[1]];
          const got = j === 0 ? sh.from : sh.to;
          expect(dist(pl, got)).toBeLessThanOrEqual(1e-9 * 4 * SIZE);
        });
      }
      const dTime = Math.abs(((st.readApparentTimeHours! - st.apparentTimeHours + 36) % 24) - 12);
      worstTime = Math.max(worstTime, dTime);
      expect(dTime).toBeLessThan(1e-9);
    }
    expect(n).toBeGreaterThan(100);
    console.log(`bifilar simulate: ${n} lit instants, worst crossing difference ${worstPos.toExponential(2)} mm, worst read-back time difference ${worstTime.toExponential(2)} h`);
  });
});
