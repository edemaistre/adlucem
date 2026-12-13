/**
 * renderEquatorialRing: the flattened band pattern (length 2 pi R, height w, y up, millimetres) as a Drawing IR.
 * Frames, pattern axes and the reading of the two instruments are in geometry.ts. Pure function of the parameters.
 */
import { declinationAndEotForDate } from '@adlucem/astro';
import { clipPolyline, emptyIR, type ClipRegion, type DrawingIR, type Entity, type Provenance, type Style } from '@adlucem/drawing';
import {
  TWO_PI,
  apertureTheta,
  bandCoordinates,
  bandFromPattern,
  bandPointEnu,
  patternFromBand,
  pinholeSpot,
  pinholeU,
  rodLitEdgeZ,
  rodMarkX,
} from './geometry.ts';
import { resolveParams, validateEquatorialRingParams, type EquatorialRingParams, type ParamError, type ResolvedRingParams } from './params.ts';
import type { V3 } from '../../vec.ts';

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
type Pt = [number, number];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MERGE_DEG = 0.7;
const SAMPLES = 720;

export interface OmittedLine {
  id: string;
  label: string;
  declinationDeg: number;
  reason: string;
}

export interface RingInfo {
  reading: 'rod' | 'pinhole';
  /** Pattern length 2 pi R and height w, mm. */
  patternLengthMm: number;
  patternHeightMm: number;
  /** +1 northern, -1 southern: pattern y = sigma z, x = sigma R (theta0 - theta). */
  sigma: 1 | -1;
  /** Pattern position of the aperture centre (pinhole), else null. The aperture sits on the seam of the pattern. */
  apertureMm: Pt | null;
  /** Date lines that are not drawn, with the reason (equinox blackout, band fully lit, spot never on the band). */
  omitted: OmittedLine[];
  /** Declination (degrees) below which the rod shadow is not readable (lit strip thinner than minLitMm). */
  rodBlackoutDeclinationDeg: number;
}

export interface RingRender {
  ok: boolean;
  ir: DrawingIR;
  errors: ParamError[];
  info: RingInfo | null;
}

export function unrollToBand(params: EquatorialRingParams, pointEnuMm: V3): { xMm: number; yMm: number; radialErrorMm: number } | null {
  if (validateEquatorialRingParams(params).length > 0) return null;
  if (!Array.isArray(pointEnuMm) || pointEnuMm.length !== 3 || !pointEnuMm.every((v) => Number.isFinite(v))) return null;
  const p = resolveParams(params);
  const b = bandCoordinates(p, pointEnuMm);
  if (b.radialMm === 0) return null;
  const [x, y] = patternFromBand(p, b.theta, b.z);
  return { xMm: x, yMm: y, radialErrorMm: b.radialMm - p.radiusMm };
}

/** Inverse of unrollToBand for a point on the band: pattern (x, y) to ENU millimetres relative to the ring centre. */
export function bandToEnu(params: EquatorialRingParams, xMm: number, yMm: number): V3 | null {
  if (validateEquatorialRingParams(params).length > 0 || !Number.isFinite(xMm) || !Number.isFinite(yMm)) return null;
  const p = resolveParams(params);
  const b = bandFromPattern(p, xMm, yMm);
  return bandPointEnu(p, b.theta, b.z);
}

interface DateGroup {
  decRad: number;
  labels: string[];
  months: number[];
  dateIso: string;
}

function dateGroups(p: ResolvedRingParams): DateGroup[] {
  const mode = p.leapCycleMean ? 'leapCycleMean' : 'noonUtc';
  const items = MONTHS.map((name, i) => ({
    decRad: declinationAndEotForDate(p.year, i + 1, 21, mode).declinationRad,
    label: `21 ${name}`,
    month: i + 1,
    iso: `${p.year}-${String(i + 1).padStart(2, '0')}-21`,
  })).sort((a, b) => a.decRad - b.decRad);
  const groups: { first: number; items: typeof items }[] = [];
  for (const it of items) {
    const g = groups[groups.length - 1];
    if (g && Math.abs(it.decRad - g.first) * R2D <= MERGE_DEG) g.items.push(it);
    else groups.push({ first: it.decRad, items: [it] });
  }
  return groups.map((g) => ({
    decRad: g.items.reduce((s, x) => s + x.decRad, 0) / g.items.length,
    labels: g.items.map((x) => x.label),
    months: g.items.map((x) => x.month),
    dateIso: g.items[0]!.iso,
  }));
}

