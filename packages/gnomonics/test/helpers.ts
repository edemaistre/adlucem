/** Test-only helpers: document builders, seeded PRNG and the independent brute-force ray-cast oracle. */
import type { DialDocument } from '@adlucem/document';

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function baseDoc(over: Partial<{
  lat: number; lon: number; An: number; tau: number; rho: number; caster: DialDocument['caster']; outline: DialDocument['outline'];
}> = {}): DialDocument {
  return {
    schema: 'gnomon.dial', version: 1, meta: { title: 'test' },
    place: { latitudeDeg: over.lat ?? 45, longitudeDeg: over.lon ?? 5, timeZone: 'Europe/Paris' },
    plane: { normalAzimuthDeg: over.An ?? 180, tiltDeg: over.tau ?? 0, rotationDeg: over.rho ?? 0 },
    outline: over.outline ?? { kind: 'rect', widthMm: 300, heightMm: 300, centerMm: [0, 0] },
    caster: over.caster ?? { kind: 'polarStyle', footMm: [0, 0], standOffMm: 20, nodusAlongStyleMm: 40 },
    time: { basis: 'apparent', daylightSaving: false, epochYear: 2026, leapCycleMean: false },
    lines: {
      hours: { enabled: true, firstHour: 4, lastHour: 20, stepMinutes: 60, longitudeCorrected: false },
      declination: { enabled: false, sets: [] },
      analemmas: { enabled: false, hours: [], branches: 'full' },
      babylonian: { enabled: false }, italian: { enabled: false }, unequal: { enabled: false }, sidereal: { enabled: false },
      azimuth: { enabled: false, valuesDeg: [] }, altitude: { enabled: false, valuesDeg: [] }, horizon: { enabled: false },
      noonMark: { enabled: false }, noonOtherPlace: { enabled: false, longitudeDeg: 0 },
      furniture: { centreMark: false, substyleLine: false, nodusFoot: false, styleOutline: false },
    },
    layout: { language: 'en', numerals: { enabled: false, style: 'arabic', heightMm: 6 }, frames: [], border: { enabled: false, offsetMm: 5 } },
  };
}

export function fullDoc(over: Parameters<typeof baseDoc>[0] = {}): DialDocument {
  const d = baseDoc(over);
  d.lines = {
    hours: { enabled: true, firstHour: 4, lastHour: 20, stepMinutes: 15, longitudeCorrected: false },
    declination: { enabled: true, sets: ['solstices', 'equinoxes', 'zodiac', 'months', { kind: 'date', month: 3, day: 1 }] },
    analemmas: { enabled: true, hours: [8, 9, 10, 11, 12, 13, 14, 15, 16], branches: 'full' },
    babylonian: { enabled: true }, italian: { enabled: true }, unequal: { enabled: true }, sidereal: { enabled: false },
    azimuth: { enabled: true, valuesDeg: [90, 135, 180, 225, 270] }, altitude: { enabled: true, valuesDeg: [15, 30, 45, 60] }, horizon: { enabled: true },
    noonMark: { enabled: true }, noonOtherPlace: { enabled: true, longitudeDeg: -74 },
    furniture: { centreMark: true, substyleLine: true, nodusFoot: true, styleOutline: true },
  };
  d.layout = { language: 'en', numerals: { enabled: true, style: 'roman', heightMm: 6 }, frames: [], border: { enabled: true, offsetMm: 5 } };
  return d;
}

/**
 * Independent brute-force oracle. Sun from (latitude, declination, hour angle) by spherical trigonometry through
 * altitude and azimuth (conventions.md section 4), then a physical ray cast: a ray leaves the nodus towards
 * the Sun's opposite direction... i.e. a ray from the Sun through the nodus, intersected with the plane n . X = 0.
 */
export interface CastPlane { An: number; tau: number; rho: number }

export function sunEnuByAltAz(latRad: number, dec: number, H: number): [number, number, number] {
  const sinAlt = Math.sin(latRad) * Math.sin(dec) + Math.cos(latRad) * Math.cos(dec) * Math.cos(H);
  const alt = Math.asin(sinAlt);
  // Azimuth from North clockwise: atan2(east, north) with east = -cos(dec) sin(H), north = sin(dec) cos(lat) - cos(dec) sin(lat) cos(H).
  const az = Math.atan2(-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(latRad) - Math.cos(dec) * Math.sin(latRad) * Math.cos(H));
  return [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
}

export function rayCastTip(plane: CastPlane, latRad: number, nodus: [number, number, number], dec: number, H: number): [number, number] | null {
  const d2r = Math.PI / 180;
  const A = plane.An * d2r;
  const t = plane.tau * d2r;
  const rho = plane.rho * d2r;
  const s = sunEnuByAltAz(latRad, dec, H);
  if (s[2] <= 0) return null;
  // plane axes without using frames.ts: normal, then up-slope, then u by explicit components
  const n = [Math.sin(t) * Math.sin(A), Math.sin(t) * Math.cos(A), Math.cos(t)];
  const v = [-Math.cos(t) * Math.sin(A), -Math.cos(t) * Math.cos(A), Math.sin(t)];
  const u = [v[1]! * n[2]! - v[2]! * n[1]!, v[2]! * n[0]! - v[0]! * n[2]!, v[0]! * n[1]! - v[1]! * n[0]!];
  const X = [0, 1, 2].map((i) => Math.cos(rho) * u[i]! - Math.sin(rho) * v[i]!);
  const Y = [0, 1, 2].map((i) => Math.sin(rho) * u[i]! + Math.cos(rho) * v[i]!);
  const ns = n[0]! * s[0] + n[1]! * s[1] + n[2]! * s[2];
  if (ns <= 1e-12) return null;
  // Nodus position in ENU
  const P = [0, 1, 2].map((i) => nodus[0] * X[i]! + nodus[1] * Y[i]! + nodus[2] * n[i]!);
  // Ray from the Sun through P: P + lambda * s hits the plane when n . (P + lambda s) = 0.
  const lambda = -(n[0]! * P[0]! + n[1]! * P[1]! + n[2]! * P[2]!) / ns;
  const hit = [0, 1, 2].map((i) => P[i]! + lambda * s[i]!);
  return [hit[0]! * X[0]! + hit[1]! * X[1]! + hit[2]! * X[2]!, hit[0]! * Y[0]! + hit[1]! * Y[1]! + hit[2]! * Y[2]!];
}
