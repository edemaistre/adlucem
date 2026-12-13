/**
 * Geometry of the horizontal bifilar dial (docs/conventions.md sections 4, 5, 7; derivation in README.md).
 *
 * Two horizontal wires W1, W2: wire i passes through the plate point p_i at height h_i with unit direction e_i
 * (plate axes). A Sun direction s' = (sx, sy, sz) on the plate axes, sz > 0, casts the shadow of wire i on the
 * plate: the line through the shadows of its points. The two shadow lines cross at the point X for which the
 * Sun ray through X meets BOTH wires. With g = (sx, sy) / sz this point is
 *
 *   rhs = (h2 - h1) g - (p2 - p1),  a = cross(e2, rhs) / cross(e1, e2),  X = p1 + a e1 - h1 g          [derived]
 *
 * (the ray from the point of W1 at parameter a to the point of W2 that is horizontally (h2 - h1) g further, which
 * is exactly when the segment between them is parallel to the Sun). X is affine in g, so at a fixed hour angle
 * H the locus over the declination is a straight line (g is a projective function of tan(dec)), and all hour
 * lines pass through the crossing for s = polar axis (dec = 90 degrees), the point C.
 */
import { fromPlane, planeFrame, toPlane, LIT_EPS, type PlaneFrame } from '../../frames.ts';
import { cross, type V3 } from '../../vec.ts';
import type { BifilarWire, ResolvedBifilar } from './types.ts';

const D2R = Math.PI / 180;
export type P2 = [number, number];

export interface BifilarGeom {
  latRad: number;
  sinLat: number;
  cosLat: number;
  frame: PlaneFrame;
  /** Wire foot points, plate axes (drawing axes), mm. */
  p1: P2;
  p2: P2;
  /** Unit directions of the wire footprints. */
  e1: P2;
  e2: P2;
  h1: number;
  h2: number;
  /** cross(e1, e2) = sin of the angle from wire 1 to wire 2. */
  c12: number;
}

export function buildGeom(p: ResolvedBifilar): BifilarGeom {
  const frame = planeFrame({ normalAzimuthDeg: p.normalAzimuthDeg, tiltDeg: 0, rotationDeg: p.rotationDeg });
  const [w1, w2] = p.wires;
  const dir = (w: BifilarWire): P2 => [Math.cos(w.bearingDeg * D2R), Math.sin(w.bearingDeg * D2R)];
  const e1 = dir(w1);
  const e2 = dir(w2);
  const latRad = p.latitudeDeg * D2R;
  return {
    latRad, sinLat: Math.sin(latRad), cosLat: Math.cos(latRad), frame,
    p1: [w1.footMm[0], w1.footMm[1]], p2: [w2.footMm[0], w2.footMm[1]], e1, e2, h1: w1.heightMm, h2: w2.heightMm,
    c12: e1[0] * e2[1] - e1[1] * e2[0],
  };
}

/** Unit Sun direction in ENU from latitude, declination, hour angle (conventions.md section 4), radians. */
export function sunEnuFromEquatorial(latRad: number, dec: number, H: number): V3 {
  const sl = Math.sin(latRad);
  const cl = Math.cos(latRad);
  return [-Math.cos(dec) * Math.sin(H), Math.sin(dec) * cl - Math.cos(dec) * sl * Math.cos(H), sl * Math.sin(dec) + cl * Math.cos(dec) * Math.cos(H)];
}

/** Crossing of the two wire shadows from g = (sx, sy) / sz of the Sun on the plate axes. No lit test: the caller checks sz > 0. */
export function crossingFromG(G: BifilarGeom, gx: number, gy: number): P2 {
  const rx = (G.h2 - G.h1) * gx - (G.p2[0] - G.p1[0]);
  const ry = (G.h2 - G.h1) * gy - (G.p2[1] - G.p1[1]);
  const a = (G.e2[0] * ry - G.e2[1] * rx) / G.c12;
  return [G.p1[0] + a * G.e1[0] - G.h1 * gx, G.p1[1] + a * G.e1[1] - G.h1 * gy];
}

/** Crossing for a Sun direction on the plate axes, or null when the Sun is not in front of the plate (no shadow). */
export function crossingFromSunPlane(G: BifilarGeom, sp: V3): P2 | null {
  if (!(sp[2] > LIT_EPS)) return null;
  return crossingFromG(G, sp[0] / sp[2], sp[1] / sp[2]);
}

export function crossingFromSunEnu(G: BifilarGeom, sEnu: V3): P2 | null {
  return crossingFromSunPlane(G, toPlane(G.frame, sEnu));
}

/** Crossing at declination and hour angle (radians), or null when the Sun is below the horizon. */
export function crossingAt(G: BifilarGeom, dec: number, H: number): P2 | null {
  return crossingFromSunEnu(G, sunEnuFromEquatorial(G.latRad, dec, H));
}

