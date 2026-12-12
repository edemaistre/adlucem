/**
 * Public contract of @gnomon/astro used by the other packages (conventions.md sections 1 to 4).
 * The signatures are frozen for the overnight run; accuracy improves behind them (Gate 1).
 * Current bodies are low-precision (about 0.01 degree) and are replaced by the Phase 1 kernel.
 */
import type { Instant } from './types.ts';
import { julianDayUtc, julianCenturiesFromInstant } from './time.ts';
import { sunLowPrecision } from './sun-low.ts';

const TWO_PI = 2 * Math.PI;
const D2R = Math.PI / 180;
const MS_PER_DAY = 86_400_000;

/** Wrap an angle to (-pi, pi]. */
export function wrapPi(x: number): number {
  const y = x - TWO_PI * Math.floor((x + Math.PI) / TWO_PI);
  return y === -Math.PI ? Math.PI : y;
}

/** Greenwich mean sidereal time, radians in [0, 2pi). Meeus 12.4, UT taken as UTC (skeleton level). */
export function greenwichSiderealTimeRad(t: Instant): number {
  const d = julianDayUtc(t) - 2451545.0;
  const T = julianCenturiesFromInstant(t);
  const deg = 280.46061837 + 360.98564736629 * d + 0.000387933 * T * T - (T * T * T) / 38710000;
  const r = (deg * D2R) % TWO_PI;
  return r < 0 ? r + TWO_PI : r;
}

/** Local apparent hour angle of the Sun, radians in (-pi, pi]; zero at upper culmination, positive westward. */
export function sunHourAngleRad(t: Instant, longitudeRad: number): number {
  const sun = sunLowPrecision(t);
  return wrapPi(greenwichSiderealTimeRad(t) + longitudeRad - sun.rightAscensionRad);
}

/** Equation of time in seconds, apparent minus mean solar time (conventions.md section 3). */
export function equationOfTimeSeconds(t: Instant): number {
  // apparent solar time = 12 h + H/15 (hours), mean solar time = UT + lon/15; longitude cancels.
  const H0 = sunHourAngleRad(t, 0);
  const utHours = (((t % MS_PER_DAY) + MS_PER_DAY) % MS_PER_DAY) / 3_600_000;
  let diffHours = 12 + (H0 * 12) / Math.PI - utHours;
  diffHours -= 24 * Math.round(diffHours / 24);
  return diffHours * 3600;
}

/** Unit vector from the observer to the Sun in ENU (x east, y north, z up), no refraction. */
export function sunDirectionEnu(t: Instant, latitudeRad: number, longitudeRad: number): [number, number, number] {
  const dec = sunLowPrecision(t).declinationRad;
  const H = sunHourAngleRad(t, longitudeRad);
  return sunDirectionFromHourAngle(latitudeRad, dec, H);
}

/** Sun direction in ENU from latitude, declination and hour angle (conventions.md section 4). */
export function sunDirectionFromHourAngle(latitudeRad: number, declinationRad: number, hourAngleRad: number): [number, number, number] {
  const sp = Math.sin(latitudeRad);
  const cp = Math.cos(latitudeRad);
  const sd = Math.sin(declinationRad);
  const cd = Math.cos(declinationRad);
  const cH = Math.cos(hourAngleRad);
  return [-cd * Math.sin(hourAngleRad), sd * cp - cd * sp * cH, sp * sd + cp * cd * cH];
}

export interface DeclinationAndEot {
  declinationRad: number;
  equationOfTimeSeconds: number;
}

/**
 * Declination and equation of time for a calendar date (proleptic Gregorian) at 12:00 UTC.
 * With `leapCycleMean`, the average over the four consecutive years starting at `year` (drift-free dial lines).
 */
export function declinationAndEotForDate(year: number, month: number, day: number, mode: 'noonUtc' | 'leapCycleMean' = 'noonUtc'): DeclinationAndEot {
  const at = (y: number): DeclinationAndEot => {
    const t = Date.UTC(2000, month - 1, day, 12);
    const d = new Date(t);
    d.setUTCFullYear(y);
    const inst = d.getTime();
    return { declinationRad: sunLowPrecision(inst).declinationRad, equationOfTimeSeconds: equationOfTimeSeconds(inst) };
  };
  if (mode === 'noonUtc') return at(year);
  const items = [0, 1, 2, 3].map((k) => at(year + k));
  return {
    declinationRad: items.reduce((s, x) => s + x.declinationRad, 0) / 4,
    equationOfTimeSeconds: items.reduce((s, x) => s + x.equationOfTimeSeconds, 0) / 4,
  };
}

/** Source of IANA time zone offsets, injected so the kernel never touches the host. */
export interface TimeZoneProvider {
  /** UTC offset in minutes (east positive) of the zone at the instant, including daylight saving. */
  utcOffsetMinutes(timeZone: string, t: Instant): number;
  /** Standard (non daylight-saving) UTC offset in minutes at the instant. */
  standardOffsetMinutes(timeZone: string, t: Instant): number;
}

/** Zone provider backed by ECMA-402 Intl (platform tzdata). */
export function createIntlTimeZoneProvider(): TimeZoneProvider {
  const offset = (timeZone: string, t: Instant): number => {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    const parts: Record<string, number> = {};
    for (const p of fmt.formatToParts(new Date(t))) if (p.type !== 'literal') parts[p.type] = Number(p.value);
    const asUtc = Date.UTC(parts['year']!, parts['month']! - 1, parts['day']!, parts['hour']!, parts['minute']!, parts['second']!);
    return Math.round((asUtc - Math.floor(t / 1000) * 1000) / 60000);
  };
  return {
    utcOffsetMinutes: offset,
    standardOffsetMinutes(timeZone, t) {
      // Standard offset = the smaller of the January and July offsets of the same year (southern hemisphere safe).
      const y = new Date(t).getUTCFullYear();
      return Math.min(offset(timeZone, Date.UTC(y, 0, 1)), offset(timeZone, Date.UTC(y, 6, 1)));
    },
  };
}
