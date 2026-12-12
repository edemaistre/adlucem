/**
 * Time scales: UTC (the Instant), UT1, TAI, TT and the model of delta T = TT - UT1.
 *
 * Conventions (docs/conventions.md section 2):
 *  - An Instant is UTC. UT1 = UTC + (UT1 - UTC) with the IERS EOP C04 values of `eop.ts` from 1972-01-01 (extrapolated and clamped to +-0.9 s after
 *    2026-11-09). Before 1972 the Instant is read as UT1.
 *  - TT = UT1 + deltaT.
 *  - Within the integer-leap-second era covered by the IANA leap-seconds.list, TT = UTC + 32.184 s + (TAI - UTC) exactly, so
 *    deltaT = 32.184 s + (TAI - UTC) - (UT1 - UTC). deltaT is continuous across leap seconds; TT - UTC steps by one second.
 *  - Before 1972 deltaT is the polynomial expression of Espenak and Meeus ("Five Millennium Canon of Solar Eclipses",
 *    https://eclipse.gsfc.nasa.gov/SEhelp/deltatpoly2004.html, raw page in tools/validation/raw).
 *  - After the expiry date of the leap-second list the Espenak and Meeus expression is used, shifted by a constant so that
 *    it is continuous with the last tabulated value. Its uncertainty grows quadratically (see deltaTUncertaintySeconds).
 */
import { LEAP_SECONDS, LEAP_SECONDS_EXPIRY_MS } from './data/leap-seconds-data.ts';
import { gregorianFromInstant, daysInMonth, isLeapYear } from './calendar.ts';
import { ut1MinusUtcSeconds, ut1MinusUtcUncertaintySeconds } from './eop.ts';
import type { Instant } from './types.ts';

/** TT - TAI, seconds (IAU 1991). */
export const TT_MINUS_TAI_SECONDS = 32.184;
const MS_PER_DAY = 86_400_000;
const JD_UNIX_EPOCH = 2440587.5;
const FIRST_LEAP_MS = LEAP_SECONDS[0]![0];

/** First instant of the integer leap second era (1972-01-01T00:00:00Z). */
export const LEAP_ERA_START_INSTANT: Instant = FIRST_LEAP_MS;
/** Expiry of the embedded leap-seconds.list: after it, TAI-UTC is assumed constant. */
export const LEAP_TABLE_EXPIRY_INSTANT: Instant = LEAP_SECONDS_EXPIRY_MS;

/** TAI - UTC in seconds at the instant, or null before 1972 (no integer leap seconds). Holds the last value after the table. */
export function taiMinusUtcSeconds(t: Instant): number | null {
  if (!(t >= FIRST_LEAP_MS)) return null;
  let value = LEAP_SECONDS[0]![1];
  for (const [ms, d] of LEAP_SECONDS) {
    if (t >= ms) value = d;
    else break;
  }
  return value;
}

/** Decimal year y = year + (day of year - 0.5 + fraction) / length of year, proleptic Gregorian. */
export function decimalYear(t: Instant): number {
  const c = gregorianFromInstant(t);
  let doy = c.day - 1 + c.dayFraction;
  for (let m = 1; m < c.month; m++) doy += daysInMonth(c.year, m);
  return c.year + doy / (isLeapYear(c.year) ? 366 : 365);
}

/** Espenak and Meeus polynomial expressions for delta T in seconds (year y is a decimal year). */
export function deltaTEspenakMeeus(y: number): number {
  const poly = (c: readonly number[], x: number): number => c.reduceRight((acc, k) => acc * x + k, 0);
  if (y < -500) {
    const u = (y - 1820) / 100;
    return -20 + 32 * u * u;
  }
  if (y < 500) return poly([10583.6, -1014.41, 33.78311, -5.952053, -0.1798452, 0.022174192, 0.0090316521], y / 100);
  if (y < 1600) return poly([1574.2, -556.01, 71.23472, 0.319781, -0.8503463, -0.005050998, 0.0083572073], (y - 1000) / 100);
  if (y < 1700) {
    const t = y - 1600;
    return 120 - 0.9808 * t - 0.01532 * t * t + (t * t * t) / 7129;
  }
  if (y < 1800) return poly([8.83, 0.1603, -0.0059285, 0.00013336, -1 / 1174000], y - 1700);
  if (y < 1860) return poly([13.72, -0.332447, 0.0068612, 0.0041116, -0.00037436, 0.0000121272, -0.0000001699, 0.000000000875], y - 1800);
  if (y < 1900) return poly([7.62, 0.5737, -0.251754, 0.01680668, -0.0004473624, 1 / 233174], y - 1860);
  if (y < 1920) return poly([-2.79, 1.494119, -0.0598939, 0.0061966, -0.000197], y - 1900);
  if (y < 1941) return poly([21.2, 0.84493, -0.0761, 0.0020936], y - 1920);
  if (y < 1961) return poly([29.07, 0.407, -1 / 233, 1 / 2547], y - 1950);
  if (y < 1986) return poly([45.45, 1.067, -1 / 260, -1 / 718], y - 1975);
  if (y < 2005) return poly([63.86, 0.3345, -0.060374, 0.0017275, 0.000651814, 0.00002373599], y - 2000);
  if (y < 2050) return poly([62.92, 0.32217, 0.005589], y - 2000);
  if (y < 2150) {
    const u = (y - 1820) / 100;
    return -20 + 32 * u * u - 0.5628 * (2150 - y);
  }
  const u = (y - 1820) / 100;
  return -20 + 32 * u * u;
}

