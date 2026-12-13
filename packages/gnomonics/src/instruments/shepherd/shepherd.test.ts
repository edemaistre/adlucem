import { describe, expect, it } from 'vitest';
import { checkInvariants, serializeIR, type Entity } from '@adlucem/drawing';
import {
  validateShepherd,
  renderShepherd,
  simulateShepherd,
  hourMark,
  hourAngleFromShadowHeight,
  shepherdHours,
  unrollToCylinder,
  cylinderToUnroll,
  cylinderAzimuthFacingSun,
  type ShepherdParams,
  type ResolvedShepherd,
} from './index.ts';

const D2R = Math.PI / 180;

/** Seeded PRNG (mulberry32). */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sun direction in ENU from (phi, delta, H): conventions.md section 4 written out again in the test. */
function sunVec(phi: number, delta: number, H: number): [number, number, number] {
  return [-Math.cos(delta) * Math.sin(H), Math.sin(delta) * Math.cos(phi) - Math.cos(delta) * Math.sin(phi) * Math.cos(H), Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(H)];
}

/**
 * Independent oracle: physical ray cast. The Sun's ray passes through the peg tip; we march the ray from the tip away from the Sun
 * (direction -s) in small steps until it enters the cylinder (x^2 + y^2 < R^2), then bisect on the ray parameter. No quadratic,
 * no tangent: only the definition of the surface. The peg is built from the compass azimuth of the cylinder (outward azimuth at
 * arc x is psi - x/R), the tip is at radius R + l and height z0.
 */
