/**
 * Horizontal bifilar dial (Foster-Mayall / Michnik type): parameter object, defaults and validation.
 * Conventions: docs/conventions.md (frames, signs). Angles in degrees in the parameter object (like the Dial Document),
 * radians inside the kernel, millimetres on the drawing, y up. Wires and the outline are given in DRAWING axes
 * (the plate axes turned by `rotationDeg`), like the casters of the Dial Document.
 */
import type { OutlineSpec } from '@adlucem/document';
import { ASTRO_VALIDATED_FROM_YEAR, ASTRO_VALIDATED_TO_YEAR } from '@adlucem/astro';

export interface BifilarWire {
  /** Plate point (mm, drawing axes) directly below the wire: the wire footprint passes through it. */
  footMm: [number, number];
  /** Direction of the footprint, degrees counter-clockwise from the drawing +x axis. An axis: 0 and 180 are the same wire. */
  bearingDeg: number;
  /** Height of the (horizontal) wire above the plate, mm, greater than 0. */
  heightMm: number;
  /** Physical wire length between its two posts, mm, centred on `footMm`. Default: the wire spans the plate and its posts stand at the plate edge. */
  lengthMm?: number;
}

export interface BifilarParams {
  /** Latitude, degrees, north positive. */
  latitudeDeg: number;
  /** Longitude, degrees, east positive (only read by simulateBifilar). */
  longitudeDeg: number;
  /** Azimuth of the plate normal as in conventions.md section 5 with tilt 0: it only chooses which compass direction the drawing +y axis points to (the opposite of this azimuth). Default 180 in the north and 0 in the south, so XII is at the top. */
  normalAzimuthDeg?: number;
  /** In-plane rotation of the drawing, degrees counter-clockwise (conventions.md section 5). Default 0. */
  rotationDeg?: number;
  /** The two wires. Index 0 and 1 are only labels (W1, W2). Both horizontal, at different heights, not parallel. */
  wires: [BifilarWire, BifilarWire];
  /** Plate outline, same shapes as the Dial Document. */
  outline: OutlineSpec;
  /** Apparent solar time hour lines. Default first 5, last 19, step 60 minutes. */
  hours?: { first: number; last: number; stepMinutes: number };
  /** Declination lines, degrees. Default: the seven zodiac declinations asin(sin(eps) sin(30 k)). */
  declinationsDeg?: number[];
  /** Mean solar time analemmas for these hours. Default none. */
  analemmaHours?: number[];
  /** Obliquity used for the extent of the hour lines and the default declinations, degrees. Default 23.44. */
  obliquityDeg?: number;
  /** Lowest Sun altitude drawn, degrees (the crossing runs to infinity at the horizon). Default 0.5. */
  minAltitudeDeg?: number;
  /** Curve sampling tolerance, mm. Default 0.02. */
  toleranceMm?: number;
  /** Calendar year of the analemma table and the leap-cycle option. Default 2026, false. */
  epochYear?: number;
  leapCycleMean?: boolean;
  /** Draw the hour numerals. Default true. */
  numerals?: boolean;
}

export interface BifilarIssue {
  field: string;
  message: string;
}

export interface ResolvedBifilar {
  latitudeDeg: number;
  longitudeDeg: number;
  normalAzimuthDeg: number;
  rotationDeg: number;
  wires: [BifilarWire, BifilarWire];
  outline: OutlineSpec;
  hours: { first: number; last: number; stepMinutes: number };
  declinationsDeg: number[];
  analemmaHours: number[];
  obliquityDeg: number;
  minAltitudeDeg: number;
  toleranceMm: number;
  epochYear: number;
  leapCycleMean: boolean;
  numerals: boolean;
}

const D2R = Math.PI / 180;
const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const finPair = (p: unknown): boolean => Array.isArray(p) && p.length === 2 && fin(p[0]) && fin(p[1]);

/** The seven distinct zodiac declinations asin(sin(eps) sin(30 k degrees)), degrees, ascending. */
export function zodiacDeclinationsDeg(obliquityDeg: number): number[] {
  const s = Math.sin(obliquityDeg * D2R);
  const out = [0, 30, 60, 90].map((a) => Math.asin(s * Math.sin(a * D2R)) / D2R);
  return [-out[3]!, -out[2]!, -out[1]!, 0, out[1]!, out[2]!, out[3]!];
}

/** Defaults filled in. Call only on parameters that pass validateBifilar. */
export function resolveBifilar(p: BifilarParams): ResolvedBifilar {
  const obliquityDeg = p.obliquityDeg ?? 23.44;
  return {
    latitudeDeg: p.latitudeDeg,
    longitudeDeg: p.longitudeDeg,
    normalAzimuthDeg: p.normalAzimuthDeg ?? (p.latitudeDeg >= 0 ? 180 : 0),
    rotationDeg: p.rotationDeg ?? 0,
    wires: p.wires,
    outline: p.outline,
    hours: p.hours ?? { first: 5, last: 19, stepMinutes: 60 },
    declinationsDeg: p.declinationsDeg ?? zodiacDeclinationsDeg(obliquityDeg),
    analemmaHours: p.analemmaHours ?? [],
    obliquityDeg,
    minAltitudeDeg: p.minAltitudeDeg ?? 0.5,
    toleranceMm: p.toleranceMm ?? 0.02,
    epochYear: p.epochYear ?? 2026,
    leapCycleMean: p.leapCycleMean ?? false,
    numerals: p.numerals ?? true,
  };
}

