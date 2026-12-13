/**
 * Oracle tests of the equatorial ring. Every expected value comes from oracle.ts (brute-force ray cast of the Sun through the rod or the
 * pinhole onto the band cylinder) and not from the formulas of geometry.ts. Tolerance: 1e-9 of the pattern size (2 pi R) as ordered.
 */
import { describe, expect, it } from 'vitest';
import { checkInvariants, serializeIR, type ClipRegion, type Entity } from '@adlucem/drawing';
import { declinationAndEotForDate, sunDirectionEnu, sunHourAngleRad } from '@adlucem/astro';
import { mulberry32 } from '../../../test/helpers.ts';
import {
  apertureHeightForDeclination, bandToEnu, equinoxBlackoutDays, renderEquatorialRing, renderEquatorialRingDetailed, simulateEquatorialRing,
  simulateEquatorialRingAt, unrollToBand, validateEquatorialRingParams, type EquatorialRingParams,
} from './index.ts';
import {
  axisEnu, bandLitOnShadowLine, bisectEdge, castPinhole, castRod, originDir, sigmaOf, sunByAltAz, viewerMap, type RingGeom, type V3,
} from './oracle.ts';

type Poly = Extract<Entity, { type: 'polyline' }>;
const TWO_PI = 2 * Math.PI;
const D2R = Math.PI / 180;
const wrapLen = (d: number, len: number): number => {
  let x = d % len;
  if (x > len / 2) x -= len;
  else if (x < -len / 2) x += len;
  return x;
};
const polys = (ir: { entities: Entity[] }, prefix: string): Poly[] => ir.entities.filter((e): e is Poly => e.type === 'polyline' && e.id.startsWith(prefix));
const region = (R: number, w: number): ClipRegion => ({ kind: 'rect', minX: -Math.PI * R, minY: -w / 2, maxX: Math.PI * R, maxY: w / 2 });
const report: Record<string, number> = {};
const reportMm: Record<string, number> = {};
const track = (name: string, err: number): void => {
  report[name] = Math.max(report[name] ?? 0, err);
};

function randomRod(rnd: () => number): EquatorialRingParams {
  const lat = (rnd() * 2 - 1) * 80;
  const R = 30 + rnd() * 90;
  return { latitudeDeg: lat, radiusMm: R, widthMm: R * (0.15 + rnd() * 0.6), reading: 'rod', firstHour: 4, lastHour: 20 };
}
function randomPinhole(rnd: () => number): EquatorialRingParams {
  const lat = (rnd() * 2 - 1) * 80;
  const R = 30 + rnd() * 90;
  const w = R * (1 + rnd() * 1.2);
  return { latitudeDeg: lat, radiusMm: R, widthMm: w, reading: 'pinhole', apertureHourAngleDeg: (rnd() * 2 - 1) * 60, apertureHeightMm: (rnd() * 2 - 1) * w * 0.25, apertureDiameterMm: 1.5 };
}
const geom = (p: EquatorialRingParams): RingGeom => ({ latDeg: p.latitudeDeg, R: p.radiusMm, w: p.widthMm });