function rayCast(R: number, l: number, z0: number, pegAz: number, s: [number, number, number]): [number, number, number] | null {
  const tip: [number, number, number] = [(R + l) * Math.sin(pegAz), (R + l) * Math.cos(pegAz), z0];
  const at = (t: number): [number, number, number] => [tip[0] - t * s[0], tip[1] - t * s[1], tip[2] - t * s[2]];
  const f = (t: number): number => {
    const q = at(t);
    return Math.hypot(q[0], q[1]) - R;
  };
  const tMax = 4 * (R + l) / Math.max(Math.hypot(s[0], s[1]), 1e-12);
  const stepN = 20000;
  let lo = 0;
  let hi = -1;
  for (let i = 1; i <= stepN; i++) {
    const t = (tMax * i) / stepN;
    if (f(t) <= 0) {
      hi = t;
      lo = (tMax * (i - 1)) / stepN;
      break;
    }
  }
  if (hi < 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = 0.5 * (lo + hi);
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return at(0.5 * (lo + hi));
}

/** Unroll a hit with the definition of the pattern, independent of cylinderToUnroll: x = R * ccw angle from the left edge meridian. */
function unrollOracle(R: number, psi: number, hit: [number, number, number]): number {
  // Compass azimuth of the hit point, then arc length measured from the left edge where the outward azimuth is psi, decreasing with x.
  const az = Math.atan2(hit[0], hit[1]);
  let d = psi - az; // = x / R modulo 2 pi
  d = d - 2 * Math.PI * Math.floor(d / (2 * Math.PI));
  return R * d;
}

const base: ShepherdParams = { latitudeDeg: 48.85, radiusMm: 20, heightMm: 160, pegHeightMm: 120, pegLengthMm: 25 };

function resolved(p: ShepherdParams): ResolvedShepherd {
  const v = validateShepherd(p);
  if (!v.ok || !v.resolved) throw new Error(v.errors.join('; '));
  return v.resolved;
}

describe('shepherd dial: oracle, physical ray cast of the Sun through the peg tip', () => {
  it('hour marks equal the ray-cast hit in the reading position (random latitudes, dates, hours)', () => {
    const rnd = prng(20261213);
    let maxRel = 0;
    let n = 0;
    for (let trial = 0; trial < 400; trial++) {
      const lat = (rnd() * 2 - 1) * 70;
      const R = 10 + rnd() * 60;
      const l = 5 + rnd() * 50;
      const hgt = 100 + rnd() * 200;
      const z0 = hgt * (0.5 + 0.4 * rnd());
      const nCols = 3 + Math.floor(rnd() * 12);
      const dps = Array.from({ length: nCols }, (_, i) => ({ label: `c${i}`, declinationDeg: (rnd() * 2 - 1) * 23.44, offsetMm: rnd() * 10 }));
      const r = resolved({ latitudeDeg: lat, radiusMm: R, heightMm: hgt, pegHeightMm: z0, pegLengthMm: l, datePositions: dps });
      const size = Math.max(r.widthMm, r.heightMm);
      for (let q = 0; q < 6; q++) {
        const k = Math.floor(rnd() * nCols);
        const Hh = (rnd() * 2 - 1) * Math.PI;
        const col = r.columns[k]!;
        const s = sunVec(r.latitudeRad, col.declinationRad, Hh);
        const m = hourMark(r, k, Hh);
        if (s[2] <= 1e-6) {
          expect(m).toBeNull();
          continue;
        }
        // Turn the cylinder so that the peg faces the Sun: peg azimuth = sun azimuth.
        const A = Math.atan2(s[0], s[1]);
        const psi = A + col.xMm / R; // outward azimuth at x is psi - x/R
        const hit = rayCast(R, l, col.pegZMm, psi - col.xMm / R, s);
        if (!hit) continue;
        const ox = unrollOracle(R, psi, hit);
        let dx = ox - col.xMm;
        dx -= r.widthMm * Math.round(dx / r.widthMm);
        if (m === null) {
          // the mark is dropped only when it falls off the pattern
          expect(hit[2] < 0 || hit[2] > hgt).toBe(true);
          continue;
        }
        maxRel = Math.max(maxRel, Math.abs(dx) / size, Math.abs(hit[2] - m[1]) / size);
        n++;
      }
    }
    console.log(`SHEPHERD-ORACLE hourMark vs ray cast: ${n} samples, max relative error ${maxRel.toExponential(3)} of the pattern size`);
    expect(n).toBeGreaterThan(300);
    expect(maxRel).toBeLessThanOrEqual(1e-9);
  });

  it('every drawn hour-line vertex equals the ray-cast hit; morning and afternoon read the same height', () => {
    const rnd = prng(777);
    let maxRel = 0;
    let n = 0;
    for (let trial = 0; trial < 25; trial++) {
      const lat = (rnd() * 2 - 1) * 66;
      const p: ShepherdParams = { latitudeDeg: lat, radiusMm: 15 + rnd() * 30, heightMm: 200, pegHeightMm: 150 + rnd() * 30, pegLengthMm: 15 + rnd() * 25, firstHour: 5, hourStep: 0.5 };
      const r = resolved(p);
      const ir = renderShepherd(p);
      const size = Math.max(r.widthMm, r.heightMm);
      for (const e of ir.entities) {
        if (e.layer !== 'hours') continue;
        const Hdeg = e.provenance.hourAngleDeg!;
        const pts: [number, number][] = e.type === 'polyline' ? e.points : e.type === 'circle' ? [e.center] : [];
        for (const pt of pts) {
          const k = r.columns.findIndex((c) => Math.abs(c.xMm - pt[0]) < 1e-9);
          expect(k).toBeGreaterThanOrEqual(0);
          const col = r.columns[k]!;
          for (const sign of [-1, 1]) {
            const s = sunVec(r.latitudeRad, col.declinationRad, sign * Hdeg * D2R);
            const A = Math.atan2(s[0], s[1]);
            const psi = A + col.xMm / r.radiusMm;
            const hit = rayCast(r.radiusMm, r.pegLengthMm, col.pegZMm, A, s);
            expect(hit).not.toBeNull();
            const ox = unrollOracle(r.radiusMm, psi, hit!);
            let dx = ox - pt[0];
            dx -= r.widthMm * Math.round(dx / r.widthMm);
            maxRel = Math.max(maxRel, Math.abs(dx) / size, Math.abs(hit![2] - pt[1]) / size);
            n++;
          }
        }
      }
    }
    console.log(`SHEPHERD-ORACLE drawn hour lines vs ray cast (morning and afternoon): ${n} vertices, max relative error ${maxRel.toExponential(3)}`);
    expect(n).toBeGreaterThan(500);
    expect(maxRel).toBeLessThanOrEqual(1e-9);
  });

  it('simulateShepherd (closed form, any cylinder orientation) equals the ray cast, hit or miss', () => {
    const rnd = prng(4242);
    let maxRel = 0;
    let n = 0;
    let misses = 0;
    for (let trial = 0; trial < 600; trial++) {
      const r = resolved({ ...base, latitudeDeg: (rnd() * 2 - 1) * 70, radiusMm: 10 + rnd() * 50, pegLengthMm: 5 + rnd() * 40 });
      const size = Math.max(r.widthMm, r.heightMm);
      const k = Math.floor(rnd() * r.columns.length);
      const s = sunVec(r.latitudeRad, (rnd() * 2 - 1) * 23.44 * D2R, (rnd() * 2 - 1) * Math.PI);
      if (s[2] <= 1e-3) continue;
      const col = r.columns[k]!;
      // orientations from facing the Sun to 100 degrees off it (beyond about 90 the peg shadow misses the cylinder)
      const psi = cylinderAzimuthFacingSun(r, k, Math.atan2(s[0], s[1])) + (rnd() * 2 - 1) * 1.75;
      const st = simulateShepherd(r, s, k, psi);
      const hit = rayCast(r.radiusMm, r.pegLengthMm, col.pegZMm, psi - col.xMm / r.radiusMm, s);
      if (!hit) {
        expect(st.hit).toBe(false);
        misses++;
        continue;
      }
      expect(st.hit).toBe(true);
      const ox = unrollOracle(r.radiusMm, psi, hit);
      let dx = ox - st.xMm!;
      dx -= r.widthMm * Math.round(dx / r.widthMm);
      maxRel = Math.max(maxRel, Math.abs(dx) / size, Math.abs(hit[2] - st.yMm!) / size);
      n++;
    }
    console.log(`SHEPHERD-ORACLE simulate vs ray cast: ${n} hits, ${misses} misses, max relative error ${maxRel.toExponential(3)}`);
    expect(n).toBeGreaterThan(100);
    expect(maxRel).toBeLessThanOrEqual(1e-9);
  });

  it('unrollToCylinder puts the pattern point on the ray-cast 3D hit and round-trips', () => {
    const rnd = prng(99);
    let maxErr = 0;
    for (let trial = 0; trial < 200; trial++) {
      const r = resolved({ ...base, latitudeDeg: (rnd() * 2 - 1) * 60, radiusMm: 12 + rnd() * 40 });
      const k = Math.floor(rnd() * r.columns.length);
      const col = r.columns[k]!;
      const Hh = (rnd() * 2 - 1) * 1.2;
      const s = sunVec(r.latitudeRad, col.declinationRad, Hh);
      const m = hourMark(r, k, Hh);
      if (!m || s[2] <= 1e-3) continue;
      const psi = cylinderAzimuthFacingSun(r, k, Math.atan2(s[0], s[1]));
      const hit = rayCast(r.radiusMm, r.pegLengthMm, col.pegZMm, psi - col.xMm / r.radiusMm, s)!;
      const p3 = unrollToCylinder(r, m, psi);
      maxErr = Math.max(maxErr, Math.hypot(p3[0] - hit[0], p3[1] - hit[1], p3[2] - hit[2]) / Math.max(r.widthMm, r.heightMm));
      const back = cylinderToUnroll(r, p3, psi);
      expect(Math.abs(back[0] - m[0])).toBeLessThan(1e-9);
      expect(Math.abs(back[1] - m[1])).toBeLessThan(1e-9);
      expect(Math.hypot(p3[0], p3[1])).toBeCloseTo(r.radiusMm, 9);
    }
    console.log(`SHEPHERD-ORACLE unrollToCylinder vs ray-cast 3D hit: max relative error ${maxErr.toExponential(3)}`);
    expect(maxErr).toBeLessThanOrEqual(1e-9);
  });

  it('reading a height back gives the |hour angle| of the ray-cast shadow', () => {
    const rnd = prng(31337);
    let maxErr = 0;
    let n = 0;
    for (let trial = 0; trial < 300; trial++) {
      const r = resolved({ ...base, latitudeDeg: (rnd() * 2 - 1) * 60 });
      const k = Math.floor(rnd() * r.columns.length);
      const col = r.columns[k]!;
      const Hh = (rnd() * 2 - 1) * 1.3;
      const s = sunVec(r.latitudeRad, col.declinationRad, Hh);
      if (s[2] <= 1e-3) continue;
      const A = Math.atan2(s[0], s[1]);
      const hit = rayCast(r.radiusMm, r.pegLengthMm, col.pegZMm, A, s)!;
      if (hit[2] < 0) continue;
      const back = hourAngleFromShadowHeight(r, k, hit[2]);
      expect(back).not.toBeNull();
      maxErr = Math.max(maxErr, Math.abs(back! - Math.abs(Hh)));
      n++;
    }
    console.log(`SHEPHERD-ORACLE height to hour angle vs ray cast: ${n} samples, max error ${maxErr.toExponential(3)} rad`);
    expect(n).toBeGreaterThan(200);
    expect(maxErr).toBeLessThanOrEqual(1e-7);
  });
});

describe('shepherd dial: IR, validation, determinism', () => {
  it('IR invariants hold, every entity has provenance, all layers used are legal', () => {
    for (const lat of [-45, 0, 30, 48.85, 66]) {
      const p = { ...base, latitudeDeg: lat };
      const ir = renderShepherd(p);
      const W = 2 * Math.PI * p.radiusMm;
      const viol = checkInvariants(ir, { kind: 'rect', minX: 0, minY: 0, maxX: W, maxY: p.heightMm });
      expect(viol).toEqual([]);
      expect(ir.bounds).toEqual([0, 0, W, p.heightMm]);
      const layers = new Set(ir.entities.map((e) => e.layer));
      for (const l of ['hours', 'declination', 'furniture', 'construction', 'text', 'cut', 'engrave']) expect(layers.has(l as Entity['layer'])).toBe(true);
      expect(ir.entities.some((e) => e.layer === 'hours')).toBe(true);
    }
  });

  it('is deterministic: canonical serialisation is byte-identical', () => {
    const a = serializeIR(renderShepherd(base));
    const b = serializeIR(renderShepherd({ ...base }));
    expect(a).toBe(b);
    expect(a.length).toBeGreaterThan(1000);
  });

  it('returns errors instead of throwing on bad input, and an empty IR', () => {
    const bad: ShepherdParams[] = [
      { ...base, latitudeDeg: NaN },
      { ...base, latitudeDeg: 95 },
      { ...base, radiusMm: 0 },
      { ...base, heightMm: -1 },
      { ...base, pegHeightMm: 200 },
      { ...base, pegLengthMm: Infinity },
      { ...base, datePositions: [] },
      { ...base, datePositions: [{ label: 'x', declinationDeg: 80 }] },
      { ...base, datePositions: [{ label: 'x', declinationDeg: 0, offsetMm: 500 }] },
      { ...base, firstHour: 20 },
      { ...base, hourStep: 0 },
      { ...base, pegDiameterMm: 1000 },
      null as unknown as ShepherdParams,
    ];
    for (const p of bad) {
      const v = validateShepherd(p);
      expect(v.ok).toBe(false);
      expect(v.errors.length).toBeGreaterThan(0);
      expect(renderShepherd(p).entities).toEqual([]);
    }
    expect(validateShepherd(base).ok).toBe(true);
  });

  it('noon is the highest sun: its line is the lowest on the pattern, hours listed 12 down to firstHour', () => {
    const r = resolved(base);
    expect(shepherdHours(r)).toEqual([12, 11, 10, 9, 8, 7, 6]);
    const k = 0;
    const ys = shepherdHours(r).map((h) => hourMark(r, k, (h - 12) * 15 * D2R)?.[1]);
    for (let i = 1; i < ys.length; i++) if (ys[i] !== undefined) expect(ys[i]!).toBeGreaterThan(ys[i - 1]!);
  });
});
