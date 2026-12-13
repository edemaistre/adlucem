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
 * Independence from the general path (G2.2): this file imports no helper from frames.ts, general.ts, context.ts or the
 * astronomy kernel. The plane orientation is built from wall declination and reclination with its own rotation matrices,
 * the Sun from the textbook altitude/azimuth relations (closedFormSun) and the caster position from the document (closedFormNodus).
 */
import type { CasterSpec, PlaneSpec } from '@adlucem/document';
import { D2R, cross, dot, norm2, normalize, type V2, type V3 } from './vec.ts';

export type ClassicalKind = 'horizontal' | 'verticalDirect' | 'verticalDeclining' | 'inclinedDeclining' | 'polar' | 'equatorial' | 'meridian' | 'general';

export type HourRay =
  | { kind: 'ray'; origin: V2; dir: V2 }
  | { kind: 'line'; point: V2; dir: V2 };

// ---------------------------------------------------------------- own rotation matrices (rows)

type M3 = [V3, V3, V3];
const rotZ = (t: number): M3 => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]];
const rotX = (t: number): M3 => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]];
const matVec = (m: M3, v: V3): V3 => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
const matMul = (a: M3, b: M3): M3 => {
  const col = (j: number): V3 => [b[0][j]!, b[1][j]!, b[2][j]!];
  const c0 = col(0);
  const c1 = col(1);
  const c2 = col(2);
  return [[dot(a[0], c0), dot(a[0], c1), dot(a[0], c2)], [dot(a[1], c0), dot(a[1], c1), dot(a[1], c2)], [dot(a[2], c0), dot(a[2], c1), dot(a[2], c2)]];
};

interface Axes {
  /** Outward normal, ENU. */
  n: V3;
  /** Drawing axes, ENU (the plane axes turned by the in-plane rotation). */
  U: V3;
  V: V3;
  /** Plane axes before the in-plane rotation, ENU. */
  u: V3;
  v: V3;
  /** Polar axis, ENU. */
  a: V3;
  rho: number;
}

/**
 * Plane orientation from the two quantities people measure, written independently of frames.ts.
 * Start from a vertical wall facing South: normal (0, -1, 0), horizontal axis East, vertical axis Up.
 * Lean it back by the reclination r (rotation about East) and turn it by the wall declination D, from the
 * South towards the West (rotation about the vertical by -D). D = A_n - 180 deg and r = 90 deg - tilt, so
 * the horizontal dial is r = 90 deg and the ceiling is r = -90 deg. The drawing rotation then turns (u, v) about n.
 */
function axes(plane: PlaneSpec, latRad: number): Axes {
  const D = (plane.normalAzimuthDeg - 180) * D2R;
  const r = (90 - plane.tiltDeg) * D2R;
  const M = matMul(rotZ(-D), rotX(-r));
  const u = matVec(M, [1, 0, 0]);
  const v = matVec(M, [0, 0, 1]);
  const n = matVec(M, [0, -1, 0]);
  const rho = (plane.rotationDeg ?? 0) * D2R;
  const c = Math.cos(rho);
  const s = Math.sin(rho);
  const U: V3 = [c * u[0] - s * v[0], c * u[1] - s * v[1], c * u[2] - s * v[2]];
  const V: V3 = [s * u[0] + c * v[0], s * u[1] + c * v[1], s * u[2] + c * v[2]];
  return { n, U, V, u, v, a: [0, Math.cos(latRad), Math.sin(latRad)], rho };
}

const inPlane = (ax: Axes, e: V3): V2 => [dot(e, ax.U), dot(e, ax.V)];
/** Position of a plane point (x, y, z) in ENU. */
const toEnu = (ax: Axes, p: V3): V3 => [p[0] * ax.U[0] + p[1] * ax.V[0] + p[2] * ax.n[0], p[0] * ax.U[1] + p[1] * ax.V[1] + p[2] * ax.n[1], p[0] * ax.U[2] + p[1] * ax.V[2] + p[2] * ax.n[2]];

/**
 * Sun direction in ENU from the textbook relations of spherical astronomy (Meeus, Astronomical Algorithms ch. 13),
 * written here and not shared with the astronomy kernel or the general path:
 *   sin h = sin(lat) sin(dec) + cos(lat) cos(dec) cos(H)
 *   tan A = sin(H) / (cos(H) sin(lat) - tan(dec) cos(lat)),  A from the South towards the West,
 * with every term multiplied by cos(dec) so that dec = +-90 deg is defined. The altitude is taken with atan2
 * and the horizontal magnitude hypot(y, x) = cos h cos(dec)-scaled, so that it stays accurate near the zenith.
 * ENU = ( -cos h sin A, -cos h cos A, sin h ).
 */
export function closedFormSun(latRad: number, dec: number, H: number): V3 {
  const sinh = Math.sin(latRad) * Math.sin(dec) + Math.cos(latRad) * Math.cos(dec) * Math.cos(H);
  const y = Math.cos(dec) * Math.sin(H);
  const x = Math.cos(dec) * Math.cos(H) * Math.sin(latRad) - Math.sin(dec) * Math.cos(latRad);
  const A = Math.atan2(y, x);
  const h = Math.atan2(sinh, Math.hypot(y, x));
  return [-Math.cos(h) * Math.sin(A), -Math.cos(h) * Math.cos(A), Math.sin(h)];
}

