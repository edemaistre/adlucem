/** Date tables: declination and equation of time sampled over a year, with optional daylight-saving shifts. */
import type { DialDocument } from '@adlucem/document';
import { instantFromGregorian, sunApparent, sunLongitudeCrossing, type TimeZoneProvider } from '@adlucem/astro';
import { dateSun } from './context.ts';

export interface DateRow {
  doy: number;
  month: number;
  day: number;
  dec: number;
  eot: number;
  /** Daylight-saving shift in hours (0 or the zone's shift) at 12:00 UTC of that date. */
  dst: number;
}

const MONTH_LEN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const DOY_JUN21 = 172;
export const DOY_DEC21 = 355;

export function doyToMonthDay(doy: number): [number, number] {
  let d = doy;
  for (let m = 0; m < 12; m++) {
    const len = MONTH_LEN[m]!;
    if (d <= len) return [m + 1, d];
    d -= len;
  }
  return [12, 31];
}

export const monthDayToDoy = (month: number, day: number): number => MONTH_LEN.slice(0, month - 1).reduce((s, x) => s + x, 0) + day;

const cache = new Map<string, DateRow[]>();
const tzCaches = new WeakMap<TimeZoneProvider, Map<string, DateRow[]>>();

/** Rows every 4 days plus both solstices and, with `tz`, every daylight-saving switch to the day. Last row closes the year (Jan 1). */
export function yearTable(doc: DialDocument, tz: TimeZoneProvider | null): DateRow[] {
  const year = doc.time.epochYear;
  const leap = doc.time.leapCycleMean;
  const key = `${year}|${leap ? 1 : 0}|${tz ? doc.place.timeZone : '-'}`;
  let store = cache;
  if (tz) {
    let m = tzCaches.get(tz);
    if (!m) tzCaches.set(tz, (m = new Map()));
    store = m;
  }
  const hit = store.get(key);
  if (hit) return hit;
  const dstAt = (doy: number): number => {
    if (!tz) return 0;
    const [m, d] = doyToMonthDay(doy);
    const t = Date.UTC(year, m - 1, d, 12);
    return (tz.utcOffsetMinutes(doc.place.timeZone, t) - tz.standardOffsetMinutes(doc.place.timeZone, t)) / 60;
  };
  const doys = new Set<number>([DOY_JUN21, DOY_DEC21, 365]);
  for (let d = 1; d <= 365; d += 4) doys.add(d);
  const base = [...doys].sort((a, b) => a - b);
  if (tz) {
    // Locate each switch to the day by bisection between rows whose shift differs.
    for (let i = 0; i + 1 < base.length; i++) {
      let lo = base[i]!;
      let hi = base[i + 1]!;
      const slo = dstAt(lo);
      if (dstAt(hi) === slo) continue;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (dstAt(mid) === slo) lo = mid;
        else hi = mid;
      }
      doys.add(lo);
      doys.add(hi);
    }
  }
  const sorted = [...doys].sort((a, b) => a - b);
  const rows: DateRow[] = sorted.map((doy) => {
    const [month, day] = doyToMonthDay(doy);
    const s = dateSun(year, month, day, leap);
    return { doy, month, day, dec: s.dec, eot: s.eot, dst: dstAt(doy) };
  });
  const first = rows[0]!;
  rows.push({ ...first, doy: 366 });
  store.set(key, rows);
  return rows;
}

/** Linear interpolation of declination and equation of time at fractional row index t. */
export function rowAt(rows: DateRow[], t: number): { dec: number; eot: number; dst: number; doy: number } {
  const i = Math.min(rows.length - 2, Math.max(0, Math.floor(t)));
  const f = t - i;
  const a = rows[i]!;
  const b = rows[i + 1]!;
  return { dec: a.dec + (b.dec - a.dec) * f, eot: a.eot + (b.eot - a.eot) * f, dst: a.dst, doy: a.doy + (b.doy - a.doy) * f };
}

// ---------------------------------------------------------------- exact Sun place for sidereal and zodiac lines

export interface SiderealRow {
  /** Apparent declination, radians. */
  dec: number;
  /** Apparent right ascension of date, radians, unwrapped so that it increases through the year. */
  ra: number;
}

const sidCache = new Map<string, SiderealRow[]>();

/**
 * Daily table of the apparent declination and right ascension of the Sun at 12:00 UTC, from the astronomy kernel
 * (sunApparent), one row per day of a 365-day calendar year (29 February read as 28 February, like the other tables)
 * and a closing row for 1 January with the right ascension advanced by 2 pi. With `leap`, the mean over the four
 * consecutive years starting at `year` (right ascension averaged as offsets from the first year, so the wrap at 0 is safe).
 */
export function siderealRows(year: number, leap: boolean): SiderealRow[] {
  const key = `${year}|${leap ? 1 : 0}`;
  const hit = sidCache.get(key);
  if (hit) return hit;
  const years = leap ? [0, 1, 2, 3] : [0];
  const rows: SiderealRow[] = [];
  let prev = 0;
  for (let doy = 1; doy <= 365; doy++) {
    const [m, d] = doyToMonthDay(doy);
    const first = sunApparent(instantFromGregorian(year, m, d, 12));
    let dec = first.declinationRad;
    let raOff = 0;
    for (const k of years.slice(1)) {
      const x = sunApparent(instantFromGregorian(year + k, m, d, 12));
      dec += x.declinationRad;
      raOff += Math.atan2(Math.sin(x.rightAscensionRad - first.rightAscensionRad), Math.cos(x.rightAscensionRad - first.rightAscensionRad));
    }
    dec /= years.length;
    let ra = first.rightAscensionRad + raOff / years.length;
    if (doy > 1) {
      // Unwrap against the previous row.
      ra += 2 * Math.PI * Math.round((prev - ra) / (2 * Math.PI));
    }
    prev = ra;
    rows.push({ dec, ra });
  }
  rows.push({ dec: rows[0]!.dec, ra: rows[0]!.ra + 2 * Math.PI });
  sidCache.set(key, rows);
  return rows;
}

/** Linear interpolation of a daily sidereal table at fractional row index t. */
export function siderealAt(rows: SiderealRow[], t: number): SiderealRow {
  const i = Math.min(rows.length - 2, Math.max(0, Math.floor(t)));
  const f = t - i;
  const a = rows[i]!;
  const b = rows[i + 1]!;
  return { dec: a.dec + (b.dec - a.dec) * f, ra: a.ra + (b.ra - a.ra) * f };
}

const zodCache = new Map<string, number[]>();

/**
 * Apparent declination of the Sun at the twelve zodiac ingresses (ecliptic longitude 30 k degrees, true equinox of date),
 * from the astronomy kernel: the instant of each ingress is solved (sunLongitudeCrossing) and the declination is the
 * apparent one at that instant, so the ecliptic latitude, nutation and the true obliquity are all included.
 * With `leap`, the mean over the four consecutive years starting at `year`.
 */
export function zodiacDeclinations(year: number, leap: boolean): number[] {
  const key = `${year}|${leap ? 1 : 0}`;
  const hit = zodCache.get(key);
  if (hit) return hit;
  const years = leap ? [0, 1, 2, 3] : [0];
  const out = Array.from({ length: 12 }, (_, k) => years.reduce((s, y) => s + sunApparent(sunLongitudeCrossing(year + y, (k * Math.PI) / 6)).declinationRad, 0) / years.length);
  zodCache.set(key, out);
  return out;
}
