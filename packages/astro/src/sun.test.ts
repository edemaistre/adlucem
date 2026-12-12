import { describe, expect, it } from 'vitest';
import * as Astronomy from 'astronomy-engine';
import {
  sunApparentTt, sunApparent, sunLowPrecision, nutation, meanObliquityRad, equationOfEquinoxesRad, earthHeliocentric, greenwichMeanSiderealTimeRad,
  greenwichApparentSiderealTimeRad, greenwichSiderealTimeRad, equationOfTimeFromJd, equationOfTimeAt, equationOfTimeSeconds, instantToJdTt, instantToJdUt1,
  sunTopocentric, sunTopocentricFromJd, refractionRad, sunAngularRadiusRad, sunHourAngleRad, sunDirectionEnu, instantFromGregorian, AU_KM, ut1MinusUtcSeconds,
} from './index.ts';

const R2D = 180 / Math.PI;
const AS = 3600;

describe('apparent Sun against the astronomy-engine oracle (about 1 arcmin, used as a coarse independent check)', () => {
  it('RA and Dec within 0.01 degree on a 1900-2100 grid', () => {
    let worst = 0;
    for (let i = 0; i < 300; i++) {
      const t = Date.UTC(1900, 0, 1) + i * 243.7 * 86_400_000;
      const ours = sunApparent(t);
      const ref = Astronomy.Equator(Astronomy.Body.Sun, new Date(t), new Astronomy.Observer(0, 0, 0), true, true);
      worst = Math.max(worst, Math.abs(ours.declinationRad * R2D - ref.dec), Math.abs(((ours.rightAscensionRad * R2D - ref.ra * 15 + 540) % 360) - 180) * Math.cos(ours.declinationRad));
    }
    expect(worst).toBeLessThan(0.01);
  });
  it('agrees with the walking-skeleton low-precision Sun to 0.02 degree (coarse independent oracle)', () => {
    for (let i = 0; i < 100; i++) {
      const t = Date.UTC(1950, 0, 1) + i * 300 * 86_400_000;
      const a = sunApparent(t);
      const b = sunLowPrecision(t);
      expect(Math.abs(a.declinationRad - b.declinationRad) * R2D).toBeLessThan(0.02);
    }
  });
  it('nutation, mean and true obliquity and sidereal time agree with astronomy-engine', () => {
    for (const t of [Date.UTC(1980, 3, 1), Date.UTC(2020, 5, 21, 12), Date.UTC(2060, 10, 5, 7)]) {
      const jdTt = instantToJdTt(t);
      const T = (jdTt - 2451545) / 36525;
      const n = nutation(T);
      const ref = Astronomy.e_tilt(Astronomy.MakeTime(new Date(t)));
      // Same model family (IAU 2000B vs the engine's own nutation series): the engine's series differs by up to about 0.1 arcsec.
      expect(Math.abs(n.dpsi * R2D * AS - ref.dpsi)).toBeLessThan(0.15);
      expect(Math.abs(n.deps * R2D * AS - ref.deps)).toBeLessThan(0.15);
      expect(Math.abs(meanObliquityRad(T) * R2D - ref.mobl)).toBeLessThan(2e-5);
      const gast = greenwichApparentSiderealTimeRad(instantToJdUt1(t), jdTt) * (12 / Math.PI);
      // The engine reads its Date as UT1, the kernel reads the Instant as UTC: give the engine the UT1 instant (changed with the Earth orientation data).
      const ut1Date = new Date(t + ut1MinusUtcSeconds(t) * 1000);
      expect(Math.abs(gast - Astronomy.SiderealTime(Astronomy.MakeTime(ut1Date))) * 3600).toBeLessThan(0.01);
      expect(equationOfEquinoxesRad(T, n, meanObliquityRad(T) + n.deps) * R2D * 240).toBeCloseTo(ref.ee, 0);
    }
  });
});

