/** Dial context: everything the line families need, derived once from the document. */
import type { DialDocument } from '@adlucem/document';
import { declinationAndEotForDate, createIntlTimeZoneProvider, type TimeZoneProvider } from '@adlucem/astro';
import { planeFrame, toPlane, type PlaneFrame } from './frames.ts';
import { D2R, type V2, type V3 } from './vec.ts';

/** |a'_z| below this means the style is parallel to the plane: no dial centre. */
export const PARALLEL_EPS = 1e-9;

export interface CasterGeom {
  kind: 'polarStyle' | 'perpendicular' | 'nodus';
  /** Nodus in drawing axes (x, y, height). */
  nodus: V3;
  /** Polar style: lower end of the style, in drawing axes. */
  styleBase: V3 | null;
  /** Polar style: a point of the style line above the surface (used to read the style shadow even when the base lies in the plane). */
  styleRef: V3 | null;
  /** Polar style: unit direction along the style, pointing away from the surface when possible. */
  styleDir: V3 | null;
  /** Polar style: length of the style from its base. */
  styleLengthMm: number;
  thicknessMm: number;
  /** Foot of the nodus: its projection on the plane. */
  foot: V2;
  /** Dial centre: where the style line (or the axis line through the nodus) meets the plane. Null when parallel. */
  centre: V2 | null;
}

export interface DialContext {
  latRad: number;
  lonRad: number;
  sinLat: number;
  cosLat: number;
  frame: PlaneFrame;
  /** Polar axis in ENU. */
  axisEnu: V3;
  /** Polar axis on the drawing axes. */
  axisPlane: V3;
  /** n . a: sine of the signed style height. */
  nDotA: number;
  /** Coefficients of n . s0(H) = P cos H + Q sin H. */
  nP: number;
  nQ: number;
  caster: CasterGeom;
  /** Largest |declination| of the year, radians (from the astronomy kernel). */
  deltaMaxRad: number;
  /**
   * Horizon-mask hook: altitude (radians) of the obstruction at a Sun azimuth (radians, from North clockwise).
   * Declination, analemma, azimuth/altitude curves and the live shadow are trimmed to the Sun above it.
   * Hour lines are geometric and ignore it.
   */
  horizonMask?: (azimuthRad: number) => number;
}

const tzProviderDefault: { p: TimeZoneProvider | null } = { p: null };
export function defaultTimeZoneProvider(): TimeZoneProvider {
  tzProviderDefault.p ??= createIntlTimeZoneProvider();
  return tzProviderDefault.p;
}

/**
 * Wrap a time zone provider so that an unknown zone name (the document only checks its shape) does not
 * throw: the zone then falls back to the nearest whole-hour meridian of the place, with no daylight saving.
 */
export function guardedTimeZone(provider: TimeZoneProvider, longitudeDeg: number): TimeZoneProvider {
  const fallback = Math.round(longitudeDeg / 15) * 60;
  return {
    utcOffsetMinutes(tz, t) {
      try {
        return provider.utcOffsetMinutes(tz, t);
      } catch {
        return fallback;
      }
    },
    standardOffsetMinutes(tz, t) {
      try {
        return provider.standardOffsetMinutes(tz, t);
      } catch {
        return fallback;
      }
    },
  };
}

const decCache = new Map<string, { dec: number; eot: number }>();
/** Declination (rad) and equation of time (s) for a calendar date, memoised (the warm ephemeris cache). */
export function dateSun(year: number, month: number, day: number, leapMean: boolean): { dec: number; eot: number } {
  const key = `${year}|${month}|${day}|${leapMean ? 1 : 0}`;
  let r = decCache.get(key);
  if (!r) {
    const x = declinationAndEotForDate(year, month, day, leapMean ? 'leapCycleMean' : 'noonUtc');
    r = { dec: x.declinationRad, eot: x.equationOfTimeSeconds };
    decCache.set(key, r);
  }
  return r;
}

