import { describe, expect, it } from 'vitest';
import {
  createEopModel, ut1MinusUtcSeconds, polarMotionArcsec, ut1MinusUtcUncertaintySeconds, ut1MinusUtcExtrapolationUncertaintySeconds, polarMotionUncertaintyArcsec,
  EOP_LAST_INSTANT, EOP_UT1_FIRST_INSTANT, EOP_POLAR_FIRST_INSTANT, UT1_UTC_BOUND_SECONDS, instantFromGregorian, taiMinusUtcSeconds, sunTopocentric,
  instantToJdUt1, instantToJdTt, jdTtToInstant, deltaTSeconds,
} from './index.ts';

const MS_DAY = 86_400_000;
const AS2R = Math.PI / 648000;

describe('createEopModel on synthetic series', () => {
  // UT1 - TAI of -10.2 s at 1972-01-01 (MJD 41317) falling by 0.001 s per day (TAI - UTC is 10 s until 1972-06-30), polar motion x = 0.1 + 0.001 k, y = -0.2 on a 4-day grid.
  const n = 30;
  const model = createEopModel({
    x: { startMjd: 37665, stepDays: 4, values: Array.from({ length: n }, (_, k) => 0.1 + 0.001 * k) },
    y: { startMjd: 37665, stepDays: 4, values: Array.from({ length: n }, () => -0.2) },
    ut1MinusTai: { startMjd: 41317, stepDays: 4, values: Array.from({ length: n }, (_, k) => -10.2 - 0.004 * k) },
  });
  const at = (mjd: number): number => (mjd - 40587) * MS_DAY;
  it('interpolates linearly, holds the last polar motion, is 0 before the data', () => {
    expect(model.polarMotionArcsec(at(37665))[0]).toBeCloseTo(0.1, 12);
    expect(model.polarMotionArcsec(at(37667))[0]).toBeCloseTo(0.1005, 12);
    expect(model.polarMotionArcsec(at(37665 + 4 * (n - 1)))[0]).toBeCloseTo(0.1 + 0.001 * (n - 1), 12);
    expect(model.polarMotionArcsec(at(37665 + 4 * (n - 1) + 1000))).toEqual([0.1 + 0.001 * (n - 1), -0.2]);
    expect(model.polarMotionArcsec(at(37664))).toEqual([0, 0]);
    expect(model.lastSampleMjd).toEqual({ ut1: 41317 + 4 * (n - 1), polar: 37665 + 4 * (n - 1) });
  });
  it('UT1 - UTC is UT1 - TAI plus the leap-second table (10 s in 1972), 0 before 1972, extrapolated with the secant and clamped to +-0.9 s', () => {
    expect(model.ut1MinusUtcSeconds(at(41317))).toBeCloseTo(-0.2, 12);
    expect(model.ut1MinusUtcSeconds(at(41319))).toBeCloseTo(-0.202, 12);
    expect(model.ut1MinusUtcSeconds(at(41316))).toBe(0);
    expect(model.ut1MinusUtcSeconds(at(41317 + 4 * (n - 1) + 40))).toBeCloseTo(-0.2 - 0.004 * (n - 1) - 0.04, 9);
    // far beyond the last sample the extrapolated value is clamped (no leap second is added by the model)
    const falling = createEopModel({ x: { startMjd: 41317, stepDays: 4, values: [0, 0] }, y: { startMjd: 41317, stepDays: 4, values: [0, 0] }, ut1MinusTai: { startMjd: 41317, stepDays: 4, values: [-9.9, -9.95] } });
    expect(falling.ut1MinusUtcSeconds(at(41317 + 4 + 100))).toBe(-UT1_UTC_BOUND_SECONDS); // 0.05 s - 0.0125 s per day over 100 days is -1.2 s, clamped
  });
  it('works with the minimum of two samples and with a rising UT1 - UTC clamped at +0.9 s', () => {
    const tiny = createEopModel({
      x: { startMjd: 41317, stepDays: 1, values: [0.1, 0.2] },
      y: { startMjd: 41317, stepDays: 1, values: [0.3, 0.3] },
      ut1MinusTai: { startMjd: 41317, stepDays: 1, values: [-9.5, -9.2] },
    });
    expect(tiny.ut1MinusUtcSeconds(at(41318))).toBeCloseTo(0.8, 12); // -9.2 + 10 s of TAI - UTC
    expect(tiny.ut1MinusUtcSeconds(at(41318) + 10 * MS_DAY)).toBe(UT1_UTC_BOUND_SECONDS);
  });
});

