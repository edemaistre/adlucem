/**
 * renderBifilar(params): horizontal bifilar dial -> Drawing IR (pure, deterministic). Layers: cut (outline), hours,
 * declination, analemma, furniture (wire footprints and foot marks), construction (hour centre, footprint crossing), text.
 *
 * Clipping and omission rules (also in README.md):
 *  - Everything is clipped to the outline (exact parametric clipping, packages/drawing).
 *  - The crossing exists whenever the Sun is above the plate and the wires are not parallel (validated), so the shadows
 *    are never parallel for accepted parameters. It runs to infinity at the horizon: nothing is drawn below `minAltitudeDeg`
 *    (default 0.5 degree). An hour line whose declination range is entirely below that altitude, or entirely outside the
 *    plate, is omitted; a declination line whose sunlit arc is empty or outside the plate is omitted.
 *  - A wire foot mark is drawn only when the post foot lies inside the plate (a post beyond the plate stands off it); the
 *    footprint is clipped. A numeral, label or marker that would fall outside the plate is omitted.
 */
import type { DrawingIR, Entity, Layer, Provenance, Style } from '@adlucem/drawing';
import { clipPolyline, pointInRegion, regionBounds, sampleCurve, type ClipRegion, type Pt } from '@adlucem/drawing';
import { dateSun } from '../../context.ts';
import { outlineRegion } from '../../render.ts';
import { doyToMonthDay, rowAt, type DateRow } from '../../tables.ts';
import { crossingAt, buildGeom, footprintCrossing, hourCentre, wireEnds, type BifilarGeom, type P2 } from './geometry.ts';
import { resolveBifilar, validateBifilar, type BifilarIssue, type BifilarParams, type ResolvedBifilar } from './types.ts';

const D2R = Math.PI / 180;
const pad2 = (n: number): string => String(n).padStart(2, '0');
function hhmm(t: number): string {
  const total = Math.round(t * 60);
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}
const num = (x: number, d = 2): string => (Object.is(Math.round(x * 10 ** d) / 10 ** d, -0) ? 0 : Math.round(x * 10 ** d) / 10 ** d).toFixed(d);

export interface BifilarInfo {
  region: ClipRegion;
  /** Larger side of the outline bounding box, mm (the "dial size" of the accuracy criteria). */
  sizeMm: number;
  /** Point where all hour lines meet, plate axes, mm; null on the equator (parallel hour lines). */
  centreMm: P2 | null;
  /** Where the two wire footprints cross, mm. */
  footprintCrossingMm: P2;
  /** Posts of each wire: foot positions on the plate, mm; null for a post whose foot is off the plate. */
  postFeetMm: [(P2 | null)[], (P2 | null)[]];
  /** Plain-language notes on what was omitted and why. */
  notes: string[];
}

export interface BifilarResult {
  ir: DrawingIR;
  info: BifilarInfo | null;
  errors: BifilarIssue[];
}

class Emitter {
  readonly entities: Entity[] = [];
  private readonly ids = new Set<string>();
  constructor(readonly region: ClipRegion) {}
  uid(base: string): string {
    let id = base;
    let k = 1;
    while (this.ids.has(id)) id = `${base}~${k++}`;
    this.ids.add(id);
    return id;
  }
  polylines(layer: Layer, base: string, provenance: Provenance, runs: Pt[][], style?: Style): Pt[][] {
    const kept: Pt[][] = [];
    for (const run of runs) for (const piece of clipPolyline(run, this.region)) kept.push(piece);
    kept.forEach((points, i) => {
      this.entities.push({ id: this.uid(kept.length > 1 ? `${base}.${i}` : base), type: 'polyline', layer, provenance, points, ...(style ? { style } : {}) });
    });
    return kept;
  }
}

const rowsCache = new Map<string, DateRow[]>();
/** Declination / equation of time rows every 4 days plus both solstices and the closing row (same layout as the kernel's year table). */
function yearRows(year: number, leap: boolean): DateRow[] {
  const key = `${year}|${leap ? 1 : 0}`;
  const hit = rowsCache.get(key);
  if (hit) return hit;
  const doys = new Set<number>([172, 355, 365]);
  for (let d = 1; d <= 365; d += 4) doys.add(d);
  const rows: DateRow[] = [...doys].sort((a, b) => a - b).map((doy) => {
    const [month, day] = doyToMonthDay(doy);
    const s = dateSun(year, month, day, leap);
    return { doy, month, day, dec: s.dec, eot: s.eot, dst: 0 };
  });
  rows.push({ ...rows[0]!, doy: 366 });
  rowsCache.set(key, rows);
  return rows;
}