/** Sun direction of declination 0 at hour angle H (docs/conventions.md section 4). */
export function s0(latRad: number, H: number): V3 {
  return closedFormSun(latRad, 0, H);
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
 * Nodus position (x, y, height) on the drawing axes, from the document caster, written independently of context.ts.
 * Polar style: the foot at the stand-off height, moved along the style by nodusAlongStyleMm; the style points along the
 * polar axis, flipped when needed so that it rises away from the surface. Perpendicular gnomon: foot and height. Nodus: as given.
 */
export function closedFormNodus(caster: CasterSpec, plane: PlaneSpec, latRad: number): V3 {
  if (caster.kind === 'perpendicular') return [caster.footMm[0], caster.footMm[1], caster.heightMm];
  if (caster.kind === 'nodus') return [caster.positionMm[0], caster.positionMm[1], caster.positionMm[2]];
  const ax = axes(plane, latRad);
  const up = dot(ax.a, ax.n) < -1e-9 ? -1 : 1;
  const dir: V3 = [up * dot(ax.a, ax.U), up * dot(ax.a, ax.V), up * dot(ax.a, ax.n)];
  const k = caster.nodusAlongStyleMm;
  return [caster.footMm[0] + k * dir[0], caster.footMm[1] + k * dir[1], caster.standOffMm + k * dir[2]];
}

/**
 * Point of the style line used to read its shadow, written independently of context.ts: the base
 * (foot, stand-off) moved along the style by max(length, nodusAlongStyle, 1) millimetres. Null for other casters.
 */
export function closedFormStyleRef(caster: CasterSpec, plane: PlaneSpec, latRad: number): V3 | null {
  if (caster.kind !== 'polarStyle') return null;
  const ax = axes(plane, latRad);
  const up = dot(ax.a, ax.n) < -1e-9 ? -1 : 1;
  const t = Math.max(caster.lengthMm ?? caster.nodusAlongStyleMm, caster.nodusAlongStyleMm, 1);
  return [caster.footMm[0] + t * up * dot(ax.a, ax.U), caster.footMm[1] + t * up * dot(ax.a, ax.V), caster.standOffMm + t * up * dot(ax.a, ax.n)];
}

/**
 * Nodus shadow by direct ray-plane intersection in ENU (closed form for any dial), with the Sun of closedFormSun.
 * `nodus` is (x, y, height) on the drawing axes. Null when the Sun is below the horizon or behind the plane.
 */
export function closedFormShadow(plane: PlaneSpec, latRad: number, nodus: V3, dec: number, H: number): V2 | null {
  const ax = axes(plane, latRad);
  const s: V3 = normalize(closedFormSun(latRad, dec, H));
  const ns = dot(ax.n, s);
  if (!(s[2] > 0) || !(ns > 1e-9)) return null;
  const N = toEnu(ax, nodus);
  const k = dot(ax.n, N) / ns;
  const X: V3 = [N[0] - k * s[0], N[1] - k * s[1], N[2] - k * s[2]];
  return inPlane(ax, X);
}

/**
 * Textbook nodus shadow per dial class, from the Sun altitude h and azimuth A (from the North, clockwise) only:
 *  horizontal dial (u, v) = ( -cos A_n, sin A_n, 0 ), ( -sin A_n, -cos A_n, 0 ): shadow = foot - z cot h (sin A, cos A) in (E, N), i.e.
 *    x = x_n - z cot h sin(A_n - A),  y = y_n + z cot h cos(A - A_n).
 *  vertical wall, normal azimuth A_n (wall declination D = A_n - 180 deg):
 *    x = x_n + z tan(A - A_n),  y = y_n - z tan h / cos(A - A_n),  lit when cos(A - A_n) > 0.
 * Results are on the drawing axes (rotated by the in-plane rotation). Null when the class does not apply or the face is unlit.
 */
export function classicalShadowTip(kind: ClassicalKind, plane: PlaneSpec, latRad: number, nodus: V3, dec: number, H: number): V2 | null {
  if (kind !== 'horizontal' && kind !== 'verticalDirect' && kind !== 'verticalDeclining') return null;
  const s = closedFormSun(latRad, dec, H);
  if (!(s[2] > 0)) return null;
  const A = Math.atan2(s[0], s[1]);
  const h = Math.asin(Math.min(1, s[2]));
  const An = plane.normalAzimuthDeg * D2R;
  const rho = (plane.rotationDeg ?? 0) * D2R;
  // Nodus in the unrotated plane axes (u, v).
  const xn = nodus[0] * Math.cos(rho) + nodus[1] * Math.sin(rho);
  const yn = -nodus[0] * Math.sin(rho) + nodus[1] * Math.cos(rho);
  const z = nodus[2];
  let x: number;
  let y: number;
  if (kind === 'horizontal') {
    const cot = Math.cos(h) / Math.sin(h);
    x = xn - z * cot * Math.sin(An - A);
    y = yn + z * cot * Math.cos(A - An);
  } else {
    const c = Math.cos(A - An);
    if (!(c > 1e-9)) return null;
    x = xn + z * Math.tan(A - An);
    y = yn - (z * Math.tan(h)) / c;
  }
  return [x * Math.cos(rho) - y * Math.sin(rho), x * Math.sin(rho) + y * Math.cos(rho)];
}