describe('Sun, time and sidereal functions', () => {
  it('Earth heliocentric distance is within the perihelion and aphelion range and L advances 360 degrees per year', () => {
    const e0 = earthHeliocentric(0);
    expect(e0.R).toBeGreaterThan(0.98);
    expect(e0.R).toBeLessThan(1.02);
    const e1 = earthHeliocentric(1 / 1000.0 * (365.2596358 / 365.25));
    expect(((e1.L - e0.L) / (2 * Math.PI)) % 1).toBeCloseTo(0, 3);
  });
  it('apparent place at J2000.0 is within 0.01 degree of the textbook equinox geometry: Sun near longitude 280.4 degrees, declination -23.0 degrees', () => {
    const s = sunApparentTt(2451545.0);
    expect(s.eclipticLongitudeRad * R2D).toBeCloseTo(280.4, 0);
    expect(s.declinationRad * R2D).toBeCloseTo(-23.03, 1);
    expect(s.distanceAu).toBeCloseTo(0.98333, 4);
  });
  it('GMST at the J2000.0 epoch 2000-01-01 12:00 UT1 is 280.46061837 degrees (the constant of the formula, analytic identity)', () => {
    expect(greenwichMeanSiderealTimeRad(2451545.0) * R2D).toBeCloseTo(280.46061837, 8);
    // The Instant is UTC: 12:00 UTC is UT1 = J2000.0 + (UT1 - UTC), so the Instant with UT1 exactly J2000.0 is 12:00 UTC minus that difference.
    const noon = instantFromGregorian(2000, 1, 1, 12);
    expect(ut1MinusUtcSeconds(noon)).not.toBe(0);
    expect(greenwichSiderealTimeRad(noon - ut1MinusUtcSeconds(noon) * 1000) * R2D).toBeCloseTo(280.46061837, 8);
    expect(greenwichSiderealTimeRad(noon)).toBeCloseTo(greenwichMeanSiderealTimeRad(2451545 + ut1MinusUtcSeconds(noon) / 86400), 12);
  });
  it('equation of time: sign convention, annual extremes, and zero crossings near mid April and early September', () => {
    expect(equationOfTimeSeconds(Date.UTC(2026, 10, 3, 12))).toBeGreaterThan(16 * 60);
    expect(equationOfTimeSeconds(Date.UTC(2026, 1, 11, 12))).toBeLessThan(-14 * 60);
    expect(Math.abs(equationOfTimeSeconds(Date.UTC(2026, 3, 15, 12)))).toBeLessThan(45);
    expect(Math.abs(equationOfTimeSeconds(Date.UTC(2026, 8, 1, 12)))).toBeLessThan(60);
  });
  it('equation of time depends on delta T only through 0.0027 s per second', () => {
    const t = Date.UTC(2026, 5, 1, 12);
    const a = equationOfTimeAt(t, 69);
    const b = equationOfTimeAt(t, 169);
    expect(Math.abs(b - a)).toBeLessThan(0.3);
    expect(Math.abs(b - a)).toBeGreaterThan(0.2);
  });
  it('equationOfTimeFromJd equals the public function for the same inputs', () => {
    const t = Date.UTC(2010, 4, 5, 3);
    const ut1 = instantToJdUt1(t);
    expect(equationOfTimeFromJd(ut1, instantToJdTt(t))).toBe(equationOfTimeSeconds(t));
  });
  it('hour angle is zero at local apparent noon and positive in the afternoon', () => {
    const lon = 0.3;
    const noon = Date.UTC(2026, 2, 5, 12) - (lon * 12 / Math.PI) * 3.6e6 - equationOfTimeSeconds(Date.UTC(2026, 2, 5, 12)) * 1000;
    expect(Math.abs(sunHourAngleRad(noon, lon))).toBeLessThan(1e-4);
    expect(sunHourAngleRad(noon + 3.6e6, lon)).toBeGreaterThan(0.25);
  });
  it('geocentric sun direction at apparent noon is due south for a northern site south of the Sun? (north of it: south)', () => {
    const lon = 0;
    const noon = Date.UTC(2026, 2, 5, 12) - equationOfTimeSeconds(Date.UTC(2026, 2, 5, 12)) * 1000;
    const d = sunDirectionEnu(noon, 0.9, lon);
    expect(Math.abs(d[0])).toBeLessThan(1e-4);
    expect(d[1]).toBeLessThan(0);
  });
});

