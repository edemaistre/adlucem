import { describe, expect, it } from 'vitest';
import {
  equationOfTimeSeconds, sunDirectionEnu, sunDirectionFromHourAngle, createIntlTimeZoneProvider, declinationAndEotForDate, leapCycleDrift, wrapPi,
  sunHourAngleRad, greenwichSiderealTimeRad, instantFromGregorian, sunApparent,
} from './index.ts';

const R2D = 180 / Math.PI;

describe('astro API contract (Phase 1 bodies)', () => {
  it('equation of time has the conventional sign: Sun ahead in early November, behind in mid February', () => {
    expect(equationOfTimeSeconds(Date.UTC(2026, 10, 3, 12))).toBeGreaterThan(16 * 60);
    expect(equationOfTimeSeconds(Date.UTC(2026, 1, 11, 12))).toBeLessThan(-14 * 60);
  });
  it('sun direction is a unit vector and the Sun is in the south at local noon in the northern hemisphere', () => {
    const lon = 0.1;
    const t0 = Date.UTC(2026, 5, 21, 12) - (lon * 12 / Math.PI) * 3.6e6 - equationOfTimeSeconds(Date.UTC(2026, 5, 21, 12)) * 1000;
    const s = sunDirectionEnu(t0, 0.8, lon);
    expect(Math.hypot(...s)).toBeCloseTo(1, 12);
    expect(Math.abs(s[0])).toBeLessThan(0.001);
    expect(s[1]).toBeLessThan(0);
  });
  it('H > 0 puts the Sun in the west; H < 0 in the east', () => {
    expect(sunDirectionFromHourAngle(0.8, 0.1, 0.5)[0]).toBeLessThan(0);
    expect(sunDirectionFromHourAngle(0.8, 0.1, -0.5)[0]).toBeGreaterThan(0);
  });
  it('sunDirectionFromHourAngle follows conventions.md section 4 at the poles and equator', () => {
    const up = sunDirectionFromHourAngle(Math.PI / 2, Math.PI / 2, 0);
    expect(up[2]).toBeCloseTo(1, 12);
    const eq = sunDirectionFromHourAngle(0, 0, 0);
    expect(eq).toEqual([-0, 0, 1]);
  });
  it('wrapPi maps to (-pi, pi]', () => {
    expect(wrapPi(Math.PI)).toBe(Math.PI);
    expect(wrapPi(-Math.PI)).toBe(Math.PI);
    expect(wrapPi(3 * Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(wrapPi(0.5)).toBe(0.5);
    expect(wrapPi(-7)).toBeCloseTo(-7 + 2 * Math.PI, 12);
  });
  it('hour angle shifts one for one with longitude and by 15 degrees per hour', () => {
    const t = Date.UTC(2026, 0, 15, 9);
    expect(wrapPi(sunHourAngleRad(t, 0.4) - sunHourAngleRad(t, 0))).toBeCloseTo(0.4, 12);
    expect(wrapPi(sunHourAngleRad(t + 3.6e6, 0) - sunHourAngleRad(t, 0)) * R2D).toBeCloseTo(15, 1);
  });
  it('greenwich sidereal time is in [0, 2pi)', () => {
    for (const t of [0, -1e12, 1e12]) {
      const g = greenwichSiderealTimeRad(t);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThan(2 * Math.PI);
    }
  });
  it('Intl zone provider: Europe/Paris is UTC+1 in January and UTC+2 in July, standard offset 60', () => {
    const p = createIntlTimeZoneProvider();
    expect(p.utcOffsetMinutes('Europe/Paris', Date.UTC(2026, 0, 15))).toBe(60);
    expect(p.utcOffsetMinutes('Europe/Paris', Date.UTC(2026, 6, 15))).toBe(120);
    expect(p.standardOffsetMinutes('Europe/Paris', Date.UTC(2026, 6, 15))).toBe(60);
    expect(p.standardOffsetMinutes('Australia/Sydney', Date.UTC(2026, 0, 15))).toBe(600);
    expect(p.utcOffsetMinutes('Asia/Kolkata', Date.UTC(2026, 0, 15))).toBe(330);
  });
  it('declinationAndEotForDate: solstice declination near 23.44 degrees, mean 23.43 to 23.44', () => {
    expect((declinationAndEotForDate(2026, 6, 21).declinationRad * 180) / Math.PI).toBeCloseTo(23.44, 1);
  });
  it('declinationAndEotForDate equals the direct kernel value at 12:00 UTC', () => {
    const d = declinationAndEotForDate(2026, 11, 3);
    const t = instantFromGregorian(2026, 11, 3, 12);
    expect(d.declinationRad).toBe(sunApparent(t).declinationRad);
    expect(d.equationOfTimeSeconds).toBe(equationOfTimeSeconds(t));
  });
  it('leap cycle mean is the average of four single years and the drift report is consistent', () => {
    const mean = declinationAndEotForDate(2024, 3, 1, 'leapCycleMean');
    const drift = leapCycleDrift(2024, 3, 1);
    const sumDec = drift.years.reduce((s, y) => s + y.declinationRad, 0) / 4;
    expect(mean.declinationRad).toBeCloseTo(sumDec, 14);
    expect(drift.mean).toEqual(mean);
    expect(drift.years).toHaveLength(4);
    expect(drift.spread.declinationRad).toBeGreaterThanOrEqual(drift.maxDeviation.declinationRad);
    // Declination near the equinox drifts by up to about 6 hours of the Sun's motion (0.4 degree per day) within a leap cycle.
    expect(drift.spread.declinationRad * R2D).toBeGreaterThan(0.05);
    expect(drift.spread.declinationRad * R2D).toBeLessThan(0.3);
    expect(drift.spread.equationOfTimeSeconds).toBeGreaterThan(5);
    expect(drift.spread.equationOfTimeSeconds).toBeLessThan(60);
  });
  it('29 February is read as 28 February in common years and never throws', () => {
    const a = declinationAndEotForDate(2023, 2, 29);
    const b = declinationAndEotForDate(2023, 2, 28);
    expect(a).toEqual(b);
    expect(Number.isFinite(declinationAndEotForDate(2024, 2, 29, 'leapCycleMean').equationOfTimeSeconds)).toBe(true);
  });
});
