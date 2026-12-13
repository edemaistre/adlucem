/**
 * Skeptical-audit tests for the shepherd's dial (docs/gates/EXTRAS-AUDIT.md). They add what shepherd.test.ts leaves open:
 *  - the drawn hour lines are checked against the hour they claim (the first oracle reads the hour angle back from the entity's own
 *    provenance, so a wrong hour-to-angle mapping in renderShepherd was invisible to it);
 *  - literal hand-computed readings (no shared code with the kernel);
 *  - date columns (evenly spaced, declinations of the default months against an independent low-precision Sun formula);
 *  - the orientation convention written in README.md, with literal numbers.
 */
import { describe, expect, it } from 'vitest';
import {
  validateShepherd,
  renderShepherd,
  defaultDatePositions,
  hourMark,
  pegAzimuth,
  unrollToCylinder,
  type ShepherdParams,
  type ResolvedShepherd,
} from './index.ts';

const D2R = Math.PI / 180;
const base: ShepherdParams = { latitudeDeg: 45, radiusMm: 20, heightMm: 160, pegHeightMm: 120, pegLengthMm: 25 };

function resolved(p: ShepherdParams): ResolvedShepherd {
  const v = validateShepherd(p);
  if (!v.ok || !v.resolved) throw new Error(v.errors.join('; '));
  return v.resolved;
}

/** Sun direction in ENU for (phi, delta, H), conventions.md section 4. */
function sunVec(phi: number, delta: number, H: number): [number, number, number] {
  return [-Math.cos(delta) * Math.sin(H), Math.sin(delta) * Math.cos(phi) - Math.cos(delta) * Math.sin(phi) * Math.cos(H), Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(H)];
}

