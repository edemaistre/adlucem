/**
 * Test-only oracle for the solver, written independently of the solver and of the kernel plane maths:
 * a physical ray cast of the Sun through the gnomon tip onto the receiver plane, in ENU world coordinates, with the
 * plane axes built by rotating an initial horizontal frame (Rodrigues), not from the closed formulas of conventions.md.
 */
import * as Astronomy from 'astronomy-engine';

export type Vec = [number, number, number];
const D2R = Math.PI / 180;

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

/** Standard normal from two uniforms (Box-Muller). */
export function gauss(rand: () => number): number {
  const u = Math.max(rand(), 1e-300);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

const dotv = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossv = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scalev = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const addv = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Rodrigues rotation of vector p about the unit axis k by angle th. */
function rot(p: Vec, k: Vec, th: number): Vec {
  const c = Math.cos(th);
  const s = Math.sin(th);
  return addv(addv(scalev(p, c), scalev(crossv(k, p), s)), scalev(k, dotv(k, p) * (1 - c)));
}

export interface WorldPlane {
  u: Vec;
  v: Vec;
  n: Vec;
}

/**
 * Receiver built physically: start with a horizontal panel facing up whose "up the slope" edge points North, turn it
 * about the vertical until the normal-azimuth is right, then tip it about its own horizontal axis by the tilt.
 * Vertical wall facing South must give u = East, v = Up.
 */
export function buildPlane(normalAzimuthDeg: number, tiltDeg: number): WorldPlane {
  const Z: Vec = [0, 0, 1];
  // horizontal panel: n = up; define v0 = direction opposite to the azimuth (North for azimuth 180), u0 = v0 x n
  const A = normalAzimuthDeg * D2R;
  const horizontalOutward: Vec = [Math.sin(A), Math.cos(A), 0]; // direction the panel will lean towards when tipped
  const v0: Vec = scalev(horizontalOutward, -1);
  const u0 = crossv(v0, Z);
  // tip about u0 by the tilt: raises the edge on the v side, normal leans towards horizontalOutward
  const th = tiltDeg * D2R;
  const n = rot(Z, u0, th);
  const v = rot(v0, u0, th);
  return { u: u0, v, n };
}

/** Physical shadow of a vertical-to-plane stick of height h standing on the plane origin: tip in plane axes, or null when unlit. */
export function castTip(plane: WorldPlane, sun: Vec, heightMm: number): [number, number] | null {
  if (!(sun[2] > 0)) return null;
  const sn = dotv(sun, plane.n);
  if (!(sn > 1e-6)) return null;
  const T = scalev(plane.n, heightMm);
  // ray from the tip towards the Sun reversed: T - t sun, hit plane through origin: (T - t sun) . n = 0
  const t = dotv(T, plane.n) / sn;
  const P = addv(T, scalev(sun, -t));
  return [dotv(P, plane.u), dotv(P, plane.v)];
}

/** Sun direction in ENU from astronomy-engine (apparent place of date with aberration, no refraction). */
export function engineSun(instantMs: number, latDeg: number, lonDeg: number): Vec {
  const time = Astronomy.MakeTime(new Date(instantMs));
  const obs = new Astronomy.Observer(latDeg, lonDeg, 0);
  const eq = Astronomy.Equator(Astronomy.Body.Sun, time, obs, true, true);
  const hor = Astronomy.Horizon(time, obs, eq.ra, eq.dec);
  const az = hor.azimuth * D2R;
  const alt = hor.altitude * D2R;
  return [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
}

/** Angle between two azimuths, degrees, in [0, 180]. */
export const azDiff = (a: number, b: number): number => {
  const d = (((a - b) % 360) + 540) % 360 - 180;
  return Math.abs(d);
};

/** Wrapped signed difference a - b in degrees, in (-180, 180]. */
export const azDelta = (a: number, b: number): number => (((a - b) % 360) + 540) % 360 - 180;
