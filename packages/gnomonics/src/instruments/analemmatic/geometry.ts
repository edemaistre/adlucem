/**
 * Horizontal analemmatic dial geometry, derived from conventions.md (sections 4 and 7).
 *
 * Frame: ground plane x = East, y = North, origin at the centre of the ellipse, y up on the drawing.
 * Sun direction (section 4): s = (-cos d sin H, sin d cos p - cos d sin p cos H, sin p sin d + cos p cos d cos H).
 * A vertical gnomon of height g with its foot at (0, yd) has its tip shadow at the foot minus g (s_x, s_y) / s_z (section 7),
 * i.e. at distance g / s_z from the foot, in the direction (cos d sin H, cos d sin p cos H - sin d cos p) (away from the Sun).
 * The whole shadow of the stick lies on that ray. It passes through E(H) = (a sin H, a sin p cos H) when
 *     a / cos d * (cos d sin p cos H - sin d cos p) = a sin p cos H - yd   <=>   yd = a cos p tan d.
 * So: hour points on the ellipse x = a sin H, y = a sin p cos H (semi-axes a east-west, a |sin p| north-south),
 * date scale on the meridian at y = a cos p tan d, and the READING is the direction of the shadow of the stick.
 * The shadow of the tip itself lands exactly on E(H) only when g = a s_z / cos d (tipHeightMm); for a fixed
 * stick the tip is on the same line, nearer or farther than the hour point.
 */
import { gregorianFromInstant, instantFromGregorian, sunApparent, sunLongitudeCrossing } from '@adlucem/astro';
import type { ResolvedAnalemmaticParams } from './params.ts';

export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;

export type P2 = [number, number];

/** Sun direction in ENU from latitude, declination, hour angle (radians), conventions.md section 4. */
export function sunEnu(latRad: number, decRad: number, hRad: number): [number, number, number] {
  const cd = Math.cos(decRad);
  return [
    -cd * Math.sin(hRad),
    Math.sin(decRad) * Math.cos(latRad) - cd * Math.sin(latRad) * Math.cos(hRad),
    Math.sin(latRad) * Math.sin(decRad) + Math.cos(latRad) * cd * Math.cos(hRad),
  ];
}

/** Hour point on the ellipse for the hour angle `hRad`, mm relative to the centre. */
export function hourPoint(p: Pick<ResolvedAnalemmaticParams, 'latitudeDeg' | 'semiMajorMm'>, hRad: number): P2 {
  const a = p.semiMajorMm;
  return [a * Math.sin(hRad), a * Math.sin(p.latitudeDeg * D2R) * Math.cos(hRad)];
}

/** Hour angle (radians) of an apparent solar hour (12 h is zero, afternoon positive, section 3). */
export const hourAngleOfHour = (hours: number): number => (hours - 12) * 15 * D2R;

/** North-south position (mm, north positive) of the gnomon foot for a solar declination (radians). */
export function gnomonOffsetMm(p: Pick<ResolvedAnalemmaticParams, 'latitudeDeg' | 'semiMajorMm'>, decRad: number): number {
  return p.semiMajorMm * Math.cos(p.latitudeDeg * D2R) * Math.tan(decRad);
}

/** Inverse of gnomonOffsetMm: the declination (radians) a foot position y serves. */
export function declinationAtOffset(p: Pick<ResolvedAnalemmaticParams, 'latitudeDeg' | 'semiMajorMm'>, yMm: number): number {
  return Math.atan(yMm / (p.semiMajorMm * Math.cos(p.latitudeDeg * D2R)));
}

/**
 * Gnomon height for which the shadow of the TIP lands exactly on the hour point at (H, d);
 * null when the Sun is not above the horizon or the geometry is singular.
 */
export function tipHeightMm(p: Pick<ResolvedAnalemmaticParams, 'latitudeDeg' | 'semiMajorMm'>, decRad: number, hRad: number): number | null {
  const sz = sunEnu(p.latitudeDeg * D2R, decRad, hRad)[2];
  const cd = Math.cos(decRad);
  if (!(sz > 1e-9) || !(cd > 1e-9)) return null;
  return (p.semiMajorMm * sz) / cd;
}

