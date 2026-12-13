/**
 * "Why does my dial disagree with my watch?" (conventions.md section 3), computed from the kernel only.
 *
 *   civil clock = apparent solar time - equation of time - (lambda - lambda_z) / 15 h + daylight saving [+ rounding]
 *
 * apparent time: 12 h + H / 15 with H from sunHourAngleRad. Equation of time: equationOfTimeSeconds (apparent minus mean).
 * Zone meridian lambda_z = 15 degrees x standard UTC offset in hours (createIntlTimeZoneProvider). The civil clock reading
 * itself is read from the zone with Intl, independently of the provider, so any difference left is reported as
 * 'zoneOffsetRounding' (historical offsets that are not whole minutes) instead of being hidden.
 */
import type { DialDocument } from '@adlucem/document';
import { createIntlTimeZoneProvider, declinationAndEotForDate, equationOfTimeSeconds, sunHourAngleRad, ut1MinusUtcSeconds, type TimeZoneProvider } from '@adlucem/astro';

const DAY = 86_400;
const D2R = Math.PI / 180;

export type WatchPartKind = 'equationOfTime' | 'longitude' | 'daylightSaving' | 'zoneOffsetRounding';

export interface WatchPart {
  kind: WatchPartKind;
  /** Seconds added to the apparent solar time to reach the civil clock time. */
  seconds: number;
  /** Catalogue key of the sentence that explains it (see watchCatalog). Variables for the sentence are in `vars`. */
  explanationKey: string;
  vars: Record<string, string | number>;
}

export interface ClockReading {
  /** Seconds since local midnight, in [0, 86400). */
  seconds: number;
  /** HH:MM:SS (truncated to whole seconds). */
  text: string;
}

export interface WatchExplanation {
  instantMs: number;
  timeZone: string;
  apparentTime: ClockReading;
  civilClockTime: ClockReading;
  /** civil clock time minus apparent solar time, seconds, wrapped to [-43200, 43200). */
  differenceSeconds: number;
  /** The contributions. Their sum equals differenceSeconds up to `residualSeconds`. */
  parts: WatchPart[];
  /**
   * differenceSeconds minus the sum of the parts minus the Earth-rotation term (details.earthRotationSeconds).
   * A watch follows UTC and the Sun follows Earth rotation (UT1); their difference, at most 0.9 s, is reported in the details,
   * not as a bar. What remains here is numerical noise and offsets that are not whole minutes.
   */
  residualSeconds: number;
  details: {
    equationOfTimeSeconds: number;
    longitudeDeg: number;
    zoneMeridianDeg: number;
    /** (lambda - lambda_z) x 240 s per degree. */
    longitudeCorrectionSeconds: number;
    standardOffsetMinutes: number;
    utcOffsetMinutes: number;
    daylightSavingMinutes: number;
    /** Offset actually in force, seconds, read with Intl (not rounded to minutes). */
    offsetSeconds: number;
    /** Seconds added to the apparent time because a watch follows UTC and the Sun follows UT1: -(UT1 - UTC), below 0.9 s in magnitude. */
    earthRotationSeconds: number;
  };
}

export interface WatchOptions {
  timeZone?: TimeZoneProvider;
}

let defaultProvider: TimeZoneProvider | null = null;

const mod = (x: number, m: number): number => ((x % m) + m) % m;
const wrapHalfDay = (s: number): number => mod(s + DAY / 2, DAY) - DAY / 2;
const pad2 = (n: number): string => String(n).padStart(2, '0');

export function clockText(secondsOfDay: number): string {
  const s = Math.floor(mod(secondsOfDay, DAY));
  return `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(s % 60)}`;
}

const reading = (seconds: number): ClockReading => {
  const s = mod(seconds, DAY);
  return { seconds: s, text: clockText(s) };
};

/** UTC offset in force in a zone, in seconds, read from Intl at whole-second resolution. */
export function zoneOffsetSeconds(timeZone: string, instantMs: number): number {
  const floorMs = Math.floor(instantMs / 1000) * 1000;
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p: Record<string, number> = {};
  for (const part of fmt.formatToParts(new Date(floorMs))) if (part.type !== 'literal') p[part.type] = Number(part.value);
  const asUtc = Date.UTC(p['year']!, p['month']! - 1, p['day']!, p['hour']!, p['minute']!, p['second']!);
  return Math.round((asUtc - floorMs) / 1000);
}

const splitMinSec = (seconds: number): { minutes: number; seconds: number } => {
  const a = Math.round(Math.abs(seconds));
  return { minutes: Math.floor(a / 60), seconds: a % 60 };
};

