/**
 * GENERAL path: shadows computed from sun directions by ray geometry (conventions.md section 7).
 * Nothing here uses the closed-form hour-line formulas; those live in closedform.ts.
 *
 * Time never enters: callers give (declination, hour angle) or a sun direction.
 */
import { sunDirectionFromHourAngle } from '@gnomon/astro';
import { LIT_EPS, toPlane } from './frames.ts';
import type { DialContext } from './context.ts';
import type { V2, V3 } from './vec.ts';
import { norm2 } from './vec.ts';

/** Sun direction on the drawing axes for (declination, hour angle). */
export function sunPlane(ctx: DialContext, dec: number, H: number): V3 {
  return toPlane(ctx.frame, sunDirectionFromHourAngle(ctx.latRad, dec, H));
}

/** Shadow of a point (x, y, z above the surface) for a Sun direction on the drawing axes; null unless the face is lit (conventions.md section 7). */
export function shadowPoint(p: V3, s: V3): V2 | null {
  if (!(s[2] > LIT_EPS)) return null;
  const k = p[2] / s[2];
  return [p[0] - k * s[0], p[1] - k * s[1]];
}

/** Shadow of the nodus for (declination, hour angle), null when the Sun is below the horizon or behind the plane. */
export function nodusShadow(ctx: DialContext, dec: number, H: number): V2 | null {
  const sEnu = sunDirectionFromHourAngle(ctx.latRad, dec, H);
  if (!(sEnu[2] > 0)) return null;
  return shadowPoint(ctx.caster.nodus, toPlane(ctx.frame, sEnu));
}

/** Shadow of the nodus for a Sun direction in ENU. */
export function nodusShadowEnu(ctx: DialContext, sEnu: V3): V2 | null {
  if (!(sEnu[2] > 0)) return null;
  return shadowPoint(ctx.caster.nodus, toPlane(ctx.frame, sEnu));
}

// ---------------------------------------------------------------- lit domains

type Interval = [number, number];

function arcs(c: number, R: number, p: number, eps: number): Interval[] {
  // Set of x in (-pi, pi] with c + R cos(x - p) > eps.
  if (R < 1e-15) return c > eps ? [[-Math.PI, Math.PI]] : [];
  const ratio = (eps - c) / R;
  if (ratio >= 1) return [];
  if (ratio <= -1) return [[-Math.PI, Math.PI]];
  const w = Math.acos(ratio);
  let pc = p % (2 * Math.PI);
  if (pc > Math.PI) pc -= 2 * Math.PI;
  if (pc <= -Math.PI) pc += 2 * Math.PI;
  const lo = pc - w;
  const hi = pc + w;
  if (lo >= -Math.PI && hi <= Math.PI) return [[lo, hi]];
  if (lo < -Math.PI) return [[-Math.PI, hi], [lo + 2 * Math.PI, Math.PI]];
  return [[lo, Math.PI], [-Math.PI, hi - 2 * Math.PI]];
}

function intersect(a: Interval[], b: Interval[]): Interval[] {
  const out: Interval[] = [];
  for (const x of a) {
    for (const y of b) {
      const lo = Math.max(x[0], y[0]);
      const hi = Math.min(x[1], y[1]);
      if (hi > lo) out.push([lo, hi]);
    }
  }
  out.sort((p, q) => p[0] - q[0]);
  // Join a piece ending at +pi with one starting at -pi so the curve stays continuous.
  const first = out[0];
  const last = out[out.length - 1];
  if (out.length >= 2 && first && last && first[0] === -Math.PI && last[1] === Math.PI) {
    out.shift();
    out.pop();
    out.push([last[0], first[1] + 2 * Math.PI]);
  }
  return out;
}

/**
 * Hour angles (radians, intervals of an angle that may exceed pi after joining) at which the Sun of
 * declination `dec` is above the horizon and in front of the plane.
 */
export function litHourAngles(ctx: DialContext, dec: number): Interval[] {
  const sd = Math.sin(dec);
  const cd = Math.cos(dec);
  // n . s = sin(dec) (n.a) + cos(dec) (P cos H + Q sin H)
  const front = arcs(sd * ctx.nDotA, cd * Math.hypot(ctx.nP, ctx.nQ), Math.atan2(ctx.nQ, ctx.nP), LIT_EPS);
  // sin h = sin(lat) sin(dec) + cos(lat) cos(dec) cos H
  const up = arcs(ctx.sinLat * sd, ctx.cosLat * cd, 0, 0);
  return intersect(front, up);
}

/**
 * Range of t = tan(declination) in [-tmax, tmax] for which the Sun is lit at hour angle H, or null.
 * Both conditions are linear in t (cos(dec) > 0), so the lit set is an interval.
 */