describe('equatorial ring: rod reading (a)', () => {
  it('hour marks are at the ray-cast shadow of the rod, both hemispheres', () => {
    const rnd = mulberry32(11);
    let n = 0;
    let skippedNoShadow = 0;
    for (let c = 0; c < 80; c++) {
      const prm = randomRod(rnd);
      const g = geom(prm);
      const ir = renderEquatorialRing(prm);
      const o = originDir(g, 'rod', 0);
      const a = axisEnu(prm.latitudeDeg);
      const len = TWO_PI * g.R;
      for (const mark of polys(ir, 'hour-')) {
        const h = mark.provenance.hours!;
        const dec = (rnd() * 2 - 1) * 23.5;
        const sun = sunByAltAz(prm.latitudeDeg, dec, (h - 12) * 15);
        // Scan the rod for a point that is lit and whose shadow lands on the band (none exists around the equinox: skip then).
        const L = prm.widthMm! / 2 + g.R * Math.tan(24 * D2R);
        let hit: V3 | null = null;
        for (let i = 0; i <= 400 && !hit; i++) {
          const c0 = castRod(g, sun, -L + (2 * L * i) / 400);
          if (c0.lit && c0.hit && Math.abs(c0.hit[0] * a[0] + c0.hit[1] * a[1] + c0.hit[2] * a[2]) <= g.w / 2) hit = c0.hit;
        }
        if (!hit) {
          skippedNoShadow++;
          continue;
        }
        const [x] = viewerMap(hit, o, a, sigmaOf(prm.latitudeDeg), g.R);
        const err = Math.abs(wrapLen(x - mark.points[0]![0], len)) / len;
        track('rod hour marks (x, fraction of 2 pi R)', err);
        expect(err).toBeLessThanOrEqual(1e-9);
        n++;
      }
    }
    expect(n).toBeGreaterThan(1000);
    expect(skippedNoShadow).toBeLessThan(n / 3);
  });

  it('the mark is 15 degrees of arc per hour: adjacent full hours are R pi/12 apart', () => {
    const prm: EquatorialRingParams = { latitudeDeg: 47, radiusMm: 80, widthMm: 30, reading: 'rod' };
    const m = polys(renderEquatorialRing(prm), 'hour-').filter((e) => e.provenance.family === 'hour');
    for (let i = 1; i < m.length; i++) expect(Math.abs(m[i]!.points[0]![0] - m[i - 1]!.points[0]![0])).toBeCloseTo((80 * Math.PI) / 12, 9);
    const s = polys(renderEquatorialRing({ ...prm, latitudeDeg: -47 }), 'hour-').filter((e) => e.provenance.family === 'hour');
    expect(s[0]!.points[0]![0] > s[s.length - 1]!.points[0]![0]).toBe(true); // afternoon to the left in the southern hemisphere
    expect(m[0]!.points[0]![0] < m[m.length - 1]!.points[0]![0]).toBe(true); // afternoon to the right in the northern hemisphere
  });

  it('the visible part of the rod shadow (lit rod point, shadow on the band) agrees with simulate over random sun positions', () => {
    const rnd = mulberry32(12);
    let n = 0;
    let skipped = 0;
    for (let c = 0; c < 60; c++) {
      const prm = randomRod(rnd);
      const g = geom(prm);
      const L = prm.widthMm! / 2 + prm.radiusMm * Math.tan(24 * D2R);
      const a = axisEnu(prm.latitudeDeg);
      const o = originDir(g, 'rod', 0);
      const sg = sigmaOf(prm.latitudeDeg);
      for (let k = 0; k < 60; k++) {
        const dec = (rnd() * 2 - 1) * 23.5;
        const H = (rnd() * 2 - 1) * 180;
        const zr = (rnd() * 2 - 1) * L;
        const t = g.R * Math.tan(dec * D2R);
        const sun = sunByAltAz(prm.latitudeDeg, dec, H);
        const cast = castRod(g, sun, zr);
        const hitZ = cast.hit ? cast.hit[0] * a[0] + cast.hit[1] * a[1] + cast.hit[2] * a[2] : 0;
        const margin = Math.min(Math.abs(Math.abs(zr + t) - g.w / 2), Math.abs(Math.abs(hitZ) - g.w / 2), Math.abs(Math.abs(zr) - L));
        if (margin < 1e-7) {
          skipped++;
          continue;
        }
        const oracleVisible = cast.lit && cast.hit !== null && Math.abs(hitZ) <= g.w / 2;
        const st = simulateEquatorialRing(prm, dec * D2R, H * D2R);
        expect(st.ok).toBe(true);
        if (!st.ok) continue;
        let predicted = false;
        if (st.rodShadow && cast.hit) {
          const [x, y] = viewerMap(cast.hit, o, a, sg, g.R);
          predicted = y >= st.rodShadow.yMinMm && y <= st.rodShadow.yMaxMm;
          if (predicted) track('rod shadow x vs simulate (mm/2 pi R)', Math.abs(wrapLen(x - st.rodShadow.xMm, TWO_PI * g.R)) / (TWO_PI * g.R));
        }
        expect(predicted).toBe(oracleVisible);
        n++;
      }
    }
    expect(n).toBeGreaterThan(3000);
    expect(skipped).toBeLessThan(50);
  });

  it('date lines are the edge of the lit strip on the rod shadow line (bisection on the ray cast)', () => {
    const rnd = mulberry32(13);
    let n = 0;
    for (let c = 0; c < 40; c++) {
      const prm = { ...randomRod(rnd), widthMm: 0 };
      prm.widthMm = prm.radiusMm * (0.5 + rnd() * 0.5);
      const g = geom(prm);
      const sg = sigmaOf(prm.latitudeDeg);
      const ir = renderEquatorialRing(prm);
      for (const line of polys(ir, 'date-').filter((e) => e.provenance.kind === 'declination')) {
        const dec = line.provenance.declinationDeg!;
        const H = (rnd() * 2 - 1) * 180;
        const sun = sunByAltAz(prm.latitudeDeg, dec, H);
        const z = bisectEdge((zz) => bandLitOnShadowLine(g, sun, zz), g.w);
        expect(z).not.toBeNull();
        const err = Math.abs(sg * z! - line.points[0]![1]) / (TWO_PI * g.R);
        track('rod date lines (y, fraction of 2 pi R)', err);
        expect(err).toBeLessThanOrEqual(1e-9);
        n++;
      }
    }
    expect(n).toBeGreaterThan(100);
  });

  it('documents the unlit sectors: lit strip length is min(w, 2 R |tan d|) and zero at the equinox; blackout days match the ray cast', () => {
    const prm: EquatorialRingParams = { latitudeDeg: 45, radiusMm: 60, widthMm: 40, reading: 'rod', minLitMm: 2 };
    const g = geom(prm);
    let worst = 0;
    for (let dec = -24; dec <= 24; dec += 0.25) {
      const sun = sunByAltAz(45, dec, 30);
      const N = 4000;
      let lit = 0;
      for (let i = 0; i < N; i++) if (bandLitOnShadowLine(g, sun, -g.w / 2 + ((i + 0.5) * g.w) / N)) lit++;
      const measured = (lit / N) * g.w;
      const expected = Math.min(g.w, 2 * g.R * Math.abs(Math.tan(dec * D2R)));
      worst = Math.max(worst, Math.abs(measured - expected));
      expect(Math.abs(measured - expected)).toBeLessThanOrEqual((2 * g.w) / N + 1e-9);
    }
    reportMm['rod lit strip length, sweep (mm)'] = worst;
    const days = equinoxBlackoutDays(prm, 2026);
    expect(Array.isArray(days)).toBe(true);
    const set = new Set(days as string[]);
    expect(set.size).toBeGreaterThan(0);
    let checked = 0;
    for (let m = 1; m <= 12; m++) {
      for (let d = 1; d <= new Date(Date.UTC(2026, m, 0)).getUTCDate(); d++) {
        const dec = declinationAndEotForDate(2026, m, d, 'noonUtc').declinationRad / D2R;
        const sun = sunByAltAz(45, dec, 10);
        const edge = bisectEdge((zz) => bandLitOnShadowLine(g, sun, zz), g.w);
        const stripMm = edge === null ? (Math.abs(dec) < 1e-9 ? 0 : g.w) : dec > 0 ? g.w / 2 - edge : edge + g.w / 2;
        if (Math.abs(stripMm - 2) < 1e-6) continue;
        expect(set.has(`2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`)).toBe(stripMm < 2);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(360);
  });

  it('omits the blackout date lines and says so', () => {
    const r = renderEquatorialRingDetailed({ latitudeDeg: 45, radiusMm: 60, widthMm: 40, reading: 'rod', minLitMm: 2 });
    expect(r.info!.omitted.some((o) => o.reason.startsWith('blackout'))).toBe(true);
    expect(r.info!.rodBlackoutDeclinationDeg).toBeCloseTo(Math.atan(2 / 120) / D2R, 12);
  });
});

describe('equatorial ring: pinhole reading (b)', () => {
  it('hour marks, light spot and date curves agree with the ray cast through the aperture (x and y)', () => {
    const rnd = mulberry32(21);
    let nMarks = 0;
    let nCurve = 0;
    for (let c = 0; c < 60; c++) {
      const prm = randomPinhole(rnd);
      const g = geom(prm);
      const sg = sigmaOf(prm.latitudeDeg);
      const a = axisEnu(prm.latitudeDeg);
      const Hp = prm.apertureHourAngleDeg!;
      const o = originDir(g, 'pinhole', Hp);
      const len = TWO_PI * g.R;
      const ir = renderEquatorialRing(prm);
      for (const mark of polys(ir, 'hour-')) {
        const h = mark.provenance.hours!;
        const dec = (rnd() * 2 - 1) * 23.5;
        const sun = sunByAltAz(prm.latitudeDeg, dec, (h - 12) * 15);
        const { hit } = castPinhole(g, sun, Hp, prm.apertureHeightMm!);
        expect(hit).not.toBeNull();
        const [x, y] = viewerMap(hit!, o, a, sg, g.R);
        const err = Math.abs(wrapLen(x - mark.points[0]![0], len)) / len;
        track('pinhole hour marks (x, fraction of 2 pi R)', err);
        expect(err).toBeLessThanOrEqual(1e-9);
        const st = simulateEquatorialRing(prm, dec * D2R, (h - 12) * 15 * D2R);
        if (st.ok && st.spotMm) {
          track('pinhole simulate spot (fraction of 2 pi R)', Math.max(Math.abs(wrapLen(st.spotMm[0] - x, len)), Math.abs(st.spotMm[1] - y)) / len);
          expect(Math.abs(st.spotMm[1] - y) / len).toBeLessThanOrEqual(1e-9);
          expect(Math.abs(wrapLen(st.spotMm[0] - x, len)) / len).toBeLessThanOrEqual(1e-9);
        }
        nMarks++;
      }
      for (const curve of polys(ir, 'date-').filter((e) => e.provenance.kind === 'declination')) {
        const dec = curve.provenance.declinationDeg!;
        for (const [px, py] of curve.points) {
          const H = px / (2 * sg * g.R) / D2R + Hp; // inverse of the x relation, itself checked by the hour marks above
          const sun = sunByAltAz(prm.latitudeDeg, dec, H);
          const { hit } = castPinhole(g, sun, Hp, prm.apertureHeightMm!);
          expect(hit).not.toBeNull();
          const [x, y] = viewerMap(hit!, o, a, sg, g.R);
          const err = Math.max(Math.abs(wrapLen(x - px, len)), Math.abs(y - py)) / len;
          track('pinhole date curves (x and y, fraction of 2 pi R)', err);
          expect(err).toBeLessThanOrEqual(1e-9);
          nCurve++;
        }
      }
    }
    expect(nMarks).toBeGreaterThan(500);
    expect(nCurve).toBeGreaterThan(2000);
  });

  it('is lit only when the Sun is on the outer side of the aperture and the spot lands on the band (classification vs ray cast)', () => {
    const rnd = mulberry32(22);
    const counts = { lit: 0, behind: 0, off: 0 };
    for (let c = 0; c < 50; c++) {
      const prm = randomPinhole(rnd);
      const g = geom(prm);
      const a = axisEnu(prm.latitudeDeg);
      for (let k = 0; k < 80; k++) {
        const dec = (rnd() * 2 - 1) * 23.5;
        const H = (rnd() * 2 - 1) * 180;
        const sun = sunByAltAz(prm.latitudeDeg, dec, H);
        const { hit } = castPinhole(g, sun, prm.apertureHourAngleDeg!, prm.apertureHeightMm!);
        const st = simulateEquatorialRing(prm, dec * D2R, H * D2R);
        if (!st.ok) throw new Error('invalid');
        if (hit === null) {
          expect(st.reason === 'sunBehindAperture' || st.reason === 'sunBelowHorizon').toBe(true);
          expect(st.geometryLit).toBe(false);
          counts.behind++;
          continue;
        }
        const hz = hit[0] * a[0] + hit[1] * a[1] + hit[2] * a[2];
        if (Math.abs(Math.abs(hz) - g.w / 2) < 1e-7) continue;
        expect(st.geometryLit).toBe(Math.abs(hz) <= g.w / 2);
        if (Math.abs(hz) <= g.w / 2) counts.lit++;
        else {
          expect(st.reason).toBe('spotOffBand');
          counts.off++;
        }
      }
    }
    expect(counts.lit).toBeGreaterThan(300);
    expect(counts.behind).toBeGreaterThan(300);
    expect(counts.off).toBeGreaterThan(100);
  });

  it('the aperture lets light through for exactly half of the hour angles (|H - Hp| < 90 deg)', () => {
    const prm: EquatorialRingParams = { latitudeDeg: 30, radiusMm: 50, widthMm: 100, reading: 'pinhole', apertureHourAngleDeg: 20 };
    const g = geom(prm);
    let mismatches = 0;
    for (let H = -179.9; H < 180; H += 0.1) {
      const { hit } = castPinhole(g, sunByAltAz(30, 10, H), 20, 0);
      const expected = Math.abs(((H - 20 + 540) % 360) - 180) < 90;
      if ((hit !== null) !== expected && Math.abs(Math.abs(((H - 20 + 540) % 360) - 180) - 90) > 0.05) mismatches++;
    }
    expect(mismatches).toBe(0);
  });

  it('summer is at the bottom and winter at the top in both hemispheres (noon spot at the solstices, ray cast)', () => {
    for (const lat of [45, -35, 10, -10]) {
      const prm: EquatorialRingParams = { latitudeDeg: lat, radiusMm: 50, widthMm: 100, reading: 'pinhole' };
      const g = geom(prm);
      const a = axisEnu(lat);
      const o = originDir(g, 'pinhole', 0);
      const yOf = (dec: number): number => {
        const { hit } = castPinhole(g, sunByAltAz(lat, dec, 0), 0, 0);
        return viewerMap(hit!, o, a, sigmaOf(lat), g.R)[1];
      };
      const summerDec = lat >= 0 ? 23.44 : -23.44;
      expect(yOf(summerDec)).toBeLessThan(yOf(-summerDec));
      const ir = renderEquatorialRing(prm);
      const win = ir.entities.find((e) => e.id === 'side-winter') as Extract<Entity, { type: 'text' }>;
      const sum = ir.entities.find((e) => e.id === 'side-summer') as Extract<Entity, { type: 'text' }>;
      expect(win.position[1]).toBeGreaterThan(sum.position[1]);
    }
  });

  it('analemma points lie on the drawn analemma (mean noon, daily declination and equation of time from the astronomy kernel)', () => {
    const rnd = mulberry32(23);
    for (const reading of ['pinhole', 'rod'] as const) {
      let checked = 0;
      for (let c = 0; c < 6; c++) {
        const prm: EquatorialRingParams = reading === 'pinhole' ? { ...randomPinhole(rnd), apertureHourAngleDeg: 0 } : { ...randomRod(rnd), widthMm: 0 };
        if (reading === 'rod') prm.widthMm = prm.radiusMm * 0.9;
        const g = geom(prm);
        const a = axisEnu(prm.latitudeDeg);
        const sg = sigmaOf(prm.latitudeDeg);
        const o = originDir(g, reading, 0);
        const lines = polys(renderEquatorialRing(prm), 'analemma-');
        const len = TWO_PI * g.R;
        for (let day = 1; day <= 28; day += 3) {
          for (const month of [1, 3, 5, 7, 9, 11]) {
            const r = declinationAndEotForDate(2026, month, day, 'leapCycleMean');
            const dec = r.declinationRad / D2R;
            const H = (r.equationOfTimeSeconds / 3600) * 15;
            const sun = sunByAltAz(prm.latitudeDeg, dec, H);
            let pt: [number, number] | null = null;
            if (reading === 'pinhole') {
              const { hit } = castPinhole(g, sun, 0, prm.apertureHeightMm!);
              if (hit) pt = viewerMap(hit, o, a, sg, g.R);
            } else {
              const cast = castRod(g, sun, 0).hit ?? castRod(g, sun, g.w).hit;
              const z = bisectEdge((zz) => bandLitOnShadowLine(g, sun, zz), g.w);
              if (cast && z !== null && 2 * g.R * Math.abs(Math.tan(dec * D2R)) >= 1) pt = [viewerMap(cast, o, a, sg, g.R)[0], sg * z];
            }
            if (!pt || Math.abs(pt[1]) > g.w / 2 - 1e-6 || Math.abs(pt[0]) > Math.PI * g.R - 1e-6) continue;
            let best = Infinity;
            for (const l of lines) {
              for (let i = 0; i + 1 < l.points.length; i++) {
                const [ax, ay] = l.points[i]!;
                const [bx, by] = l.points[i + 1]!;
                const dx = bx - ax;
                const dy = by - ay;
                const t = Math.max(0, Math.min(1, ((pt[0] - ax) * dx + (pt[1] - ay) * dy) / (dx * dx + dy * dy || 1)));
                best = Math.min(best, Math.hypot(ax + t * dx - pt[0], ay + t * dy - pt[1]));
              }
            }
            track(`${reading} analemma (distance, fraction of 2 pi R)`, best / len);
            expect(best / len).toBeLessThanOrEqual(1e-9);
            checked++;
          }
        }
      }
      expect(checked).toBeGreaterThan(30);
    }
  });
});

describe('equatorial ring: pattern, 3D placement, API contract', () => {
  it('unrollToBand maps ray-cast hits to the viewer-map coordinates and bandToEnu inverts it', () => {
    const rnd = mulberry32(31);
    let n = 0;
    for (let c = 0; c < 60; c++) {
      const prm = c % 2 === 0 ? randomPinhole(rnd) : randomRod(rnd);
      const g = geom(prm);
      const a = axisEnu(prm.latitudeDeg);
      const Hp = prm.apertureHourAngleDeg ?? 0;
      const o = originDir(g, prm.reading, Hp);
      const len = TWO_PI * g.R;
      for (let k = 0; k < 20; k++) {
        const dec = (rnd() * 2 - 1) * 23.5;
        const H = Hp + (rnd() * 2 - 1) * 80;
        const sun = sunByAltAz(prm.latitudeDeg, dec, H);
        const hit = prm.reading === 'pinhole' ? castPinhole(g, sun, Hp, prm.apertureHeightMm!).hit : castRod(g, sun, 0).hit ?? castRod(g, sun, g.w).hit;
        if (!hit) continue;
        const [x, y] = viewerMap(hit, o, a, sigmaOf(prm.latitudeDeg), g.R);
        const u = unrollToBand(prm, hit);
        expect(u).not.toBeNull();
        const err = Math.max(Math.abs(wrapLen(u!.xMm - x, len)), Math.abs(u!.yMm - y)) / len;
        track('unrollToBand vs viewer map (fraction of 2 pi R)', err);
        expect(err).toBeLessThanOrEqual(1e-9);
        expect(Math.abs(u!.radialErrorMm)).toBeLessThan(1e-9 * g.R);
        const back = bandToEnu(prm, u!.xMm, u!.yMm)!;
        const dist = Math.hypot(back[0] - hit[0], back[1] - hit[1], back[2] - hit[2]) / g.R;
        track('bandToEnu round trip (fraction of R)', dist);
        expect(dist).toBeLessThanOrEqual(1e-9);
        n++;
      }
    }
    expect(n).toBeGreaterThan(300);
  });

  it('validation returns errors and never throws; bad input renders an empty IR', () => {
    const bad: unknown[] = [
      null, undefined, 3, 'x', {}, { latitudeDeg: NaN, radiusMm: 50, widthMm: 20, reading: 'rod' }, { latitudeDeg: 91, radiusMm: 50, widthMm: 20, reading: 'rod' },
      { latitudeDeg: 10, radiusMm: -1, widthMm: 20, reading: 'rod' }, { latitudeDeg: 10, radiusMm: 50, widthMm: 0, reading: 'rod' }, { latitudeDeg: 10, radiusMm: 50, widthMm: 20, reading: 'disc' },
      { latitudeDeg: 10, radiusMm: 50, widthMm: 20, reading: 'rod', firstHour: 9, lastHour: 8 },
      { latitudeDeg: 10, radiusMm: 50, widthMm: 20, reading: 'pinhole', apertureHeightMm: 30 },
      { latitudeDeg: 10, radiusMm: 50, widthMm: 20, reading: 'rod', analemmaMeanHours: [25] },
      { latitudeDeg: 10, radiusMm: 50, widthMm: 400, reading: 'rod' },
    ];
    for (const b of bad) {
      let errs: unknown[] = [];
      expect(() => (errs = validateEquatorialRingParams(b as EquatorialRingParams))).not.toThrow();
      expect(errs.length).toBeGreaterThan(0);
      let ir;
      expect(() => (ir = renderEquatorialRing(b as EquatorialRingParams))).not.toThrow();
      expect(ir!.entities.length).toBe(0);
      expect(renderEquatorialRingDetailed(b as EquatorialRingParams).ok).toBe(false);
      expect(unrollToBand(b as EquatorialRingParams, [0, 0, 0])).toBeNull();
      expect(simulateEquatorialRing(b as EquatorialRingParams, 0, 0).ok).toBe(false);
    }
    const good: EquatorialRingParams = { latitudeDeg: 10, radiusMm: 50, widthMm: 20, reading: 'rod' };
    expect(simulateEquatorialRing(good, NaN, 0).ok).toBe(false);
    expect(simulateEquatorialRing(good, Math.PI / 2, 0).ok).toBe(false);
    expect(unrollToBand(good, [NaN, 0, 0])).toBeNull();
    expect(validateEquatorialRingParams(good)).toEqual([]);
  });

  it('passes the IR invariants checker (finite, unique ids, provenance, inside the band outline) for both readings and hemispheres', () => {
    const rnd = mulberry32(41);
    for (let c = 0; c < 40; c++) {
      const prm = c % 2 === 0 ? randomPinhole(rnd) : randomRod(rnd);
      if (c % 5 === 0) prm.analemmaMeanHours = [9, 12, 15];
      const ir = renderEquatorialRing(prm);
      expect(ir.entities.length).toBeGreaterThan(10);
      const v = checkInvariants(ir, region(prm.radiusMm, prm.widthMm));
      expect(v).toEqual([]);
      expect(new Set(ir.entities.map((e) => e.layer)).size).toBeGreaterThanOrEqual(5);
      expect(ir.bounds).toEqual([-Math.PI * prm.radiusMm, -prm.widthMm / 2, Math.PI * prm.radiusMm, prm.widthMm / 2]);
    }
    // Aperture at an off-seam hour angle and a default pinhole sit on the seam as arcs.
    const ir = renderEquatorialRing({ latitudeDeg: 48, radiusMm: 60, widthMm: 80, reading: 'pinhole' });
    expect(polys(ir, 'aperture-').length).toBe(2);
    expect(checkInvariants(ir, region(60, 80))).toEqual([]);
  });

  it('is deterministic: canonical serialisation is byte identical across runs and for equal parameters', () => {
    for (const reading of ['rod', 'pinhole'] as const) {
      const prm: EquatorialRingParams = { latitudeDeg: -33.9, radiusMm: 70, widthMm: reading === 'rod' ? 30 : 110, reading, analemmaMeanHours: [10, 12] };
      const s1 = serializeIR(renderEquatorialRing(prm));
      const s2 = serializeIR(renderEquatorialRing({ ...prm }));
      const s3 = serializeIR(renderEquatorialRing(JSON.parse(JSON.stringify(prm)) as EquatorialRingParams));
      expect(s1).toBe(s2);
      expect(s1).toBe(s3);
      expect(s1.length).toBeGreaterThan(1000);
    }
  });

  it('simulate at an instant equals simulate at the declination and hour angle of the astronomy kernel; helper slider height centres the noon spot', () => {
    const prm: EquatorialRingParams = { latitudeDeg: 45, radiusMm: 60, widthMm: 40, reading: 'rod' };
    const t = Date.UTC(2026, 5, 21, 10, 0, 0);
    const lon = 5;
    const s = sunDirectionEnu(t, 45 * D2R, lon * D2R);
    const a = axisEnu(45);
    const dec = Math.asin(s[0] * a[0] + s[1] * a[1] + s[2] * a[2]);
    const direct = simulateEquatorialRing(prm, dec, sunHourAngleRad(t, lon * D2R));
    expect(simulateEquatorialRingAt(prm, lon, t)).toEqual(direct);
    const R = 60;
    const dd = 20;
    const zh = apertureHeightForDeclination(R, dd * D2R);
    const pin: EquatorialRingParams = { latitudeDeg: 45, radiusMm: R, widthMm: 80, reading: 'pinhole', apertureHeightMm: zh, apertureDiameterMm: 1 };
    const g = geom(pin);
    const { hit } = castPinhole(g, sunByAltAz(45, dd, 0), 0, zh);
    const mid = viewerMap(hit as V3, originDir(g, 'pinhole', 0), a, 1, R)[1];
    expect(Math.abs(mid)).toBeLessThan(1e-9 * TWO_PI * R);
  });

  it('prints the measured agreement', () => {
    console.log('EQUATORIAL RING ORACLE AGREEMENT (max over all samples)', JSON.stringify({ ...report, ...reportMm }, null, 1));
    for (const v of Object.values(report)) expect(v).toBeLessThanOrEqual(1e-9);
  });
});
