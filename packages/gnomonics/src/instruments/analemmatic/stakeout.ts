/** Stake-out table for a large (garden) dial: coordinates in millimetres relative to the centre, east x, north y. */
import { D2R, R2D, dateMarks, gnomonOffsetMm, hourAngleOfHour, hourMinutes, hourPoint } from './geometry.ts';
import { resolveParams, validateAnalemmatic, type AnalemmaticParams, type ParamError } from './params.ts';

export interface StakeHour {
  hours: number;
  label: string;
  hourAngleDeg: number;
  xMm: number;
  yMm: number;
  /** Distance from the centre, mm. */
  distanceFromCentreMm: number;
}
export interface StakeDate {
  kind: 'month' | 'solstice' | 'equinox';
  label: string;
  dateIso: string;
  declinationDeg: number;
  /** Position of the gnomon foot on the meridian, mm, north positive. */
  yMm: number;
}
export interface StakeOutTable {
  /** Origin of all coordinates: the centre of the ellipse. East x, north y, millimetres. */
  origin: 'centre';
  semiMajorMm: number;
  /** Semi-minor axis length (north-south), mm. */
  semiMinorMm: number;
  /** Focal half-distance c = sqrt(a^2 - b^2) along the east-west axis, mm: foci at (-c, 0) and (+c, 0). */
  fociHalfDistanceMm: number;
  /** Length of a closed string around both foci that draws the ellipse with a stick: 2a + 2c, mm. */
  stringLoopLengthMm: number;
  hours: StakeHour[];
  dates: StakeDate[];
  /** Overall extent of the date scale, mm (south end, north end). */
  dateScaleRangeMm: [number, number];
}

export type StakeOutResult = { ok: true; table: StakeOutTable } | { ok: false; errors: ParamError[] };

const hh = (h: number): string => {
  const t = Math.round(h * 60);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/** Never throws. Coordinates are rounded to 0.001 mm for printing; the exact values are in the IR. */
export function stakeOutTable(params: AnalemmaticParams): StakeOutResult {
  const errors = validateAnalemmatic(params);
  if (errors.length > 0) return { ok: false, errors };
  const p = resolveParams(params);
  const r3 = (x: number): number => Math.round(x * 1000) / 1000 + 0;
  const a = p.semiMajorMm;
  const b = a * Math.abs(Math.sin(p.latitudeDeg * D2R));
  const c = Math.sqrt(Math.max(0, a * a - b * b));
  const hours: StakeHour[] = hourMinutes(p).map((min) => {
    const h = min / 60;
    const [x, y] = hourPoint(p, hourAngleOfHour(h));
    return { hours: h, label: hh(h), hourAngleDeg: (h - 12) * 15, xMm: r3(x), yMm: r3(y), distanceFromCentreMm: r3(Math.hypot(x, y)) };
  });
  const dates: StakeDate[] = dateMarks(p, true).map((m) => ({ kind: m.kind, label: m.label, dateIso: m.dateIso, declinationDeg: Math.round(m.declinationRad * R2D * 1e4) / 1e4, yMm: r3(gnomonOffsetMm(p, m.declinationRad)) }));
  const ys = dates.map((d) => d.yMm);
  return { ok: true, table: { origin: 'centre', semiMajorMm: a, semiMinorMm: r3(b), fociHalfDistanceMm: r3(c), stringLoopLengthMm: r3(2 * a + 2 * c), hours, dates, dateScaleRangeMm: [Math.min(...ys), Math.max(...ys)] } };
}
