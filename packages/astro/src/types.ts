/** Milliseconds since 1970-01-01T00:00:00Z on the UTC scale (conventions.md section 1). */
export type Instant = number;

/** Apparent-ish equatorial position of the Sun, radians. */
export interface SunEquatorial {
  rightAscensionRad: number;
  declinationRad: number;
  eclipticLongitudeRad: number;
}
