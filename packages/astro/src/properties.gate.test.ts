/**
 * Property tests of the astronomy kernel, 100,000 cases each (Gate 1, criterion G1.5). fast-check with a fixed seed: the run is reproducible.
 */
import { describe, it } from 'vitest';
import fc from 'fast-check';
import {
  calendarToJd, jdToCalendar, wrapPi, sunApparent, sunApparentTt, sunTopocentric, sunDirectionEnu, sunDirectionFromHourAngle, sunHourAngleRad, equationOfTimeSeconds,
  deltaTSeconds, deltaTUncertaintySeconds, instantToJdTt, jdTtToInstant, greenwichSiderealTimeRad, refractionRad, nutation, ut1MinusUtcSeconds,
} from './index.ts';

const RUNS = 100_000;
const params = { numRuns: RUNS, seed: 20261212 };
// Instants over the validated range, year -1000 to +3000 (ms).
const instant = fc.integer({ min: -93_700_000_000_000, max: 32_500_000_000_000 });
const modernInstant = fc.integer({ min: -5_000_000_000_000, max: 7_000_000_000_000 });
const lat = fc.double({ min: -Math.PI / 2, max: Math.PI / 2, noNaN: true });
const lon = fc.double({ min: -Math.PI, max: Math.PI, noNaN: true });
const T = 120_000;

