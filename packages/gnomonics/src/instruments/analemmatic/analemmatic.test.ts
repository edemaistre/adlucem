/**
 * Oracle tests of the horizontal analemmatic dial.
 * Oracle: a physical ray cast written here. The Sun direction is built by rotating the equatorial triad into the
 * horizon frame (a different construction from the closed form in conventions.md section 4); every point of a
 * vertical stick is cast along the Sun ray onto the ground plane z = 0 by a ray-plane intersection.
 */
import { describe, expect, it } from 'vitest';
import { checkInvariants, serializeIR } from '@adlucem/drawing';
import { sunApparent, instantFromGregorian } from '@adlucem/astro';
import { mulberry32 } from '../../../test/helpers.ts';
import {
  declinationAtOffset, gnomonOffsetMm, hourPoint, renderAnalemmatic, simulateShadow, stakeOutTable, tipHeightMm, tryRenderAnalemmatic, validateAnalemmatic,
  type AnalemmaticParams,
} from './index.ts';

const D2R = Math.PI / 180;
type V3 = [number, number, number];

/** Oracle Sun direction in ENU: equatorial triad (meridian-equator point m, west w, pole a) rotated to the horizon. */
function oracleSun(latRad: number, decRad: number, hRad: number): V3 {
  const a: V3 = [0, Math.cos(latRad), Math.sin(latRad)];
  const m: V3 = [0, -Math.sin(latRad), Math.cos(latRad)]; // point of the equator on the meridian (south side for latitude > 0)
  const w: V3 = [-1, 0, 0]; // west
  const c = Math.cos(decRad);
  return [0, 1, 2].map((i) => c * Math.cos(hRad) * m[i]! + c * Math.sin(hRad) * w[i]! + Math.sin(decRad) * a[i]!) as V3;
}

/** Physical cast of a stick point (x, y, z) towards the Sun onto z = 0. Null when the Sun is not above the horizon. */
function castToGround(p: V3, s: V3): [number, number] | null {
  if (!(s[2] > 1e-12)) return null;
  // The ray leaves the stick point away from the Sun: p - u s, and meets the ground where p_z - u s_z = 0.
  const u = p[2] / s[2];
  return [p[0] - u * s[0], p[1] - u * s[1]];
}

const sizeOf = (p: { semiMajorMm: number }): number => p.semiMajorMm;