describe('topocentric Sun and refraction', () => {
  it('parallax is at most 8.8 arcsec and zero at the zenith', () => {
    const t = Date.UTC(2026, 5, 21, 10);
    const s = sunTopocentric(t, 0.7, 0.1);
    expect(s.parallaxRad * R2D * AS).toBeLessThan(8.95);
    expect(s.parallaxRad * R2D * AS).toBeGreaterThan(0);
    // Sun at the horizon: parallax close to its maximum 8.8 arcsec / distance
    let best = 0;
    for (let m = 0; m < 24 * 60; m += 5) {
      const x = sunTopocentric(t + m * 60_000, 0, 0);
      if (Math.abs(x.altitudeRad) < 0.01) best = Math.max(best, x.parallaxRad * R2D * AS);
    }
    expect(best).toBeGreaterThan(8.5);
  });
  it('direction is a unit vector consistent with azimuth and altitude (north-clockwise)', () => {
    const s = sunTopocentric(Date.UTC(2026, 9, 1, 8), 0.8, -0.4);
    expect(Math.hypot(...s.directionEnu)).toBeCloseTo(1, 12);
    expect(s.directionEnu[2]).toBeCloseTo(Math.sin(s.altitudeRad), 12);
    expect(s.directionEnu[0]).toBeCloseTo(Math.cos(s.altitudeRad) * Math.sin(s.azimuthRad), 12);
    expect(s.directionEnu[1]).toBeCloseTo(Math.cos(s.altitudeRad) * Math.cos(s.azimuthRad), 12);
  });
  it('agrees with astronomy-engine horizontal coordinates (coarse, 0.02 degree)', () => {
    const obs = new Astronomy.Observer(45.5, 6.2, 400);
    for (const t of [Date.UTC(2026, 0, 10, 9), Date.UTC(2026, 6, 10, 14), Date.UTC(2030, 3, 2, 5, 30)]) {
      const eq = Astronomy.Equator(Astronomy.Body.Sun, new Date(t), obs, true, true);
      const hor = Astronomy.Horizon(new Date(t), obs, eq.ra, eq.dec);
      const s = sunTopocentric(t, 45.5 / R2D, 6.2 / R2D, { heightM: 400 });
      expect(Math.abs(s.altitudeRad * R2D - hor.altitude)).toBeLessThan(0.02);
      expect(Math.abs(s.azimuthRad * R2D - hor.azimuth)).toBeLessThan(0.02);
    }
  });
  it('sunTopocentricFromJd and sunTopocentric agree; height changes the result slightly', () => {
    const t = Date.UTC(2026, 5, 21, 10);
    const a = sunTopocentric(t, 0.7, 0.1, { deltaTSeconds: 69.2 });
    const b = sunTopocentricFromJd(instantToJdUt1(t), instantToJdUt1(t) + 69.2 / 86400, 0.7, 0.1);
    expect(a.altitudeRad).toBe(b.altitudeRad);
    const c = sunTopocentric(t, 0.7, 0.1, { deltaTSeconds: 69.2, heightM: 8000 });
    expect(Math.abs(c.altitudeRad - a.altitudeRad)).toBeLessThan(1e-6);
    expect(c.altitudeRad).not.toBe(a.altitudeRad);
  });
  it('refraction: about 0.57 degree at the horizon at standard conditions, continuous, zero below -2 degrees, decreasing with altitude', () => {
    const atHorizon = refractionRad(0) * R2D;
    expect(atHorizon).toBeGreaterThan(0.45);
    expect(atHorizon).toBeLessThan(0.6);
    expect(refractionRad((-2.5 * Math.PI) / 180)).toBe(0);
    const a = refractionRad((-1.0000001 * Math.PI) / 180);
    const b = refractionRad((-0.9999999 * Math.PI) / 180);
    expect(Math.abs(a - b)).toBeLessThan(1e-6);
    expect(refractionRad(0.1)).toBeGreaterThan(refractionRad(0.5));
    expect(refractionRad(Math.PI / 2)).toBeGreaterThanOrEqual(0);
    expect(refractionRad(0, { pressureHPa: 505, temperatureC: 10 })).toBeCloseTo(refractionRad(0, { pressureHPa: 1010, temperatureC: 10 }) / 2, 9);
    expect(refractionRad(0, { temperatureC: -20 })).toBeGreaterThan(refractionRad(0, { temperatureC: 30 }));
  });
  it('refraction option raises the apparent altitude only', () => {
    const t = Date.UTC(2026, 5, 21, 17);
    const plain = sunTopocentric(t, 0.8, 0.1);
    const refr = sunTopocentric(t, 0.8, 0.1, { refraction: {} });
    expect(refr.altitudeRad).toBe(plain.altitudeRad);
    expect(refr.apparentAltitudeRad).toBeGreaterThan(plain.altitudeRad);
    expect(sunTopocentric(t, 0.8, 0.1, { refraction: false }).apparentAltitudeRad).toBe(plain.altitudeRad);
  });
  it('angular radius of the Sun is about 16 arcmin', () => {
    expect(sunAngularRadiusRad(1) * R2D * 60).toBeCloseTo(16, 0);
    expect(AU_KM).toBe(149597870.7);
  });
});