/** Parameter interval of tan(dec) within [-tan eps, tan eps] where the Sun is at least minAlt above the horizon at hour angle H. Null when empty. */
export function hourLineRange(G: BifilarGeom, H: number, eps: number, minAlt: number): [number, number] | null {
  let lo = -Math.tan(eps);
  let hi = Math.tan(eps);
  // sin(alt) = cos(dec) D(t), D = sin(lat) t + cos(lat) cos(H) >= sin(minAlt) / cos(eps) guarantees alt >= minAlt over the range.
  const Dmin = Math.sin(minAlt) / Math.cos(eps);
  const c0 = G.cosLat * Math.cos(H);
  if (Math.abs(G.sinLat) > 1e-12) {
    const bound = (Dmin - c0) / G.sinLat;
    if (G.sinLat > 0) lo = Math.max(lo, bound);
    else hi = Math.min(hi, bound);
  } else if (!(c0 >= Dmin)) return null;
  return hi - lo > 1e-12 ? [lo, hi] : null;
}

/** Hour angle interval [-Hm, Hm] (radians) where the Sun at declination dec is at least minAlt up; 'all' when always, null when never. */
export function declinationArc(G: BifilarGeom, dec: number, minAlt: number): number | 'all' | null {
  const rhs = Math.sin(minAlt) - G.sinLat * Math.sin(dec);
  const den = G.cosLat * Math.cos(dec);
  if (Math.abs(den) < 1e-12) return rhs <= 0 ? 'all' : null;
  const c = rhs / den;
  if (c >= 1) return null;
  if (c <= -1) return 'all';
  return Math.acos(c);
}

export function renderBifilar(params: BifilarParams): DrawingIR {
  return renderBifilarDetailed(params).ir;
}