describe('analemmatic oracle: physical ray cast of a vertical stick', () => {
  it('the shadow line of the stick passes through the hour point (random places, dates, hours, both hemispheres)', () => {
    const rnd = mulberry32(20261213);
    let worst = 0;
    let n = 0;
    for (let i = 0; i < 8000; i++) {
      const lat = (rnd() < 0.5 ? 1 : -1) * (2 + rnd() * 80);
      const dec = (rnd() * 2 - 1) * 23.5 * D2R;
      const hRad = (rnd() * 2 - 1) * Math.PI * 0.99;
      const params = { latitudeDeg: lat, semiMajorMm: 500 + rnd() * 4000, gnomonHeightMm: 100 + rnd() * 3000 };
      const a = params.semiMajorMm;
      const s = oracleSun(lat * D2R, dec, hRad);
      if (s[2] < 0.05) continue; // Sun at least about 3 degrees up, the shadow stays inside a sane range
      // Foot position from the date scale formula under test.
      const foot: V3 = [0, gnomonOffsetMm(params, dec), 0];
      const tip = castToGround([foot[0], foot[1], params.gnomonHeightMm], s)!;
      const mid = castToGround([foot[0], foot[1], params.gnomonHeightMm / 2], s)!;
      const dx = tip[0] - foot[0];
      const dy = tip[1] - foot[1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-6 * a) continue; // Sun at the zenith: no shadow direction
      // the stick's shadow is a straight segment from the foot (mid point lies on it)
      expect(Math.abs((mid[0] - foot[0]) * dy - (mid[1] - foot[1]) * dx) / len / a).toBeLessThan(1e-12);
      // the reading: the hour point of this hour angle (ellipse formula under test)
      const hp = hourPoint(params, hRad);
      const dist = Math.abs((hp[0] - foot[0]) * dy - (hp[1] - foot[1]) * dx) / len;
      // and it lies ahead of the foot in the shadow direction
      const ahead = ((hp[0] - foot[0]) * dx + (hp[1] - foot[1]) * dy) / len;
      expect(ahead).toBeGreaterThan(0);
      worst = Math.max(worst, dist / sizeOf(params));
      n++;
    }
    expect(n).toBeGreaterThan(3000);
    console.log(`analemmatic line oracle: ${n} samples, worst distance / a = ${worst.toExponential(3)}`);
    expect(worst).toBeLessThanOrEqual(1e-9);
  });

  it('with the stick height g = a s_z / cos(d) the shadow of the tip lands exactly on the hour point', () => {
    const rnd = mulberry32(777);
    let worst = 0;
    let n = 0;
    for (let i = 0; i < 3000; i++) {
      const lat = (rnd() < 0.5 ? 1 : -1) * (3 + rnd() * 80);
      const dec = (rnd() * 2 - 1) * 23.5 * D2R;
      const hRad = (rnd() * 2 - 1) * Math.PI * 0.99;
      const base = { latitudeDeg: lat, semiMajorMm: 1000 + rnd() * 3000 };
      const s = oracleSun(lat * D2R, dec, hRad);
      if (s[2] < 0.05) continue;
      const g = tipHeightMm(base, dec, hRad);
      expect(g).not.toBeNull();
      const tip = castToGround([0, gnomonOffsetMm(base, dec), g!], s)!;
      const hp = hourPoint(base, hRad);
      worst = Math.max(worst, Math.hypot(tip[0] - hp[0], tip[1] - hp[1]) / base.semiMajorMm);
      n++;
    }
    console.log(`analemmatic tip oracle: ${n} samples, worst distance / a = ${worst.toExponential(3)}`);
    expect(worst).toBeLessThanOrEqual(1e-9);
  });

  it('simulateShadow agrees with the ray cast (tip shadow position) and reports a null reading residual below 1e-9 a', () => {
    const rnd = mulberry32(31337);
    let worstTip = 0;
    let worstRes = 0;
    let n = 0;
    for (let i = 0; i < 2000; i++) {
      const lat = (rnd() < 0.5 ? 1 : -1) * (3 + rnd() * 80);
      const dec = (rnd() * 2 - 1) * 23.5 * D2R;
      const hRad = (rnd() * 2 - 1) * Math.PI;
      const params = { latitudeDeg: lat, semiMajorMm: 2000, gnomonHeightMm: 1700 };
      const s = oracleSun(lat * D2R, dec, hRad);
      const st = simulateShadow(params, dec, hRad);
      if (s[2] <= 1e-9) {
        expect(st.sunlit).toBe(false);
        expect(st.tipShadow).toBeNull();
        continue;
      }
      expect(st.sunlit).toBe(true);
      const ref = castToGround([0, gnomonOffsetMm(params, dec), params.gnomonHeightMm], s)!;
      worstTip = Math.max(worstTip, Math.hypot(st.tipShadow![0] - ref[0], st.tipShadow![1] - ref[1]) / params.semiMajorMm);
      if (st.readingResidualMm !== null) worstRes = Math.max(worstRes, st.readingResidualMm / params.semiMajorMm);
      n++;
    }
    console.log(`simulateShadow: ${n} samples, worst tip error / a = ${worstTip.toExponential(3)}, worst reading residual / a = ${worstRes.toExponential(3)}`);
    expect(worstTip).toBeLessThanOrEqual(1e-9);
    expect(worstRes).toBeLessThanOrEqual(1e-9);
  });

  it('the hour points lie on the ellipse x^2/a^2 + y^2/b^2 = 1 with b = a sin(latitude), and the date scale inverts', () => {
    const rnd = mulberry32(5);
    for (let i = 0; i < 500; i++) {
      const lat = (rnd() < 0.5 ? 1 : -1) * (2 + rnd() * 80);
      const params = { latitudeDeg: lat, semiMajorMm: 800 + rnd() * 2000 };
      const b = params.semiMajorMm * Math.sin(lat * D2R);
      const h = rnd() * 2 * Math.PI;
      const [x, y] = hourPoint(params, h);
      expect(Math.abs((x / params.semiMajorMm) ** 2 + (y / b) ** 2 - 1)).toBeLessThan(1e-12);
      const dec = (rnd() * 2 - 1) * 23.5 * D2R;
      expect(declinationAtOffset(params, gnomonOffsetMm(params, dec))).toBeCloseTo(dec, 12);
    }
  });
});