export interface DateMark {
  /** 'month' (1st of the month), 'solstice' or 'equinox'. */
  kind: 'month' | 'solstice' | 'equinox';
  label: string;
  dateIso: string;
  declinationRad: number;
  /** Position of the gnomon foot on the meridian, mm, north positive. */
  yMm: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad2 = (n: number): string => String(n).padStart(2, '0');

function isoDate(t: number): string {
  const c = gregorianFromInstant(t);
  return `${c.year}-${pad2(c.month)}-${pad2(c.day)}`;
}

/** Date scale marks sorted by y: the 12 first-of-month marks, 2 solstices and 2 equinoxes (apparent declination from the astronomy kernel). */
export function dateMarks(p: Pick<ResolvedAnalemmaticParams, 'latitudeDeg' | 'semiMajorMm' | 'year'>, withMonths = true): DateMark[] {
  const out: DateMark[] = [];
  const mk = (kind: DateMark['kind'], label: string, t: number): void => {
    const d = sunApparent(t).declinationRad;
    out.push({ kind, label, dateIso: isoDate(t), declinationRad: d, yMm: gnomonOffsetMm(p, d) });
  };
  if (withMonths) for (let m = 1; m <= 12; m++) mk('month', `1 ${MONTHS[m - 1]!}`, instantFromGregorian(p.year, m, 1, 12));
  const events: [number, DateMark['kind'], string][] = [
    [0, 'equinox', 'Mar equinox'],
    [90, 'solstice', 'Jun solstice'],
    [180, 'equinox', 'Sep equinox'],
    [270, 'solstice', 'Dec solstice'],
  ];
  for (const [deg, kind, label] of events) mk(kind, label, sunLongitudeCrossing(p.year, deg * D2R));
  return out.sort((x, y) => x.yMm - y.yMm || x.label.localeCompare(y.label));
}

/** Apparent solar hours drawn, as integer minutes from midnight, from first to last in steps. */
export function hourMinutes(p: Pick<ResolvedAnalemmaticParams, 'firstHour' | 'lastHour' | 'hourStepMinutes'>): number[] {
  const start = Math.round(p.firstHour * 60);
  const end = Math.round(p.lastHour * 60);
  const out: number[] = [];
  for (let m = start; m <= end; m += p.hourStepMinutes) out.push(m);
  return out;
}

export interface ShadowState {
  /** True when the Sun is above the horizon (s_z > 0). */
  sunlit: boolean;
  altitudeDeg: number;
  /** Foot of the gnomon on the meridian, mm relative to the centre. */
  foot: P2;
  /** Shadow of the tip, mm, or null when the Sun is not above the horizon. */
  tipShadow: P2 | null;
  /** Length of the stick's shadow, mm (null when not sunlit). */
  shadowLengthMm: number | null;
  /** Unit direction of the shadow from the foot (null when not sunlit or when it degenerates). */
  shadowDirection: P2 | null;
  /** The hour point of this hour angle: where the shadow line must pass (the reading). */
  hourPoint: P2;
  /** Distance from the hour point to the shadow line, mm. Zero up to rounding by construction. */
  readingResidualMm: number | null;
}

/** The shadow of the vertical gnomon at declination `decRad` and hour angle `hRad` (radians). */
export function simulateShadow(p: Pick<ResolvedAnalemmaticParams, 'latitudeDeg' | 'semiMajorMm' | 'gnomonHeightMm'>, decRad: number, hRad: number): ShadowState {
  const lat = p.latitudeDeg * D2R;
  const s = sunEnu(lat, decRad, hRad);
  const foot: P2 = [0, gnomonOffsetMm(p, decRad)];
  const hp = hourPoint(p, hRad);
  const altitudeDeg = Math.asin(Math.max(-1, Math.min(1, s[2]))) * R2D;
  if (!(s[2] > 1e-9)) return { sunlit: false, altitudeDeg, foot, tipShadow: null, shadowLengthMm: null, shadowDirection: null, hourPoint: hp, readingResidualMm: null };
  const k = p.gnomonHeightMm / s[2];
  const tip: P2 = [foot[0] - k * s[0], foot[1] - k * s[1]];
  const len = Math.hypot(tip[0] - foot[0], tip[1] - foot[1]);
  const dir: P2 | null = len > 1e-12 ? [(tip[0] - foot[0]) / len, (tip[1] - foot[1]) / len] : null;
  const resid = dir ? Math.abs((hp[0] - foot[0]) * dir[1] - (hp[1] - foot[1]) * dir[0]) : null;
  return { sunlit: true, altitudeDeg, foot, tipShadow: tip, shadowLengthMm: len, shadowDirection: dir, hourPoint: hp, readingResidualMm: resid };
}
