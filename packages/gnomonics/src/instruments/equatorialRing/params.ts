/**
 * Equatorial ring (armillary equatorial band): parameter object, defaults and validation.
 * Conventions: docs/conventions.md sections 3 and 4 (latitude north positive, hour angle zero at noon and positive westward,
 * polar axis a = (0, cos lat, sin lat) in ENU). Lengths in millimetres, angles in degrees at this boundary, radians inside.
 */

export type RingReading = 'rod' | 'pinhole';

export interface EquatorialRingParams {
  /** Latitude of the site, degrees, north positive, in [-90, 90]. */
  latitudeDeg: number;
  /** Radius R of the band, mm, > 0. */
  radiusMm: number;
  /** Width w of the band along the polar axis, mm, > 0. The flattened pattern is 2 pi R long and w high. */
  widthMm: number;
  /**
   * 'rod': a thin rod along the polar axis through the centre; its shadow falls on the inside of the band (reading a).
   * 'pinhole': a small aperture in the band; its light spot falls on the opposite inside of the band (reading b).
   */
  reading: RingReading;
  /** Rod only: half length of the rod along the axis from the centre, mm. Default w/2 + R tan(24 deg). */
  rodHalfLengthMm?: number;
  /** Pinhole only: diameter of the drawn aperture, mm. Default min(2, w/4). */
  apertureDiameterMm?: number;
  /**
   * Pinhole only: hour angle, degrees in (-180, 180], at which the Sun (declination 0) stands exactly in front of the aperture.
   * 0 puts the aperture on the meridian side facing the noon Sun. The aperture is at band angle theta_h = -H_p. Default 0.
   */
  apertureHourAngleDeg?: number;
  /** Pinhole only: height of the aperture along the polar axis, mm, measured from the band mid line (positive towards the north celestial pole). Default 0. */
  apertureHeightMm?: number;
  /** First and last hour of apparent solar time that get marks, in [0, 24]. Defaults 5 and 19. */
  firstHour?: number;
  lastHour?: number;
  /** Calendar year for the date lines. Default 2026. */
  year?: number;
  /** Declination of the date lines: mean over the four-year leap cycle starting at `year`. Default true. */
  leapCycleMean?: boolean;
  /** Mean solar hours of the analemma curves (mean time = apparent time minus the equation of time). Default [12]. At most 6 values in [0, 24]. */
  analemmaMeanHours?: number[];
  /** A lit strip (rod) thinner than this is treated as no light, mm. Default 1. */
  minLitMm?: number;
}

export interface ParamError {
  field: string;
  message: string;
}

export interface ResolvedRingParams {
  latRad: number;
  radiusMm: number;
  widthMm: number;
  reading: RingReading;
  rodHalfLengthMm: number;
  apertureDiameterMm: number;
  apertureHourAngleRad: number;
  apertureHeightMm: number;
  firstHour: number;
  lastHour: number;
  year: number;
  leapCycleMean: boolean;
  minLitMm: number;
  analemmaMeanHours: number[];
  /** +1 for latitude >= 0, -1 otherwise: sign of the vertical axis of the pattern (see README). */
  sigma: 1 | -1;
}

const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const D2R = Math.PI / 180;

export function validateEquatorialRingParams(p: EquatorialRingParams): ParamError[] {
  const errs: ParamError[] = [];
  const e = (field: string, message: string): void => {
    errs.push({ field, message });
  };
  if (p === null || typeof p !== 'object') return [{ field: '', message: 'parameters must be an object' }];
  if (!fin(p.latitudeDeg) || p.latitudeDeg < -90 || p.latitudeDeg > 90) e('latitudeDeg', 'must be a finite number in [-90, 90]');
  if (!fin(p.radiusMm) || p.radiusMm <= 0) e('radiusMm', 'must be a finite number > 0');
  if (!fin(p.widthMm) || p.widthMm <= 0) e('widthMm', 'must be a finite number > 0');
  if (p.reading !== 'rod' && p.reading !== 'pinhole') e('reading', "must be 'rod' or 'pinhole'");
  const opt = (field: keyof EquatorialRingParams, ok: (v: number) => boolean, msg: string): void => {
    const v = p[field];
    if (v !== undefined && (!fin(v) || !ok(v))) e(field, msg);
  };
  opt('rodHalfLengthMm', (v) => v > 0, 'must be a finite number > 0');
  opt('apertureDiameterMm', (v) => v > 0, 'must be a finite number > 0');
  opt('apertureHourAngleDeg', (v) => v > -180 && v <= 180, 'must be in (-180, 180]');
  opt('apertureHeightMm', () => true, 'must be a finite number');
  opt('firstHour', (v) => v >= 0 && v <= 24, 'must be in [0, 24]');
  opt('lastHour', (v) => v >= 0 && v <= 24, 'must be in [0, 24]');
  opt('year', (v) => Number.isInteger(v) && v >= 1900 && v <= 2100, 'must be an integer in [1900, 2100]');
  opt('minLitMm', (v) => v >= 0, 'must be a finite number >= 0');
  if (p.analemmaMeanHours !== undefined && (!Array.isArray(p.analemmaMeanHours) || p.analemmaMeanHours.length > 6 || !p.analemmaMeanHours.every((h) => fin(h) && h >= 0 && h <= 24))) e('analemmaMeanHours', 'must be at most 6 numbers in [0, 24]');
  if (p.leapCycleMean !== undefined && typeof p.leapCycleMean !== 'boolean') e('leapCycleMean', 'must be a boolean');
  const first = p.firstHour ?? 5;
  const last = p.lastHour ?? 19;
  if (fin(first) && fin(last) && first >= last) e('lastHour', 'must be greater than firstHour');
  if (fin(p.widthMm) && fin(p.radiusMm) && p.widthMm > 0 && p.radiusMm > 0) {
    if (p.widthMm > 4 * p.radiusMm) e('widthMm', 'must not exceed 4 times the radius');
    if (p.reading === 'pinhole') {
      const d = p.apertureDiameterMm ?? Math.min(2, p.widthMm / 4);
      const h = p.apertureHeightMm ?? 0;
      if (fin(d) && fin(h) && d > 0 && Math.abs(h) + d / 2 > p.widthMm / 2) e('apertureHeightMm', 'the aperture must lie inside the band width');
      if (fin(d) && d >= Math.PI * p.radiusMm / 2) e('apertureDiameterMm', 'too large for the radius');
    }
  }
  return errs;
}

/** Fill defaults and convert to radians. The caller must have validated: on invalid input the result can hold non-finite values. */
export function resolveParams(p: EquatorialRingParams): ResolvedRingParams {
  const R = p.radiusMm;
  const w = p.widthMm;
  return {
    latRad: p.latitudeDeg * D2R,
    radiusMm: R,
    widthMm: w,
    reading: p.reading,
    rodHalfLengthMm: p.rodHalfLengthMm ?? w / 2 + R * Math.tan(24 * D2R),
    apertureDiameterMm: p.apertureDiameterMm ?? Math.min(2, w / 4),
    apertureHourAngleRad: (p.apertureHourAngleDeg ?? 0) * D2R,
    apertureHeightMm: p.apertureHeightMm ?? 0,
    firstHour: p.firstHour ?? 5,
    lastHour: p.lastHour ?? 19,
    year: p.year ?? 2026,
    leapCycleMean: p.leapCycleMean ?? true,
    minLitMm: p.minLitMm ?? 1,
    analemmaMeanHours: p.analemmaMeanHours ?? [12],
    sigma: p.latitudeDeg >= 0 ? 1 : -1,
  };
}
