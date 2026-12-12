import { describe, expect, it } from 'vitest';
import { equationOfTimeSeconds, sunDirectionEnu, sunDirectionFromHourAngle, createIntlTimeZoneProvider, declinationAndEotForDate } from './index.ts';

describe('astro API contract (low-precision bodies)', () => {
  it('equation of time has the conventional sign: Sun ahead in early November, behind in mid February', () => {
    expect(equationOfTimeSeconds(Date.UTC(2026, 10, 3, 12))).toBeGreaterThan(14 * 60);
    expect(equationOfTimeSeconds(Date.UTC(2026, 1, 11, 12))).toBeLessThan(-12 * 60);
  });
  it('sun direction is a unit vector and the Sun is in the south at local noon in the northern hemisphere', () => {
    const lon = 0.1;
    // near local apparent noon at longitude lon: UTC noon minus lon/15 hours, corrected by EoT
    const t0 = Date.UTC(2026, 5, 21, 12) - (lon * 12 / Math.PI) * 3.6e6 - equationOfTimeSeconds(Date.UTC(2026, 5, 21, 12)) * 1000;
    const s = sunDirectionEnu(t0, 0.8, lon);
    expect(Math.hypot(...s)).toBeCloseTo(1, 12);
    expect(Math.abs(s[0])).toBeLessThan(0.01);
    expect(s[1]).toBeLessThan(0);
  });
  it('H > 0 puts the Sun in the west', () => {
    expect(sunDirectionFromHourAngle(0.8, 0.1, 0.5)[0]).toBeLessThan(0);
  });
  it('Intl zone provider: Europe/Paris is UTC+1 in January and UTC+2 in July, standard offset 60', () => {
    const p = createIntlTimeZoneProvider();
    expect(p.utcOffsetMinutes('Europe/Paris', Date.UTC(2026, 0, 15))).toBe(60);
    expect(p.utcOffsetMinutes('Europe/Paris', Date.UTC(2026, 6, 15))).toBe(120);
    expect(p.standardOffsetMinutes('Europe/Paris', Date.UTC(2026, 6, 15))).toBe(60);
  });
  it('declinationAndEotForDate: solstice declination near 23.44 degrees', () => {
    expect((declinationAndEotForDate(2026, 6, 21).declinationRad * 180) / Math.PI).toBeCloseTo(23.44, 1);
  });
});
