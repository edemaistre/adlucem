/**
 * Test-only oracle for the equatorial ring: a brute-force physical ray cast of the Sun through the rod or the pinhole onto the band
 * cylinder, written without the frames, the pattern formulas or the closed forms of geometry.ts. It works in ENU with the axis
 * a = (0, cos lat, sin lat) (conventions.md section 4), the Sun from altitude and azimuth, a generic ray-cylinder quadratic, and the
 * reader's view of the inside of the band (right = view direction x up) to read pattern coordinates off a 3D hit.
 * Not imported by the kernel.
 */
export type V3 = [number, number, number];
const D2R = Math.PI / 180;
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lin = (a: V3, k: number, b: V3, l: number): V3 => [k * a[0] + l * b[0], k * a[1] + l * b[1], k * a[2] + l * b[2]];
const unit = (a: V3): V3 => {
  const n = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / n, a[1] / n, a[2] / n];
};

export const axisEnu = (latDeg: number): V3 => [0, Math.cos(latDeg * D2R), Math.sin(latDeg * D2R)];

/** Sun direction in ENU from the altitude and azimuth of spherical astronomy (azimuth from North, clockwise). */
export function sunByAltAz(latDeg: number, decDeg: number, hourAngleDeg: number): V3 {
  const f = latDeg * D2R;
  const d = decDeg * D2R;
  const H = hourAngleDeg * D2R;
  const alt = Math.asin(Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(H));
  const az = Math.atan2(-Math.cos(d) * Math.sin(H), Math.sin(d) * Math.cos(f) - Math.cos(d) * Math.sin(f) * Math.cos(H));
  return [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
}

/** Parameters t of the intersections of the line p0 + t d with the infinite cylinder of radius R about the axis a through the origin, ascending. */
export function cylinderRoots(p0: V3, d: V3, a: V3, R: number): number[] {
  const pa = dot(p0, a);
  const da = dot(d, a);
  const pp = lin(p0, 1, a, -pa);
  const dp = lin(d, 1, a, -da);
  const A = dot(dp, dp);
  const B = 2 * dot(pp, dp);
  const C = dot(pp, pp) - R * R;
  if (A < 1e-18) return [];
  const disc = B * B - 4 * A * C;
  if (disc < 0) return [];
  const sq = Math.sqrt(disc);
  return [(-B - sq) / (2 * A), (-B + sq) / (2 * A)];
}

/** The ray from p0 along d, leaving the inside of the band cylinder: the far intersection (largest root) if it is ahead, else null. */
export function farHit(p0: V3, d: V3, a: V3, R: number): { point: V3; t: number } | null {
  const r = cylinderRoots(p0, d, a, R);
  if (r.length === 0) return null;
  const t = r[1]!;
  if (t <= 1e-9) return null;
  return { point: lin(p0, 1, d, t), t };
}

/** Pattern coordinates of a 3D point of the band as the reader sees them: standing at the centre, up = sigma a, looking at the band point in direction o. */
export function viewerMap(pt: V3, o: V3, a: V3, sigma: number, R: number): [number, number] {
  const up = lin(a, sigma, a, 0);
  const right = cross(o, up);
  return [R * Math.atan2(dot(pt, right), dot(pt, o)), dot(pt, up)];
}

export const sigmaOf = (latDeg: number): number => (latDeg >= 0 ? 1 : -1);

/** Unit direction, in the equatorial plane, from the centre to the point of the band that faces the Sun of declination 0 at hour angle H. */
export function equatorialFacing(latDeg: number, hourAngleDeg: number): V3 {
  const s = sunByAltAz(latDeg, 0, hourAngleDeg);
  const a = axisEnu(latDeg);
  return unit(lin(s, 1, a, -dot(s, a)));
}

export interface RingGeom {
  latDeg: number;
  R: number;
  w: number;
}

/** Origin direction of the pattern: opposite the noon Sun (rod) or opposite the aperture (pinhole). */
export function originDir(g: RingGeom, reading: 'rod' | 'pinhole', apertureHourAngleDeg: number): V3 {
  const f = equatorialFacing(g.latDeg, reading === 'rod' ? 0 : apertureHourAngleDeg);
  return [-f[0], -f[1], -f[2]];
}

/** Rod: cast from the rod point at height zr along the axis. Returns the shadow hit (or null), and whether the rod point is lit (the ray to the Sun is not stopped by the band). */
export function castRod(g: RingGeom, sun: V3, zr: number): { lit: boolean; hit: V3 | null } {
  const a = axisEnu(g.latDeg);
  const p0: V3 = lin(a, zr, a, 0);
  const toSun = farHit(p0, sun, a, g.R);
  const blocked = toSun !== null && Math.abs(dot(toSun.point, a)) <= g.w / 2;
  if (blocked) return { lit: false, hit: null };
  const away = farHit(p0, [-sun[0], -sun[1], -sun[2]], a, g.R);
  return { lit: true, hit: away ? away.point : null };
}

/** Rod: is the inside of the band lit at height z on the radius opposite the Sun (the line of the rod shadow)? */
export function bandLitOnShadowLine(g: RingGeom, sun: V3, z: number): boolean {
  const a = axisEnu(g.latDeg);
  const h = lin(sun, 1, a, -dot(sun, a));
  const hu = unit(h);
  const p: V3 = lin(hu, -g.R, a, z);
  const r = farHit(p, sun, a, g.R);
  return !(r !== null && Math.abs(dot(r.point, a)) <= g.w / 2);
}

/** Pinhole: the aperture position (band point facing the Sun of declination 0 at hour angle Hp, at height zh) and the spot of the light that passes through it. */
export function castPinhole(g: RingGeom, sun: V3, apertureHourAngleDeg: number, zh: number): { hole: V3; hit: V3 | null } {
  const a = axisEnu(g.latDeg);
  const f = equatorialFacing(g.latDeg, apertureHourAngleDeg);
  const hole: V3 = lin(f, g.R, a, zh);
  const hit = farHit(hole, [-sun[0], -sun[1], -sun[2]], a, g.R);
  return { hole, hit: hit ? hit.point : null };
}

/** Bisect, in z in [-w/2, w/2], the transition of lit(z); null when lit has the same value at both ends. */
export function bisectEdge(lit: (z: number) => boolean, w: number): number | null {
  let lo = -w / 2;
  let hi = w / 2;
  const a = lit(lo);
  if (a === lit(hi)) return null;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (lit(mid) === a) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export const sunDirDot = dot;
export const deg2rad = D2R;