/**
 * The point where every hour line passes (the crossing for the Sun at the celestial pole), plate axes, mm.
 * Null on the equator: the hour lines are then parallel. For the classical arrangement (see classicalHourLineAngle) it is
 * (0, -h1 cot(lat)) on the ENU axes: on the meridian line, h1 / tan(lat) from the footprint crossing, on the side away from the pole.
 */
export function hourCentre(G: BifilarGeom): P2 | null {
  const sp = toPlane(G.frame, [0, G.cosLat, G.sinLat]);
  if (Math.abs(sp[2]) < 1e-9) return null;
  return crossingFromG(G, sp[0] / sp[2], sp[1] / sp[2]);
}

/**
 * Inverse reading: the Sun direction (hour angle and declination, radians) whose wire shadows cross at the plate point P,
 * found by casting back: the Sun ray from P must meet both wires, so it lies in the plane through P and wire 1 and in the
 * plane through P and wire 2; its direction is the cross product of the two plane normals, taken on the sky side.
 * Null when the two planes coincide (no unique direction).
 */
export function sunFromPoint(G: BifilarGeom, P: P2): { hourAngle: number; declination: number; sunEnu: V3 } | null {
  const w1: V3 = [G.p1[0] - P[0], G.p1[1] - P[1], G.h1];
  const w2: V3 = [G.p2[0] - P[0], G.p2[1] - P[1], G.h2];
  const n1 = cross([G.e1[0], G.e1[1], 0], w1);
  const n2 = cross([G.e2[0], G.e2[1], 0], w2);
  let s = cross(n1, n2);
  const l = Math.hypot(s[0], s[1], s[2]);
  if (!(l > 1e-300)) return null;
  s = [s[0] / l, s[1] / l, s[2] / l];
  if (s[2] < 0) s = [-s[0], -s[1], -s[2]];
  if (!(s[2] > LIT_EPS)) return null;
  const sEnu = fromPlane(G.frame, s);
  const sinDec = G.cosLat * sEnu[1] + G.sinLat * sEnu[2];
  const cosDecCosH = -G.sinLat * sEnu[1] + G.cosLat * sEnu[2];
  return { hourAngle: Math.atan2(-sEnu[0], cosDecCosH), declination: Math.asin(Math.max(-1, Math.min(1, sinDec))), sunEnu: sEnu };
}

/** Where the footprints of the two wires cross (the plate point the Sun at the zenith would see both wires over), plate axes. */
export function footprintCrossing(G: BifilarGeom): P2 {
  // p1 + a e1 = p2 + b e2  ->  a = cross(p2 - p1, e2) / cross(e1, e2)
  const a = ((G.p2[0] - G.p1[0]) * G.e2[1] - (G.p2[1] - G.p1[1]) * G.e2[0]) / G.c12;
  return [G.p1[0] + a * G.e1[0], G.p1[1] + a * G.e1[1]];
}

/**
 * Classical arrangement (analytic result, README.md): wire 1 runs east-west at height h1, wire 2 north-south at height h2, both
 * footprints crossing at the origin of the plate axes. The crossing is X = (-h2 gx, -h1 gy) on the ENU axes, the hour line of
 * hour angle H is  h1 cos(H) X - h2 sin(lat) sin(H) Y = h1 h2 cos(lat) sin(H),  all hour lines pass through (0, -h1 cot(lat)), and the
 * angle theta of an hour line from the meridian satisfies  tan(theta) = (h2 / h1) sin(lat) tan(H).  The hour lines are 15 degrees apart (equal
 * spacing, like an equatorial dial) exactly when h1 = h2 |sin(lat)|.
 */
export function classicalHourLineAngle(h1: number, h2: number, latRad: number, H: number): number {
  return Math.atan2(h2 * Math.sin(latRad) * Math.sin(H), h1 * Math.cos(H));
}

/** Height ratio h1 / h2 (east-west wire over north-south wire) that gives 15 degrees per hour: |sin(lat)|. */
export function equalSpacingHeightRatio(latRad: number): number {
  return Math.abs(Math.sin(latRad));
}

/**
 * End points of the footprint of wire i (the feet of its two posts), plate axes. With `lengthMm` they are centred on the
 * foot point; without, the wire spans the plate: the half length is large enough to reach beyond the outline
 * (2 x diagonal + distance of the foot point from the outline centre), so clipping to the outline puts the posts at the plate edge.
 */
export function wireEnds(G: BifilarGeom, i: 0 | 1, lengthMm: number | undefined, boundsCentre: P2, diagMm: number): [P2, P2] {
  const p = i === 0 ? G.p1 : G.p2;
  const e = i === 0 ? G.e1 : G.e2;
  const half = lengthMm !== undefined ? lengthMm / 2 : 2 * diagMm + Math.hypot(p[0] - boundsCentre[0], p[1] - boundsCentre[1]);
  return [[p[0] - half * e[0], p[1] - half * e[1]], [p[0] + half * e[0], p[1] + half * e[1]]];
}
