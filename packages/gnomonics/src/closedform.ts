/**
 * CLOSED-FORM path: classical dial formulas, written independently of general.ts.
 * Two derivations are provided for any plane and compared in the tests:
 *   vector form  d = n x (a x s0), with s0 the Sun direction of declination 0 (docs/conventions.md section 7);
 *   trigonometric form  ray = sigma cos(D) b - sin(SH) sin(D) (n x b),  D = H - Hs.
 * Derivation of the trigonometric form. Write s0(H) = cos(D) m1 + sin(D) m2 with m1 = (n - (n.a) a)/cos(SH)
 * and m2 = m1 x a, where sin(SH) = |n.a| is the style height and Hs the hour angle at which the Sun lies in
 * the plane of the normal and the axis: tan(Hs) = -n_e / (n . m_c), m_c = (0, -sin(lat), cos(lat)).
 * Then n . s0 = cos(SH) cos(D), d = a (n.s0) - s0 (n.a), and projecting d on the plane gives
 * d_p = cos(D) b - sigma sin(SH) sin(D) (n x b), with b the unit projection of the axis on the plane and
 * sigma = sign(n.a). The shadow falls on the side sigma d_p of the dial centre.
 * The textbook special cases (horizontal, vertical, equatorial, polar/meridian) are in the classical* functions.
 * Plane normal in ENU is built here from (azimuth, tilt) again, not taken from frames.ts, to keep the paths apart.
 */
import type { PlaneSpec } from '@gnomon/document';
import { D2R, cross, dot, norm2, normalize, type V2, type V3 } from './vec.ts';

export type ClassicalKind = 'horizontal' | 'verticalDirect' | 'verticalDeclining' | 'inclinedDeclining' | 'polar' | 'equatorial' | 'meridian' | 'general';

export type HourRay =
  | { kind: 'ray'; origin: V2; dir: V2 }
  | { kind: 'line'; point: V2; dir: V2 };

interface Axes {
  n: V3;
  U: V3;
  V: V3;
  a: V3;
  phi: number;
  A: number;
  t: number;
}

function axes(plane: PlaneSpec, latRad: number): Axes {
  const A = plane.normalAzimuthDeg * D2R;
  const t = plane.tiltDeg * D2R;
  const rho = (plane.rotationDeg ?? 0) * D2R;
  const n: V3 = [Math.sin(t) * Math.sin(A), Math.sin(t) * Math.cos(A), Math.cos(t)];
  // In-plane axes written out: v up-slope, u = v x n, then the drawing rotation.
  const v: V3 = [-Math.cos(t) * Math.sin(A), -Math.cos(t) * Math.cos(A), Math.sin(t)];
  const u = cross(v, n);
  const U: V3 = [Math.cos(rho) * u[0] - Math.sin(rho) * v[0], Math.cos(rho) * u[1] - Math.sin(rho) * v[1], Math.cos(rho) * u[2] - Math.sin(rho) * v[2]];
  const V: V3 = [Math.sin(rho) * u[0] + Math.cos(rho) * v[0], Math.sin(rho) * u[1] + Math.cos(rho) * v[1], Math.sin(rho) * u[2] + Math.cos(rho) * v[2]];
  return { n, U, V, a: [0, Math.cos(latRad), Math.sin(latRad)], phi: latRad, A, t };
}

const inPlane = (ax: Axes, e: V3): V2 => [dot(e, ax.U), dot(e, ax.V)];
/** Position of a plane point (x, y, z) in ENU. */
const toEnu = (ax: Axes, p: V3): V3 => [p[0] * ax.U[0] + p[1] * ax.V[0] + p[2] * ax.n[0], p[0] * ax.U[1] + p[1] * ax.V[1] + p[2] * ax.n[1], p[0] * ax.U[2] + p[1] * ax.V[2] + p[2] * ax.n[2]];

/** Sun direction of declination 0 at hour angle H (docs/conventions.md section 4). */
export function s0(latRad: number, H: number): V3 {
  return [-Math.sin(H), -Math.sin(latRad) * Math.cos(H), Math.cos(latRad) * Math.cos(H)];
}

