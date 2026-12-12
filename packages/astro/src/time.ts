import type { Instant } from './types.ts';

const MS_PER_DAY = 86_400_000;
/** Julian Date of the Unix epoch. */
const JD_UNIX_EPOCH = 2440587.5;

/** Julian Date on the UTC scale (no leap-second or delta-T handling: skeleton level). */
export function julianDayUtc(t: Instant): number {
  return JD_UNIX_EPOCH + t / MS_PER_DAY;
}

/** Julian centuries from J2000.0 (skeleton: UTC taken as TT). */
export function julianCenturiesFromInstant(t: Instant): number {
  return (julianDayUtc(t) - 2451545.0) / 36525;
}