/** Smallest |sin| of the angle between the two wire directions, and smallest height difference (mm), that are accepted. */
export const MIN_SIN_ANGLE = 1e-6;
export const MIN_HEIGHT_DIFF_MM = 1e-6;

/** Validation: returns the list of problems, never throws. An empty list means the parameters are usable. */
export function validateBifilar(p: BifilarParams): BifilarIssue[] {
  const out: BifilarIssue[] = [];
  const bad = (field: string, message: string): void => {
    out.push({ field, message });
  };
  if (!p || typeof p !== 'object') return [{ field: '', message: 'parameters missing' }];
  if (!fin(p.latitudeDeg) || Math.abs(p.latitudeDeg) > 90) bad('latitudeDeg', 'latitude must be a finite number in [-90, 90]');
  if (!fin(p.longitudeDeg) || Math.abs(p.longitudeDeg) > 180) bad('longitudeDeg', 'longitude must be a finite number in [-180, 180]');
  if (p.normalAzimuthDeg !== undefined && !fin(p.normalAzimuthDeg)) bad('normalAzimuthDeg', 'must be finite');
  if (p.rotationDeg !== undefined && !fin(p.rotationDeg)) bad('rotationDeg', 'must be finite');
  const w = p.wires;
  if (!Array.isArray(w) || w.length !== 2) bad('wires', 'exactly two wires are required');
  else {
    w.forEach((wire, i) => {
      const f = `wires[${i}]`;
      if (!wire || typeof wire !== 'object') return bad(f, 'wire missing');
      if (!finPair(wire.footMm)) bad(`${f}.footMm`, 'must be two finite numbers');
      if (!fin(wire.bearingDeg)) bad(`${f}.bearingDeg`, 'must be finite');
      if (!fin(wire.heightMm) || wire.heightMm <= 0) bad(`${f}.heightMm`, 'height above the plate must be a finite number greater than 0');
      if (wire.lengthMm !== undefined && (!fin(wire.lengthMm) || wire.lengthMm <= 0)) bad(`${f}.lengthMm`, 'length must be a finite number greater than 0');
    });
    if (out.every((x) => !x.field.startsWith('wires['))) {
      const [a, b] = w as [BifilarWire, BifilarWire];
      if (Math.abs(a.heightMm - b.heightMm) < MIN_HEIGHT_DIFF_MM) bad('wires', 'the two wires must be at different heights (equal heights make a nodus dial, not a bifilar)');
      const sinAngle = Math.sin((a.bearingDeg - b.bearingDeg) * D2R);
      if (Math.abs(sinAngle) < MIN_SIN_ANGLE) bad('wires', 'the wires must not be parallel: their shadows would never cross');
    }
  }
  const o = p.outline as OutlineSpec | undefined;
  if (!o || typeof o !== 'object') bad('outline', 'outline missing');
  else if (o.kind === 'rect' || o.kind === 'ellipse') {
    if (!fin(o.widthMm) || o.widthMm <= 0 || !fin(o.heightMm) || o.heightMm <= 0 || !finPair(o.centerMm)) bad('outline', 'width, height and centre must be finite, width and height greater than 0');
  } else if (o.kind === 'circle') {
    if (!fin(o.diameterMm) || o.diameterMm <= 0 || !finPair(o.centerMm)) bad('outline', 'diameter and centre must be finite, diameter greater than 0');
  } else if (o.kind === 'polygon') {
    if (!Array.isArray(o.pointsMm) || o.pointsMm.length < 3 || !o.pointsMm.every(finPair)) bad('outline', 'polygon needs at least three finite points');
  } else bad('outline', 'unknown outline kind');
  const h = p.hours;
  if (h !== undefined) {
    if (!fin(h.first) || !fin(h.last) || !fin(h.stepMinutes) || h.stepMinutes < 1 || h.last < h.first || (h.last - h.first) * 60 / h.stepMinutes > 2000) bad('hours', 'first and last must be finite with first <= last, stepMinutes >= 1 and at most 2000 lines');
  }
  if (p.declinationsDeg !== undefined && (!Array.isArray(p.declinationsDeg) || p.declinationsDeg.length > 200 || !p.declinationsDeg.every((d) => fin(d) && Math.abs(d) <= 90))) bad('declinationsDeg', 'at most 200 finite values in [-90, 90]');
  if (p.analemmaHours !== undefined) {
    if (!Array.isArray(p.analemmaHours) || p.analemmaHours.length > 48 || !p.analemmaHours.every(fin)) bad('analemmaHours', 'at most 48 finite hours');
    else if (p.analemmaHours.length > 0) {
      const y = p.epochYear ?? 2026;
      if (!Number.isInteger(y) || y < ASTRO_VALIDATED_FROM_YEAR || y > ASTRO_VALIDATED_TO_YEAR - 4) bad('epochYear', `analemmas need an integer year in [${ASTRO_VALIDATED_FROM_YEAR}, ${ASTRO_VALIDATED_TO_YEAR - 4}]`);
    }
  }
  if (p.obliquityDeg !== undefined && (!fin(p.obliquityDeg) || p.obliquityDeg <= 0 || p.obliquityDeg > 60)) bad('obliquityDeg', 'must be in (0, 60]');
  if (p.minAltitudeDeg !== undefined && (!fin(p.minAltitudeDeg) || p.minAltitudeDeg < 0 || p.minAltitudeDeg >= 30)) bad('minAltitudeDeg', 'must be in [0, 30)');
  if (p.toleranceMm !== undefined && (!fin(p.toleranceMm) || p.toleranceMm <= 0)) bad('toleranceMm', 'must be a finite number greater than 0');
  return out;
}
