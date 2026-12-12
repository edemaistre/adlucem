import { describe, expect, it } from 'vitest';
import { geocentricStats, eotStats, topocentricStats, riseSetStats, seasonStats, refractionStats } from './gate1-stats.ts';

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

describe('G1.3 topocentric direction, rise and set, seasons, refraction', () => {
  // Reference: JPL Horizons airless apparent azimuth and elevation, identical time-scale inputs (Horizons delta T and UT1 - UTC), the kernel's own IERS polar
  // motion. Fixtures: sun-topocentric.json (46 sites, 1900-2100) and sun-topocentric-polar.json (48 sites with |latitude| >= 80 degrees, 70 instants each).
  it('all latitudes below 88 degrees, all instants 1900-2100: within 0.005 degree (regression of the former test, now with 5,750 samples instead of 4,000)', () => {
    const s = topocentricStats(88);
    console.log('G1.3 topocentric below 88', JSON.stringify(s));
    expect(s.n).toBeGreaterThanOrEqual(5000);
    expect(s.maxSeparationDeg).toBeLessThanOrEqual(0.005);
  });
  it('inside the IERS data (1962 to 2026-11), |latitude| below 89.9 degrees: within 0.005 degree', () => {
    const s = topocentricStats(89.9, 0, 'inside');
    console.log('G1.3 inside the data, below 89.9', JSON.stringify(s));
    expect(s.n).toBeGreaterThanOrEqual(3000);
    expect(s.maxSeparationDeg).toBeLessThanOrEqual(0.005);
  });
  it('inside the IERS data, 1972 on, |latitude| 89.9 to 89.98 degrees: within 0.005 degree (a pole offset of 0.03 arcsec is 0.005 degree here)', () => {
    const s = topocentricStats(89.98, 89.9, 'inside', ['general', 'polar'], 'kernel', 1972);
    console.log('G1.3 inside the data, 89.9 to 89.98', JSON.stringify(s));
    expect(s.n).toBeGreaterThanOrEqual(150);
    expect(s.maxSeparationDeg).toBeLessThanOrEqual(0.005);
  });
  it('outside the IERS data (polar motion 0 before 1962, last value after 2026-11), |latitude| below 89 degrees: within 0.005 degree', () => {
    const s = topocentricStats(89, 0, 'outside');
    console.log('G1.3 outside the data, below 89', JSON.stringify(s));
    expect(s.n).toBeGreaterThanOrEqual(3000);
    expect(s.maxSeparationDeg).toBeLessThanOrEqual(0.005);
  });
  it('polar motion is what closes the polar caps: without it the 89.5 to 89.98 degree band is out by more than 0.05 degree, with it within 0.005', () => {
    const off = topocentricStats(89.98, 89.5, 'inside', ['general', 'polar'], 'off', 1972);
    const on = topocentricStats(89.98, 89.5, 'inside', ['general', 'polar'], 'kernel', 1972);
    console.log('G1.3 polar motion off / on', JSON.stringify({ off, on }));
    expect(off.maxSeparationDeg).toBeGreaterThan(0.05);
    expect(on.maxSeparationDeg).toBeLessThanOrEqual(0.005);
  });
  it('remaining exclusion, within 0.02 degree (2.2 km) of a pole: the elevation is within 0.005 degree everywhere; the azimuth is not reproducible (bounded and measured, see error budget section 4)', () => {
    // Azimuth at 1 m from the pole is set by the pole position to 3 mas; the IERS C04 and the Horizons pole differ by up to 0.03 arcsec, so the azimuth differs
    // by up to 0.04 degree at 89.99 and is undefined at 90. Not within the 0.005 degree limit: declared exclusion, replaced the former exclusion above 88 degrees.
    const caps = topocentricStats(90.0001, 89.98, 'all');
    const capsData = topocentricStats(89.9999, 89.98, 'inside', ['general', 'polar'], 'kernel', 1972);
    console.log('G1.3 within 0.02 degree of a pole', JSON.stringify({ caps, capsData }));
    expect(caps.n).toBeGreaterThanOrEqual(250);
    expect(caps.maxElevationDeg).toBeLessThanOrEqual(0.005);
    expect(capsData.maxSeparationDeg).toBeGreaterThan(0.005); // the exclusion is real: if this fails, drop it
    expect(capsData.maxSeparationDeg).toBeLessThanOrEqual(0.06);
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
  it('refraction: Saemundsson at 1010 hPa and 10 degrees C against the Horizons refraction (REFRACTED minus AIRLESS elevation), 238 instants at altitudes 0.17 to 59.4 degrees, within 0.2 arcsec', () => {
    // Measured: constant difference of 0.116 arcsec (spread 6e-6 arcsec), so Horizons uses the same functional form. The limit 0.2 arcsec is the measured
    // maximum 0.116 with a margin of 1.7; Horizons prints the elevation to 1e-9 degree. This checks the implementation against the JPL model, not the real
    // atmosphere (docs/error-budget.md section 5).
    const s = refractionStats();
    console.log('refraction', JSON.stringify(s));
    expect(s.n).toBeGreaterThanOrEqual(200);
    expect(s.minAltitudeDeg).toBeLessThan(1);
    expect(s.maxAltitudeDeg).toBeGreaterThan(55);
    expect(s.maxHorizonsRefractionArcsec).toBeGreaterThan(1000); // the sample reaches the horizon, where refraction is about 1650 arcsec
    expect(s.maxErrorArcsec).toBeLessThanOrEqual(0.2);
    expect(s.errorSpreadArcsec).toBeLessThanOrEqual(0.001);
  });
});
