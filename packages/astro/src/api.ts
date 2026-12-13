/**
 * Public contract of @adlucem/astro used by the other packages (conventions.md sections 1 to 4).
 * Signatures and units are frozen: radians, Instant = ms since the Unix epoch on the UTC scale, equation of time in seconds (apparent minus mean).
 * Bodies run on the Phase 1 kernel: VSOP87D Sun, IAU 2000B nutation, delta T model (see deltat.ts and docs/error-budget.md).
 */
import type { Instant } from './types.ts';
import { greenwichMeanSiderealTimeRad, greenwichApparentSiderealTimeRad, sunApparent, equationOfTimeAt, sunApparentTt } from './sun.ts';
import { instantToJdUt1, instantToJdTt } from './deltat.ts';
import { calendarToJd, daysInMonth } from './calendar.ts';

const TWO_PI = 2 * Math.PI;

/** Wrap an angle to (-pi, pi]. */
export function wrapPi(x: number): number {
  const y = x - TWO_PI * Math.floor((x + Math.PI) / TWO_PI);
  return y === -Math.PI ? Math.PI : y;
}

/** Greenwich mean sidereal time, radians in [0, 2pi). UT1 is the Instant (Meeus 12.4). The apparent value is `greenwichApparentSiderealTimeRad`. */
export function greenwichSiderealTimeRad(t: Instant): number {
  return greenwichMeanSiderealTimeRad(instantToJdUt1(t));
}

/** Local apparent hour angle of the Sun, radians in (-pi, pi]; zero at upper culmination, positive westward. Geocentric apparent Sun. */
export function sunHourAngleRad(t: Instant, longitudeRad: number): number {
  const ut1 = instantToJdUt1(t);
  const sun = sunApparentTt(instantToJdTt(t));
  return wrapPi(greenwichApparentSiderealTimeRad(ut1, instantToJdTt(t)) + longitudeRad - sun.rightAscensionRad);
}

/** Equation of time in seconds, apparent minus mean solar time (conventions.md section 3). */
export function equationOfTimeSeconds(t: Instant): number {
  return equationOfTimeAt(t);
}