describe('packaged Earth orientation data', () => {
  it('UT1 - UTC is continuous apart from the +1 s step at leap seconds and always within the bound', () => {
    for (let t = EOP_UT1_FIRST_INSTANT + MS_DAY; t <= EOP_LAST_INSTANT + 400 * MS_DAY; t += 7 * MS_DAY + 12_345) {
      expect(Math.abs(ut1MinusUtcSeconds(t))).toBeLessThanOrEqual(UT1_UTC_BOUND_SECONDS);
      const step = (taiMinusUtcSeconds(t) ?? 0) - (taiMinusUtcSeconds(t - 1000) ?? 0);
      const jump = ut1MinusUtcSeconds(t) - ut1MinusUtcSeconds(t - 1000);
      expect(Math.abs(jump - step)).toBeLessThan(0.001);
    }
  });
  it('the Instant is read as UTC: UT1 = UTC + (UT1 - UTC), and TT is UT1 + delta T, which is TT = UTC + 32.184 + (TAI - UTC) in the leap era', () => {
    const t = instantFromGregorian(2020, 6, 1, 12);
    expect((instantToJdUt1(t) - 2440587.5) * 86400 - t / 1000).toBeCloseTo(ut1MinusUtcSeconds(t), 3);
    expect((instantToJdTt(t) - 2440587.5) * 86400 - t / 1000).toBeCloseTo(32.184 + 37, 3);
    expect(Math.abs(jdTtToInstant(instantToJdTt(t)) - t)).toBeLessThan(1);
    expect(Math.abs(jdTtToInstant(instantToJdTt(t, 69.3), 69.3) - t)).toBeLessThan(1);
    expect(deltaTSeconds(t)).toBeCloseTo(32.184 + 37 - ut1MinusUtcSeconds(t), 12);
  });
  it('uncertainties: 0 before 1962, 0.15 s for 1962 to 1972, 5 ms inside the data, growing to 1.8 s after it; polar motion 0.04 arcsec inside and 0.6 outside', () => {
    expect(ut1MinusUtcUncertaintySeconds(EOP_POLAR_FIRST_INSTANT - 1)).toBe(0);
    expect(ut1MinusUtcUncertaintySeconds(EOP_POLAR_FIRST_INSTANT)).toBe(0.15);
    expect(ut1MinusUtcUncertaintySeconds(EOP_UT1_FIRST_INSTANT)).toBe(0.005);
    expect(ut1MinusUtcUncertaintySeconds(EOP_LAST_INSTANT)).toBe(0.005);
    let prev = 0;
    for (let d = 0; d <= 2000; d += 10) {
      const u = ut1MinusUtcExtrapolationUncertaintySeconds(d);
      expect(u).toBeGreaterThanOrEqual(prev);
      prev = u;
    }
    expect(prev).toBe(1.8);
    expect(ut1MinusUtcUncertaintySeconds(EOP_LAST_INSTANT + 1000 * MS_DAY)).toBeGreaterThan(0.9);
    expect(polarMotionUncertaintyArcsec(instantFromGregorian(2000, 1, 1))).toBe(0.04);
    expect(polarMotionUncertaintyArcsec(instantFromGregorian(1950, 1, 1))).toBe(0.6);
    expect(polarMotionUncertaintyArcsec(EOP_LAST_INSTANT + MS_DAY)).toBe(0.6);
  });
  it('the pole stays within 0.7 arcsec of the origin over the data', () => {
    for (let t = EOP_POLAR_FIRST_INSTANT; t <= EOP_LAST_INSTANT; t += 30 * MS_DAY) expect(Math.hypot(...polarMotionArcsec(t))).toBeLessThan(0.7);
  });
});

describe('polar motion in the topocentric transform', () => {
  const t = instantFromGregorian(2010, 3, 15, 9);
  it('near the pole the azimuth moves by (x sin(lon) + y cos(lon)) / colatitude, the elevation does not move; explicit zero equals off', () => {
    const lat = (90 - 0.1) * (Math.PI / 180);
    const lon = 40 * (Math.PI / 180);
    const xp = 0.2;
    const yp = 0.3;
    const a = sunTopocentric(t, lat, lon, { polarMotionArcsec: [0, 0] });
    const b = sunTopocentric(t, lat, lon, { polarMotionArcsec: [xp, yp] });
    expect(sunTopocentric(t, lat, lon, { polarMotionArcsec: false })).toEqual(a);
    const expected = ((xp * Math.sin(lon) + yp * Math.cos(lon)) * AS2R) / (0.1 * (Math.PI / 180));
    let d = b.azimuthRad - a.azimuthRad;
    d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
    expect(d / expected).toBeGreaterThan(0.97);
    expect(d / expected).toBeLessThan(1.03);
    expect(Math.abs(b.altitudeRad - a.altitudeRad)).toBeLessThan(2 * AS2R);
  });
  it('at the exact pole the azimuth is finite with and without polar motion', () => {
    for (const pm of [false as const, [0, 0] as const, [0.2, 0.3] as const]) {
      const s = sunTopocentric(t, Math.PI / 2, 0.3, { polarMotionArcsec: pm });
      expect(Number.isFinite(s.azimuthRad) && Number.isFinite(s.hourAngleRad)).toBe(true);
    }
  });
  it('the default uses the IERS value at the instant', () => {
    const lat = 89.9 * (Math.PI / 180);
    const [x, y] = polarMotionArcsec(t);
    // the default reads the value at the UT1 Julian Date, which differs from the UTC Instant by under a second
    expect(sunTopocentric(t, lat, 0.7).azimuthRad).toBeCloseTo(sunTopocentric(t, lat, 0.7, { polarMotionArcsec: [x, y] }).azimuthRad, 7);
    expect(sunTopocentric(t, lat, 0.7).azimuthRad).not.toBeCloseTo(sunTopocentric(t, lat, 0.7, { polarMotionArcsec: false }).azimuthRad, 4);
  });
});