describe('analemmatic date scale (astronomy kernel)', () => {
  const params: AnalemmaticParams = { latitudeDeg: 45, semiMajorMm: 2000, gnomonHeightMm: 1500, year: 2026 };
  const ir = renderAnalemmatic(params);

  it('solstice and equinox marks match a brute-force daily scan of the apparent declination', () => {
    // Independent: scan every 6 hours of 2026, take the extrema and the zero crossing of the apparent declination.
    let max = -Infinity, min = Infinity;
    const t0 = instantFromGregorian(2026, 1, 1, 0);
    for (let k = 0; k < 365 * 4; k++) {
      const d = sunApparent(t0 + k * 6 * 3_600_000).declinationRad;
      max = Math.max(max, d);
      min = Math.min(min, d);
    }
    const mark = (label: string) => ir.entities.find((e) => e.provenance.kind === 'solstice' || e.provenance.kind === 'equinox' ? e.provenance.label.startsWith(label) : false)!;
    const jun = mark('Jun solstice').provenance.declinationDeg! * D2R;
    const dec = mark('Dec solstice').provenance.declinationDeg! * D2R;
    // a 6-hour scan misses the true extremum by < 1e-5 rad (declination is flat there)
    expect(Math.abs(jun - max)).toBeLessThan(1e-5);
    expect(Math.abs(dec - min)).toBeLessThan(1e-5);
    // equinox declination: the Sun's ecliptic latitude is below 1 arcsec, so |declination| < 1e-4 deg at the crossing of longitude 0 or 180
    expect(Math.abs(mark('Mar equinox').provenance.declinationDeg!)).toBeLessThan(1e-3);
    expect(Math.abs(mark('Sep equinox').provenance.declinationDeg!)).toBeLessThan(1e-3);
    console.log(`date scale: solstice vs scan ${Math.abs(jun - max).toExponential(2)} rad, ${Math.abs(dec - min).toExponential(2)} rad; equinox |dec| ${Math.abs(mark('Mar equinox').provenance.declinationDeg!).toExponential(2)} deg`);
  });

  it('every date mark sits at y = a cos(lat) tan(declination)', () => {
    const marks = ir.entities.filter((e) => e.provenance.kind === 'dateTick' || e.provenance.kind === 'solstice' || e.provenance.kind === 'equinox');
    expect(marks.length).toBe(16);
    for (const e of marks) {
      if (e.type !== 'polyline') throw new Error('mark is a polyline');
      const y = e.points[0]![1];
      const want = params.semiMajorMm * Math.cos(45 * D2R) * Math.tan(e.provenance.declinationDeg! * D2R);
      expect(Math.abs(y - want)).toBeLessThan(1e-9);
    }
  });
});

describe('analemmatic IR', () => {
  const cases: AnalemmaticParams[] = [
    { latitudeDeg: 45, semiMajorMm: 2000, gnomonHeightMm: 1500 },
    { latitudeDeg: -33.9, semiMajorMm: 3000, gnomonHeightMm: 1750, firstHour: 5, lastHour: 19, hourStepMinutes: 30 },
    { latitudeDeg: 12, semiMajorMm: 800, gnomonHeightMm: 300, year: 2030, monthMarks: false, construction: false, hourLabels: false },
    { latitudeDeg: 68, semiMajorMm: 1200, gnomonHeightMm: 900, firstHour: 0, lastHour: 24, hourStepMinutes: 120 },
  ];

  it('passes the IR invariants against its own outline, with provenance and the expected layers', () => {
    for (const p of cases) {
      const ir = renderAnalemmatic(p);
      const [x0, y0, x1, y1] = ir.bounds;
      const v = checkInvariants(ir, { kind: 'rect', minX: x0, minY: y0, maxX: x1, maxY: y1 });
      expect(v).toEqual([]);
      const layers = new Set(ir.entities.map((e) => e.layer));
      for (const l of ['hours', 'declination', 'furniture', 'text', 'cut', 'engrave'] as const) expect(layers.has(l)).toBe(true);
      expect(ir.entities.every((e) => e.provenance.kind.length > 0 && e.provenance.label.length > 0)).toBe(true);
      expect(ir.entities.some((e) => e.provenance.kind === 'meridian')).toBe(true);
    }
    // the optional construction layer
    expect(new Set(renderAnalemmatic(cases[0]!).entities.map((e) => e.layer)).has('construction')).toBe(true);
    expect(new Set(renderAnalemmatic(cases[2]!).entities.map((e) => e.layer)).has('construction')).toBe(false);
  });

  it('is deterministic: canonical serialisation identical across runs', () => {
    for (const p of cases) expect(serializeIR(renderAnalemmatic(p))).toBe(serializeIR(renderAnalemmatic({ ...p })));
  });

  it('hour points in the IR equal the ellipse formula, with labels on whole hours and a 12 at the meridian', () => {
    const p = cases[0]!;
    const ir = renderAnalemmatic(p);
    const pts = ir.entities.filter((e) => e.provenance.kind === 'hourPoint');
    expect(pts.length).toBe(13);
    for (const e of pts) {
      if (e.type !== 'circle') throw new Error('circle');
      const h = (e.provenance.hours! - 12) * 15 * D2R;
      expect(Math.abs(e.center[0] - p.semiMajorMm * Math.sin(h))).toBeLessThan(1e-9);
      expect(Math.abs(e.center[1] - p.semiMajorMm * Math.sin(45 * D2R) * Math.cos(h))).toBeLessThan(1e-9);
    }
    const labels = ir.entities.filter((e) => e.type === 'text' && e.provenance.kind === 'hourLabel').map((e) => (e.type === 'text' ? e.text : ''));
    expect(labels).toEqual(['6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18']);
  });
});

