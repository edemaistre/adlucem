/**
 * Skeptical-audit tests for the analemmatic dial (docs/gates/EXTRAS-AUDIT.md). They close three gaps left by analemmatic.test.ts:
 *  - the month ticks were only compared with the declination stored on themselves (a month off by one passed);
 *  - the stake-out date table reused the kernel's own declinations and its sign was never checked;
 *  - the drawn ellipse and hour points were never checked in the southern hemisphere (the sign of b).
 */
import { describe, expect, it } from 'vitest';
import { renderAnalemmatic, stakeOutTable, type AnalemmaticParams } from './index.ts';

const D2R = Math.PI / 180;

/** Independent low-precision Sun declination (Astronomical Almanac formula, about 0.01 deg), not the astro package. */
function almanacDeclinationDeg(year: number, month: number, day: number, hourUtc: number): number {
  const n = (Date.UTC(year, month - 1, day, hourUtc) - Date.UTC(2000, 0, 1, 12)) / 86400000;
  const L = 280.46 + 0.9856474 * n;
  const g = (357.528 + 0.9856003 * n) * D2R;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R;
  const eps = (23.439 - 0.0000004 * n) * D2R;
  return Math.asin(Math.sin(eps) * Math.sin(lam)) / D2R;
}

/** Sun direction in ENU by rotating the equatorial triad (a construction different from conventions.md section 4). */
function oracleSun(lat: number, dec: number, h: number): [number, number, number] {
  const a = [0, Math.cos(lat), Math.sin(lat)];
  const m = [0, -Math.sin(lat), Math.cos(lat)];
  const w = [-1, 0, 0];
  const c = Math.cos(dec);
  return [0, 1, 2].map((i) => c * Math.cos(h) * m[i]! + c * Math.sin(h) * w[i]! + Math.sin(dec) * a[i]!) as [number, number, number];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

describe('analemmatic audit: date scale against an independent declination', () => {
  const params: AnalemmaticParams = { latitudeDeg: 45, semiMajorMm: 2000, gnomonHeightMm: 1500, year: 2026 };

  it('the 12 month ticks carry the declination of the 1st of that month (label, ISO date and angle), within 0.2 deg of the almanac formula', () => {
    const ir = renderAnalemmatic(params);
    const ticks = ir.entities.filter((e) => e.provenance.kind === 'dateTick');
    expect(ticks.length).toBe(12);
    for (let m = 1; m <= 12; m++) {
      const t = ticks.find((e) => e.provenance.dateIso === `2026-${String(m).padStart(2, '0')}-01`);
      expect(t, `month ${m}`).toBeDefined();
      expect(t!.provenance.label.startsWith(`1 ${MONTHS[m - 1]!} `)).toBe(true);
      const want = almanacDeclinationDeg(2026, m, 1, 12);
      expect(Math.abs(t!.provenance.declinationDeg! - want)).toBeLessThan(0.2);
      if (t!.type !== 'polyline') throw new Error('tick is a polyline');
      // position on the meridian, north positive: y = a cos(lat) tan(declination from the almanac)
      expect(Math.abs(t!.points[0]![1] - params.semiMajorMm * Math.cos(45 * D2R) * Math.tan(want * D2R))).toBeLessThan(0.2 * D2R * params.semiMajorMm * 2);
    }
  });

  it('the stake-out date table matches the almanac declination and puts northern summer dates NORTH of the centre (positive y), in both hemispheres', () => {
    for (const lat of [48.85, -33.9]) {
      const r = stakeOutTable({ latitudeDeg: lat, semiMajorMm: 4000, gnomonHeightMm: 1800, year: 2026 });
      if (!r.ok) throw new Error('valid');
      for (const d of r.table.dates) {
        const [, mo, da] = d.dateIso.split('-').map(Number) as [number, number, number];
        const want = almanacDeclinationDeg(2026, mo, da, 12);
        // solstices and equinoxes are at their instant, not at noon: the date matches within a day (0.5 deg near an equinox)
        expect(Math.abs(d.declinationDeg - want)).toBeLessThan(0.6);
        const expectY = 4000 * Math.cos(lat * D2R) * Math.tan(d.declinationDeg * D2R);
        expect(Math.abs(d.yMm - expectY)).toBeLessThan(0.02); // the table rounds the declination to 1e-4 deg
      }
      const jun = r.table.dates.find((d) => d.label === 'Jun solstice')!;
      const dec = r.table.dates.find((d) => d.label === 'Dec solstice')!;
      expect(jun.yMm).toBeGreaterThan(0);
      expect(dec.yMm).toBeLessThan(0);
      expect(jun.declinationDeg).toBeGreaterThan(23.3);
      expect(dec.declinationDeg).toBeLessThan(-23.3);
    }
  });
});

describe('analemmatic audit: southern hemisphere drawing', () => {
  it('the drawn hour points and ellipse satisfy the physical shadow-line rule at latitude -33.9 (sign of the north-south semi-axis)', () => {
    const p: AnalemmaticParams = { latitudeDeg: -33.9, semiMajorMm: 3000, gnomonHeightMm: 1750, hourStepMinutes: 60, firstHour: 6, lastHour: 18 };
    const lat = -33.9 * D2R;
    const ir = renderAnalemmatic(p);
    const pts = ir.entities.filter((e) => e.provenance.kind === 'hourPoint');
    expect(pts.length).toBe(13);
    for (const dDeg of [-20, 0, 15, 23]) {
      const dec = dDeg * D2R;
      const foot: [number, number] = [0, 3000 * Math.cos(lat) * Math.tan(dec)];
      for (const e of pts) {
        if (e.type !== 'circle') throw new Error('circle');
        const h = (e.provenance.hours! - 12) * 15 * D2R;
        const s = oracleSun(lat, dec, h);
        if (s[2] < 0.1) continue;
        // ray cast of the stick tip (height 1750): shadow direction from the foot
        const k = 1750 / s[2];
        const dx = -k * s[0];
        const dy = -k * s[1];
        const len = Math.hypot(dx, dy);
        const dist = Math.abs((e.center[0] - foot[0]) * dy - (e.center[1] - foot[1]) * dx) / len;
        expect(dist).toBeLessThan(1e-6 * 3000);
        expect(((e.center[0] - foot[0]) * dx + (e.center[1] - foot[1]) * dy) / len).toBeGreaterThan(0);
      }
    }
    // noon point of the southern dial lies south of the centre: (0, a sin(lat)), and the ellipse passes through it
    const noon = pts.find((e) => e.provenance.hours === 12)!;
    if (noon.type !== 'circle') throw new Error('circle');
    expect(noon.center[1]).toBeCloseTo(3000 * Math.sin(lat), 9);
    expect(noon.center[1]).toBeLessThan(0);
    const ell = ir.entities.find((e) => e.provenance.kind === 'hourEllipse')!;
    if (ell.type !== 'polyline') throw new Error('polyline');
    for (const [x, y] of ell.points) expect(Math.abs((x / 3000) ** 2 + (y / (3000 * Math.sin(lat))) ** 2 - 1)).toBeLessThan(1e-9);
    expect(ell.points.some(([x, y]) => Math.abs(x) < 1e-9 && y < -1500)).toBe(true);
    expect(ell.points.some(([x, y]) => Math.abs(x) < 1e-6 && y > 1500)).toBe(true);
  });
});
