/**
 * Sun events: rise, transit, set, twilights, solstices, equinoxes and zodiac ingresses.
 * All instants are Instants (UT1 read as UTC, docs/conventions.md section 2); delta T comes from the model unless `deltaTSeconds` is given.
 *
 * Rise and set are the instants at which the altitude of the Sun's centre crosses a threshold `h0Rad`.
 * Default h0 = -50 arcmin = -0.8333 degree, the almanac convention (34' refraction plus 16' semi-diameter) applied to the airless geometric altitude.
 * If `refraction` is passed, the refracted altitude is compared with h0 instead.
 */
import { sunApparent, sunTopocentric, type TopocentricOptions } from './sun.ts';
import { instantFromGregorian } from './calendar.ts';
import type { Instant } from './types.ts';

const MS_PER_DAY = 86_400_000;
const D2R = Math.PI / 180;

/** Standard rise and set threshold, radians (-50 arcmin). */
export const STANDARD_RISE_SET_ALTITUDE_RAD = (-50 / 60) * D2R;

export interface RiseSetOptions extends TopocentricOptions {
  /** Altitude threshold in radians. Default {@link STANDARD_RISE_SET_ALTITUDE_RAD}. */
  h0Rad?: number;
}

export type DayState = 'normal' | 'polarDay' | 'polarNight';

export interface RiseTransitSet {
  /** First rise in the window, or null */
  rise: Instant | null;
  /** First upper culmination in the window, or null (never null for the 24 h 2 min window used here) */
  transit: Instant | null;
  /** First set in the window, or null */
  set: Instant | null;
  /** Altitude of the Sun at transit (airless unless refraction was requested), radians */
  transitAltitudeRad: number;
  /** `polarDay` when the Sun stays above h0 over the whole window, `polarNight` when it stays below, else `normal` */
  state: DayState;
}

const STEP_MS = 10 * 60_000;
const WINDOW_MS = MS_PER_DAY + 2 * 60_000;

/** Root of f on [a, b] with f(a) and f(b) of opposite signs, Illinois regula falsi, to `tolMs` milliseconds. */
function refine(f: (t: number) => number, a: number, b: number, fa: number, fb: number, tolMs: number): number {
  let side = 0;
  for (let i = 0; i < 80 && b - a > tolMs; i++) {
    const c = (fa * b - fb * a) / (fa - fb);
    const m = Math.min(b - tolMs / 4, Math.max(a + tolMs / 4, c));
    const fm = f(m);
    if (fm === 0) return m;
    if (fm * fb > 0) {
      b = m;
      fb = fm;
      if (side === -1) fa /= 2;
      side = -1;
    } else {
      a = m;
      fa = fm;
      if (side === 1) fb /= 2;
      side = 1;
    }
  }
  return (a + b) / 2;
}

/**
 * Rise, transit and set of the Sun in the 24 h 2 min window starting at `t0`.
 * Polar cases return null for rise and set with `state` polarDay or polarNight. Never throws and never returns NaN for finite input.
 */