export function litTanDeclination(ctx: DialContext, H: number, tmax: number): [number, number] | null {
  let lo = -tmax;
  let hi = tmax;
  const cut = (c: number, d: number): boolean => {
    // c t + d > 0
    if (Math.abs(c) < 1e-15) return d > 0;
    const r = -d / c;
    if (c > 0) lo = Math.max(lo, r);
    else hi = Math.min(hi, r);
    return true;
  };
  const nS0 = ctx.nP * Math.cos(H) + ctx.nQ * Math.sin(H);
  if (!cut(ctx.nDotA, nS0 - LIT_EPS)) return null;
  if (!cut(ctx.sinLat, ctx.cosLat * Math.cos(H))) return null;
  return hi > lo ? [lo, hi] : null;
}

// ---------------------------------------------------------------- hour lines

export type HourGeom =
  | { kind: 'ray'; origin: V2; dir: V2 }
  | { kind: 'line'; point: V2; dir: V2 }
  | { kind: 'segment'; a: V2; b: V2 };

/**
 * Hour line of hour angle H from shadow geometry.
 * Polar style: the shadow of the style (read at its edge): a ray from the dial centre, or a full line when the style is parallel to the plane.
 * Perpendicular gnomon or free nodus: the locus of the nodus shadow as the declination runs over the lit part of [-deltaMax, +deltaMax]; a straight segment.
 */
export function generalHourLine(ctx: DialContext, H: number): HourGeom | null {
  const tmax = Math.tan(ctx.deltaMaxRad);
  const r = litTanDeclination(ctx, H, tmax);
  if (!r) return null;
  const c = ctx.caster;
  if (c.kind === 'polarStyle' && c.styleRef && c.styleDir) {
    const tm = (r[0] + r[1]) / 2;
    const s = sunPlane(ctx, Math.atan(tm), H);
    const q = shadowPoint(c.styleRef, s);
    if (!q) return null;
    if (c.centre) {
      const d = norm2([q[0] - c.centre[0], q[1] - c.centre[1]]);
      if (d[0] === 0 && d[1] === 0) return null;
      return { kind: 'ray', origin: c.centre, dir: d };
    }
    const d = norm2([c.styleDir[0], c.styleDir[1]]);
    return { kind: 'line', point: q, dir: d };
  }
  const a = nodusShadow(ctx, Math.atan(r[0]), H);
  const b = nodusShadow(ctx, Math.atan(r[1]), H);
  if (!a || !b) return null;
  return { kind: 'segment', a, b };
}

// ---------------------------------------------------------------- curves

/** Shadow of the nodus for (dec, H) as a curve sample: null where unlit. */
export function curvePoint(ctx: DialContext, dec: number, H: number): V2 | null {
  return nodusShadow(ctx, dec, H);
}

/** Sun direction in ENU from azimuth (from North, clockwise) and altitude, radians (conventions.md section 4). */
export function sunFromAzAlt(az: number, alt: number): V3 {
  const ch = Math.cos(alt);
  return [ch * Math.sin(az), ch * Math.cos(az), Math.sin(alt)];
}

/** Shadow of the nodus for a Sun at (azimuth, altitude); altitude may be 0 (horizon line). */
export function nodusShadowAzAlt(ctx: DialContext, az: number, alt: number): V2 | null {
  const sEnu = sunFromAzAlt(az, alt);
  if (alt < 0) return null;
  return shadowPoint(ctx.caster.nodus, toPlane(ctx.frame, sEnu));
}

/** Hour angle of sunset for declination `dec` at the latitude, radians, or null in polar day or night. */
export function sunsetHourAngle(ctx: DialContext, dec: number): number | null {
  const x = -ctx.sinLat * Math.sin(dec) / (ctx.cosLat * Math.cos(dec));
  if (!Number.isFinite(x) || x <= -1 || x >= 1) return null;
  return Math.acos(x);
}

/**
 * Fast sampler for a declination line: H -> shadow of the nodus (same geometry as nodusShadow, with the
 * declination terms hoisted out of the loop). Returns null when unlit or farther than `capMm` from the origin.
 */
export function declinationSampler(ctx: DialContext, dec: number, capMm: number): (H: number) => V2 | null {
  const sd = Math.sin(dec);
  const cd = Math.cos(dec);
  const { sinLat: sp, cosLat: cp, frame } = ctx;
  const [ux, uy, uz] = frame.U;
  const [vx, vy, vz] = frame.V;
  const [nx, ny, nz] = frame.n;
  const [px, py, pz] = ctx.caster.nodus;
  const mask = ctx.horizonMask;
  return (H) => {
    const sH = Math.sin(H);
    const cH = Math.cos(H);
    const se = -cd * sH;
    const sn = sd * cp - cd * sp * cH;
    const su = sp * sd + cp * cd * cH;
    if (!(su > 0)) return null;
    if (mask && !(su > Math.sin(mask(Math.atan2(se, sn))))) return null;
    const sz = se * nx + sn * ny + su * nz;
    if (!(sz > LIT_EPS)) return null;
    const k = pz / sz;
    const x = px - k * (se * ux + sn * uy + su * uz);
    const y = py - k * (se * vx + sn * vy + su * vz);
    if (Math.abs(x) > capMm || Math.abs(y) > capMm) return null;
    return [x, y];
  };
}
