/** Date tables: declination and equation of time sampled over a year, with optional daylight-saving shifts. */
import type { DialDocument } from '@gnomon/document';
import type { TimeZoneProvider } from '@gnomon/astro';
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