/** Physical cast: height at which the Sun ray through the peg tip meets the cylinder, peg facing the Sun (march then bisect). */
function castHeight(R: number, l: number, z0: number, s: [number, number, number]): number | null {
  const A = Math.atan2(s[0], s[1]);
  const tip = [(R + l) * Math.sin(A), (R + l) * Math.cos(A), z0];
  const f = (t: number): number => Math.hypot(tip[0]! - t * s[0], tip[1]! - t * s[1]) - R;
  const tMax = (4 * (R + l)) / Math.max(Math.hypot(s[0], s[1]), 1e-12);
  let lo = 0;
  let hi = -1;
  for (let i = 1; i <= 20000; i++) {
    if (f((tMax * i) / 20000) <= 0) {
      hi = (tMax * i) / 20000;
      lo = (tMax * (i - 1)) / 20000;
      break;
    }
  }
  if (hi < 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = 0.5 * (lo + hi);
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return tip[2]! - 0.5 * (lo + hi) * s[2];
}

describe('shepherd audit: the drawn hour lines read the hour they claim', () => {
  it('provenance maps hours to the hour angle (hours - 12) * 15 deg exactly, with the afternoon partner 24 - hours in label and numeral', () => {
    const ir = renderShepherd({ ...base, firstHour: 5, hourStep: 0.5 });
    const hourEnts = ir.entities.filter((e) => e.layer === 'hours');
    expect(hourEnts.length).toBeGreaterThanOrEqual(15);
    for (const e of hourEnts) {
      const h = e.provenance.hours!;
      expect(e.provenance.hourAngleDeg).toBeCloseTo((h - 12) * 15, 9);
      expect(e.provenance.timeBasis).toBe('apparent');
      if (h !== 12) expect(e.provenance.label).toContain(`/ ${h === 5.5 ? '18.5' : String(24 - h)} h`);
    }
    const numerals = ir.entities.filter((e) => e.provenance.kind === 'hourLabel').map((e) => (e.type === 'text' ? e.text : ''));
    expect(numerals).toContain('12');
    expect(numerals).toContain('11-13');
    expect(numerals).toContain('9-15');
    expect(numerals).toContain('5.5-18.5');
    expect(numerals).toContain('6-18');
  });

  it('every vertex of an hour line equals the physical ray cast for the hour in provenance.hours (not the angle stored with it)', () => {
    for (const lat of [-40, -10, 25, 52]) {
      const p: ShepherdParams = { ...base, latitudeDeg: lat, firstHour: 6, hourStep: 1 };
      const r = resolved(p);
      const ir = renderShepherd(p);
      let n = 0;
      for (const e of ir.entities) {
        if (e.layer !== 'hours') continue;
        const pts = e.type === 'polyline' ? e.points : e.type === 'circle' ? [e.center] : [];
        for (const pt of pts) {
          const k = r.columns.findIndex((c) => Math.abs(c.xMm - pt[0]) < 1e-9);
          const dec = r.columns[k]!.declinationRad;
          for (const hour of [e.provenance.hours!, 24 - e.provenance.hours!]) {
            const s = sunVec(lat * D2R, dec, (hour - 12) * 15 * D2R);
            const y = castHeight(r.radiusMm, r.pegLengthMm, r.columns[k]!.pegZMm, s);
            expect(y).not.toBeNull();
            expect(Math.abs(y! - pt[1])).toBeLessThan(1e-9 * r.heightMm);
            n++;
          }
        }
      }
      expect(n).toBeGreaterThan(40);
    }
  });

  it('literal readings at the equinox, latitude 45 north, l = 25, z0 = 120 (hand computation, no kernel formula reused)', () => {
    const r = resolved({ ...base, datePositions: [{ label: 'Equinox', declinationDeg: 0 }] });
    // noon: altitude 90 - 45 = 45 deg, tan = 1, shadow 25 mm below the peg
    expect(hourMark(r, 0, 0)![1]).toBeCloseTo(95, 9);
    // 9 h and 15 h: sin h = cos(45) cos(45) = 1/2, h = 30 deg
    expect(hourMark(r, 0, -45 * D2R)![1]).toBeCloseTo(120 - 25 * Math.tan(30 * D2R), 9);
    expect(hourMark(r, 0, 45 * D2R)![1]).toBeCloseTo(120 - 25 * Math.tan(30 * D2R), 9);
    // 6 h and 18 h at the equinox: the Sun is on the horizon, no mark
    expect(hourMark(r, 0, -90 * D2R)).toBeNull();
    // the shadow of a horizontal peg drops l tan(h): the highest Sun (noon) gives the lowest mark
    expect(hourMark(r, 0, 0)![1]).toBeLessThan(hourMark(r, 0, -45 * D2R)![1]);
  });

  it('southern hemisphere, summer solstice: literal noon altitude 90 - |phi| + |delta| (Sun north of the zenith line)', () => {
    const r = resolved({ latitudeDeg: -35, radiusMm: 20, heightMm: 160, pegHeightMm: 120, pegLengthMm: 10, datePositions: [{ label: 'Dec', declinationDeg: -23.44 }] });
    const alt = (90 - 35 + 23.44) * D2R;
    expect(hourMark(r, 0, 0)![1]).toBeCloseTo(120 - 10 * Math.tan(alt), 9);
    // winter solstice in the south: noon altitude 90 - 35 - 23.44
    const w = resolved({ latitudeDeg: -35, radiusMm: 20, heightMm: 160, pegHeightMm: 120, pegLengthMm: 10, datePositions: [{ label: 'Jun', declinationDeg: 23.44 }] });
    expect(hourMark(w, 0, 0)![1]).toBeCloseTo(120 - 10 * Math.tan((90 - 35 - 23.44) * D2R), 9);
  });
});

describe('shepherd audit: date columns', () => {
  it('columns are evenly spaced over the pattern width, first and last inside it, in the order given', () => {
    const r = resolved(base);
    const n = r.columns.length;
    expect(n).toBe(12);
    const W = 2 * Math.PI * base.radiusMm;
    for (let k = 0; k < n; k++) expect(r.columns[k]!.xMm).toBeCloseTo(((k + 0.5) * W) / n, 9);
    const ir = renderShepherd(base);
    const xs = ir.entities.filter((e) => e.provenance.kind === 'declination').map((e) => (e.type === 'polyline' ? e.points[0]![0] : NaN));
    expect(xs.length).toBe(12);
    for (let k = 0; k < n; k++) expect(xs[k]).toBeCloseTo(((k + 0.5) * W) / n, 9);
  });

  it('default declinations (15th of each month) match an independent low-precision Sun formula to 0.25 degree, and the drawn column carries them', () => {
    // Astronomical Almanac low-precision formula (about 0.01 deg), written here independently of the astro package.
    const decOf = (month: number): number => {
      const jd = 2451545 + (Date.UTC(2027, month - 1, 15, 12) - Date.UTC(2000, 0, 1, 12)) / 86400000;
      const n = jd - 2451545;
      const L = 280.46 + 0.9856474 * n;
      const g = (357.528 + 0.9856003 * n) * D2R;
      const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R;
      const eps = (23.439 - 0.0000004 * n) * D2R;
      return Math.asin(Math.sin(eps) * Math.sin(lam)) / D2R;
    };
    const dps = defaultDatePositions(2027);
    expect(dps.map((d) => d.label)).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    // 0.25 deg: the kernel uses the leap-cycle mean (up to a quarter of a day, 0.1 deg of declination), still far below the 1+ degree a month off by one would cost
    dps.forEach((d, i) => expect(Math.abs(d.declinationDeg - decOf(i + 1))).toBeLessThan(0.25));
    const ir = renderShepherd(base);
    const holes = ir.entities.filter((e) => e.provenance.kind === 'pegHole');
    holes.forEach((e, i) => expect(Math.abs(e.provenance.declinationDeg! - decOf(i + 1))).toBeLessThan(0.25));
    // hole heights follow offsetMm: a column lowered by 7 mm has its hole 7 mm lower and its marks 7 mm lower
    const r = resolved({ ...base, datePositions: [{ label: 'a', declinationDeg: 10 }, { label: 'b', declinationDeg: 10, offsetMm: 7 }] });
    expect(r.columns[1]!.pegZMm).toBeCloseTo(r.columns[0]!.pegZMm - 7, 12);
    expect(hourMark(r, 1, 0.3)![1]).toBeCloseTo(hourMark(r, 0, 0.3)![1] - 7, 9);
  });
});

describe('shepherd audit: the orientation convention of the README, with literal numbers', () => {
  it('seen from outside, x grows to the right: from the north side facing south, the right-hand side is west', () => {
    const r = resolved(base);
    const R = r.radiusMm;
    // cylinderAzimuth 0: the left edge (x = 0) faces north, the point is on the north side at (0, +R)
    const p0 = unrollToCylinder(r, [0, 10], 0);
    expect(p0[0]).toBeCloseTo(0, 9);
    expect(p0[1]).toBeCloseTo(R, 9);
    // a quarter turn along the pattern moves to the viewer's right = west (negative east coordinate)
    const p1 = unrollToCylinder(r, [(Math.PI / 2) * R, 10], 0);
    expect(p1[0]).toBeCloseTo(-R, 9);
    expect(p1[1]).toBeCloseTo(0, 9);
    // the outward compass azimuth at that point is 270 deg (west) = 0 - x/R modulo a turn
    const az = pegAzimuth({ ...r, columns: [{ ...r.columns[0]!, xMm: (Math.PI / 2) * R }] }, 0, 0);
    expect(Math.sin(az)).toBeCloseTo(-1, 9);
    expect(Math.cos(az)).toBeCloseTo(0, 9);
  });
});
