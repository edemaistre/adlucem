/**
 * Local apparent noon (upper culmination of the Sun) on the civil day of an instant, from the kernel's hour angle.
 * Newton iteration on sunHourAngleRad with the mean rate of the hour angle of the Sun (2 pi per 86 400 s minus the
 * Sun's own motion in right ascension, 7.2722e-5 rad/s); the derivative only sets the speed of convergence, the root
 * is where sunHourAngleRad crosses zero.
 */
import { sunHourAngleRad } from '@adlucem/astro';
import { clockText, zoneOffsetSeconds } from '../watch/explain.ts';

const D2R = Math.PI / 180;
const HOUR_ANGLE_RATE_RAD_PER_S = 7.2722e-5;

export interface ApparentNoon {
  /** Civil date of the noon in the zone, YYYY-MM-DD. */
  dateIso: string;
  instantMs: number;
  /** Civil clock reading in the zone, HH:MM:SS (rounded to the nearest second). */
  clock: string;
  /** Offset of the zone at that instant, seconds. */
  offsetSeconds: number;
}

/** Instant at which the apparent Sun crosses the meridian of the place on the civil day (in `timeZone`) that contains `instantMs`. */
export function localApparentNoon(longitudeDeg: number, timeZone: string, instantMs: number): ApparentNoon {
  const offset0 = zoneOffsetSeconds(timeZone, instantMs);
  const local = new Date(instantMs + offset0 * 1000);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();
  const lon = longitudeDeg * D2R;
  // Start from civil noon of that day in the zone. The wrapped hour angle is in (-pi, pi], so the iteration lands on the nearest
  // transit, which is the one of this civil day (this also holds for zones on the far side of the date line from their longitude).
  const civilNoonUtc = Date.UTC(y, m, d, 12, 0, 0);
  let t = civilNoonUtc - zoneOffsetSeconds(timeZone, civilNoonUtc - offset0 * 1000) * 1000;
  for (let i = 0; i < 8; i++) {
    const H = sunHourAngleRad(t, lon);
    const step = (H / HOUR_ANGLE_RATE_RAD_PER_S) * 1000;
    t -= step;
    if (Math.abs(step) < 0.5) break;
  }
  const offset = zoneOffsetSeconds(timeZone, t);
  const rounded = Math.round(t / 1000) * 1000;
  const clockDate = new Date(rounded + offset * 1000);
  return {
    dateIso: clockDate.toISOString().slice(0, 10),
    instantMs: t,
    clock: clockText(((rounded / 1000 + offset) % 86_400 + 86_400) % 86_400),
    offsetSeconds: offset,
  };
}
