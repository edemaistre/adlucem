/**
 * Plane frames (docs/conventions.md section 5).
 * (u, v, n) is the right-handed frame of the receiver with n towards the viewer.
 * The drawing axes (U, V) are (u, v) turned by the in-plane rotation: a drawing point (x', y') is the
 * 3D point x' U + y' V (plus z n for a height), so the kernel works in (U, V, n) everywhere and the
 * rotation never changes the physics.
 */
import type { PlaneSpec } from '@adlucem/document';
import { D2R, cross, dot, type V3 } from './vec.ts';

export interface PlaneFrame {
  /** Outward normal in ENU. */
  n: V3;
  /** Steepest-ascent direction in ENU. */
  v: V3;
  /** u = v x n. */
  u: V3;
  /** Drawing x axis in ENU: cos(rho) u - sin(rho) v. */
  U: V3;
  /** Drawing y axis in ENU: sin(rho) u + cos(rho) v. */
  V: V3;
  rotationRad: number;
}

export function planeFrame(plane: PlaneSpec): PlaneFrame {
  const A = plane.normalAzimuthDeg * D2R;
  const t = plane.tiltDeg * D2R;
  const rho = (plane.rotationDeg ?? 0) * D2R;
  const n: V3 = [Math.sin(t) * Math.sin(A), Math.sin(t) * Math.cos(A), Math.cos(t)];
  const v: V3 = [-Math.cos(t) * Math.sin(A), -Math.cos(t) * Math.cos(A), Math.sin(t)];
  const u = cross(v, n);
  const c = Math.cos(rho);
  const s = Math.sin(rho);
  const U: V3 = [c * u[0] - s * v[0], c * u[1] - s * v[1], c * u[2] - s * v[2]];
  const V: V3 = [s * u[0] + c * v[0], s * u[1] + c * v[1], s * u[2] + c * v[2]];
  return { n, v, u, U, V, rotationRad: rho };
}

/** ENU vector expressed on the drawing axes (U, V, n). */
export function toPlane(f: PlaneFrame, enu: V3): V3 {
  return [dot(enu, f.U), dot(enu, f.V), dot(enu, f.n)];
}

/** Drawing-axes vector (x, y, z) back to ENU. */
export function fromPlane(f: PlaneFrame, p: V3): V3 {
  return [
    p[0] * f.U[0] + p[1] * f.V[0] + p[2] * f.n[0],
    p[0] * f.U[1] + p[1] * f.V[1] + p[2] * f.n[1],
    p[0] * f.U[2] + p[1] * f.V[2] + p[2] * f.n[2],
  ];
}

/** Smallest plane-axis z component of the Sun direction that counts as lit (avoids shadows at infinity). */
export const LIT_EPS = 1e-9;

/** Sun in front of the plane and above the horizontal plane (conventions.md section 5). */
export function isSunlit(f: PlaneFrame, sunEnu: V3): boolean {
  return sunEnu[2] > 0 && dot(sunEnu, f.n) > LIT_EPS;
}