describe('analemmatic validation and stake-out', () => {
  it('bad input returns errors and never throws', () => {
    const bad: unknown[] = [
      { latitudeDeg: 0, semiMajorMm: 1000, gnomonHeightMm: 1000 },
      { latitudeDeg: 95, semiMajorMm: 1000, gnomonHeightMm: 1000 },
      { latitudeDeg: 45, semiMajorMm: -1, gnomonHeightMm: 1000 },
      { latitudeDeg: 45, semiMajorMm: 1000, gnomonHeightMm: NaN },
      { latitudeDeg: 45, semiMajorMm: 1000, gnomonHeightMm: 1000, firstHour: 18, lastHour: 6 },
      { latitudeDeg: 45, semiMajorMm: 1000, gnomonHeightMm: 1000, hourStepMinutes: 0 },
      { latitudeDeg: 45, semiMajorMm: 1000, gnomonHeightMm: 1000, year: 1.5 },
      {},
      null,
    ];
    for (const b of bad) {
      const params = b as AnalemmaticParams;
      expect(validateAnalemmatic(params).length).toBeGreaterThan(0);
      const r = tryRenderAnalemmatic(params);
      expect(r.ok).toBe(false);
      expect(renderAnalemmatic(params).entities).toEqual([]);
      expect(stakeOutTable(params).ok).toBe(false);
    }
    expect(validateAnalemmatic({ latitudeDeg: 45, semiMajorMm: 1000, gnomonHeightMm: 1000 })).toEqual([]);
  });

  it('stake-out coordinates equal the physical cast hour points, the foci satisfy the string rule', () => {
    const params: AnalemmaticParams = { latitudeDeg: 48.85, semiMajorMm: 4000, gnomonHeightMm: 1800, hourStepMinutes: 30 };
    const r = stakeOutTable(params);
    if (!r.ok) throw new Error('valid');
    const t = r.table;
    expect(t.hours.length).toBe(25);
    const lat = 48.85 * D2R;
    // oracle: ray cast of a stick whose height is the tip height at the solstice sun; the tip lands on the table point
    let worst = 0;
    for (const h of t.hours) {
      const hRad = (h.hours - 12) * 15 * D2R;
      const dec = 10 * D2R;
      const s = oracleSun(lat, dec, hRad);
      const g = tipHeightMm(params, dec, hRad)!;
      const tip = castToGround([0, gnomonOffsetMm(params, dec), g], s)!;
      worst = Math.max(worst, Math.hypot(tip[0] - h.xMm, tip[1] - h.yMm));
      // string rule: distance to both foci sums to 2a
      const f = t.fociHalfDistanceMm;
      expect(Math.abs(Math.hypot(h.xMm - f, h.yMm) + Math.hypot(h.xMm + f, h.yMm) - 2 * t.semiMajorMm)).toBeLessThan(5e-3);
    }
    // table values are rounded to 0.001 mm
    expect(worst).toBeLessThan(1e-3);
    expect(t.dates.length).toBe(16);
    expect(t.dateScaleRangeMm[0]).toBeLessThan(0);
    expect(t.dateScaleRangeMm[1]).toBeGreaterThan(0);
    console.log(`stake-out: worst |table - ray cast tip| = ${worst.toExponential(3)} mm (table rounded to 1e-3 mm)`);
  });
});
