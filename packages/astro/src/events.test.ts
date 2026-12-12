import { describe, expect, it } from 'vitest';
import * as Astronomy from 'astronomy-engine';
import {
  sunRiseTransitSet, sunTwilights, sunLongitudeCrossing, sunSeasons, zodiacIngresses, sunTopocentric, sunApparent, instantFromGregorian,
  STANDARD_RISE_SET_ALTITUDE_RAD, deltaTSeconds, equationOfTimeSeconds,
} from './index.ts';

const D2R = Math.PI / 180;
const DAY = 86_400_000;

describe('rise, transit and set', () => {
  it('Lyon, 2026-06-21: rise, transit and set agree with astronomy-engine within 90 s (coarse oracle)', () => {
    const lat = 45.76;
    const lon = 4.84;
    const obs = new Astronomy.Observer(lat, lon, 0);
    const day = instantFromGregorian(2026, 6, 21, 0) - (lon / 15) * 3.6e6;
    const r = sunRiseTransitSet(day, lat * D2R, lon * D2R);
    const rise = Astronomy.SearchRiseSet(Astronomy.Body.Sun, obs, +1, new Date(day), 1)!.date.getTime();
    const set = Astronomy.SearchRiseSet(Astronomy.Body.Sun, obs, -1, new Date(day), 1)!.date.getTime();
    const transit = Astronomy.SearchHourAngle(Astronomy.Body.Sun, obs, 0, new Date(day), +1).time.date.getTime();
    expect(r.state).toBe('normal');
    expect(Math.abs(r.rise! - rise)).toBeLessThan(90_000);
    expect(Math.abs(r.set! - set)).toBeLessThan(90_000);
    expect(Math.abs(r.transit! - transit)).toBeLessThan(60_000);
    expect(r.rise!).toBeLessThan(r.transit!);
    expect(r.transit!).toBeLessThan(r.set!);
  });
  it('transit altitude equals 90 - |latitude - declination| within 0.02 degree', () => {
    const lat = 0.6;
    const r = sunRiseTransitSet(instantFromGregorian(2026, 3, 1, 0), lat, 0);
    const dec = sunApparent(r.transit!).declinationRad;
    expect(Math.abs(r.transitAltitudeRad - (Math.PI / 2 - Math.abs(lat - dec)))).toBeLessThan(0.02 * D2R + 1e-4);
  });
  it('polar day and polar night are reported without rise or set and without NaN', () => {
    const summer = sunRiseTransitSet(instantFromGregorian(2026, 6, 21, 0), 80 * D2R, 20 * D2R);
    expect(summer.state).toBe('polarDay');
    expect(summer.rise).toBeNull();
    expect(summer.set).toBeNull();
    expect(Number.isFinite(summer.transitAltitudeRad)).toBe(true);
    const winter = sunRiseTransitSet(instantFromGregorian(2026, 12, 21, 0), 80 * D2R, 20 * D2R);
    expect(winter.state).toBe('polarNight');
    expect(winter.transitAltitudeRad).toBeLessThan(0);
    const south = sunRiseTransitSet(instantFromGregorian(2026, 12, 21, 0), -89 * D2R, 0);
    expect(south.state).toBe('polarDay');
  });
  it('a custom threshold moves the events: a lower threshold gives an earlier rise and a later set', () => {
    const t0 = instantFromGregorian(2026, 9, 1, 0);
    const std = sunRiseTransitSet(t0, 0.8, 0.1);
    const low = sunRiseTransitSet(t0, 0.8, 0.1, { h0Rad: -6 * D2R });
    expect(low.rise!).toBeLessThan(std.rise!);
    expect(low.set!).toBeGreaterThan(std.set!);
    expect(STANDARD_RISE_SET_ALTITUDE_RAD * 60 / D2R).toBeCloseTo(-50, 9);
  });
  it('with refraction enabled the refracted altitude crosses the threshold: the rise is earlier than the airless rise', () => {
    const t0 = instantFromGregorian(2026, 9, 1, 0);
    const plain = sunRiseTransitSet(t0, 0.8, 0.1, { h0Rad: 0 });
    const refr = sunRiseTransitSet(t0, 0.8, 0.1, { h0Rad: 0, refraction: {} });
    expect(refr.rise!).toBeLessThan(plain.rise!);
    expect((plain.rise! - refr.rise!) / 1000).toBeGreaterThan(60);
    expect((plain.rise! - refr.rise!) / 1000).toBeLessThan(600);
  });
  it('the event satisfies its definition: altitude at the rise instant equals the threshold', () => {
    const r = sunRiseTransitSet(instantFromGregorian(2026, 4, 10, 0), 0.5, -1.2, { h0Rad: 0.01 });
    expect(Math.abs(sunTopocentric(r.rise!, 0.5, -1.2).altitudeRad - 0.01)).toBeLessThan(1e-7);
    expect(Math.abs(sunTopocentric(r.set!, 0.5, -1.2).altitudeRad - 0.01)).toBeLessThan(1e-7);
    expect(Math.abs(sunTopocentric(r.transit!, 0.5, -1.2).hourAngleRad)).toBeLessThan(1e-7);
  });
  it('transit time equals 12 h local mean time minus EoT', () => {
    const lon = 0.5;
    const t0 = instantFromGregorian(2026, 2, 10, 0) - (lon * 12 / Math.PI) * 3.6e6;
    const r = sunRiseTransitSet(t0, 0.7, lon);
    const expected = Math.floor((t0 + (lon * 12 / Math.PI) * 3.6e6) / DAY) * DAY + 12 * 3.6e6 - (lon * 12 / Math.PI) * 3.6e6 - equationOfTimeSeconds(r.transit!) * 1000;
    expect(Math.abs(r.transit! - expected)).toBeLessThan(1500);
  });
  it('delta T override changes the events by about the same amount', () => {
    const t0 = instantFromGregorian(2026, 9, 1, 0);
    const a = sunRiseTransitSet(t0, 0.8, 0.1, { deltaTSeconds: deltaTSeconds(t0) });
    const b = sunRiseTransitSet(t0, 0.8, 0.1, { deltaTSeconds: deltaTSeconds(t0) + 100 });
    expect(Math.abs(b.rise! - a.rise!)).toBeLessThan(2000);
    expect(b.rise!).not.toBe(a.rise);
  });
});