export function deltaMax(year: number, leapMean: boolean): number {
  return Math.max(Math.abs(dateSun(year, 6, 21, leapMean).dec), Math.abs(dateSun(year, 12, 21, leapMean).dec));
}

/**
 * Declinations (radians) of the two solstice lines of the epoch year: exactly the values the solstice declination lines are drawn at
 * (21 June and 21 December, same epoch year and leap-cycle handling as deltaMax). decMin <= decMax.
 */
export function solsticeBand(year: number, leapMean: boolean): { decMin: number; decMax: number } {
  const jun = dateSun(year, 6, 21, leapMean).dec;
  const dec = dateSun(year, 12, 21, leapMean).dec;
  return { decMin: Math.min(jun, dec), decMax: Math.max(jun, dec) };
}

export function buildContext(doc: DialDocument, opts: { horizonMask?: (azimuthRad: number) => number } = {}): DialContext {
  const latRad = doc.place.latitudeDeg * D2R;
  const lonRad = doc.place.longitudeDeg * D2R;
  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const frame = planeFrame(doc.plane);
  const axisEnu: V3 = [0, cosLat, sinLat];
  const axisPlane = toPlane(frame, axisEnu);
  const nDotA = frame.n[1] * cosLat + frame.n[2] * sinLat;
  const nP = -sinLat * frame.n[1] + cosLat * frame.n[2];
  const nQ = -frame.n[0];
  const caster = buildCaster(doc, axisPlane);
  return {
    latRad, lonRad, sinLat, cosLat, frame, axisEnu, axisPlane, nDotA, nP, nQ, caster,
    deltaMaxRad: deltaMax(doc.time.epochYear, doc.time.leapCycleMean),
    ...(opts.horizonMask ? { horizonMask: opts.horizonMask } : {}),
  };
}

function buildCaster(doc: DialDocument, a: V3): CasterGeom {
  const c = doc.caster;
  if (c.kind === 'polarStyle') {
    const base: V3 = [c.footMm[0], c.footMm[1], c.standOffMm];
    // Rises away from the surface; a style parallel to the plane keeps the polar-axis direction (no rounding-noise sign flip).
    const sgn = a[2] < -PARALLEL_EPS ? -1 : 1;
    const dir: V3 = [a[0] * sgn, a[1] * sgn, a[2] * sgn];
    const nodus: V3 = [base[0] + c.nodusAlongStyleMm * dir[0], base[1] + c.nodusAlongStyleMm * dir[1], base[2] + c.nodusAlongStyleMm * dir[2]];
    const parallel = Math.abs(dir[2]) < PARALLEL_EPS;
    return {
      kind: 'polarStyle', nodus, styleBase: base, styleRef: styleRefPoint(base, dir, Math.max(c.lengthMm ?? c.nodusAlongStyleMm, c.nodusAlongStyleMm, 1)), styleDir: dir,
      styleLengthMm: Math.max(c.lengthMm ?? c.nodusAlongStyleMm, c.nodusAlongStyleMm),
      thicknessMm: c.thicknessMm ?? 0,
      foot: [nodus[0], nodus[1]],
      centre: parallel ? null : [base[0] - (base[2] * dir[0]) / dir[2], base[1] - (base[2] * dir[1]) / dir[2]],
    };
  }
  const nodus: V3 = c.kind === 'perpendicular' ? [c.footMm[0], c.footMm[1], c.heightMm] : [c.positionMm[0], c.positionMm[1], c.positionMm[2]];
  const parallel = Math.abs(a[2]) < PARALLEL_EPS;
  return {
    kind: c.kind, nodus, styleBase: null, styleRef: null, styleDir: null, styleLengthMm: 0, thicknessMm: 0,
    foot: [nodus[0], nodus[1]],
    centre: parallel ? null : [nodus[0] - (nodus[2] * a[0]) / a[2], nodus[1] - (nodus[2] * a[1]) / a[2]],
  };
}

function styleRefPoint(base: V3, dir: V3, t: number): V3 {
  return [base[0] + t * dir[0], base[1] + t * dir[1], base[2] + t * dir[2]];
}
