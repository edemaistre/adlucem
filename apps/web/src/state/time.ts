/** Civil-time helpers for the scrubber, using the platform tzdata through Intl. App layer only. */
import { createIntlTimeZoneProvider, type TimeZoneProvider } from '@adlucem/astro';

let provider: TimeZoneProvider | null = null;
export function tzProvider(): TimeZoneProvider {
  provider ??= createIntlTimeZoneProvider();
  return provider;
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(timeZone: string): Intl.DateTimeFormat {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    fmtCache.set(timeZone, f);
  }
  return f;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    fmt(timeZone).format(0);
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock parts of an instant in a zone. Falls back to UTC for an unknown zone. */
export function zonedParts(instantMs: number, timeZone: string): ZonedParts {
  let f: Intl.DateTimeFormat;
  try {
    f = fmt(timeZone);
  } catch {
    f = fmt('UTC');
  }
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(new Date(instantMs))) if (part.type !== 'literal') p[part.type] = Number(part.value);
  return { year: p['year']!, month: p['month']!, day: p['day']!, hour: p['hour']!, minute: p['minute']!, second: p['second']! };
}

/** Instant of a wall-clock time in a zone (the later instant in a repeated hour, the shifted one in a gap). */
export function zonedToInstant(year: number, month: number, day: number, hour: number, minute: number, second: number, timeZone: string): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  let t = guess;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(t, timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = asUtc - guess;
    if (diff === 0) break;
    t -= diff;
  }
  return t;
}

/** ISO date yyyy-mm-dd of an instant in a zone. */
export function isoDateInZone(instantMs: number, timeZone: string): string {
  const p = zonedParts(instantMs, timeZone);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Seconds since local midnight in the zone. */
export function secondsOfDay(instantMs: number, timeZone: string): number {
  const p = zonedParts(instantMs, timeZone);
  return p.hour * 3600 + p.minute * 60 + p.second;
}

export function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return { year, month, day };
}

/** Detected browser time zone, or UTC when unavailable. */
export function detectTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidTimeZone(tz) && /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(tz)) return tz;
  } catch {
    // Intl unavailable
  }
  return 'UTC';
}

/** IANA zone list from the platform, with UTC added when missing. */
export function listTimeZones(): string[] {
  let zones: string[] = [];
  try {
    const f = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
    if (f) zones = f.call(Intl, 'timeZone');
  } catch {
    zones = [];
  }
  if (!zones.includes('UTC')) zones = ['UTC', ...zones];
  return zones;
}

/** Nominal zone of a longitude: Etc/GMT-n for n hours east of Greenwich (the IANA sign is inverted). */
export function nominalZoneForLongitude(longitudeDeg: number): string {
  const n = Math.max(-12, Math.min(14, Math.round(longitudeDeg / 15)));
  if (n === 0) return 'UTC';
  return `Etc/GMT${n > 0 ? '-' : '+'}${Math.abs(n)}`;
}