describe('twilights', () => {
  it('civil, nautical and astronomical dawn are ordered before sunrise and dusk after sunset', () => {
    const t0 = instantFromGregorian(2026, 3, 20, 0);
    const lat = 45 * D2R;
    const tw = sunTwilights(t0, lat, 0);
    const rs = sunRiseTransitSet(t0, lat, 0);
    expect(tw.astronomical.dawn!).toBeLessThan(tw.nautical.dawn!);
    expect(tw.nautical.dawn!).toBeLessThan(tw.civil.dawn!);
    expect(tw.civil.dawn!).toBeLessThan(rs.rise!);
    expect(rs.set!).toBeLessThan(tw.civil.dusk!);
    expect(tw.civil.dusk!).toBeLessThan(tw.nautical.dusk!);
    expect(tw.nautical.dusk!).toBeLessThan(tw.astronomical.dusk!);
    expect((rs.rise! - tw.civil.dawn!) / 60000).toBeGreaterThan(20);
    expect((rs.rise! - tw.civil.dawn!) / 60000).toBeLessThan(45);
  });
  it('white night at 60 N in June: no astronomical dawn or dusk', () => {
    const tw = sunTwilights(instantFromGregorian(2026, 6, 21, 0), 60 * D2R, 0);
    expect(tw.astronomical.dawn).toBeNull();
    expect(tw.astronomical.dusk).toBeNull();
  });
});

describe('seasons and ingresses', () => {
  it('2020 and 2026 equinoxes and solstices agree with astronomy-engine within 3 minutes', () => {
    for (const y of [2020, 2026, 1990]) {
      const s = sunSeasons(y);
      const ref = Astronomy.Seasons(y);
      expect(Math.abs(s.marchEquinox - ref.mar_equinox.date.getTime())).toBeLessThan(180_000);
      expect(Math.abs(s.juneSolstice - ref.jun_solstice.date.getTime())).toBeLessThan(180_000);
      expect(Math.abs(s.septemberEquinox - ref.sep_equinox.date.getTime())).toBeLessThan(180_000);
      expect(Math.abs(s.decemberSolstice - ref.dec_solstice.date.getTime())).toBeLessThan(180_000);
    }
  });
  it('seasons are ordered and about a quarter of a year apart; the crossing satisfies its definition', () => {
    const s = sunSeasons(2026);
    expect(s.marchEquinox).toBeLessThan(s.juneSolstice);
    expect(s.juneSolstice).toBeLessThan(s.septemberEquinox);
    expect(s.septemberEquinox).toBeLessThan(s.decemberSolstice);
    expect((s.juneSolstice - s.marchEquinox) / DAY).toBeGreaterThan(92);
    expect((s.juneSolstice - s.marchEquinox) / DAY).toBeLessThan(94);
    const lon = sunApparent(s.juneSolstice).eclipticLongitudeRad;
    expect(Math.abs(lon - Math.PI / 2)).toBeLessThan(1e-9);
    expect(Math.abs(sunApparent(s.juneSolstice).declinationRad / D2R - 23.44)).toBeLessThan(0.01);
  });
  it('zodiac ingresses: twelve increasing instants within one year, k = 0 is the March equinox, negative targets wrap', () => {
    const z = zodiacIngresses(2026);
    expect(z).toHaveLength(12);
    for (let i = 1; i < 12; i++) expect(z[i]!).toBeGreaterThan(z[i - 1]!);
    expect(z[0]).toBe(sunSeasons(2026).marchEquinox);
    expect(z[3]).toBe(sunSeasons(2026).juneSolstice);
    expect(z[11]! - z[0]!).toBeLessThan(365.3 * DAY);
    expect(Math.abs(sunLongitudeCrossing(2026, -Math.PI / 2) - sunSeasons(2026).decemberSolstice)).toBeLessThan(2);
  });
  it('works in the far past and far future', () => {
    for (const y of [-1000, 0, 3000]) {
      const s = sunSeasons(y);
      expect(Number.isFinite(s.marchEquinox)).toBe(true);
      expect(Math.abs(s.marchEquinox - instantFromGregorian(y, 3, 20, 12)) / DAY).toBeLessThan(6);
    }
  });
});