export function renderBifilarDetailed(params: BifilarParams): BifilarResult {
  const errors = validateBifilar(params);
  if (errors.length > 0) return { ir: { version: 1, bounds: [0, 0, 0, 0], entities: [] }, info: null, errors };
  const P: ResolvedBifilar = resolveBifilar(params);
  const G = buildGeom(P);
  const region = outlineRegion(P.outline);
  const bounds = regionBounds(region);
  const sizeMm = Math.max(bounds[2] - bounds[0], bounds[3] - bounds[1]);
  const diag = Math.hypot(bounds[2] - bounds[0], bounds[3] - bounds[1]);
  const bc: P2 = [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
  const focus: [number, number, number, number] = [bounds[0] - 1, bounds[1] - 1, bounds[2] + 1, bounds[3] + 1];
  const capMm = 1e3 * Math.max(diag, 1);
  const tol = P.toleranceMm;
  const eps = P.obliquityDeg * D2R;
  const minAlt = P.minAltitudeDeg * D2R;
  const em = new Emitter(region);
  const notes: string[] = [];
  const centre = hourCentre(G);
  const fcross = footprintCrossing(G);

  // ---- outline
  emitOutline(em, P);

  // ---- hour lines: locus of the crossing over dec in [-eps, eps] at fixed hour angle: a straight segment
  const { first, last, stepMinutes } = P.hours;
  const step = stepMinutes / 60;
  const count = Math.round((last - first) / step);
  const hourEnds = new Map<number, Pt[][]>();
  for (let i = 0; i <= count; i++) {
    const t = first + i * step;
    const H = (t - 12) * 15 * D2R;
    const range = hourLineRange(G, H, eps, minAlt);
    if (!range) {
      notes.push(`${hhmm(t)} hour line omitted: the Sun is below ${num(P.minAltitudeDeg, 1)} degrees for the whole declination range`);
      continue;
    }
    const a = crossingAt(G, Math.atan(range[0]), H);
    const b = crossingAt(G, Math.atan(range[1]), H);
    if (!a || !b) continue;
    const whole = Math.abs(t - Math.round(t)) < 1e-9;
    const prov: Provenance = { kind: 'hour', family: 'hour', label: `${hhmm(t)} apparent solar time (crossing of the two wire shadows)`, hourAngleDeg: (t - 12) * 15, hours: t, timeBasis: 'apparent' };
    const kept = em.polylines('hours', `hour-${hhmm(t)}`, prov, [[a, b]], { strokeMm: whole ? 0.3 : 0.2, tone: 'ink' });
    if (kept.length === 0) notes.push(`${hhmm(t)} hour line omitted: it does not reach the plate`);
    else if (whole) hourEnds.set(t, kept);
  }

  // ---- declination lines: locus of the crossing over the lit hour angles at fixed declination
  for (const decDeg of P.declinationsDeg) {
    const dec = decDeg * D2R;
    const arc = declinationArc(G, dec, minAlt);
    if (arc === null) {
      notes.push(`declination ${num(decDeg)} line omitted: the Sun never rises above ${num(P.minAltitudeDeg, 1)} degrees at this declination`);
      continue;
    }
    const Hm = arc === 'all' ? Math.PI : arc;
    const f = (H: number): Pt | null => {
      const q = crossingAt(G, dec, H);
      return q && Math.hypot(q[0] - bc[0], q[1] - bc[1]) <= capMm ? q : null;
    };
    const runs = sampleCurve(f, -Hm, Hm, { toleranceMm: tol, focus });
    const prov: Provenance = { kind: 'declination', family: 'declination', label: `Declination ${num(decDeg)} degrees (crossing of the two wire shadows)`, declinationDeg: decDeg };
    const style: Style = { strokeMm: Math.abs(Math.abs(decDeg) - P.obliquityDeg) < 0.05 ? 0.3 : 0.2, tone: 'accent' };
    const kept = em.polylines('declination', `declination-${decDeg < 0 ? 'm' : 'p'}${num(Math.abs(decDeg))}`, prov, runs, style);
    if (kept.length === 0) notes.push(`declination ${num(decDeg)} line omitted: it does not reach the plate`);
  }

  // ---- analemmas: crossing at a fixed mean solar time over the year
  if (P.analemmaHours.length > 0) {
    const rows = yearRows(P.epochYear, P.leapCycleMean);
    for (const N of P.analemmaHours) {
      const f = (idx: number): Pt | null => {
        const r = rowAt(rows, idx);
        const H = (N - 12) * 15 * D2R + (r.eot / 3600) * 15 * D2R;
        if (Math.sin(minAlt) >= G.sinLat * Math.sin(r.dec) + G.cosLat * Math.cos(r.dec) * Math.cos(H)) return null;
        const q = crossingAt(G, r.dec, H);
        return q && Math.hypot(q[0] - bc[0], q[1] - bc[1]) <= capMm ? q : null;
      };
      const runs = sampleCurve(f, 0, rows.length - 1, { toleranceMm: tol, focus, initialSegments: rows.length - 1 });
      const prov: Provenance = { kind: 'analemma', family: 'analemma', label: `${hhmm(N)} mean solar time analemma (crossing of the two wire shadows)`, hours: N, timeBasis: 'mean', branch: 'full' };
      const kept = em.polylines('analemma', `analemma-${hhmm(N)}`, prov, runs, { strokeMm: 0.25, tone: 'accent' });
      if (kept.length === 0) notes.push(`${hhmm(N)} analemma omitted: it does not reach the plate`);
    }
  }

  // ---- furniture: wire footprints, post foot marks, labels
  const postFeet: [(P2 | null)[], (P2 | null)[]] = [[], []];
  ([0, 1] as const).forEach((i) => {
    const wire = P.wires[i];
    const ends = wireEnds(G, i, wire.lengthMm, bc, diag);
    const prov: Provenance = { kind: 'wireFootprint', family: 'wire', label: `Wire ${i + 1} footprint, ${num(wire.heightMm, 1)} mm above the plate` };
    const kept = em.polylines('furniture', `wire${i + 1}-footprint`, prov, [[ends[0], ends[1]]], { strokeMm: 0.2, dash: [4, 2], tone: 'muted' });
    ends.forEach((e, k) => {
      const inside = pointInRegion(e, region, 1e-9);
      // A post at the plate edge (spanning wire) has its foot on the outline: take it from the clipped footprint end.
      let foot: P2 | null = inside ? e : null;
      if (wire.lengthMm === undefined && kept.length > 0) {
        const piece = k === 0 ? kept[0]! : kept[kept.length - 1]!;
        foot = (k === 0 ? piece[0]! : piece[piece.length - 1]!) as P2;
      }
      postFeet[i].push(foot);
      if (foot) {
        em.entities.push({ id: em.uid(`wire${i + 1}-foot-${k + 1}`), type: 'circle', layer: 'furniture', provenance: { kind: 'wireFoot', family: 'wire', label: `Wire ${i + 1} post ${k + 1} foot mark` }, center: foot, radiusMm: 1.5, style: { strokeMm: 0.3, tone: 'ink' } });
      } else notes.push(`wire ${i + 1} post ${k + 1} foot mark omitted: the post stands off the plate`);
    });
    if (kept.length > 0) {
      const piece = kept[0]!;
      const a = piece[0]!;
      const b = piece[piece.length - 1]!;
      const e = i === 0 ? G.e1 : G.e2;
      const mid: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const textProv: Provenance = { kind: 'wireLabel', family: 'wire', label: `Wire ${i + 1} height label` };
      for (const side of [1, -1]) {
        const pos: P2 = [mid[0] - side * 4 * e[1], mid[1] + side * 4 * e[0]];
        if (!pointInRegion(pos, region, 0)) continue;
        em.entities.push({ id: em.uid(`wire${i + 1}-label`), type: 'text', layer: 'text', provenance: textProv, position: pos, text: `W${i + 1} h ${num(wire.heightMm, 1)} mm`, heightMm: 3, angleDeg: Math.atan2(e[1], e[0]) / D2R, anchor: 'middle' });
        break;
      }
    }
  });

  // ---- construction: hour centre and footprint crossing
  if (centre && pointInRegion(centre, region, 0)) {
    em.entities.push({ id: em.uid('hour-centre'), type: 'circle', layer: 'construction', provenance: { kind: 'hourCentre', family: 'construction', label: 'Point where all hour lines meet (crossing for the Sun at the celestial pole)' }, center: centre, radiusMm: 1, style: { strokeMm: 0.15, tone: 'muted' } });
  } else notes.push(centre ? 'hour centre marker omitted: it lies off the plate' : 'no hour centre: on the equator the hour lines are parallel');
  if (pointInRegion(fcross, region, 0)) {
    em.entities.push({ id: em.uid('footprint-crossing'), type: 'circle', layer: 'construction', provenance: { kind: 'footprintCrossing', family: 'construction', label: 'Point where the two wire footprints cross' }, center: fcross, radiusMm: 1, style: { strokeMm: 0.15, tone: 'muted' } });
  }

  // ---- numerals at the outer end of each whole-hour line (the end farther from the hour centre)
  if (P.numerals) {
    for (const [t, pieces] of hourEnds) {
      const pc = pieces[0]!;
      const p0 = pc[0]!;
      const p1 = pc[pc.length - 1]!;
      const far = centre && Math.hypot(p0[0] - centre[0], p0[1] - centre[1]) > Math.hypot(p1[0] - centre[0], p1[1] - centre[1]) ? p0 : p1;
      const near = far === p0 ? p1 : p0;
      const len = Math.hypot(far[0] - near[0], far[1] - near[1]);
      if (len < 12) continue;
      const ux = (near[0] - far[0]) / len;
      const uy = (near[1] - far[1]) / len;
      const pos: P2 = [far[0] + 5 * ux - 3 * uy, far[1] + 5 * uy + 3 * ux];
      if (!pointInRegion(pos, region, 0)) continue;
      em.entities.push({ id: em.uid(`numeral-${hhmm(t)}`), type: 'text', layer: 'text', provenance: { kind: 'numeral', family: 'hour', label: `Numeral ${t}`, hours: t, hourAngleDeg: (t - 12) * 15, timeBasis: 'apparent' }, position: pos, text: String(t), heightMm: 5, anchor: 'middle' });
    }
  }

  const info: BifilarInfo = { region, sizeMm, centreMm: centre, footprintCrossingMm: fcross, postFeetMm: postFeet, notes };
  return { ir: { version: 1, bounds, entities: em.entities }, info, errors };
}

function emitOutline(em: Emitter, P: ResolvedBifilar): void {
  const o = P.outline;
  const prov: Provenance = { kind: 'outline', label: 'Dial plate outline' };
  const style: Style = { strokeMm: 0.5 };
  if (o.kind === 'circle') {
    em.entities.push({ id: em.uid('outline'), type: 'circle', layer: 'cut', provenance: prov, center: [o.centerMm[0], o.centerMm[1]], radiusMm: o.diameterMm / 2, style });
    return;
  }
  let pts: Pt[];
  if (o.kind === 'rect') {
    const [cx, cy] = o.centerMm;
    const w = o.widthMm / 2;
    const h = o.heightMm / 2;
    pts = [[cx - w, cy - h], [cx + w, cy - h], [cx + w, cy + h], [cx - w, cy + h]];
  } else if (o.kind === 'ellipse') {
    const rmax = Math.max(o.widthMm, o.heightMm) / 2;
    const n = Math.max(24, Math.ceil(Math.PI / Math.acos(Math.max(0, 1 - P.toleranceMm / Math.max(rmax, P.toleranceMm)))));
    pts = [];
    for (let i = 0; i < n; i++) pts.push([o.centerMm[0] + (o.widthMm / 2) * Math.cos((2 * Math.PI * i) / n), o.centerMm[1] + (o.heightMm / 2) * Math.sin((2 * Math.PI * i) / n)]);
  } else pts = o.pointsMm.map((p) => [p[0], p[1]] as Pt);
  em.entities.push({ id: em.uid('outline'), type: 'polyline', layer: 'cut', provenance: prov, points: pts, closed: true, style });
}