/** Classify a plane (angles in degrees at the document boundary), tolerance in degrees. */
export function classifyPlane(plane: PlaneSpec, latDeg: number, tolDeg = 1e-9): ClassicalKind {
  const near = (x: number, y: number): boolean => Math.abs(((x - y + 540) % 360) - 180) <= tolDeg || Math.abs(x - y) <= tolDeg;
  const ax = axes(plane, latDeg * D2R);
  const nDotA = dot(ax.n, ax.a);
  if (Math.abs(Math.abs(nDotA) - 1) <= 1e-12) return 'equatorial';
  if (Math.abs(plane.tiltDeg) <= tolDeg) return 'horizontal';
  const vertical = Math.abs(plane.tiltDeg - 90) <= tolDeg;
  if (Math.abs(nDotA) <= 1e-12) {
    if (vertical && (near(plane.normalAzimuthDeg, 90) || near(plane.normalAzimuthDeg, 270))) return 'meridian';
    return 'polar';
  }
  if (vertical) return near(plane.normalAzimuthDeg, 0) || near(plane.normalAzimuthDeg, 180) ? 'verticalDirect' : 'verticalDeclining';
  return 'inclinedDeclining';
}

/** Equivalent location: the plane is the horizontal plane of a place at latitude asin(n.a) whose noon is at hour angle Hs. */
export function equivalentLocation(plane: PlaneSpec, latRad: number): { latRad: number; noonHourAngleRad: number } {
  const ax = axes(plane, latRad);
  const mc: V3 = [0, -Math.sin(latRad), Math.cos(latRad)];
  return { latRad: Math.asin(Math.max(-1, Math.min(1, dot(ax.n, ax.a)))), noonHourAngleRad: Math.atan2(-ax.n[0], dot(ax.n, mc)) };
}

/** Dial centre by closed form: line through the nodus along the axis meets the plane. Null when parallel. */
export function closedFormCentre(plane: PlaneSpec, latRad: number, nodus: V3): V2 | null {
  const ax = axes(plane, latRad);
  const nd = dot(ax.n, ax.a);
  if (Math.abs(nd) < 1e-9) return null;
  const q = toEnu(ax, nodus);
  const k = dot(ax.n, q) / nd;
  const c: V3 = [q[0] - k * ax.a[0], q[1] - k * ax.a[1], q[2] - k * ax.a[2]];
  return inPlane(ax, c);
}

/** Vector form d = n x (a x s0). `styleBase` is a point of the style line, in plane axes with its height. */
export function hourRayVector(plane: PlaneSpec, latRad: number, styleBase: V3, H: number): HourRay {
  const ax = axes(plane, latRad);
  const s = s0(latRad, H);
  const m = cross(ax.a, s);
  const d = cross(ax.n, m);
  const sigma = dot(ax.n, ax.a) >= 0 ? 1 : -1;
  const q = toEnu(ax, styleBase);
  const nd = dot(ax.n, ax.a);
  if (Math.abs(nd) >= 1e-9) {
    const dir = norm2(inPlane(ax, [sigma * d[0], sigma * d[1], sigma * d[2]]));
    const centre = closedFormCentre(plane, latRad, styleBase)!;
    return { kind: 'ray', origin: centre, dir };
  }
  // Parallel style: the shadow line is the intersection of the plane with the plane through the style containing the Sun.
  const dir = norm2(inPlane(ax, d));
  const mp: V3 = [m[0] - dot(m, ax.n) * ax.n[0], m[1] - dot(m, ax.n) * ax.n[1], m[2] - dot(m, ax.n) * ax.n[2]];
  const c = dot(m, q);
  const k = c / dot(mp, mp);
  return { kind: 'line', point: inPlane(ax, [mp[0] * k, mp[1] * k, mp[2] * k]), dir };
}

