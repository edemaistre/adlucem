import { describe, expect, it } from 'vitest';
import {
  deltaTSeconds, deltaTUncertaintySeconds, deltaTEspenakMeeus, taiMinusUtcSeconds, decimalYear, instantToJdTt, instantToJdUt1, jdTtToInstant,
  instantFromGregorian, LEAP_ERA_START_INSTANT, LEAP_TABLE_EXPIRY_INSTANT, TT_MINUS_TAI_SECONDS,
} from './index.ts';

describe('TAI-UTC and delta T', () => {
  it('TAI-UTC is null before 1972, 10 s on 1972-01-01 and 37 s from 2017-01-01 (IANA leap-seconds.list)', () => {
    expect(taiMinusUtcSeconds(instantFromGregorian(1971, 12, 31))).toBeNull();
    expect(taiMinusUtcSeconds(Number.NaN)).toBeNull();
    expect(taiMinusUtcSeconds(LEAP_ERA_START_INSTANT)).toBe(10);
    expect(taiMinusUtcSeconds(instantFromGregorian(2016, 12, 31, 23.99))).toBe(36);
    expect(taiMinusUtcSeconds(instantFromGregorian(2017, 1, 1))).toBe(37);
    expect(taiMinusUtcSeconds(instantFromGregorian(2040, 1, 1))).toBe(37);
  });
  it('delta T steps by exactly one second at a leap second and is 32.184 + TAI-UTC in the leap era', () => {
    const before = deltaTSeconds(instantFromGregorian(2016, 12, 31, 23.999));
    const after = deltaTSeconds(instantFromGregorian(2017, 1, 1, 0.001));
    expect(after - before).toBe(1);
    expect(after).toBeCloseTo(TT_MINUS_TAI_SECONDS + 37, 12);
  });
  it('after the table expiry delta T continues smoothly from the last tabulated value', () => {
    const a = deltaTSeconds(LEAP_TABLE_EXPIRY_INSTANT - 1000);
    const b = deltaTSeconds(LEAP_TABLE_EXPIRY_INSTANT + 1000);
    expect(Math.abs(b - a)).toBeLessThan(0.01);
    expect(deltaTSeconds(instantFromGregorian(2100, 1, 1))).toBeGreaterThan(deltaTSeconds(instantFromGregorian(2030, 1, 1)));
  });
  it('the Espenak and Meeus expression is continuous across its era boundaries (jumps below 2.5 s; published segments are not exactly joined)', () => {
    for (const y of [-500, 500, 1600, 1700, 1800, 1860, 1900, 1920, 1941, 1961, 1986, 2005, 2050, 2150]) {
      expect(Math.abs(deltaTEspenakMeeus(y + 1e-9) - deltaTEspenakMeeus(y - 1e-9))).toBeLessThan(2.5);
    }
  });
  it('equals the constant term of each segment at its epoch (analytic identity)', () => {
    expect(deltaTEspenakMeeus(2000)).toBeCloseTo(63.86, 6);
    expect(deltaTEspenakMeeus(1900)).toBeCloseTo(-2.79, 6);
    expect(deltaTEspenakMeeus(-1000)).toBeCloseTo(-20 + 32 * 28.2 ** 2, 6);
  });
  it('pre-1972 uses the polynomial, instant read as UT', () => {
    const t = instantFromGregorian(1900, 1, 1);
    expect(deltaTSeconds(t)).toBeCloseTo(deltaTEspenakMeeus(decimalYear(t)), 12);
  });
  it('decimalYear is monotonic and equals the year at 1 January 00:00', () => {
    expect(decimalYear(instantFromGregorian(2000, 1, 1))).toBeCloseTo(2000, 12);
    expect(decimalYear(instantFromGregorian(2000, 7, 1))).toBeCloseTo(2000 + 182 / 366, 9);
    expect(decimalYear(instantFromGregorian(2001, 7, 1))).toBeCloseTo(2001 + 181 / 365, 9);
  });
  it('uncertainty is positive, 0.9 s in the leap era and grows toward the far past and future', () => {
    expect(deltaTUncertaintySeconds(instantFromGregorian(2020, 1, 1))).toBe(0.9);
    const grid = [-1000, -500, 0, 500, 1000, 1500, 1650, 1750, 1850, 1925, 1960, 2030, 2100, 2200, 3000].map((y) => deltaTUncertaintySeconds(instantFromGregorian(y, 1, 1)));
    for (const u of grid) expect(u).toBeGreaterThan(0);
    expect(grid[0]).toBeGreaterThan(grid[4]!);
    expect(grid[14]).toBeGreaterThan(grid[12]!);
  });
  it('instant <-> JD TT conversions invert each other, with the model and with an override', () => {
    for (const y of [-1000, 0, 1500, 1900, 2000, 2026, 2100, 3000]) {
      const t = instantFromGregorian(y, 3, 1, 5);
      expect(Math.abs(jdTtToInstant(instantToJdTt(t)) - t)).toBeLessThan(5);
      expect(Math.abs(jdTtToInstant(instantToJdTt(t, 70), 70) - t)).toBeLessThan(0.1);
    }
    expect(instantToJdUt1(0)).toBe(2440587.5);
    expect(instantToJdTt(0, 86400)).toBe(2440588.5);
  });
});