/** TT - UT1 at the table expiry from the leap-second era formula, where the polynomial continuation starts. */
const LAST_TABLE_DELTA_T = TT_MINUS_TAI_SECONDS + LEAP_SECONDS[LEAP_SECONDS.length - 1]![1] - ut1MinusUtcSeconds(LEAP_SECONDS_EXPIRY_MS);
const POST_TABLE_OFFSET = LAST_TABLE_DELTA_T - deltaTEspenakMeeus(decimalYear(LEAP_SECONDS_EXPIRY_MS));

/**
 * Model of delta T = TT - UT1 in seconds at an Instant (UTC). Leap-second era before the table expiry: 32.184 + (TAI - UTC) - (UT1 - UTC) with the Earth
 * orientation data of `eop.ts`. Before 1972: Espenak and Meeus. After the expiry: Espenak and Meeus shifted to join the value at the expiry.
 */
export function deltaTSeconds(t: Instant): number {
  const dat = taiMinusUtcSeconds(t);
  if (dat !== null && t < LEAP_SECONDS_EXPIRY_MS) return TT_MINUS_TAI_SECONDS + dat - ut1MinusUtcSeconds(t);
  const y = decimalYear(t);
  return deltaTEspenakMeeus(y) + (dat !== null ? POST_TABLE_OFFSET : 0);
}

/**
 * Stated uncertainty of {@link deltaTSeconds} in seconds. An envelope, not a statistical estimate. Before 2027 it is tested to cover the
 * difference to the Horizons delta T at every fixture sample (tools/validation/src/deltat.gate.test.ts); the two models are independent
 * but fitted to overlapping historical data, so the envelope is also a floor of 300 s before year 1400. From 2028 on it is an
 * extrapolation estimate that no data validates: docs/error-budget.md.
 */
export function deltaTUncertaintySeconds(t: Instant): number {
  const y = decimalYear(t);
  // Leap-second era: TT - UTC is exact, so the uncertainty of delta T is that of UT1 - UTC (0.005 s inside the data, hindcast envelope after 2026-11-09).
  if (t >= FIRST_LEAP_MS && t < LEAP_SECONDS_EXPIRY_MS) return ut1MinusUtcUncertaintySeconds(t);
  if (y >= 1955 && y < 2028) return 1.5;
  if (y >= 1900 && y < 1955) return 3;
  if (y >= 1800 && y < 1900) return 6;
  if (y >= 1700 && y < 1800) return 10;
  if (y >= 1600 && y < 1700) return 20;
  if (y >= 1400 && y < 1600) return 300 - (280 * (y - 1400)) / 200;
  if (y >= 2028) {
    const d = y - 2027;
    return 1.5 + 0.12 * d + 0.0013 * d * d;
  }
  const u = (y - 1820) / 100;
  return Math.max(300, 10 + 3 * u * u);
}

/** Julian Date on the UT1 scale: the Instant (UTC) plus UT1 - UTC from the Earth orientation data (0 before 1972). */
export function instantToJdUt1(t: Instant): number {
  return JD_UNIX_EPOCH + t / MS_PER_DAY + ut1MinusUtcSeconds(t) / 86400;
}

/** Julian Date on the TT scale: UT1 plus delta T. `deltaT` (TT - UT1, seconds) overrides the model, for tests with identical time-scale inputs. */
export function instantToJdTt(t: Instant, deltaT?: number): number {
  return instantToJdUt1(t) + (deltaT ?? deltaTSeconds(t)) / 86400;
}

/** Inverse of {@link instantToJdTt}: the Instant (UTC) whose TT is `jdTt`. */
export function jdTtToInstant(jdTt: number, deltaT?: number): Instant {
  const approx = (jdTt - JD_UNIX_EPOCH) * MS_PER_DAY;
  let t = approx;
  for (let i = 0; i < 3; i++) t = approx - ((deltaT ?? deltaTSeconds(t)) + ut1MinusUtcSeconds(t)) * 1000;
  return t;
}