/** Closed sampled circle starting at angle a0 (the start must be outside the clip region so that the arc is one piece). */
function circlePoints(cx: number, cy: number, r: number, a0: number, n = 96): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) pts.push([cx + r * Math.cos(a0 + (TWO_PI * i) / n), cy + r * Math.sin(a0 + (TWO_PI * i) / n)]);
  return pts;
}

/**
 * Trace a curve t -> point (null where undefined) over [t0, t1] with n samples and keep the part with |y| <= halfH.
 * Where the curve crosses the edge, the crossing parameter is found by bisection, so every vertex lies on the curve itself
 * (not on a chord) and the end vertices lie on the edge.
 */
function traceInside(fn: (t: number) => Pt | null, t0: number, t1: number, n: number, halfH: number): Pt[][] {
  const ok = (t: number): Pt | null => {
    const q = fn(t);
    return q && Math.abs(q[1]) <= halfH ? q : null;
  };
  const edge = (tIn: number, tOut: number): Pt => {
    let a = tIn;
    let b = tOut;
    for (let i = 0; i < 80; i++) {
      const m = (a + b) / 2;
      if (ok(m)) a = m;
      else b = m;
    }
    const q = ok(a)!;
    const onEdge = fn(b);
    return onEdge && Math.abs(Math.abs(onEdge[1]) - halfH) < 1e-6 ? [onEdge[0], Math.sign(onEdge[1]) * halfH] : q;
  };
  const runs: Pt[][] = [];
  let cur: Pt[] = [];
  let prevT = t0;
  let prevIn = false;
  for (let i = 0; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n;
    const q = ok(t);
    if (q) {
      if (!prevIn && i > 0) cur.push(edge(t, prevT));
      cur.push(q);
    } else if (prevIn) {
      cur.push(edge(prevT, t));
      if (cur.length >= 2) runs.push(cur);
      cur = [];
    }
    prevIn = q !== null;
    prevT = t;
  }
  if (cur.length >= 2) runs.push(cur);
  return runs;
}