/** Trigonometric form, see the file header. */
export function hourRayTrig(plane: PlaneSpec, latRad: number, styleBase: V3, H: number): HourRay {
  const ax = axes(plane, latRad);
  const sinSHs = dot(ax.n, ax.a);
  const sigma = sinSHs >= 0 ? 1 : -1;
  const sinSH = Math.abs(sinSHs);
  const phi = latRad;
  const tau = plane.tiltDeg * D2R;
  const An = plane.normalAzimuthDeg * D2R;
  const Hs = Math.atan2(-Math.sin(tau) * Math.sin(An), Math.cos(phi) * Math.cos(tau) - Math.sin(phi) * Math.sin(tau) * Math.cos(An));
  const D = H - Hs;
  const ap = inPlane(ax, ax.a);
  const b = norm2(ap);
  if (sinSH < 1 - 1e-12) {
    const dirRaw: V2 = [sigma * Math.cos(D) * b[0] - sinSH * Math.sin(D) * -b[1], sigma * Math.cos(D) * b[1] - sinSH * Math.sin(D) * b[0]];
    const dir = norm2(dirRaw);
    if (sinSH >= 1e-9) {
      const nodusEnu = toEnu(ax, styleBase);
      const k = dot(ax.n, nodusEnu) / sinSHs;
      const centre = inPlane(ax, [nodusEnu[0] - k * ax.a[0], nodusEnu[1] - k * ax.a[1], nodusEnu[2] - k * ax.a[2]]);
      return { kind: 'ray', origin: centre, dir };
    }
    // Parallel style (polar and meridian dials): line parallel to b at offset -z tan(D) along n x b from the style foot.
    const off = -styleBase[2] * Math.tan(D);
    const w: V2 = [-b[1], b[0]];
    return { kind: 'line', point: [styleBase[0] + off * w[0], styleBase[1] + off * w[1]], dir: b };
  }
  // Equatorial plane: radial lines, the shadow falls opposite to the in-plane Sun direction (angle exactly H - Hs from the reference).
  const sp = s0(phi, H);
  const dir = norm2(inPlane(ax, [-sp[0], -sp[1], -sp[2]]));
  const nodusEnu = toEnu(ax, styleBase);
  const k = dot(ax.n, nodusEnu) / sinSHs;
  const centre = inPlane(ax, [nodusEnu[0] - k * ax.a[0], nodusEnu[1] - k * ax.a[1], nodusEnu[2] - k * ax.a[2]]);
  return { kind: 'ray', origin: centre, dir };
}

/**
 * Textbook special cases, direction of the shadow of the style from the dial centre, on the drawing axes.
 * Returns null when the plane is not of that class.
 *  horizontal:  (E, N) direction sign(sin lat) (sin lat sin H, cos H), i.e. tan(theta) = sin(lat) tan(H) from the noon line.
 *  vertical, wall declination D = A_n - 180 deg: in (u_w, Up), u_w = (cos D, -sin D, 0):
 *    sigma (-cos lat sin H, cos D cos H + sin lat sin D sin H), sigma = sign(-cos lat cos D);
 *    D = 0 gives tan(theta) = cos(lat) tan(H) from the downward vertical.
 */
export function classicalHourDirection(kind: ClassicalKind, plane: PlaneSpec, latRad: number, H: number): V2 | null {
  const ax = axes(plane, latRad);
  const phi = latRad;
  if (kind === 'horizontal') {
    if (Math.abs(Math.sin(phi)) < 1e-12) return null;
    const sg = Math.sign(Math.sin(phi));
    const e = sg * Math.sin(phi) * Math.sin(H);
    const nn = sg * Math.cos(H);
    return norm2(inPlane(ax, [e, nn, 0]));
  }
  if (kind === 'verticalDirect' || kind === 'verticalDeclining') {
    const D = (plane.normalAzimuthDeg - 180) * D2R;
    const sg = Math.sign(-Math.cos(phi) * Math.cos(D));
    const along = sg * -Math.cos(phi) * Math.sin(H);
    const up = sg * (Math.cos(D) * Math.cos(H) + Math.sin(phi) * Math.sin(D) * Math.sin(H));
    const uw: V3 = [Math.cos(D), -Math.sin(D), 0];
    return norm2(inPlane(ax, [along * uw[0], along * uw[1], up]));
  }
  return null;
}

/**
 * Horizontal-style nodus shadow by direct ray-plane intersection in ENU (closed form for any dial).
 * `nodus` is (x, y, height) on the drawing axes. Null when the Sun is below the horizon or behind the plane.
 */
export function closedFormShadow(plane: PlaneSpec, latRad: number, nodus: V3, dec: number, H: number): V2 | null {
  const ax = axes(plane, latRad);
  const s: V3 = normalize([-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(latRad) - Math.cos(dec) * Math.sin(latRad) * Math.cos(H), Math.sin(latRad) * Math.sin(dec) + Math.cos(latRad) * Math.cos(dec) * Math.cos(H)]);
  const ns = dot(ax.n, s);
  if (!(s[2] > 0) || !(ns > 1e-9)) return null;
  const N = toEnu(ax, nodus);
  const k = dot(ax.n, N) / ns;
  const X: V3 = [N[0] - k * s[0], N[1] - k * s[1], N[2] - k * s[2]];
  return inPlane(ax, X);
}
