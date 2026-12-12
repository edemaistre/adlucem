/**
 * Edge-case matrix (Gate 1, criterion G1.4): poles, polar day and night, equator, date line, leap seconds, daylight-saving transitions,
 * year boundaries, far past and far future. Every case asserts: no exception, no NaN, and the documented behaviour.
 */
import { describe, expect, it } from 'vitest';
import {
  sunApparent, sunTopocentric, sunDirectionEnu, sunHourAngleRad, equationOfTimeSeconds, sunRiseTransitSet, sunTwilights, sunSeasons, declinationAndEotForDate,
  deltaTSeconds, createIntlTimeZoneProvider, instantFromGregorian, wrapPi, greenwichSiderealTimeRad, ASTRO_VALIDATED_FROM_YEAR, ASTRO_VALIDATED_TO_YEAR,
  instantToJdTt, ut1MinusUtcSeconds,
} from './index.ts';

const D2R = Math.PI / 180;
const finite = (...xs: number[]): boolean => xs.every(Number.isFinite);
const MS = 86_400_000;

describe('poles', () => {
  for (const lat of [90, -90]) {
    it(`latitude ${lat}: topocentric direction, hour angle and events are finite; altitude equals the Sun's declination (sign by hemisphere)`, () => {
      for (const month of [1, 3, 6, 9, 12]) {
        const t = instantFromGregorian(2026, month, 21, 6);
        const s = sunTopocentric(t, lat * D2R, 0.3);
        expect(finite(s.azimuthRad, s.altitudeRad, s.hourAngleRad, s.declinationRad, ...s.directionEnu)).toBe(true);
        expect(Math.abs(s.altitudeRad - Math.sign(lat) * s.declinationRad)).toBeLessThan(2e-4);
        const d = sunDirectionEnu(t, lat * D2R, 0.3);
        expect(finite(...d)).toBe(true);
        const r = sunRiseTransitSet(t, lat * D2R, 0.3);
        expect(finite(r.transitAltitudeRad)).toBe(true);
        expect(['polarDay', 'polarNight', 'normal']).toContain(r.state);
      }
    });
  }
  it('north pole: polar day around June, polar night around December', () => {
    expect(sunRiseTransitSet(instantFromGregorian(2026, 6, 21, 0), 90 * D2R, 0).state).toBe('polarDay');
    expect(sunRiseTransitSet(instantFromGregorian(2026, 12, 21, 0), 90 * D2R, 0).state).toBe('polarNight');
    expect(sunRiseTransitSet(instantFromGregorian(2026, 12, 21, 0), -90 * D2R, 0).state).toBe('polarDay');
  });
});

describe('polar day and night, equator', () => {
  it('Tromso (69.65 N): midnight sun in June, no sunrise in late December, ordinary day at the equinox', () => {
    const lat = 69.65 * D2R;
    const lon = 18.96 * D2R;
    expect(sunRiseTransitSet(instantFromGregorian(2026, 6, 21, 0), lat, lon).state).toBe('polarDay');
    expect(sunRiseTransitSet(instantFromGregorian(2026, 12, 21, 0), lat, lon).state).toBe('polarNight');
    const eq = sunRiseTransitSet(instantFromGregorian(2026, 3, 20, 0), lat, lon);
    expect(eq.state).toBe('normal');
    expect(eq.rise).not.toBeNull();
    expect(eq.set).not.toBeNull();
  });
  it('twilights at the polar circle in summer are absent without errors', () => {
    const tw = sunTwilights(instantFromGregorian(2026, 6, 21, 0), 70 * D2R, 0);
    for (const k of ['civil', 'nautical', 'astronomical'] as const) {
      expect(tw[k].dawn).toBeNull();
      expect(tw[k].dusk).toBeNull();
    }
  });
  it('equator at the equinox: day length about 12 h 7 min, transit altitude near 90 degrees', () => {
    const r = sunRiseTransitSet(instantFromGregorian(2026, 3, 20, 0), 0, 0);
    expect(r.state).toBe('normal');
    expect((r.set! - r.rise!) / 3.6e6).toBeGreaterThan(12.05);
    expect((r.set! - r.rise!) / 3.6e6).toBeLessThan(12.2);
    expect(r.transitAltitudeRad / D2R).toBeGreaterThan(88);
  });
  it('the Sun is at the zenith direction (altitude near 90) at the equator at an equinox transit', () => {
    const r = sunRiseTransitSet(instantFromGregorian(2026, 3, 20, 0), 0, 0);
    expect(sunTopocentric(r.transit!, 0, 0).altitudeRad / D2R).toBeGreaterThan(88);
  });
});

