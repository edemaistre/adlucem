/**
 * Geometry of the equatorial ring. Own frame (m, e, a), all right-handed with m x e = a:
 *   a = (0, cos lat, sin lat)   polar axis (conventions.md section 4)
 *   m = (0, -sin lat, cos lat)  in the meridian plane, perpendicular to a: the direction of the Sun at hour angle 0 and declination 0
 *   e = (1, 0, 0)               East
 * The Sun of declination d and hour angle H is  s = cos d cos H m - cos d sin H e + sin d a  (derived from section 4).
 * Band point at band angle theta and height z along the axis:  p = R (cos theta m + sin theta e) + z a.
 * The hour circle of the Sun is at theta = -H, so a thin rod along the axis throws its shadow on theta = pi - H.
 *
 * Pattern (unrolled band) coordinates, millimetres, y up. The reader stands inside the ring with the visible pole above his head
 * (up = sigma a, sigma = +1 in the northern hemisphere, -1 in the southern) and looks at the band point of angle theta0:
 *   x = sigma R wrapPi(theta0 - theta)   (positive to the reader's right)      y = sigma z
 * theta0 = pi for the rod (x = 0 is the shadow at noon), theta0 = theta_h + pi for the pinhole (x = 0 is opposite the aperture).
 * Summer is at the bottom and winter at the top of the pattern in both hemispheres.
 */
import { dot, type V3 } from '../../vec.ts';
import type { ResolvedRingParams } from './params.ts';

export const TWO_PI = 2 * Math.PI;

export function wrapPi(x: number): number {
  let y = x % TWO_PI;
  if (y > Math.PI) y -= TWO_PI;
  else if (y <= -Math.PI) y += TWO_PI;
  return y;
}

export interface RingFrame {
  m: V3;
  e: V3;
  a: V3;
}

export function ringFrame(latRad: number): RingFrame {
  return { m: [0, -Math.sin(latRad), Math.cos(latRad)], e: [1, 0, 0], a: [0, Math.cos(latRad), Math.sin(latRad)] };
}

/** Sun direction in ENU from declination and hour angle (conventions.md section 4). */
export function sunEnu(latRad: number, decRad: number, hourAngleRad: number): V3 {
  const sp = Math.sin(latRad);
  const cp = Math.cos(latRad);
  const sd = Math.sin(decRad);
  const cd = Math.cos(decRad);
  const cH = Math.cos(hourAngleRad);
  return [-cd * Math.sin(hourAngleRad), sd * cp - cd * sp * cH, sp * sd + cp * cd * cH];
}

/** Band angle of the aperture. */
export const apertureTheta = (p: ResolvedRingParams): number => -p.apertureHourAngleRad;

/** Band angle that sits at pattern x = 0. */
export const originTheta = (p: ResolvedRingParams): number => (p.reading === 'rod' ? Math.PI : apertureTheta(p) + Math.PI);

/** Band angle and height of an ENU point (centre of the ring at the origin). */
export function bandCoordinates(p: ResolvedRingParams, pt: V3): { theta: number; z: number; radialMm: number } {
  const f = ringFrame(p.latRad);
  const pm = dot(pt, f.m);
  const pe = dot(pt, f.e);
  return { theta: Math.atan2(pe, pm), z: dot(pt, f.a), radialMm: Math.hypot(pm, pe) };
}

export function patternFromBand(p: ResolvedRingParams, theta: number, z: number): [number, number] {
  return [p.sigma * p.radiusMm * wrapPi(originTheta(p) - theta), p.sigma * z];
}

export function bandFromPattern(p: ResolvedRingParams, x: number, y: number): { theta: number; z: number } {
  return { theta: originTheta(p) - x / (p.sigma * p.radiusMm), z: p.sigma * y };
}

export function bandPointEnu(p: ResolvedRingParams, theta: number, z: number): V3 {
  const f = ringFrame(p.latRad);
  const R = p.radiusMm;
  const c = R * Math.cos(theta);
  const s = R * Math.sin(theta);
  return [c * f.m[0] + s * f.e[0] + z * f.a[0], c * f.m[1] + s * f.e[1] + z * f.a[1], c * f.m[2] + s * f.e[2] + z * f.a[2]];
}

export const tanDec = (decRad: number): number => Math.sin(decRad) / Math.cos(decRad);

/** Pattern x of the rod shadow at hour angle H (radians): the hour mark, exactly 15 degrees of arc per hour. */
export const rodMarkX = (p: ResolvedRingParams, H: number): number => p.sigma * p.radiusMm * wrapPi(H);

/**
 * Pinhole: the Sun reaches the aperture only when cos(H - H_p) > 0 (the Sun is on the outer side of the band at the aperture).
 * u = H - H_p in (-pi/2, pi/2). The chord from the aperture to the spot has horizontal length 2 R cos u. The spot is at
 * pattern x = 2 sigma R u (30 degrees of arc per hour: inscribed angle) and y = sigma (z_h - 2 R cos u tan d).
 */
export const pinholeU = (p: ResolvedRingParams, H: number): number => wrapPi(H - p.apertureHourAngleRad);
export const pinholeSpot = (p: ResolvedRingParams, decRad: number, H: number): [number, number] => {
  const u = pinholeU(p, H);
  return [2 * p.sigma * p.radiusMm * u, p.sigma * (p.apertureHeightMm - 2 * p.radiusMm * Math.cos(u) * tanDec(decRad))];
};

/**
 * Rod: shadow of the rod on the band, as an interval of band heights z, or null when no part of the shadow is on the band.
 * With t = R tan d: the shadow of the rod point at height zr lands at z = zr - t. The rod point is lit only if the ray towards the
 * Sun passes outside the near band, |zr + t| > w/2, which is the same as |z + 2t| > w/2.
 */
export function rodShadowInterval(p: ResolvedRingParams, decRad: number): { zMin: number; zMax: number } | null {
  const t = p.radiusMm * tanDec(decRad);
  const h = p.widthMm / 2;
  let lo = -h;
  let hi = h;
  if (t > 0) lo = Math.max(lo, h - 2 * t);
  else if (t < 0) hi = Math.min(hi, -h - 2 * t);
  else return null;
  lo = Math.max(lo, -p.rodHalfLengthMm - t);
  hi = Math.min(hi, p.rodHalfLengthMm - t);
  return hi > lo ? { zMin: lo, zMax: hi } : null;
}

/** Edge of the lit strip of the band on the rod shadow line, band height z, or null when the whole band is lit or none of it. */
export function rodLitEdgeZ(p: ResolvedRingParams, decRad: number): number | null {
  const t = p.radiusMm * tanDec(decRad);
  if (t === 0) return null;
  const z = Math.sign(t) * (p.widthMm / 2) - 2 * t;
  return Math.abs(z) < p.widthMm / 2 ? z : null;
}

/** Declination limit (radians): below it the lit strip of the band is thinner than minLitMm, the rod shadow is not readable. */
export const unlitDeclinationLimitRad = (radiusMm: number, minLitMm: number): number => Math.atan(minLitMm / (2 * radiusMm));