export function explainWatchDifference(doc: DialDocument, instantMs: number, opts: WatchOptions = {}): WatchExplanation {
  const tz = opts.timeZone ?? (defaultProvider ??= createIntlTimeZoneProvider());
  const zone = doc.place.timeZone;
  const lonDeg = doc.place.longitudeDeg;

  const H = sunHourAngleRad(instantMs, lonDeg * D2R);
  const apparentSeconds = mod(DAY / 2 + (H / D2R) * 240, DAY);
  const eot = equationOfTimeSeconds(instantMs);

  const offsetSec = zoneOffsetSeconds(zone, instantMs);
  const civilSeconds = mod(instantMs / 1000 + offsetSec, DAY);

  const stdMin = tz.standardOffsetMinutes(zone, instantMs);
  const utcMin = tz.utcOffsetMinutes(zone, instantMs);
  const zoneMeridianDeg = (stdMin / 60) * 15;
  // Longitude and meridian are compared modulo 360 degrees (Pacific/Chatham: meridian 191.25 E, place 176.55 W).
  const lonDiffDeg = mod(lonDeg - zoneMeridianDeg + 180, 360) - 180;
  const lonCorr = lonDiffDeg * 240;
  const dstMin = utcMin - stdMin;
  const rounding = offsetSec - utcMin * 60;

  const parts: WatchPart[] = [];

  const eotPart = -eot;
  parts.push({
    kind: 'equationOfTime',
    seconds: eotPart,
    explanationKey: Math.abs(eotPart) < 0.5 ? 'watch.part.equationOfTime.none' : eotPart < 0 ? 'watch.part.equationOfTime.dialLater' : 'watch.part.equationOfTime.dialEarlier',
    vars: { ...splitMinSec(eotPart) },
  });

  const lonPart = -lonCorr;
  parts.push({
    kind: 'longitude',
    seconds: lonPart,
    explanationKey: Math.abs(lonPart) < 0.5 ? 'watch.part.longitude.none' : lonPart < 0 ? 'watch.part.longitude.dialLater' : 'watch.part.longitude.dialEarlier',
    vars: { ...splitMinSec(lonPart), degrees: Math.round(Math.abs(lonDiffDeg) * 100) / 100, meridian: Math.round(zoneMeridianDeg * 100) / 100 },
  });

  parts.push({
    kind: 'daylightSaving',
    seconds: dstMin * 60,
    explanationKey: dstMin !== 0 ? 'watch.part.daylightSaving.on' : 'watch.part.daylightSaving.off',
    vars: { hours: Math.floor(Math.abs(dstMin) / 60), minutes: Math.abs(dstMin) % 60 },
  });

  if (rounding !== 0) {
    parts.push({ kind: 'zoneOffsetRounding', seconds: rounding, explanationKey: 'watch.part.zoneOffsetRounding.some', vars: { seconds: Math.abs(rounding) } });
  }

  const differenceSeconds = wrapHalfDay(civilSeconds - apparentSeconds);
  const earthRotationSeconds = -ut1MinusUtcSeconds(instantMs);
  const sum = parts.reduce((s, p) => s + p.seconds, 0) + earthRotationSeconds;

  return {
    instantMs,
    timeZone: zone,
    apparentTime: reading(apparentSeconds),
    civilClockTime: reading(civilSeconds),
    differenceSeconds,
    parts,
    residualSeconds: differenceSeconds - sum,
    details: {
      equationOfTimeSeconds: eot,
      longitudeDeg: lonDeg,
      zoneMeridianDeg,
      longitudeCorrectionSeconds: lonCorr,
      standardOffsetMinutes: stdMin,
      utcOffsetMinutes: utcMin,
      daylightSavingMinutes: dstMin,
      offsetSeconds: offsetSec,
      earthRotationSeconds,
    },
  };
}

export interface EquationOfTimeRow {
  year: number;
  month: number;
  day: number;
  /** ISO calendar date YYYY-MM-DD. */
  dateIso: string;
  /** Equation of time, seconds, apparent minus mean, at 12:00 UTC of the date (or the four-year mean). */
  equationOfTimeSeconds: number;
}

export interface EquationOfTimeTableOptions {
  /** Average the four years starting at `year`, as the dial lines do (TimeSpec.leapCycleMean). */
  leapCycleMean?: boolean;
}

/** Equation of time on 1 January and every `stepDays` days after it, up to 31 December, from the kernel. */
export function equationOfTimeTable(year: number, stepDays: number, opts: EquationOfTimeTableOptions = {}): EquationOfTimeRow[] {
  if (!Number.isFinite(year) || !Number.isInteger(year)) throw new RangeError('year must be an integer');
  if (!Number.isFinite(stepDays) || stepDays < 1) throw new RangeError('stepDays must be at least 1');
  const step = Math.floor(stepDays);
  const start = Date.UTC(2001, 0, 1); // 2001 is a common year: day numbering without 29 February.
  const rows: EquationOfTimeRow[] = [];
  for (let k = 0; k < 365; k += step) {
    const d = new Date(start + k * 86_400_000);
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const eot = declinationAndEotForDate(year, month, day, opts.leapCycleMean ? 'leapCycleMean' : 'noonUtc').equationOfTimeSeconds;
    rows.push({ year, month, day, dateIso: `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`, equationOfTimeSeconds: eot });
  }
  return rows;
}

/** Signed duration as [-]h:mm:ss or [-]m:ss for display; the sign is explicit, "+" for positive. */
export function formatSignedDuration(seconds: number, opts: { plus?: boolean } = {}): string {
  const r = Math.round(seconds);
  const sign = r < 0 ? '-' : opts.plus && r > 0 ? '+' : '';
  const a = Math.abs(r);
  const h = Math.floor(a / 3600);
  const m = Math.floor((a % 3600) / 60);
  const s = a % 60;
  return h > 0 ? `${sign}${h}:${pad2(m)}:${pad2(s)}` : `${sign}${m}:${pad2(s)}`;
}