describe('date line and longitude wrap', () => {
  it('longitude +180 and -180 degrees are the same place', () => {
    const t = instantFromGregorian(2026, 5, 5, 3);
    expect(wrapPi(sunHourAngleRad(t, Math.PI) - sunHourAngleRad(t, -Math.PI))).toBeCloseTo(0, 12);
    const a = sunTopocentric(t, 0.6, Math.PI);
    const b = sunTopocentric(t, 0.6, -Math.PI);
    expect(Math.abs(a.altitudeRad - b.altitudeRad)).toBeLessThan(1e-12);
    expect(Math.abs(wrapPi(a.azimuthRad - b.azimuthRad))).toBeLessThan(1e-9);
  });
  it('events near the date line stay finite, ordered, and satisfy rise < transit < set', () => {
    for (const lon of [179.9, -179.9, 180, -180]) {
      const t0 = instantFromGregorian(2026, 10, 10, 0) - (lon / 15) * 3.6e6;
      const r = sunRiseTransitSet(t0, -0.6, lon * D2R);
      expect(r.state).toBe('normal');
      expect(r.rise!).toBeLessThan(r.transit!);
      expect(r.transit!).toBeLessThan(r.set!);
    }
  });
  it('Pacific/Kiritimati (UTC+14) and Pacific/Pago_Pago (UTC-11) offsets', () => {
    const p = createIntlTimeZoneProvider();
    expect(p.utcOffsetMinutes('Pacific/Kiritimati', Date.UTC(2026, 0, 1))).toBe(14 * 60);
    expect(p.utcOffsetMinutes('Pacific/Pago_Pago', Date.UTC(2026, 0, 1))).toBe(-11 * 60);
  });
});

describe('leap seconds', () => {
  it('the kernel is finite and continuous across the 2016-12-31 and 2012-06-30 leap seconds', () => {
    for (const [y, m, d] of [[2016, 12, 31], [2012, 6, 30], [1972, 6, 30]] as const) {
      const end = instantFromGregorian(y, m, d, 24);
      let prev = sunApparent(end - 5000);
      for (let k = -4; k <= 5; k++) {
        const s = sunApparent(end + k * 1000);
        expect(finite(s.rightAscensionRad, s.declinationRad)).toBe(true);
        expect(Math.abs(s.rightAscensionRad - prev.rightAscensionRad)).toBeLessThan(1e-5);
        prev = s;
        expect(finite(equationOfTimeSeconds(end + k * 1000))).toBe(true);
      }
    }
  });
  it('TT - UTC increases by one second at each leap second while delta T = TT - UT1 stays continuous', () => {
    // Replaces "delta T increases by one second": with UT1 - UTC from the Earth orientation data, UT1 - UTC steps by +1 s at the leap second and delta T does not.
    const end = instantFromGregorian(2016, 12, 31, 24);
    expect(Math.abs(deltaTSeconds(end) - deltaTSeconds(end - 1))).toBeLessThan(1e-6);
    expect(ut1MinusUtcSeconds(end) - ut1MinusUtcSeconds(end - 1)).toBeCloseTo(1, 4);
    // TT advances by 1 s of POSIX time plus the 1 s step of TAI-UTC across the boundary.
    expect((instantToJdTt(end) - instantToJdTt(end - 1000)) * 86400).toBeCloseTo(2, 3);
  });
});

describe('daylight-saving transitions', () => {
  const p = createIntlTimeZoneProvider();
  it('Europe/Paris 2026: spring forward at 01:00 UTC on 29 March, fall back at 01:00 UTC on 25 October; standard offset constant', () => {
    const spring = Date.UTC(2026, 2, 29, 1);
    expect(p.utcOffsetMinutes('Europe/Paris', spring - 1)).toBe(60);
    expect(p.utcOffsetMinutes('Europe/Paris', spring)).toBe(120);
    const fall = Date.UTC(2026, 9, 25, 1);
    expect(p.utcOffsetMinutes('Europe/Paris', fall - 1)).toBe(120);
    expect(p.utcOffsetMinutes('Europe/Paris', fall)).toBe(60);
    for (const t of [spring - 1, spring, fall - 1, fall]) expect(p.standardOffsetMinutes('Europe/Paris', t)).toBe(60);
  });
  it('Australia/Lord_Howe has a 30 minute saving, Southern hemisphere zones have inverted seasons', () => {
    const jan = p.utcOffsetMinutes('Australia/Lord_Howe', Date.UTC(2026, 0, 15));
    const jul = p.utcOffsetMinutes('Australia/Lord_Howe', Date.UTC(2026, 6, 15));
    expect(jan - jul).toBe(30);
    expect(p.utcOffsetMinutes('Australia/Sydney', Date.UTC(2026, 0, 15))).toBe(660);
    expect(p.utcOffsetMinutes('Australia/Sydney', Date.UTC(2026, 6, 15))).toBe(600);
  });
  it('sun events across a DST change use the Instant, not the clock: the transit moves by the EoT change only', () => {
    const a = sunRiseTransitSet(Date.UTC(2026, 2, 28, 0), 0.8, 0.04);
    const b = sunRiseTransitSet(Date.UTC(2026, 2, 29, 0), 0.8, 0.04);
    expect(Math.abs(b.transit! - a.transit! - MS)).toBeLessThan(60_000);
  });
  it('the provider rejects non-finite instants and clamps very old instants without exception', () => {
    expect(() => p.utcOffsetMinutes('Europe/Paris', Number.NaN)).toThrow(RangeError);
    expect(Number.isFinite(p.utcOffsetMinutes('Europe/Paris', instantFromGregorian(-1000, 1, 1)))).toBe(true);
    expect(Number.isFinite(p.standardOffsetMinutes('Europe/Paris', instantFromGregorian(900, 1, 1)))).toBe(true);
    expect(p.utcOffsetMinutes('Europe/Paris', instantFromGregorian(3000, 7, 1))).toBe(120);
  });
});