export function sunRiseTransitSet(t0: Instant, latitudeRad: number, longitudeRad: number, opts: RiseSetOptions = {}): RiseTransitSet {
  const h0 = opts.h0Rad ?? STANDARD_RISE_SET_ALTITUDE_RAD;
  const alt = (t: number): number => {
    const s = sunTopocentric(t, latitudeRad, longitudeRad, opts);
    return (opts.refraction ? s.apparentAltitudeRad : s.altitudeRad) - h0;
  };
  const ha = (t: number): number => sunTopocentric(t, latitudeRad, longitudeRad, opts).hourAngleRad;
  let rise: Instant | null = null;
  let set: Instant | null = null;
  let transit: Instant | null = null;
  let above = 0;
  const n = Math.ceil(WINDOW_MS / STEP_MS);
  let tPrev = t0;
  let fPrev = alt(tPrev);
  let hPrev = ha(tPrev);
  if (fPrev >= 0) above++;
  for (let i = 1; i <= n; i++) {
    const tCur = i === n ? t0 + WINDOW_MS : t0 + i * STEP_MS;
    const fCur = alt(tCur);
    const hCur = ha(tCur);
    if (fCur >= 0) above++;
    if (rise === null && fPrev < 0 && fCur >= 0) rise = refine(alt, tPrev, tCur, fPrev, fCur, 1);
    if (set === null && fPrev >= 0 && fCur < 0) set = refine(alt, tPrev, tCur, fPrev, fCur, 1);
    if (transit === null && hPrev < 0 && hCur >= 0 && hCur - hPrev < Math.PI) transit = refine(ha, tPrev, tCur, hPrev, hCur, 1);
    tPrev = tCur;
    fPrev = fCur;
    hPrev = hCur;
  }
  const tt = transit ?? t0;
  const transitAlt = alt(tt) + h0;
  const state: DayState = rise !== null || set !== null ? 'normal' : above > 0 ? 'polarDay' : 'polarNight';
  return { rise, transit, set, transitAltitudeRad: transitAlt, state };
}

export interface Twilights {
  civil: { dawn: Instant | null; dusk: Instant | null };
  nautical: { dawn: Instant | null; dusk: Instant | null };
  astronomical: { dawn: Instant | null; dusk: Instant | null };
}

/** Civil (-6), nautical (-12) and astronomical (-18 degrees) twilight of the Sun's geometric centre, airless, in the window starting at t0. */
export function sunTwilights(t0: Instant, latitudeRad: number, longitudeRad: number, opts: TopocentricOptions = {}): Twilights {
  const at = (deg: number): { dawn: Instant | null; dusk: Instant | null } => {
    const r = sunRiseTransitSet(t0, latitudeRad, longitudeRad, { ...opts, refraction: false, h0Rad: deg * D2R });
    return { dawn: r.rise, dusk: r.set };
  };
  return { civil: at(-6), nautical: at(-12), astronomical: at(-18) };
}

/**
 * Instant in a Gregorian year at which the apparent ecliptic longitude of the Sun (true equinox of date) equals `targetLongitudeRad`.
 * Newton iteration on the longitude, mean rate 360 degrees per tropical year. Converges to well below 1 ms.
 */
export function sunLongitudeCrossing(year: number, targetLongitudeRad: number, deltaT?: number): Instant {
  const target = ((targetLongitudeRad % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const rate = (2 * Math.PI) / (365.2421896698 * MS_PER_DAY);
  let t = instantFromGregorian(year, 3, 20, 12) + (target / (2 * Math.PI)) * 365.2421896698 * MS_PER_DAY;
  for (let i = 0; i < 8; i++) {
    const lon = sunApparent(t, deltaT).eclipticLongitudeRad;
    let d = lon - target;
    d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
    t -= d / rate;
    if (Math.abs(d / rate) < 1) break;
  }
  return t;
}

export interface Seasons {
  marchEquinox: Instant;
  juneSolstice: Instant;
  septemberEquinox: Instant;
  decemberSolstice: Instant;
}

/** Equinoxes and solstices of a Gregorian year (apparent longitude 0, 90, 180, 270 degrees). */
export function sunSeasons(year: number, deltaT?: number): Seasons {
  return {
    marchEquinox: sunLongitudeCrossing(year, 0, deltaT),
    juneSolstice: sunLongitudeCrossing(year, Math.PI / 2, deltaT),
    septemberEquinox: sunLongitudeCrossing(year, Math.PI, deltaT),
    decemberSolstice: sunLongitudeCrossing(year, 1.5 * Math.PI, deltaT),
  };
}

/** The twelve zodiac ingresses of a Gregorian year: entry k is the instant the Sun reaches longitude 30 k degrees (k = 0 Aries, 3 Cancer, 6 Libra, 9 Capricorn). */
export function zodiacIngresses(year: number, deltaT?: number): Instant[] {
  return Array.from({ length: 12 }, (_, k) => sunLongitudeCrossing(year, (k * Math.PI) / 6, deltaT));
}
