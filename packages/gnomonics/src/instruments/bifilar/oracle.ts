/**
 * Test oracle for the bifilar dial, written before and independently of the closed form in geometry.ts.
 * Method: PHYSICAL RAY CAST. The Sun is a direction, a wire is a set of points; every point of a wire is projected along the Sun ray onto the
 * horizontal plane, the shadow line of a wire is the line through two such shadow points, the crossing is the intersection of the two lines
 * found by solving A1 + u (B1 - A1) = A2 + v (B2 - A2). No formula of geometry.ts (no g = s/sz algebra, no hour-line equation) is used, and the
 * Sun direction comes from a vector decomposition in the equatorial frame (not from the closed ENU expressions). Plate axes are built here
 * from the conventions text. The inverse (back-cast) intersects the two planes (P, wire 1) and (P, wire 2) with different code.
 */
export type V3 = [number, number, number];
export type P2 = [number, number];

export const D2R = Math.PI / 180;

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

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cr = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

/** Sun direction in ENU by decomposition in the equatorial frame: pole a, equator point on the meridian (south side), west. */
export function sunDir(latDeg: number, decRad: number, H: number): V3 {
  const lat = latDeg * D2R;
  const pole: V3 = [0, Math.cos(lat), Math.sin(lat)];
  const meridianEq: V3 = [0, -Math.sin(lat), Math.cos(lat)];
  const west: V3 = [-1, 0, 0];
  return add(mul(add(mul(meridianEq, Math.cos(H)), mul(west, Math.sin(H))), Math.cos(decRad)), mul(pole, Math.sin(decRad)));
}

/** Drawing axes of a horizontal plate in ENU: x axis, y axis (conventions.md section 5, tilt 0). */
export function plateAxes(normalAzimuthDeg: number, rotationDeg: number): { X: V3; Y: V3 } {
  const A = normalAzimuthDeg * D2R;
  const r = rotationDeg * D2R;
  const v: V3 = [-Math.sin(A), -Math.cos(A), 0]; // steepest ascent of a horizontal plane: opposite the normal's horizontal projection (the convention text)
  const n: V3 = [0, 0, 1];
  const u = cr(v, n);
  return { X: sub(mul(u, Math.cos(r)), mul(v, Math.sin(r))), Y: add(mul(u, Math.sin(r)), mul(v, Math.cos(r))) };
}

export interface OracleWire {
  footMm: P2;
  bearingDeg: number;
  heightMm: number;
}
export interface OraclePlate {
  latDeg: number;
  normalAzimuthDeg: number;
  rotationDeg: number;
  wires: [OracleWire, OracleWire];
}

function wirePoint(pl: OraclePlate, w: OracleWire, t: number): V3 {
  const { X, Y } = plateAxes(pl.normalAzimuthDeg, pl.rotationDeg);
  const b = w.bearingDeg * D2R;
  const x = w.footMm[0] + t * Math.cos(b);
  const y = w.footMm[1] + t * Math.sin(b);
  return [x * X[0] + y * Y[0], x * X[1] + y * Y[1], w.heightMm];
}

/** Shadow of one point on the horizontal plane (z = 0 in ENU): follow the Sun ray backwards down to the plane. */
function castToPlane(P: V3, s: V3): P2 {
  const lam = P[2] / s[2];
  return [P[0] - lam * s[0], P[1] - lam * s[1]];
}

/** Crossing of the two wire shadows for the Sun direction s (ENU), on the drawing axes; null when the Sun is below the horizon or the shadow lines are parallel. */
export function oracleCrossingForSun(pl: OraclePlate, s: V3): P2 | null {
  if (!(s[2] > 1e-9)) return null;
  const lines = pl.wires.map((w) => {
    const a = castToPlane(wirePoint(pl, w, 0), s);
    const b = castToPlane(wirePoint(pl, w, 250), s);
    return { a, b };
  });
  const [l1, l2] = lines as [{ a: P2; b: P2 }, { a: P2; b: P2 }];
  const d1: P2 = [l1.b[0] - l1.a[0], l1.b[1] - l1.a[1]];
  const d2: P2 = [l2.b[0] - l2.a[0], l2.b[1] - l2.a[1]];
  const det = d1[0] * -d2[1] - -d2[0] * d1[1];
  const scale = Math.hypot(d1[0], d1[1]) * Math.hypot(d2[0], d2[1]);
  if (Math.abs(det) < 1e-12 * scale) return null;
  const rx = l2.a[0] - l1.a[0];
  const ry = l2.a[1] - l1.a[1];
  const u = (rx * -d2[1] - -d2[0] * ry) / det;
  const e: P2 = [l1.a[0] + u * d1[0], l1.a[1] + u * d1[1]];
  const { X, Y } = plateAxes(pl.normalAzimuthDeg, pl.rotationDeg);
  return [e[0] * X[0] + e[1] * X[1], e[0] * Y[0] + e[1] * Y[1]];
}

export function oracleCrossing(pl: OraclePlate, decRad: number, H: number): P2 | null {
  return oracleCrossingForSun(pl, sunDir(pl.latDeg, decRad, H));
}

/** Distance between the infinite line (q + lam d) and the infinite line (r + mu e) in 3D. */
export function skewLineDistance(q: V3, d: V3, r: V3, e: V3): number {
  const nrm = cr(d, e);
  const l = Math.hypot(nrm[0], nrm[1], nrm[2]);
  if (l < 1e-14) {
    const w = sub(r, q);
    const c = cr(w, d);
    return Math.hypot(c[0], c[1], c[2]) / Math.hypot(d[0], d[1], d[2]);
  }
  return Math.abs(dot(sub(r, q), nrm)) / l;
}

/** ENU point of a plate point (x, y, 0), and wire geometry as (point, direction) in ENU, for the ray-through-both-wires test. */
export function plateToEnu(pl: OraclePlate, p: P2, z = 0): V3 {
  const { X, Y } = plateAxes(pl.normalAzimuthDeg, pl.rotationDeg);
  return [p[0] * X[0] + p[1] * Y[0], p[0] * X[1] + p[1] * Y[1], z];
}
export function wireLineEnu(pl: OraclePlate, i: 0 | 1): { q: V3; d: V3 } {
  const w = pl.wires[i];
  const q = wirePoint(pl, w, 0);
  const q1 = wirePoint(pl, w, 1);
  return { q, d: sub(q1, q) };
}

/**
 * Back-cast: the Sun direction whose shadows of the two wires cross at plate point P: it lies in the plane through P and wire 1 and in the plane
 * through P and wire 2. Returns (hour angle, declination, altitude) or null.
 */
export function oracleBackCast(pl: OraclePlate, P: P2): { H: number; dec: number; sinAlt: number } | null {
  const Pe = plateToEnu(pl, P);
  const normals = ([0, 1] as const).map((i) => {
    const { q, d } = wireLineEnu(pl, i);
    return cr(d, sub(q, Pe));
  }) as [V3, V3];
  let s = cr(normals[0], normals[1]);
  const l = Math.hypot(s[0], s[1], s[2]);
  if (l < 1e-300) return null;
  s = mul(s, 1 / l);
  if (s[2] < 0) s = mul(s, -1);
  const lat = pl.latDeg * D2R;
  const pole: V3 = [0, Math.cos(lat), Math.sin(lat)];
  const meridianEq: V3 = [0, -Math.sin(lat), Math.cos(lat)];
  const west: V3 = [-1, 0, 0];
  const dec = Math.asin(Math.max(-1, Math.min(1, dot(s, pole))));
  const H = Math.atan2(dot(s, west), dot(s, meridianEq));
  return { H, dec, sinAlt: s[2] };
}
