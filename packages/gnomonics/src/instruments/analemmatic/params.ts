/**
 * Horizontal analemmatic dial: parameter object and validation (conventions.md sections 1, 3, 4).
 * Angles in degrees in this public object (like the Dial Document), radians inside the geometry.
 */
export interface AnalemmaticParams {
  /** Latitude, degrees, north positive. 1 <= |latitude| <= 89 (the ellipse degenerates at the equator). */
  latitudeDeg: number;
  /** Semi-major axis a of the hour ellipse, mm (east-west). The semi-minor axis is a |sin(latitude)| (north-south). */
  semiMajorMm: number;
  /** Height g of the vertical gnomon (the standing person's reading stick), mm. */
  gnomonHeightMm: number;
  /** Calendar year of the date scale (declinations come from the astronomy kernel at 12:00 UTC). Default 2026. */
  year?: number;
  /** First and last apparent solar hour drawn, 0..24. Defaults 6 and 18. */
  firstHour?: number;
  lastHour?: number;
  /** Spacing of hour points, minutes (1..120, must give at least one point). Default 60. */
  hourStepMinutes?: number;
  /** Numerals on whole hours. Default true. */
  hourLabels?: boolean;
  /** Month ticks and labels on the date scale. Default true. */
  monthMarks?: boolean;
  /** Auxiliary circle and projection lines (layer construction). Default true. */
  construction?: boolean;
  /** Text height, mm. Default semiMajorMm / 40. */
  textHeightMm?: number;
  /** Radius of an hour point, mm. Default semiMajorMm / 150. */
  hourPointRadiusMm?: number;
  /** Space between the drawing and the outline, mm. Default semiMajorMm / 8. */
  marginMm?: number;
}

export interface ResolvedAnalemmaticParams {
  latitudeDeg: number;
  semiMajorMm: number;
  gnomonHeightMm: number;
  year: number;
  firstHour: number;
  lastHour: number;
  hourStepMinutes: number;
  hourLabels: boolean;
  monthMarks: boolean;
  construction: boolean;
  textHeightMm: number;
  hourPointRadiusMm: number;
  marginMm: number;
}

export interface ParamError {
  field: string;
  message: string;
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

export function validateAnalemmatic(p: AnalemmaticParams): ParamError[] {
  const errs: ParamError[] = [];
  const bad = (field: string, message: string): void => void errs.push({ field, message });
  if (p === null || typeof p !== 'object') return [{ field: 'params', message: 'parameter object expected' }];
  if (!isNum(p.latitudeDeg)) bad('latitudeDeg', 'finite number expected');
  else if (Math.abs(p.latitudeDeg) < 1 || Math.abs(p.latitudeDeg) > 89) bad('latitudeDeg', 'must satisfy 1 <= |latitude| <= 89 degrees');
  if (!isNum(p.semiMajorMm) || p.semiMajorMm <= 0) bad('semiMajorMm', 'positive finite number expected');
  if (!isNum(p.gnomonHeightMm) || p.gnomonHeightMm <= 0) bad('gnomonHeightMm', 'positive finite number expected');
  const opt = (k: 'year' | 'firstHour' | 'lastHour' | 'hourStepMinutes' | 'textHeightMm' | 'hourPointRadiusMm' | 'marginMm'): boolean => p[k] === undefined || isNum(p[k]);
  for (const k of ['year', 'firstHour', 'lastHour', 'hourStepMinutes', 'textHeightMm', 'hourPointRadiusMm', 'marginMm'] as const) if (!opt(k)) bad(k, 'finite number expected');
  if (isNum(p.year) && (!Number.isInteger(p.year) || p.year < 1600 || p.year > 2400)) bad('year', 'integer in 1600..2400 expected');
  const f = p.firstHour ?? 6;
  const l = p.lastHour ?? 18;
  if (isNum(f) && (f < 0 || f > 24)) bad('firstHour', 'must be in 0..24');
  if (isNum(l) && (l < 0 || l > 24)) bad('lastHour', 'must be in 0..24');
  if (isNum(f) && isNum(l) && f > l) bad('lastHour', 'must not be before firstHour');
  const s = p.hourStepMinutes ?? 60;
  if (isNum(s) && (s < 1 || s > 120 || !Number.isInteger(s))) bad('hourStepMinutes', 'integer in 1..120 expected');
  for (const k of ['textHeightMm', 'hourPointRadiusMm'] as const) if (isNum(p[k]) && (p[k] as number) <= 0) bad(k, 'must be positive');
  if (isNum(p.marginMm) && p.marginMm < 0) bad('marginMm', 'must not be negative');
  for (const k of ['hourLabels', 'monthMarks', 'construction'] as const) if (p[k] !== undefined && typeof p[k] !== 'boolean') bad(k, 'boolean expected');
  return errs;
}

/** Fill defaults. Call only on validated parameters. */
export function resolveParams(p: AnalemmaticParams): ResolvedAnalemmaticParams {
  const a = p.semiMajorMm;
  return {
    latitudeDeg: p.latitudeDeg,
    semiMajorMm: a,
    gnomonHeightMm: p.gnomonHeightMm,
    year: p.year ?? 2026,
    firstHour: p.firstHour ?? 6,
    lastHour: p.lastHour ?? 18,
    hourStepMinutes: p.hourStepMinutes ?? 60,
    hourLabels: p.hourLabels ?? true,
    monthMarks: p.monthMarks ?? true,
    construction: p.construction ?? true,
    textHeightMm: p.textHeightMm ?? a / 40,
    hourPointRadiusMm: p.hourPointRadiusMm ?? a / 150,
    marginMm: p.marginMm ?? a / 8,
  };
}