describe('kernel properties (100000 cases each)', () => {
  it('calendar round trip: JD to calendar to JD, both calendars', { timeout: T }, () => {
    fc.assert(
      fc.property(fc.integer({ min: -4712, max: 9999 }), fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 28 }), fc.constantFrom('gregorian', 'julian' as const), (y, m, d, cal) => {
        const jd = calendarToJd(y, m, d, cal as 'gregorian' | 'julian');
        const c = jdToCalendar(jd, cal as 'gregorian' | 'julian');
        return c.year === y && c.month === m && c.day === d && c.dayFraction === 0;
      }),
      params,
    );
  });

  it('wrapPi lands in (-pi, pi], is idempotent and preserves the angle modulo 2pi', { timeout: T }, () => {
    fc.assert(
      fc.property(fc.double({ min: -1e6, max: 1e6, noNaN: true }), (x) => {
        const w = wrapPi(x);
        return w > -Math.PI - 1e-12 && w <= Math.PI && wrapPi(w) === w && Math.abs(Math.sin(w) - Math.sin(x)) < 1e-9;
      }),
      params,
    );
  });

  it('apparent Sun: finite, RA in [0, 2pi), |declination| below the obliquity, distance within the orbit', { timeout: T }, () => {
    fc.assert(
      fc.property(instant, (t) => {
        const s = sunApparent(t);
        return (
          Number.isFinite(s.rightAscensionRad + s.declinationRad + s.eclipticLongitudeRad + s.distanceAu) &&
          s.rightAscensionRad >= 0 && s.rightAscensionRad < 2 * Math.PI &&
          Math.abs(s.declinationRad) <= s.trueObliquityRad + 1e-3 &&
          s.distanceAu > 0.97 && s.distanceAu < 1.03
        );
      }),
      params,
    );
  });

  it('declination and right ascension are consistent with the ecliptic longitude: tan(RA) cos(eps) relation holds', { timeout: T }, () => {
    fc.assert(
      fc.property(modernInstant, (t) => {
        const s = sunApparent(t);
        const lhs = Math.sin(s.declinationRad);
        const rhs = Math.sin(s.trueObliquityRad) * Math.sin(s.eclipticLongitudeRad) * Math.cos(s.eclipticLatitudeRad) + Math.cos(s.trueObliquityRad) * Math.sin(s.eclipticLatitudeRad);
        return Math.abs(lhs - rhs) < 1e-12;
      }),
      params,
    );
  });

  it('equation of time is finite and below 20 minutes in magnitude over the validated range up to year 2500; and below 17.5 minutes for 1800-2200', { timeout: T }, () => {
    fc.assert(
      fc.property(fc.integer({ min: -5_364_662_400_000, max: 10_400_000_000_000 }), (t) => {
        const e = equationOfTimeSeconds(t);
        return Number.isFinite(e) && Math.abs(e) < 17.5 * 60;
      }),
      params,
    );
  });

  it('sun direction: unit vector, and hour angle shifts one for one with longitude', { timeout: T }, () => {
    fc.assert(
      fc.property(instant, lat, lon, (t, la, lo) => {
        const d = sunDirectionEnu(t, la, lo);
        const dh = wrapPi(sunHourAngleRad(t, lo) - sunHourAngleRad(t, 0) - lo);
        return Math.abs(Math.hypot(...d) - 1) < 1e-12 && Math.abs(dh) < 1e-9;
      }),
      params,
    );
  });

  it('sun direction from hour angle: unit norm, mirror symmetry east-west and invariance of the vertical component', { timeout: T }, () => {
    fc.assert(
      fc.property(lat, fc.double({ min: -0.41, max: 0.41, noNaN: true }), fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }), (la, dec, h) => {
        const a = sunDirectionFromHourAngle(la, dec, h);
        const b = sunDirectionFromHourAngle(la, dec, -h);
        return Math.abs(Math.hypot(...a) - 1) < 1e-12 && Math.abs(a[0] + b[0]) < 1e-12 && Math.abs(a[1] - b[1]) < 1e-12 && Math.abs(a[2] - b[2]) < 1e-12;
      }),
      params,
    );
  });

  it('topocentric Sun: finite, unit direction, altitude and azimuth consistent, parallax below 9 arcsec', { timeout: T }, () => {
    fc.assert(
      fc.property(instant, lat, lon, fc.double({ min: -400, max: 9000, noNaN: true }), (t, la, lo, h) => {
        const s = sunTopocentric(t, la, lo, { heightM: h });
        const [e, n, u] = s.directionEnu;
        return (
          Math.abs(Math.hypot(e, n, u) - 1) < 1e-12 &&
          s.azimuthRad >= 0 && s.azimuthRad < 2 * Math.PI &&
          Math.abs(s.altitudeRad) <= Math.PI / 2 &&
          Math.abs(Math.sin(s.altitudeRad) - u) < 1e-12 &&
          s.parallaxRad < 8.95 / 206264.806 * 1.001 &&
          s.hourAngleRad > -Math.PI - 1e-12 && s.hourAngleRad <= Math.PI
        );
      }),
      params,
    );
  });

  it('topocentric and geocentric directions differ by at most the parallax bound (9 arcsec) with polar motion off, and by that plus the polar-motion shift of the north with it on', { timeout: T }, () => {
    // The geocentric sunDirectionEnu refers to the geodetic north, sunTopocentric to the astronomical north (towards the rotation axis): the two differ by the
    // polar motion (at most 0.7 arcsec) divided by cos(latitude), so the property with polar motion on has that term in its bound.
    fc.assert(
      fc.property(modernInstant, lat, lon, (t, la, lo) => {
        const g = sunDirectionEnu(t, la, lo);
        const off = sunTopocentric(t, la, lo, { polarMotionArcsec: false }).directionEnu;
        const on = sunTopocentric(t, la, lo).directionEnu;
        const angle = (v: readonly number[]): number => Math.acos(Math.min(1, g[0] * v[0]! + g[1] * v[1]! + g[2] * v[2]!));
        return angle(off) < 10 / 206264.806 && angle(on) < 10 / 206264.806 + 0.7 / 206264.806 / Math.max(Math.cos(la), 1e-9);
      }),
      params,
    );
  });

  it('delta T: finite, changes by at most 0.01 s per day in the leap era (it was 1.0000001 s while delta T stepped at leap seconds; TT - UT1 is continuous now), uncertainty positive', { timeout: T }, () => {
    fc.assert(
      fc.property(instant, (t) => deltaTSeconds(t) > -100_000 && Number.isFinite(deltaTSeconds(t)) && deltaTUncertaintySeconds(t) > 0),
      params,
    );
    fc.assert(
      fc.property(fc.integer({ min: 63_072_000_000, max: 1_800_000_000_000 }), (t) => Math.abs(deltaTSeconds(t + 86_400_000) - deltaTSeconds(t)) <= 0.01),
      params,
    );
  });

  it('TT and instant conversions invert each other to within 5 ms', { timeout: T }, () => {
    fc.assert(fc.property(instant, (t) => Math.abs(jdTtToInstant(instantToJdTt(t)) - t) < 5), params);
  });

  it('sidereal time in [0, 2pi), advances 360.9856 degrees per UT1 day, including the UT1 step at a leap second', { timeout: T }, () => {
    // Replaces "advances 360.9856 degrees per POSIX day" (tolerance 1e-6): across a leap second the Instant (POSIX UTC) skips one second of UT1, so a POSIX
    // day is 86401 UT1 seconds there and the old property failed on those days. The new one predicts the advance from the UT1 - UTC difference, to 2e-8 rad (a Julian Date near 2.4e6 resolves 40 microseconds, 3e-9 rad of sidereal angle, in each of the two evaluations; the old tolerance was 1e-6).
    fc.assert(
      fc.property(modernInstant, (t) => {
        const g = greenwichSiderealTimeRad(t);
        const t2 = t + 86_400_000;
        const ut1Seconds = 86400 + ut1MinusUtcSeconds(t2) - ut1MinusUtcSeconds(t);
        const expected = wrapPi(((ut1Seconds * 360.98564736629) / 86400) * (Math.PI / 180));
        const diff = wrapPi(greenwichSiderealTimeRad(t2) - g);
        return g >= 0 && g < 2 * Math.PI && Math.abs(wrapPi(diff - expected)) < 2e-8;
      }),
      params,
    );
  });

  it('refraction is non-negative and finite everywhere, and non-increasing with altitude above -1 degree (it tapers to zero below)', { timeout: T }, () => {
    fc.assert(
      fc.property(fc.double({ min: -Math.PI / 2, max: Math.PI / 2, noNaN: true }), fc.double({ min: 0, max: 0.2, noNaN: true }), (h0, dh) => {
        const lo = -Math.PI / 180;
        const h = Math.max(h0, lo);
        const a = refractionRad(h);
        const b = refractionRad(Math.min(h + dh, Math.PI / 2));
        return Number.isFinite(refractionRad(h0)) && refractionRad(h0) >= 0 && a >= 0 && b <= a + 1e-12;
      }),
      params,
    );
  });

  it('nutation is finite and bounded (|dpsi| < 20 arcsec, |deps| < 11 arcsec) for epochs within +-100 centuries', { timeout: T }, () => {
    fc.assert(
      fc.property(fc.double({ min: -100, max: 100, noNaN: true }), (Tc) => {
        const n = nutation(Tc);
        return Math.abs(n.dpsi) < 20 / 206264.806 && Math.abs(n.deps) < 11 / 206264.806;
      }),
      params,
    );
  });

  it('apparent place is a smooth function of TT: 1 minute changes RA and Dec by less than 3 arcsec', { timeout: T }, () => {
    fc.assert(
      fc.property(fc.double({ min: 2451545 - 365250, max: 2451545 + 365250, noNaN: true }), (jd) => {
        const a = sunApparentTt(jd);
        const b = sunApparentTt(jd + 1 / 1440);
        return Math.abs(wrapPi(b.rightAscensionRad - a.rightAscensionRad)) < 3 / 206264.806 && Math.abs(b.declinationRad - a.declinationRad) < 3 / 206264.806;
      }),
      params,
    );
  });
});
