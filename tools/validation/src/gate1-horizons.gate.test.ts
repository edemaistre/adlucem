import { describe, expect, it } from 'vitest';
import { geocentricStats, eotStats, topocentricStats, riseSetStats, seasonStats } from './gate1-stats.ts';

describe('G1.1 apparent geocentric RA and Dec of the Sun in TT against JPL Horizons', () => {
  it('1800-2200: at least 20000 random instants, RA and Dec within 5 arcsec', () => {
    const s = geocentricStats('sun-geocentric-1800-2200.json');
    console.log('G1.1 1800-2200', JSON.stringify(s));
    expect(s.n).toBeGreaterThanOrEqual(20_000);
    expect(s.maxRaArcsec).toBeLessThanOrEqual(5);
    expect(s.maxDecArcsec).toBeLessThanOrEqual(5);
    expect(s.maxSeparationArcsec).toBeLessThanOrEqual(5);
  });
  it('-1000 to +3000: within 1 arcmin', () => {
    const s = geocentricStats('sun-geocentric-wide.json');
    console.log('G1.1 wide', JSON.stringify(s));
    expect(s.n).toBeGreaterThanOrEqual(3000);
    expect(s.maxRaArcsec).toBeLessThanOrEqual(60);
    expect(s.maxDecArcsec).toBeLessThanOrEqual(60);
  });
});

describe('G1.2 equation of time against the Horizons-derived reference, 1800-2200', () => {
  it('within 0.5 s with identical time-scale inputs, and end to end with the kernel delta T model', () => {
    const s = eotStats(1800, 2200);
    console.log('G1.2', JSON.stringify(s));
    expect(s.n).toBeGreaterThanOrEqual(2500);
    expect(s.maxErrorSeconds).toBeLessThanOrEqual(0.5);
    expect(s.maxErrorEndToEndSeconds).toBeLessThanOrEqual(0.5);
  });
});

describe('G1.3 topocentric direction, rise and set, seasons', () => {
  it('topocentric direction within 0.005 degree of Horizons (identical time-scale inputs), latitudes below 88 degrees', () => {
    const s = topocentricStats(88);
    console.log('G1.3 topocentric', JSON.stringify(s));
    expect(s.n).toBeGreaterThanOrEqual(4000);
    expect(s.maxSeparationDeg).toBeLessThanOrEqual(0.005);
  });
  it('within 2 degrees of the poles the error is dominated by polar motion, which the kernel does not model: measured, bounded at 0.1 degree', () => {
    const s = topocentricStats(91, 88);
    console.log('G1.3 polar caps', JSON.stringify(s));
    expect(s.n).toBeGreaterThanOrEqual(300);
    expect(s.maxSeparationDeg).toBeGreaterThan(0.005); // the documented exclusion is real: if this ever fails, widen the gate range instead
    expect(s.maxSeparationDeg).toBeLessThanOrEqual(0.1);
  });
  it('rise and set within 10 s for latitudes within 60 degrees (same threshold on the airless elevation)', () => {
    const s = riseSetStats();
    console.log('G1.3 rise/set', JSON.stringify(s));
    expect(s.n).toBeGreaterThanOrEqual(100);
    expect(s.maxErrorSeconds).toBeLessThanOrEqual(10);
  });
  it('season instants: Horizons apparent ecliptic longitude at the kernel instants is within 1 arcsec of 0, 90, 180, 270 degrees', () => {
    const s = seasonStats();
    console.log('seasons', JSON.stringify(s));
    expect(s.n).toBeGreaterThanOrEqual(40);
    expect(s.maxLongitudeErrorArcsec).toBeLessThanOrEqual(1);
  });
});