describe('year boundaries', () => {
  it('1 January 00:00 UTC and 31 December 23:59:59 UTC give finite, continuous values for every year 1900 to 2100 (step 7)', () => {
    for (let y = 1900; y <= 2100; y += 7) {
      const a = declinationAndEotForDate(y, 12, 31, 'noonUtc');
      const b = declinationAndEotForDate(y + 1, 1, 1, 'noonUtc');
      expect(finite(a.declinationRad, a.equationOfTimeSeconds, b.declinationRad, b.equationOfTimeSeconds)).toBe(true);
      expect(Math.abs(a.declinationRad - b.declinationRad)).toBeLessThan(0.005);
      expect(Math.abs(a.equationOfTimeSeconds - b.equationOfTimeSeconds)).toBeLessThan(40);
    }
  });
  it('leap-cycle mean across the 4-year window that includes a century non-leap year is finite', () => {
    const m = declinationAndEotForDate(2099, 2, 28, 'leapCycleMean');
    expect(finite(m.declinationRad, m.equationOfTimeSeconds)).toBe(true);
  });
  it('seasons of consecutive years are about 365.24 days apart', () => {
    const a = sunSeasons(2025).marchEquinox;
    const b = sunSeasons(2026).marchEquinox;
    expect((b - a) / MS).toBeGreaterThan(365.0);
    expect((b - a) / MS).toBeLessThan(365.5);
  });
});

describe('far past and far future', () => {
  const years = [ASTRO_VALIDATED_FROM_YEAR, -4712, -1000, 0, 1, 1582, 3000, 9999, 20000, 100000];
  it('validated range is -1000 to +3000', () => {
    expect(ASTRO_VALIDATED_FROM_YEAR).toBe(-1000);
    expect(ASTRO_VALIDATED_TO_YEAR).toBe(3000);
  });
  for (const y of years) {
    it(`year ${y}: every public quantity is finite and in range`, () => {
      const t = instantFromGregorian(y, 6, 21, 12);
      const s = sunApparent(t);
      expect(finite(s.rightAscensionRad, s.declinationRad, s.eclipticLongitudeRad, s.distanceAu)).toBe(true);
      expect(Math.abs(s.declinationRad)).toBeLessThan(0.43);
      expect(s.distanceAu).toBeGreaterThan(0.97);
      expect(s.distanceAu).toBeLessThan(1.03);
      const top = sunTopocentric(t, 0.7, 0.2, { refraction: {} });
      expect(finite(top.altitudeRad, top.azimuthRad, top.apparentAltitudeRad)).toBe(true);
      expect(finite(equationOfTimeSeconds(t), greenwichSiderealTimeRad(t), deltaTSeconds(t))).toBe(true);
      const r = sunRiseTransitSet(t, 0.7, 0.2);
      expect(r.transit).not.toBeNull();
      expect(finite(...sunDirectionEnu(t, 0.7, 0.2))).toBe(true);
    });
  }
  it('the extreme representable instants (+-8.64e15 ms) give finite results', () => {
    for (const t of [-8.64e15, 8.64e15]) {
      const s = sunApparent(t);
      expect(finite(s.rightAscensionRad, s.declinationRad, s.distanceAu, equationOfTimeSeconds(t), ...sunTopocentric(t, 0.3, 0.3).directionEnu)).toBe(true);
    }
  });
});
