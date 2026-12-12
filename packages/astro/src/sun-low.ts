import type { Instant, SunEquatorial } from './types.ts';
import { julianCenturiesFromInstant } from './time.ts';

const D2R = Math.PI / 180;

/**
 * Low-precision apparent Sun (Meeus, Astronomical Algorithms, chapter 25). About 0.01 degree.
 * Walking-skeleton implementation, replaced by the Phase 1 kernel (Gate 1).
 */
export function sunLowPrecision(t: Instant): SunEquatorial {
  const T = julianCenturiesFromInstant(t);
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * D2R;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * M) +
    0.000289 * Math.sin(3 * M);
  const trueLon = L0 + C;
  const omega = (125.04 - 1934.136 * T) * D2R;
  const lambda = (trueLon - 0.00569 - 0.00478 * Math.sin(omega)) * D2R;
  const eps = (23.439291 - 0.0130042 * T + 0.00256 * Math.cos(omega)) * D2R;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  return {
    rightAscensionRad: (ra + 2 * Math.PI) % (2 * Math.PI),
    declinationRad: dec,
    eclipticLongitudeRad: ((lambda % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI),
  };
}
