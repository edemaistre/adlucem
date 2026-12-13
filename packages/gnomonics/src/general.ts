/**
 * GENERAL path: shadows computed from sun directions by ray geometry (conventions.md section 7).
 * Nothing here uses the closed-form hour-line formulas; those live in closedform.ts.
 *
 * Time never enters: callers give (declination, hour angle) or a sun direction.
 */
import { sunDirectionFromHourAngle } from '@adlucem/astro';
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
 * Range of t = tan(declination) in [tLo, tHi] for which the Sun is lit at hour angle H, or null.
 * Both conditions are linear in t (cos(dec) > 0), so the lit set is an interval.
 */
export function litTanDeclinationBand(ctx: DialContext, H: number, tLo: number, tHi: number): [number, number] | null {
  let lo = tLo;
  let hi = tHi;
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

/** Range of t = tan(declination) in [-tmax, tmax] for which the Sun is lit at hour angle H, or null (see litTanDeclinationBand). */
export function litTanDeclination(ctx: DialContext, H: number, tmax: number): [number, number] | null {
  return litTanDeclinationBand(ctx, H, -tmax, tmax);
}

// ---------------------------------------------------------------- hour lines

export type HourGeom =
  | { kind: 'ray'; origin: V2; dir: V2 }
  | { kind: 'line'; point: V2; dir: V2 }
  | { kind: 'segment'; a: V2; b: V2 };

/**
 * Unit in-plane vector w = n x b, perpendicular to the substyle direction b (the thickness direction of a polar style), on the drawing
 * axes. Null when the style is not a polar style or stands perpendicular to the plane (no substyle direction).
 */
export function styleSideVector(ctx: DialContext): V2 | null {
  const d = ctx.caster.styleDir;
  if (ctx.caster.kind !== 'polarStyle' || !d) return null;
  const l = Math.hypot(d[0], d[1]);
  if (l < 1e-9) return null;
  return [-d[1] / l, d[0] / l];
}

/** Thickness of the style that matters for reading edges: 0 when none, or when there is no substyle direction. */
export function readingEdgeThickness(ctx: DialContext): number {
  return styleSideVector(ctx) && ctx.caster.thicknessMm > 0 ? ctx.caster.thicknessMm : 0;
}

/** Dial-plane position of a Sun with the mid declination of the lit range at hour angle H, or null when never lit. */
function midSun(ctx: DialContext, H: number): { r: [number, number]; s: V3 } | null {
  const r = litTanDeclination(ctx, H, Math.tan(ctx.deltaMaxRad));
  if (!r) return null;
  return { r, s: sunPlane(ctx, Math.atan((r[0] + r[1]) / 2), H) };
}

/**
 * Hour line of hour angle H from shadow geometry (conventions.md section 7).
 * Polar style: the shadow of the style (read at its edge): a ray from the dial centre, or a full line when the style is parallel to the plane.
 * With a style of thickness t, `side` (-1 or +1) selects the style edge that casts the line: the edge at side x (t / 2) x w from the central
 * plane of the style, w = n x b (styleSideVector). Side 0 is the central line of an infinitely thin style (and the default).
 * Perpendicular gnomon or free nodus: the locus of the nodus shadow as the declination runs over the lit part of [-deltaMax, +deltaMax]; a straight segment.
 */
function hourLineAtSide(ctx: DialContext, H: number, side: number): HourGeom | null {
  const tmax = Math.tan(ctx.deltaMaxRad);
  const r = litTanDeclination(ctx, H, tmax);
  if (!r) return null;
  const c = ctx.caster;
  if (c.kind === 'polarStyle' && c.styleRef && c.styleDir) {
    const tm = (r[0] + r[1]) / 2;
    const s = sunPlane(ctx, Math.atan(tm), H);
    const w = side !== 0 ? styleSideVector(ctx) : null;
    const off: V2 = w ? [w[0] * side * (c.thicknessMm / 2), w[1] * side * (c.thicknessMm / 2)] : [0, 0];
    const ref: V3 = [c.styleRef[0] + off[0], c.styleRef[1] + off[1], c.styleRef[2]];
    const q = shadowPoint(ref, s);
    if (!q) return null;
    if (c.centre) {
      const o: V2 = [c.centre[0] + off[0], c.centre[1] + off[1]];
      const d = norm2([q[0] - o[0], q[1] - o[1]]);
      if (d[0] === 0 && d[1] === 0) return null;
      return { kind: 'ray', origin: o, dir: d };
    }
    const d = norm2([c.styleDir[0], c.styleDir[1]]);
    return { kind: 'line', point: q, dir: d };
  }
  // An end of the declination range fixed by the lit condition (horizon or face) is a limit, not a position: at it the shadow
  // may be at infinity or exactly on the grazing threshold (the equatorial plane is at the threshold for every hour angle).
  // Move such an end a little inside the lit range; the segment lies on the same straight line and its end is far outside any plate.
  const nudge = Math.min(1e-6, 0.25 * (r[1] - r[0]));
  const lo = r[0] > -tmax + 1e-12 ? r[0] + nudge : r[0];
  const hi = r[1] < tmax - 1e-12 ? r[1] - nudge : r[1];
  const a = nodusShadow(ctx, Math.atan(lo), H);
  const b = nodusShadow(ctx, Math.atan(hi), H);
  if (!a || !b) return null;
  return { kind: 'segment', a, b };
}

/** Hour line of hour angle H (the reading edge of a thick style: see generalHourLines). The first of generalHourLines, or null. */
export function generalHourLine(ctx: DialContext, H: number): HourGeom | null {
  const all = generalHourLines(ctx, H);
  return all.length > 0 ? all[0]!.geom : null;
}

export interface ReadingLine {
  geom: HourGeom;
  /** Side of the style's central plane (+w = n x b) of the edge that casts this line, or 0 for a thin style. */
  edge: -1 | 0 | 1;
}

/**
 * Hour lines of hour angle H, for a style of any thickness. A thin style (or any other caster) gives the one central line.
 * A style of thickness t > 0 gives the line cast by its reading edge (conventions.md section 7): the shadow of the style is the
 * region swept between its base strip on the plane (the substyle line, width t) and the shadow of its free edge; the reading line is
 * the boundary of that region farthest from the strip, cast by the edge e in {-1, +1} (side of the central plane, along w) that is
 * farther from the strip. With b the substyle direction and d the direction of the thin shadow ray, e = sign((b x d)(b . d)).
 * When the Sun is in the central plane (b x d = 0: the substyle hour, noon on a dial facing the meridian) the region is the strip
 * and both edge lines bound it: both are returned, the noon gap, t apart on the substyle line. A style parallel to the plane has
 * a shadow band between the strip and the shadow of its free edge, shifted away from the Sun: e = -sign(s . w).
 */
export function generalHourLines(ctx: DialContext, H: number): ReadingLine[] {
  if (readingEdgeThickness(ctx) === 0) {
    const g = hourLineAtSide(ctx, H, 0);
    return g ? [{ geom: g, edge: 0 }] : [];
  }
  const thin = hourLineAtSide(ctx, H, 0);
  if (!thin) return [];
  const w = styleSideVector(ctx)!;
  const b: V2 = [w[1], -w[0]];
  let sides: (-1 | 1)[];
  if (thin.kind === 'ray') {
    const cr = b[0] * thin.dir[1] - b[1] * thin.dir[0];
    const dt = b[0] * thin.dir[0] + b[1] * thin.dir[1];
    sides = Math.abs(cr) < 1e-9 ? [-1, 1] : Math.abs(dt) < 1e-12 ? [1] : [cr * dt > 0 ? 1 : -1];
  } else {
    const m = midSun(ctx, H);
    if (!m) return [];
    const sw = m.s[0] * w[0] + m.s[1] * w[1];
    sides = Math.abs(sw) < 1e-9 ? [-1, 1] : [sw > 0 ? -1 : 1];
  }
  const out: ReadingLine[] = [];
  for (const side of sides) {
    const g = hourLineAtSide(ctx, H, side);
    if (g) out.push({ geom: g, edge: side });
  }
  return out;
}

// ---------------------------------------------------------------- hour lines clipped to the solstice band

/** Declinations (radians) of the two solstice lines: decMin the lower (winter in the north), decMax the upper. Same values as the solstice declination lines. */
export interface SolsticeBand {
  decMin: number;
  decMax: number;
}

/**
 * Hour line of hour angle H cut to the solstice band (option `lines.hours.hideOutsideSolstices`, docs/DECISIONS.md 2026-12-13).
 *
 * The nodus shadow P(H, dec) moves along the hour line as the declination varies (conventions.md section 7), so the part of the line
 * between the two solstice declination curves is the segment from P(H, decMin) to P(H, decMax), restricted to the declinations at which
 * the Sun is above the horizon and the face is lit. An end of that range fixed by the lit condition is a limit, not a position (the shadow
 * is at infinity there): it is moved a little inside, as in hourLineAtSide, and its end lies far outside any plate.
 *
 * `geom` and `side` are the hour line being cut and its reading edge (generalHourLines). On a polar style the nodus lies on the central
 * style line, so the shadow of the edge point is P shifted by the edge offset (`side` x t / 2 x w); the ends are then projected on the
 * original ray or line, which keeps the result collinear with it to rounding (and exactly on the ray from the dial centre for the CSV
 * angle table). Returns null when the line is not lit for any declination of the band, or the cut is shorter than 1e-6 mm: the caller keeps
 * the line as it is.
 */
export function clipHourToSolsticeBand(ctx: DialContext, H: number, geom: HourGeom, side: number, band: SolsticeBand): HourGeom | null {
  const tLo = Math.tan(band.decMin);
  const tHi = Math.tan(band.decMax);
  const r = litTanDeclinationBand(ctx, H, tLo, tHi);
  if (!r) return null;
  const nudge = Math.min(1e-6, 0.25 * (r[1] - r[0]));
  const lo = r[0] > tLo + 1e-12 ? r[0] + nudge : r[0];
  const hi = r[1] < tHi - 1e-12 ? r[1] - nudge : r[1];
  const a0 = nodusShadow(ctx, Math.atan(lo), H);
  const b0 = nodusShadow(ctx, Math.atan(hi), H);
  if (!a0 || !b0) return null;
  const c = ctx.caster;
  const w = side !== 0 && c.kind === 'polarStyle' ? styleSideVector(ctx) : null;
  const off: V2 = w ? [w[0] * side * (c.thicknessMm / 2), w[1] * side * (c.thicknessMm / 2)] : [0, 0];
  let a: V2 = [a0[0] + off[0], a0[1] + off[1]];
  let b: V2 = [b0[0] + off[0], b0[1] + off[1]];
  if (geom.kind !== 'segment') {
    const o = geom.kind === 'ray' ? geom.origin : geom.point;
    const onLine = (p: V2): V2 => {
      const t = (p[0] - o[0]) * geom.dir[0] + (p[1] - o[1]) * geom.dir[1];
      return [o[0] + t * geom.dir[0], o[1] + t * geom.dir[1]];
    };
    a = onLine(a);
    b = onLine(b);
  }
  if (!Number.isFinite(a[0] + a[1] + b[0] + b[1]) || Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) return null;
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