/** Render. Invalid parameters give ok false, the errors and an empty IR; nothing throws. */
export function renderEquatorialRingDetailed(params: EquatorialRingParams): RingRender {
  const errors = validateEquatorialRingParams(params);
  if (errors.length > 0) return { ok: false, ir: emptyIR(), errors, info: null };
  const p = resolveParams(params);
  const R = p.radiusMm;
  const w = p.widthMm;
  const sg = p.sigma;
  const half = Math.PI * R;
  const region: ClipRegion = { kind: 'rect', minX: -half, minY: -w / 2, maxX: half, maxY: w / 2 };
  const ir: DrawingIR = { version: 1, bounds: [-half, -w / 2, half, w / 2], entities: [] };
  const add = (e: Entity): void => {
    ir.entities.push(e);
  };
  const hText = Math.min(4, Math.max(1.5, 0.12 * w));
  const rod = p.reading === 'rod';
  const reads: Provenance['reads'] = rod ? 'styleEdge' : 'nodus';
  const omitted: OmittedLine[] = [];
  const lineStyle = (strokeMm: number, tone: Style['tone'], dash?: number[]): Style => (dash ? { strokeMm, tone, dash } : { strokeMm, tone });

  // Outline (cut).
  add({
    id: 'band-outline', layer: 'cut', type: 'polyline', closed: true,
    points: [[-half, -w / 2], [half, -w / 2], [half, w / 2], [-half, w / 2]],
    provenance: { kind: 'outline', label: `Equatorial band, unrolled: ${(TWO_PI * R).toFixed(3)} mm by ${w} mm` },
    style: lineStyle(0.3, 'ink'),
  });
  add({
    id: 'band-midline', layer: 'construction', type: 'polyline', points: [[-half, 0], [half, 0]],
    provenance: { kind: 'midline', label: 'Band mid line (equatorial plane)' },
    style: lineStyle(0.1, 'muted', [2, 2]),
  });

  // Aperture (pinhole): sits on the seam, drawn as two arcs at the two ends of the pattern.
  let apertureMm: Pt | null = null;
  if (!rod) {
    const [ax, ay] = patternFromBand(p, apertureTheta(p), p.apertureHeightMm);
    apertureMm = [ax, ay];
    [ax, ax - Math.sign(ax) * TWO_PI * R].forEach((cx, i) => {
      clipPolyline(circlePoints(cx, ay, p.apertureDiameterMm / 2, cx > 0 ? 0 : Math.PI), region).forEach((piece, k) =>
        add({
          id: `aperture-${i}-${k}`, layer: 'cut', type: 'polyline', points: piece,
          provenance: { kind: 'aperture', label: `Pinhole aperture, diameter ${p.apertureDiameterMm} mm, faces the Sun at ${(p.apertureHourAngleRad * R2D).toFixed(3)} deg hour angle`, hourAngleDeg: p.apertureHourAngleRad * R2D },
          style: lineStyle(0.2, 'ink'),
        }),
      );
    });
  }

  // Hour and half-hour marks.
  const k0 = Math.ceil(p.firstHour * 2 - 1e-9);
  const k1 = Math.floor(p.lastHour * 2 + 1e-9);
  let xMin = Infinity;
  let xMax = -Infinity;
  for (let k = k0; k <= k1; k++) {
    const h = k / 2;
    const H = (h - 12) * 15 * D2R;
    let x: number;
    if (rod) x = rodMarkX(p, H);
    else {
      const u = pinholeU(p, H);
      if (Math.abs(u) >= Math.PI / 2 - 1e-9) continue;
      x = 2 * sg * R * u;
    }
    xMin = Math.min(xMin, x);
    xMax = Math.max(xMax, x);
    const full = k % 2 === 0;
    const label = `${full ? h : `${Math.floor(h)}:30`} h apparent solar time`;
    add({
      id: `hour-${k}`, layer: 'hours', type: 'polyline', points: [[x, -w / 2], [x, w / 2]],
      provenance: { kind: 'hour', label, family: full ? 'hour' : 'half-hour', hours: h, hourAngleDeg: H * R2D, timeBasis: 'apparent', reads },
      style: full ? lineStyle(0.25, 'ink') : lineStyle(0.15, 'muted', [1.5, 1.5]),
    });
    if (full) {
      add({
        id: `numeral-${k}`, layer: 'text', type: 'text', position: [x, w / 2 - 1.4 * hText], text: String(h), heightMm: hText, anchor: 'middle',
        provenance: { kind: 'numeral', label: `Numeral ${h}`, hours: h, timeBasis: 'apparent' },
      });
    }
  }
  if (rod) {
    add({
      id: 'noon-mark', layer: 'furniture', type: 'polyline', points: [[0, -w / 2], [0, -w / 2 + Math.min(4, w / 3)]],
      provenance: { kind: 'noon', label: 'Noon mark (rod shadow at 12 h apparent solar time)', family: 'noon', hours: 12, hourAngleDeg: 0 },
      style: lineStyle(0.5, 'accent'),
    });
  }

  // Date lines (declination).
  const groups = dateGroups(p);
  const hourSpan: [number, number] = [(p.firstHour - 12) * 15 * D2R, (p.lastHour - 12) * 15 * D2R];
  groups.forEach((g, gi) => {
    const decDeg = g.decRad * R2D;
    const special = g.months.some((m) => m === 6 || m === 12) ? ' (solstice)' : g.months.some((m) => m === 3 || m === 9) ? ' (equinox)' : '';
    const label = g.labels.join(', ');
    const prov: Provenance = {
      kind: 'declination', label: `Declination ${decDeg.toFixed(3)} deg, ${label}${special}`, declinationDeg: decDeg, dateIso: g.dateIso, family: 'declination', reads,
    };
    const id = `date-${gi}`;
    if (rod) {
      const t = R * Math.tan(g.decRad);
      if (2 * Math.abs(t) < p.minLitMm) {
        omitted.push({ id, label, declinationDeg: decDeg, reason: 'blackout: the lit strip of the band is thinner than minLitMm (equinox)' });
        return;
      }
      const z = rodLitEdgeZ(p, g.decRad);
      if (z === null) {
        omitted.push({ id, label, declinationDeg: decDeg, reason: 'the whole band is lit: no edge to read' });
        return;
      }
      const y = sg * z;
      const x1 = Math.min(xMin, xMax);
      const x2 = Math.max(xMin, xMax);
      if (!(x2 > x1)) return;
      add({ id, layer: 'declination', type: 'polyline', points: [[x1, y], [x2, y]], provenance: prov, style: lineStyle(0.15, 'accent') });
      add({
        id: `${id}-label`, layer: 'text', type: 'text', position: [x2 - 0.5 * hText, y], text: label.split(', ')[0]!, heightMm: 0.8 * hText, anchor: 'end',
        provenance: { kind: 'date-label', label: `Label of ${label}`, declinationDeg: decDeg, dateIso: g.dateIso },
      });
    } else {
      let best: Pt[] | null = null;
      let count = 0;
      const curve = (H: number): Pt | null => (Math.abs(pinholeU(p, H)) < Math.PI / 2 - 1e-6 ? pinholeSpot(p, g.decRad, H) : null);
      traceInside(curve, hourSpan[0], hourSpan[1], SAMPLES, w / 2).forEach((piece) => {
        add({ id: `${id}-${count}`, layer: 'declination', type: 'polyline', points: piece, provenance: prov, style: lineStyle(0.15, 'accent') });
        count += 1;
        if (!best || piece.length > best.length) best = piece;
      });
      if (!best) omitted.push({ id, label, declinationDeg: decDeg, reason: 'the spot is never on the band for this aperture height' });
      else {
        const b: Pt[] = best;
        add({
          id: `${id}-label`, layer: 'text', type: 'text', position: b[Math.floor(b.length * 0.75)]!, text: label.split(', ')[0]!, heightMm: 0.8 * hText, anchor: 'middle',
          provenance: { kind: 'date-label', label: `Label of ${label}`, declinationDeg: decDeg, dateIso: g.dateIso },
        });
      }
    }
  });

  // Analemmas: the mark at a fixed mean solar hour through the year (daily values, in calendar order).
  const mode = p.leapCycleMean ? 'leapCycleMean' : 'noonUtc';
  const dim = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const days: { dec: number; eotH: number }[] = [];
  for (let m = 1; m <= 12; m++) {
    for (let d = 1; d <= dim[m - 1]!; d++) {
      const r = declinationAndEotForDate(p.year, m, d, mode);
      days.push({ dec: r.declinationRad, eotH: r.equationOfTimeSeconds / 3600 });
    }
  }
  p.analemmaMeanHours.forEach((hm, ai) => {
    const runs: Pt[][] = [[]];
    for (const day of days) {
      const H = (hm + day.eotH - 12) * 15 * D2R;
      let pt: Pt | null = null;
      if (rod) {
        const z = rodLitEdgeZ(p, day.dec);
        if (z !== null && 2 * Math.abs(R * Math.tan(day.dec)) >= p.minLitMm) pt = [rodMarkX(p, H), sg * z];
      } else if (Math.abs(pinholeU(p, H)) < Math.PI / 2 - 1e-6) pt = pinholeSpot(p, day.dec, H);
      const cur = runs[runs.length - 1]!;
      if (pt) cur.push(pt);
      else if (cur.length > 0) runs.push([]);
    }
    let count = 0;
    runs.forEach((run) =>
      clipPolyline(run, region).forEach((piece) => {
        add({
          id: `analemma-${ai}-${count}`, layer: 'analemma', type: 'polyline', points: piece,
          provenance: { kind: 'analemma', label: `Analemma of ${hm} h mean solar time`, family: 'analemma', hours: hm, timeBasis: 'mean', branch: 'full', reads },
          style: lineStyle(0.2, 'accent', [3, 1]),
        });
        count += 1;
      }),
    );
  });

  // Hemisphere convention: summer lines are at the bottom of the pattern, winter at the top, in both hemispheres.
  const north = sg === 1;
  const sx = -half + 1;
  add({
    id: 'side-winter', layer: 'text', type: 'text', position: [sx, w / 2 - 1.4 * hText], text: 'WINTER', heightMm: 0.8 * hText, anchor: 'start',
    provenance: { kind: 'season-side', label: `Winter side (top edge): the Sun is ${north ? 'south' : 'north'} of the equator in winter, latitude ${north ? 'north' : 'south'}` },
  });
  add({
    id: 'side-summer', layer: 'text', type: 'text', position: [sx, -w / 2 + 0.4 * hText], text: 'SUMMER', heightMm: 0.8 * hText, anchor: 'start',
    provenance: { kind: 'season-side', label: `Summer side (bottom edge): the Sun is ${north ? 'north' : 'south'} of the equator in summer, latitude ${north ? 'north' : 'south'}` },
  });

  return {
    ok: true,
    ir,
    errors: [],
    info: {
      reading: p.reading,
      patternLengthMm: TWO_PI * R,
      patternHeightMm: w,
      sigma: sg,
      apertureMm,
      omitted,
      rodBlackoutDeclinationDeg: Math.atan(p.minLitMm / (2 * R)) * R2D,
    },
  };
}

export function renderEquatorialRing(params: EquatorialRingParams): DrawingIR {
  return renderEquatorialRingDetailed(params).ir;
}