/** Unit vector from the observer to the Sun in ENU (x east, y north, z up): geocentric apparent Sun, no parallax, no refraction. Use `sunTopocentric` for the topocentric direction. */
export function sunDirectionEnu(t: Instant, latitudeRad: number, longitudeRad: number): [number, number, number] {
  const dec = sunApparent(t).declinationRad;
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

/** Instant at 12:00 UTC of a Gregorian calendar date. A day beyond the end of the month is clamped to the last day (29 February becomes 28 February in common years). */
function noonUtcInstant(year: number, month: number, day: number): Instant {
  const d = Math.min(day, daysInMonth(year, month));
  return (calendarToJd(year, month, d, 'gregorian') + 0.5 - 2440587.5) * 86_400_000;
}

/**
 * Declination and equation of time for a calendar date (proleptic Gregorian) at 12:00 UTC.
 * With `leapCycleMean`, the average over the four consecutive years starting at `year` (drift-free dial lines).
 * 29 February is read as 28 February in common years. See `leapCycleDrift` for the spread inside the cycle.
 */
export function declinationAndEotForDate(year: number, month: number, day: number, mode: 'noonUtc' | 'leapCycleMean' = 'noonUtc'): DeclinationAndEot {
  const at = (y: number): DeclinationAndEot => {
    const inst = noonUtcInstant(y, month, day);
    return { declinationRad: sunApparent(inst).declinationRad, equationOfTimeSeconds: equationOfTimeAt(inst) };
  };
  if (mode === 'noonUtc') return at(year);
  const items = [0, 1, 2, 3].map((k) => at(year + k));
  return {
    declinationRad: items.reduce((s, x) => s + x.declinationRad, 0) / 4,
    equationOfTimeSeconds: items.reduce((s, x) => s + x.equationOfTimeSeconds, 0) / 4,
  };
}

export interface LeapCycleDriftReport {
  /** The four single-year values, in order year, year+1, year+2, year+3 */
  years: DeclinationAndEot[];
  /** The leap-cycle mean (what a dial drawn for the cycle uses) */
  mean: DeclinationAndEot;
  /** Largest absolute deviation of a single year from the mean, declination in radians and EoT in seconds */
  maxDeviation: DeclinationAndEot;
  /** Peak-to-peak spread inside the cycle */
  spread: DeclinationAndEot;
}

/** Drift of declination and equation of time across the four years of a leap cycle for one calendar date (a dial is read in every year of the cycle). */
export function leapCycleDrift(year: number, month: number, day: number): LeapCycleDriftReport {
  const years = [0, 1, 2, 3].map((k) => declinationAndEotForDate(year + k, month, day, 'noonUtc'));
  const mean = declinationAndEotForDate(year, month, day, 'leapCycleMean');
  const dec = years.map((y) => y.declinationRad);
  const eot = years.map((y) => y.equationOfTimeSeconds);
  return {
    years,
    mean,
    maxDeviation: {
      declinationRad: Math.max(...dec.map((d) => Math.abs(d - mean.declinationRad))),
      equationOfTimeSeconds: Math.max(...eot.map((e) => Math.abs(e - mean.equationOfTimeSeconds))),
    },
    spread: { declinationRad: Math.max(...dec) - Math.min(...dec), equationOfTimeSeconds: Math.max(...eot) - Math.min(...eot) },
  };
}

/** Source of IANA time zone offsets, injected so the kernel never touches the host. */
export interface TimeZoneProvider {
  /** UTC offset in minutes (east positive) of the zone at the instant, including daylight saving. */
  utcOffsetMinutes(timeZone: string, t: Instant): number;
  /** Standard (non daylight-saving) UTC offset in minutes at the instant. */
  standardOffsetMinutes(timeZone: string, t: Instant): number;
}

/** Earliest instant the zone provider evaluates (1800-01-01 UTC); earlier instants return the offset at that instant (the zone's local mean time). */
const ZONE_MIN_INSTANT = -5_364_662_400_000;

/**
 * Zone provider backed by ECMA-402 Intl (platform tzdata).
 * Validated against Python zoneinfo for 1970-2037 (tools/validation, timezone.gate.test.ts). Offsets are whole minutes (seconds of
 * historical local mean times are rounded). Instants before 1800 use the offset of 1800-01-01. Non-finite instants throw a RangeError.
 * `standardOffsetMinutes` is the smaller of the January and July offsets of the year: exact for zones with regular daylight saving, not for
 * zones with permanent changes of standard time, negative DST (Ireland) or double summer time (documented in docs/error-budget.md).
 */
export function createIntlTimeZoneProvider(): TimeZoneProvider {
  const formatters = new Map<string, Intl.DateTimeFormat>();
  const offset = (timeZone: string, t: Instant): number => {
    if (!Number.isFinite(t)) throw new RangeError('Instant must be a finite number');
    const tc = Math.max(t, ZONE_MIN_INSTANT);
    let fmt = formatters.get(timeZone);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat('en-US', {
        timeZone, calendar: 'iso8601', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
      });
      formatters.set(timeZone, fmt);
    }
    const parts: Record<string, number> = {};
    for (const p of fmt.formatToParts(new Date(tc))) if (p.type !== 'literal') parts[p.type] = Number(p.value);
    const asUtc = Date.UTC(2000, parts['month']! - 1, parts['day']!, parts['hour']!, parts['minute']!, parts['second']!);
    const d = new Date(asUtc);
    d.setUTCFullYear(parts['year']!);
    return Math.round((d.getTime() - Math.floor(tc / 1000) * 1000) / 60000);
  };
  return {
    utcOffsetMinutes: offset,
    standardOffsetMinutes(timeZone, t) {
      const y = new Date(Math.max(t, ZONE_MIN_INSTANT)).getUTCFullYear();
      const jan = new Date(Date.UTC(2000, 0, 1));
      jan.setUTCFullYear(y);
      const jul = new Date(Date.UTC(2000, 6, 1));
      jul.setUTCFullYear(y);
      return Math.min(offset(timeZone, jan.getTime()), offset(timeZone, jul.getTime()));
    },
  };
}
