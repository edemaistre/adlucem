/** State of the light on the ring at one sun position (pure: declination and hour angle, or an instant, are arguments). */
import { declinationAndEotForDate, sunDirectionEnu, sunHourAngleRad, type Instant } from '@adlucem/astro';
import { dot } from '../../vec.ts';
import { ringFrame, pinholeSpot, pinholeU, rodMarkX, rodShadowInterval, sunEnu, wrapPi } from './geometry.ts';
import { resolveParams, validateEquatorialRingParams, type EquatorialRingParams, type ParamError } from './params.ts';

const R2D = 180 / Math.PI;

export type RingReason = 'lit' | 'sunBelowHorizon' | 'bandShadesRod' | 'sunBehindAperture' | 'spotOffBand';

export interface RingState {
  ok: true;
  reading: 'rod' | 'pinhole';
  declinationDeg: number;
  hourAngleDeg: number;
  sunAltitudeDeg: number;
  sunAzimuthDeg: number;
  sunUp: boolean;
  /** The geometry gives a mark on the band (horizon ignored). */
  geometryLit: boolean;
  /** geometryLit and the Sun above the mathematical horizon. */
  lit: boolean;
  reason: RingReason;
  /** Rod: the visible part of the rod shadow, pattern x and the y interval, mm. Null when none. */
  rodShadow: { xMm: number; yMinMm: number; yMaxMm: number } | null;
  /** Pinhole: pattern position of the light spot (also when it falls off the band, then geometryLit is false), or null when the Sun is behind the aperture. */
  spotMm: [number, number] | null;
}

export interface RingStateError {
  ok: false;
  errors: ParamError[];
}

/** State for a declination and an hour angle (radians). */
export function simulateEquatorialRing(params: EquatorialRingParams, declinationRad: number, hourAngleRad: number): RingState | RingStateError {
  const errors = validateEquatorialRingParams(params);
  if (!Number.isFinite(declinationRad) || !Number.isFinite(hourAngleRad)) errors.push({ field: 'sun', message: 'declination and hour angle must be finite' });
  else if (Math.abs(declinationRad) >= Math.PI / 2 - 1e-9) errors.push({ field: 'declinationRad', message: 'must be inside (-pi/2, pi/2)' });
  if (errors.length > 0) return { ok: false, errors };
  const p = resolveParams(params);
  const s = sunEnu(p.latRad, declinationRad, hourAngleRad);
  const sunUp = s[2] > 0;
  let geometryLit = false;
  let reason: RingReason = 'lit';
  let rodShadow: RingState['rodShadow'] = null;
  let spotMm: [number, number] | null = null;
  if (p.reading === 'rod') {
    const iv = rodShadowInterval(p, declinationRad);
    if (iv) {
      const y1 = p.sigma * iv.zMin;
      const y2 = p.sigma * iv.zMax;
      rodShadow = { xMm: rodMarkX(p, hourAngleRad), yMinMm: Math.min(y1, y2), yMaxMm: Math.max(y1, y2) };
      geometryLit = true;
    } else reason = 'bandShadesRod';
  } else {
    const u = pinholeU(p, hourAngleRad);
    if (Math.cos(u) <= 1e-12) reason = 'sunBehindAperture';
    else {
      spotMm = pinholeSpot(p, declinationRad, hourAngleRad);
      geometryLit = Math.abs(spotMm[1]) <= p.widthMm / 2;
      if (!geometryLit) reason = 'spotOffBand';
    }
  }
  if (geometryLit && !sunUp) reason = 'sunBelowHorizon';
  return {
    ok: true,
    reading: p.reading,
    declinationDeg: declinationRad * R2D,
    hourAngleDeg: wrapPi(hourAngleRad) * R2D,
    sunAltitudeDeg: Math.asin(Math.max(-1, Math.min(1, s[2]))) * R2D,
    sunAzimuthDeg: ((Math.atan2(s[0], s[1]) * R2D) % 360 + 360) % 360,
    sunUp,
    geometryLit,
    lit: geometryLit && sunUp,
    reason,
    rodShadow,
    spotMm,
  };
}

/** State at an instant (ms since 1970 UTC) for a site of the given longitude (degrees, east positive; latitude is in the parameters). */
export function simulateEquatorialRingAt(params: EquatorialRingParams, longitudeDeg: number, instant: Instant): RingState | RingStateError {
  if (!Number.isFinite(longitudeDeg) || !Number.isFinite(instant)) return { ok: false, errors: [{ field: 'time', message: 'longitude and instant must be finite' }] };
  const errors = validateEquatorialRingParams(params);
  if (errors.length > 0) return { ok: false, errors };
  const latRad = (params.latitudeDeg * Math.PI) / 180;
  const lonRad = (longitudeDeg * Math.PI) / 180;
  const s = sunDirectionEnu(instant, latRad, lonRad);
  const dec = Math.asin(Math.max(-1, Math.min(1, dot(s, ringFrame(latRad).a))));
  return simulateEquatorialRing(params, dec, sunHourAngleRad(instant, lonRad));
}

/** Days of the year (ISO dates) on which the Sun's declination is so small that the lit strip of the band is thinner than minLitMm: the rod shadow is not readable. */
export function equinoxBlackoutDays(params: EquatorialRingParams, year: number): string[] | RingStateError {
  const errors = validateEquatorialRingParams(params);
  if (!Number.isInteger(year)) errors.push({ field: 'year', message: 'must be an integer' });
  if (errors.length > 0) return { ok: false, errors };
  const p = resolveParams(params);
  const limit = Math.atan(p.minLitMm / (2 * p.radiusMm));
  const out: string[] = [];
  const dim = [31, (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  for (let m = 1; m <= 12; m++) {
    for (let d = 1; d <= dim[m - 1]!; d++) {
      if (Math.abs(declinationAndEotForDate(year, m, d, 'noonUtc').declinationRad) < limit) out.push(`${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
  }
  return out;
}

/** Aperture height that puts the noon spot of a Sun of declination d on the band mid line: z_h = 2 R tan d (the slider setting of a ring dial). */
export function apertureHeightForDeclination(radiusMm: number, declinationRad: number): number {
  return 2 * radiusMm * Math.tan(declinationRad);
}
