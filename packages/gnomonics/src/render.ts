/**
 * render(doc): Dial Document -> Drawing IR (pure). Every line family is computed by the general path
 * (general.ts), clipped to the outline, and tagged with provenance.
 */
import type { DialDocument, OutlineSpec, DeclinationSet } from '@adlucem/document';
import type { TimeZoneProvider } from '@adlucem/astro';
import { clipPolyline, pointInRegion, regionBounds, sampleCurve, type ClipRegion, type DrawingIR, type Entity, type Layer, type Pt, type Provenance, type Style } from '@adlucem/drawing';
import { buildContext, dateSun, defaultTimeZoneProvider, guardedTimeZone, solsticeBand, type DialContext } from './context.ts';
import { clipHourToSolsticeBand, declinationSampler, generalHourLine, generalHourLines, litHourAngles, nodusShadowAzAlt, sunsetHourAngle, type HourGeom } from './general.ts';
import { rowAt, siderealAt, siderealRows, yearTable, zodiacDeclinations, DOY_DEC21, DOY_JUN21, type DateRow } from './tables.ts';
import { D2R, R2D, norm2, type V2 } from './vec.ts';

export interface RenderOptions {
  /** Source of time zone offsets (only read for civil time and longitude correction). Default: Intl. */
  timeZone?: TimeZoneProvider;
  /** Curve sampling tolerance in mm (distance between the curve and its polyline). Default 0.02. */
  toleranceMm?: number;
  /** Horizon mask: obstruction altitude in radians at a Sun azimuth in radians (from North clockwise). See DialContext.horizonMask. */
  horizonMask?: (azimuthRad: number) => number;
}

export interface NumeralAnchor {
  /** Apparent-time hour of the hour line the numeral belongs to. */
  hours: number;
  text: string;
  /** Hour the numeral shows before rounding to a whole hour (equal to `hours` unless civil time with daylight saving relabels the line). */
  labelHours: number;
  positionMm: V2;
  angleDeg: number;
  /** Text height used, mm: the requested height, or less when the numeral had to shrink to fit (never below 60 percent of it). */
  heightMm: number;
  /** Estimated text width, mm: NUMERAL_WIDTH_PER_CHAR x heightMm per character. */
  widthMm: number;
}

export interface RenderInfo {
  region: ClipRegion;
  /** Larger side of the outline bounding box, mm: the "dial size" of the gate tolerances. */
  sizeMm: number;
  centreMm: V2 | null;
  /** Style height: angle between the style (or the axis through the nodus) and the plane, degrees. */
  styleHeightDeg: number;
  /** Unit direction from the centre towards the foot of the style (substyle line) on the drawing axes. */
  substyleDir: V2 | null;
  styleLengthMm: number;
  nodusFootMm: V2;
  zoneMeridianDeg: number | null;
  anchors: NumeralAnchor[];
  /** Human readable notes about things the renderer had to leave out or change (for example a numeral dropped for lack of room). */
  warnings: string[];
}

export interface RenderResult {
  ir: DrawingIR;
  info: RenderInfo;
}

export function outlineRegion(o: OutlineSpec): ClipRegion {
  switch (o.kind) {
    case 'rect':
      return { kind: 'rect', minX: o.centerMm[0] - o.widthMm / 2, minY: o.centerMm[1] - o.heightMm / 2, maxX: o.centerMm[0] + o.widthMm / 2, maxY: o.centerMm[1] + o.heightMm / 2 };
    case 'circle':
      return { kind: 'circle', cx: o.centerMm[0], cy: o.centerMm[1], r: o.diameterMm / 2 };
    case 'ellipse':
      return { kind: 'ellipse', cx: o.centerMm[0], cy: o.centerMm[1], rx: o.widthMm / 2, ry: o.heightMm / 2 };
    case 'polygon':
      return { kind: 'polygon', points: o.pointsMm.map((p) => [p[0], p[1]] as Pt) };
  }
}

const ROMAN: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
function roman(n: number): string {
  let out = '';
  let r = n;
  for (const [v, s] of ROMAN) while (r >= v) { out += s; r -= v; }
  return out;
}

/**
 * Numeral placement rule (conventions.md section 7, "Numerals").
 * Text width is estimated, not measured: NUMERAL_WIDTH_PER_CHAR x heightMm per character (the average advance of Helvetica capitals and
 * digits is about 0.6 em). The text box of a numeral is centred on its position horizontally and runs from 0.2 h below to h above the
 * position (the position is the baseline; the allowance covers renderers that centre the text instead). A numeral is accepted only when
 * its box lies inside the outline inset by the border offset (plus the border stroke), and at least NUMERAL_GAP_FRACTION x h away from
 * every other numeral box. It starts on its hour line at the end farthest from the centre and moves inward along the line until it fits;
 * if no position on the line fits, all numerals shrink together in 5 percent steps down to NUMERAL_MIN_FRACTION of the requested height;
 * at that height a numeral that still does not fit is dropped and `RenderInfo.warnings` says so.
 */
export const NUMERAL_WIDTH_PER_CHAR = 0.6;
export const NUMERAL_MIN_FRACTION = 0.6;
export const NUMERAL_GAP_FRACTION = 0.15;
const NUMERAL_BORDER_STROKE_MM = 0.3;
/** Option "hide outside the solstice lines": clear gap between the cut end of an hour line and its numeral box, and how far out (in numeral heights) the search goes. */
const NUMERAL_BEYOND_GAP_FRACTION = 0.35;
const NUMERAL_BEYOND_SEARCH_FRACTION = 3;

const pad2 = (n: number): string => String(n).padStart(2, '0');
function hhmm(t: number): string {
  const total = Math.round(t * 60);
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

const ZODIAC_SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];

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
  /** Clip the runs to the outline and add them as polylines. */
  polylines(layer: Layer, base: string, provenance: Provenance, runs: Pt[][], style?: Style): Pt[][] {
    const kept: Pt[][] = [];
    for (const run of runs) for (const piece of clipPolyline(run, this.region)) kept.push(piece);
    kept.forEach((points, i) => {
      const id = this.uid(kept.length > 1 ? `${base}.${i}` : base);
      this.entities.push({ id, type: 'polyline', layer, provenance, points, ...(style ? { style } : {}) });
    });
    return kept;
  }
}

export function render(doc: DialDocument, opts: RenderOptions = {}): DrawingIR {
  return renderDetailed(doc, opts).ir;
}

export function renderDetailed(doc: DialDocument, opts: RenderOptions = {}): RenderResult {
  const ctx = buildContext(doc, opts.horizonMask ? { horizonMask: opts.horizonMask } : {});
  const region = outlineRegion(doc.outline);
  const bounds = regionBounds(region);
  const sizeMm = Math.max(bounds[2] - bounds[0], bounds[3] - bounds[1]);
  const diag = Math.hypot(bounds[2] - bounds[0], bounds[3] - bounds[1]);
  const tol = opts.toleranceMm ?? 0.02;
  const focus: [number, number, number, number] = [bounds[0] - 1, bounds[1] - 1, bounds[2] + 1, bounds[3] + 1];
  const capMm = 1e3 * Math.max(diag, 1);
  const em = new Emitter(region);
  const lines = doc.lines;
  const reads: 'styleEdge' | 'nodus' = ctx.caster.kind === 'polarStyle' ? 'styleEdge' : 'nodus';
  const tzNeeded = doc.time.basis === 'civil' || lines.hours.longitudeCorrected;
  const tzRaw = opts.timeZone ?? (tzNeeded || (lines.analemmas.enabled && doc.time.daylightSaving) ? defaultTimeZoneProvider() : null);
  const tz = tzRaw ? guardedTimeZone(tzRaw, doc.place.longitudeDeg) : null;
  const zoneMeridianDeg = doc.time.zoneMeridianDeg ?? (tz ? (15 * tz.standardOffsetMinutes(doc.place.timeZone, Date.UTC(doc.time.epochYear, 0, 1))) / 60 : null);
  const lonDeg = doc.place.longitudeDeg;
  const warnings: string[] = [];

  // Civil clock hour shown by the watch when the dial reads apparent hour t (conventions.md section 7, "Civil clock labels"). Only with
  // civil time and daylight saving: the numeral and the subdivision label of a straight hour line carry the clock hour. The summer-time
  // shift is the largest shift of the zone in the epoch year; the line at apparent hour t is the civil standard hour t - (lon - zm)/15
  // when not longitude corrected (mean Sun, equation of time 0), and exactly the civil standard hour t when it is (its hour angle already
  // carries the shift).
  const clockCapable = doc.time.basis === 'civil' && doc.time.daylightSaving && tz !== null && zoneMeridianDeg !== null;
  const dstShiftHours = clockCapable ? summerShiftHours(tz!, doc.place.timeZone, doc.time.epochYear) : 0;
  const clockLabels = clockCapable && dstShiftHours > 0; // a zone with no summer time keeps the apparent-hour numerals
  const clockHourOf = (t: number): number => (clockLabels ? t - (lines.hours.longitudeCorrected ? 0 : (lonDeg - zoneMeridianDeg!) / 15) + dstShiftHours : t);
  const candidates: NumeralCandidate[] = [];

  // ---- outline (cut layer) and border (engrave layer)
  emitOutline(em, doc.outline, tol);
  if (doc.layout.border.enabled) emitBorder(em, doc.outline, doc.layout.border.offsetMm, tol);

  // ---- hour lines of apparent time (style edge on polar-style dials), optionally shifted by the longitude difference
  const longShift = lines.hours.longitudeCorrected && zoneMeridianDeg !== null ? lonDeg - zoneMeridianDeg : 0;
  const hideOutside = lines.hours.hideOutsideSolstices === true;
  const solBand = hideOutside ? solsticeBand(doc.time.epochYear, doc.time.leapCycleMean) : null;
  if (lines.hours.enabled && lines.hours.stepMinutes >= 1) {
    const step = lines.hours.stepMinutes / 60;
    const count = Math.min(2000, Math.round((lines.hours.lastHour - lines.hours.firstHour) / step));
    for (let i = 0; i <= count; i++) {
      const t = lines.hours.firstHour + i * step;
      const hDeg = (t - 12) * 15 + longShift;
      const lines2 = generalHourLines(ctx, hDeg * D2R);
      if (lines2.length === 0) continue;
      const whole = Math.abs(t - Math.round(t)) < 1e-9;
      const half = Math.abs(t * 2 - Math.round(t * 2)) < 1e-9;
      const label = `${hhmm(t)} ${longShift !== 0 ? 'longitude-corrected ' : ''}apparent solar time${clockLabels ? `, civil clock ${hhmm(clockHourOf(t))}` : ''}`;
      let firstKept: Pt[][] | null = null;
      let firstCut: [V2, V2] | null = null;
      for (const [k, rl] of lines2.entries()) {
        const prov: Provenance = {
          kind: 'hour', family: 'hour', label: rl.edge !== 0 && lines2.length > 1 ? `${label} (${rl.edge > 0 ? 'plus' : 'minus'} reading edge)` : label,
          hourAngleDeg: hDeg, hours: t, timeBasis: 'apparent', reads,
          ...(rl.edge !== 0 ? { readingEdge: rl.edge > 0 ? ('plus' as const) : ('minus' as const) } : {}),
        };
        // Option: keep only the part between the solstice declination curves. A line that cannot be cut (never lit inside the band) stays whole.
        const cut = hideOutside ? clipHourToSolsticeBand(ctx, hDeg * D2R, rl.geom, rl.edge, solBand!) : null;
        const geom: HourGeom = cut ?? rl.geom;
        const kept = em.polylines('hours', k === 0 ? `hour-${hhmm(t)}` : `hour-${hhmm(t)}-b`, prov, [hourGeomPoints(geom, bounds)], { strokeMm: whole ? 0.35 : half ? 0.25 : 0.15, tone: whole ? 'ink' : 'muted' });
        if (k === 0) {
          firstKept = kept;
          if (cut && cut.kind === 'segment') firstCut = [cut.a, cut.b];
        }
      }
      if (whole && firstKept && firstKept.length > 0) {
        const lh = clockHourOf(t);
        const end = farthestEnd(firstKept, ctx.caster.centre ?? ctx.caster.foot);
        // The outer end is a solstice end (not the plate edge or a far lit limit): the numeral then stands just beyond it.
        const beyond = end !== null && firstCut !== null && firstCut.some((q) => Math.hypot(q[0] - end.p[0], q[1] - end.p[1]) < 1e-6);
        candidates.push({ hours: t, labelHours: lh, text: numeralText(lh, doc.layout.numerals.style, doc.layout.numerals.fold12 === true), end, beyond });
      }
    }
  }

  // ---- declination lines (nodus)
  if (lines.declination.enabled) {
    for (const d of declinationLines(doc)) {
      const sampler = declinationSampler(ctx, d.dec, capMm);
      const runs: Pt[][] = [];
      for (const [lo, hi] of litHourAngles(ctx, d.dec)) runs.push(...sampleCurve(sampler, lo, hi, { toleranceMm: tol, initialSegments: 48, focus }));
      const prov: Provenance = { kind: 'declination', family: 'declination', label: d.label, declinationDeg: d.dec * R2D, reads: 'nodus', ...(d.dateIso ? { dateIso: d.dateIso } : {}) };
      em.polylines('declination', `decl-${d.key}`, prov, runs, { strokeMm: 0.25, tone: 'accent' });
    }
  }

  // ---- analemmas (mean or civil time), noon mark, noon of another place
  const needTable = (lines.analemmas.enabled && lines.analemmas.hours.length > 0) || lines.noonMark.enabled || lines.babylonian.enabled || lines.italian.enabled || lines.unequal.enabled;
  const dstTz = doc.time.basis === 'civil' && doc.time.daylightSaving ? tz : null;
  const rows = needTable ? yearTable(doc, dstTz) : [];
  const civil = doc.time.basis === 'civil' && zoneMeridianDeg !== null;
  if (lines.analemmas.enabled) {
    for (const N of lines.analemmas.hours) {
      emitAnalemma(em, ctx, rows, {
        base: `analemma-${hhmm(N)}`, kind: 'analemma', hourBasis: N, civil, longDiffDeg: civil ? lonDeg - zoneMeridianDeg! : 0,
        branches: lines.analemmas.branches, basis: civil ? 'civil' : 'mean', tol, focus, capMm, layer: 'analemma',
      });
    }
  }
  if (lines.noonMark.enabled) {
    emitAnalemma(em, ctx, rows, { base: 'noon-mark', kind: 'noon', hourBasis: 12, civil: false, longDiffDeg: 0, branches: 'full', basis: 'mean', tol, focus, capMm, layer: 'analemma' });
  }
  if (lines.noonOtherPlace.enabled) {
    const hDeg = lonDeg - lines.noonOtherPlace.longitudeDeg;
    const geom = generalHourLine(ctx, hDeg * D2R);
    if (geom) {
      const prov: Provenance = { kind: 'noonOtherPlace', family: 'noonOtherPlace', label: `Apparent noon at longitude ${lines.noonOtherPlace.longitudeDeg} deg`, hourAngleDeg: hDeg, reads, timeBasis: 'apparent' };
      em.polylines('hours', 'noon-other-place', prov, [hourGeomPoints(geom, bounds)], { strokeMm: 0.2, dash: [2, 1], tone: 'muted' });
    }
  }

  // ---- hours counted from sunrise or sunset, and sidereal hours
  const dm = ctx.deltaMaxRad;
  const curveByDelta = (hOf: (dec: number) => number | null): ((t: number) => Pt | null) => (t) => {
    const dec = dm * t;
    const H = hOf(dec);
    if (H === null) return null;
    const p = declinationSamplerCache(ctx, dec, H, capMm);
    return p;
  };
  if (lines.babylonian.enabled) {
    for (let k = 1; k <= 24; k++) {
      const f = curveByDelta((dec) => {
        const hs = sunsetHourAngle(ctx, dec);
        return hs === null ? null : -hs + k * 15 * D2R;
      });
      em.polylines('declination', `babylonian-${k}`, { kind: 'babylonian', family: 'babylonian', label: `Babylonian hour ${k} (from sunrise)`, hours: k, reads: 'nodus' }, sampleCurve(f, -1, 1, { toleranceMm: tol, initialSegments: 48, focus }), { strokeMm: 0.2, tone: 'muted' });
    }
  }
  if (lines.italian.enabled) {
    for (let k = 1; k <= 24; k++) {
      const f = curveByDelta((dec) => {
        const hs = sunsetHourAngle(ctx, dec);
        return hs === null ? null : hs - (24 - k) * 15 * D2R;
      });
      em.polylines('declination', `italian-${k}`, { kind: 'italian', family: 'italian', label: `Italian hour ${k} (from sunset)`, hours: k, reads: 'nodus' }, sampleCurve(f, -1, 1, { toleranceMm: tol, initialSegments: 48, focus }), { strokeMm: 0.2, tone: 'muted' });
    }
  }
  if (lines.unequal.enabled) {
    for (let k = 1; k <= 11; k++) {
      const f = curveByDelta((dec) => {
        const hs = sunsetHourAngle(ctx, dec);
        return hs === null ? null : hs * (k / 6 - 1);
      });
      em.polylines('declination', `unequal-${k}`, { kind: 'unequal', family: 'unequal', label: `Unequal (temporal) hour ${k} of 12`, hours: k, reads: 'nodus' }, sampleCurve(f, -1, 1, { toleranceMm: tol, initialSegments: 48, focus }), { strokeMm: 0.2, tone: 'muted' });
    }
  }
  if (lines.sidereal.enabled) {
    // Local sidereal time k h: the Sun's hour angle is H = 15 k deg - alpha, alpha its apparent right ascension of date.
    // (alpha, dec) come from the astronomy kernel through a daily table (docs/conventions.md section 7).
    const sid = siderealRows(doc.time.epochYear, doc.time.leapCycleMean);
    for (let k = 0; k < 24; k++) {
      const f = (t: number): Pt | null => {
        const r = siderealAt(sid, t);
        return declinationSamplerCache(ctx, r.dec, k * 15 * D2R - r.ra, capMm);
      };
      em.polylines('declination', `sidereal-${k}`, { kind: 'sidereal', family: 'sidereal', label: `Sidereal time ${k} h`, hours: k, reads: 'nodus' }, sampleCurve(f, 0, sid.length - 1, { toleranceMm: tol, initialSegments: 96, focus }), { strokeMm: 0.15, tone: 'muted' });
    }
  }

  // ---- azimuth lines, altitude curves, horizon line (trimmed to the band of declinations the Sun reaches)
  const band = (az: number, alt: number): Pt | null => {
    const sinDec = ctx.cosLat * Math.cos(alt) * Math.cos(az) + ctx.sinLat * Math.sin(alt);
    if (Math.abs(sinDec) > Math.sin(dm)) return null;
    if (ctx.horizonMask && alt <= ctx.horizonMask(az)) return null;
    const p = nodusShadowAzAlt(ctx, az, alt);
    return p && Math.abs(p[0]) <= capMm && Math.abs(p[1]) <= capMm ? p : null;
  };
  if (lines.azimuth.enabled) {
    for (const a of lines.azimuth.valuesDeg) {
      em.polylines('construction', `azimuth-${a}`, { kind: 'azimuth', family: 'azimuth', label: `Sun azimuth ${a} deg`, azimuthDeg: a, reads: 'nodus' }, sampleCurve((h) => band(a * D2R, h), 0, Math.PI / 2, { toleranceMm: tol, initialSegments: 64, focus }), { strokeMm: 0.15, dash: [1, 1], tone: 'muted' });
    }
  }
  if (lines.altitude.enabled) {
    for (const h of lines.altitude.valuesDeg) {
      em.polylines('construction', `altitude-${h}`, { kind: 'altitude', family: 'altitude', label: `Sun altitude ${h} deg`, altitudeDeg: h, reads: 'nodus' }, sampleCurve((a) => band(a, h * D2R), 0, 2 * Math.PI, { toleranceMm: tol, initialSegments: 96, focus }), { strokeMm: 0.15, dash: [1, 1], tone: 'muted' });
    }
  }
  if (lines.horizon.enabled) {
    em.polylines('construction', 'horizon', { kind: 'horizon', family: 'horizon', label: 'Horizon line (Sun altitude 0)', altitudeDeg: 0, reads: 'nodus' }, sampleCurve((a) => band(a, 0), 0, 2 * Math.PI, { toleranceMm: tol, initialSegments: 96, focus }), { strokeMm: 0.2, tone: 'muted' });
  }

  // ---- furniture
  const info = emitFurniture(em, ctx, doc, bounds);

  // ---- numerals and user text
  const anchors: NumeralAnchor[] = [];
  if (doc.layout.numerals.enabled) {
    const margin = (doc.layout.border.enabled ? doc.layout.border.offsetMm : 0) + NUMERAL_BORDER_STROKE_MM;
    // Numerals beyond a cut hour line keep clear of the solstice curves that are drawn.
    const solsticeCurves = hideOutside ? em.entities.filter((e): e is Extract<Entity, { type: 'polyline' }> => e.type === 'polyline' && e.id.startsWith('decl-solstice')).map((e) => e.points) : [];
    anchors.push(...placeNumerals(candidates, region, margin, doc.layout.numerals.heightMm, warnings, solsticeCurves));
    for (const a of anchors) {
      em.entities.push({
        id: em.uid(`numeral-${hhmm(a.hours)}`), type: 'text', layer: 'text',
        provenance: {
          kind: 'numeral', family: 'hour',
          label: clockLabels ? `Numeral ${a.text} (civil clock ${hhmm(a.labelHours)}, apparent hour ${hhmm(a.hours)})` : `Numeral ${a.text}`,
          hours: a.hours, hourAngleDeg: (a.hours - 12) * 15 + longShift,
        },
        position: a.positionMm, text: a.text, heightMm: a.heightMm, angleDeg: a.angleDeg, anchor: 'middle',
      });
    }
  }
  for (const fr of doc.layout.frames) {
    if (!pointInRegion(fr.positionMm as Pt, region, 1e-9) || fr.text.length === 0) continue;
    em.entities.push({ id: em.uid(`text-${fr.id}`), type: 'text', layer: 'text', provenance: { kind: 'text', label: `Text frame ${fr.id}` }, position: [fr.positionMm[0], fr.positionMm[1]], text: fr.text, heightMm: fr.heightMm, angleDeg: fr.angleDeg, anchor: fr.anchor });
  }

  return {
    ir: { version: 1, bounds, entities: em.entities },
    info: { region, sizeMm, ...info, zoneMeridianDeg, anchors, warnings },
  };
}

// ---------------------------------------------------------------- helpers

function declinationSamplerCache(ctx: DialContext, dec: number, H: number, capMm: number): Pt | null {
  return declinationSampler(ctx, dec, capMm)(H);
}

/**
 * Segment a to b cut to the disc that circumscribes the plate bounding box (plus 1 mm): a nodus shadow can lie millions of
 * millimetres away near the horizon, where clipping loses precision, and nothing outside that disc can reach the plate.
 * A segment that misses the disc is returned as two points on the line at the disc centre's foot, so it clips to nothing.
 */
function trimSegment(a: V2, b: V2, bounds: [number, number, number, number]): Pt[] {
  const cx = (bounds[0] + bounds[2]) / 2;
  const cy = (bounds[1] + bounds[3]) / 2;
  const R = Math.hypot(bounds[2] - bounds[0], bounds[3] - bounds[1]) / 2 + 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const A = dx * dx + dy * dy;
  if (A === 0) return [a, b];
  // Closest point of the line to the centre, then the half-chord, as in the clipping code (no cancellation).
  const cross = (a[0] - cx) * dy - (a[1] - cy) * dx;
  const disc = R * R * A - cross * cross;
  const tc = ((cx - a[0]) * dx + (cy - a[1]) * dy) / A;
  if (disc < 0) return [a, a];
  const h = Math.sqrt(disc) / A;
  const t0 = Math.max(0, tc - h);
  const t1 = Math.min(1, tc + h);
  if (!(t0 < t1)) return [a, a];
  if (t0 === 0 && t1 === 1) return [a, b];
  return [[a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy]];
}

/** Polyline of an hour-line geometry long enough to cross the outline bounding box. */
function hourGeomPoints(g: HourGeom, b: [number, number, number, number]): Pt[] {
  if (g.kind === 'segment') return trimSegment(g.a, g.b, b);
  const o = g.kind === 'ray' ? g.origin : g.point;
  const far = Math.max(Math.hypot(b[0] - o[0], b[1] - o[1]), Math.hypot(b[2] - o[0], b[1] - o[1]), Math.hypot(b[0] - o[0], b[3] - o[1]), Math.hypot(b[2] - o[0], b[3] - o[1])) + 1;
  if (g.kind === 'ray') return [g.origin, [g.origin[0] + g.dir[0] * far, g.origin[1] + g.dir[1] * far]];
  return [[o[0] - g.dir[0] * far, o[1] - g.dir[1] * far], [o[0] + g.dir[0] * far, o[1] + g.dir[1] * far]];
}

interface NumeralCandidate {
  hours: number;
  labelHours: number;
  text: string;
  /** End of the kept hour line farthest from the centre, and the next point along the line. */
  end: { p: Pt; q: Pt; len: number } | null;
  /** True when the end is the end of an hour line cut at a solstice curve: the numeral is tried just beyond it first. */
  beyond?: boolean;
}

/** Largest shift (hours) of the zone's clock from its standard time in the year, sampled mid-month. */
function summerShiftHours(tz: TimeZoneProvider, zone: string, year: number): number {
  let best = 0;
  for (let m = 0; m < 12; m++) {
    const t = Date.UTC(year, m, 15, 12);
    best = Math.max(best, (tz.utcOffsetMinutes(zone, t) - tz.standardOffsetMinutes(zone, t)) / 60);
  }
  return best;
}

/** Numeral text of a clock hour: rounded to the nearest whole hour, optionally folded to 1 to 12, Roman for 1 to 39. */
export function numeralText(hours: number, style: 'arabic' | 'roman', fold12: boolean): string {
  let h = Math.round(hours);
  if (fold12) h = ((((h - 1) % 12) + 12) % 12) + 1;
  return style === 'roman' && h >= 1 && h <= 39 ? roman(h) : String(h);
}

function farthestEnd(kept: Pt[][], ref: V2): { p: Pt; q: Pt; len: number } | null {
  let best: { p: Pt; q: Pt; len: number; d: number } | null = null;
  for (const piece of kept) {
    if (piece.length < 2) continue;
    const ends: [Pt, Pt, Pt][] = [[piece[0]!, piece[1]!, piece[piece.length - 1]!], [piece[piece.length - 1]!, piece[piece.length - 2]!, piece[0]!]];
    for (const [p, q, far] of ends) {
      const d = Math.hypot(p[0] - ref[0], p[1] - ref[1]);
      if (!best || d > best.d) best = { p, q, len: Math.hypot(far[0] - p[0], far[1] - p[1]), d };
    }
  }
  return best ? { p: best.p, q: best.q, len: best.len } : null;
}

/** Region shrunk by `d` mm on every side; null when nothing is left. A polygon that cannot be inset keeps its outline. */
function insetRegion(r: ClipRegion, d: number): ClipRegion | null {
  switch (r.kind) {
    case 'rect':
      return r.maxX - r.minX > 2 * d && r.maxY - r.minY > 2 * d ? { kind: 'rect', minX: r.minX + d, minY: r.minY + d, maxX: r.maxX - d, maxY: r.maxY - d } : null;
    case 'circle':
      return r.r > d ? { ...r, r: r.r - d } : null;
    case 'ellipse':
      return r.rx > d && r.ry > d ? { ...r, rx: r.rx - d, ry: r.ry - d } : null;
    case 'polygon': {
      const ins = insetPolygon(r.points, d);
      return ins ? { kind: 'polygon', points: ins } : r;
    }
  }
}

type Box = [number, number, number, number];

/** Text box of a numeral (see NUMERAL_WIDTH_PER_CHAR): centred on x, from 0.2 h below to h above the position. */
function numeralBox(pos: V2, chars: number, h: number): Box {
  const w = NUMERAL_WIDTH_PER_CHAR * h * chars;
  return [pos[0] - w / 2, pos[1] - 0.2 * h, pos[0] + w / 2, pos[1] + h];
}

function boxInside(b: Box, region: ClipRegion): boolean {
  const xm = (b[0] + b[2]) / 2;
  const ym = (b[1] + b[3]) / 2;
  const pts: Pt[] = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [xm, b[1]], [xm, b[3]], [b[0], ym], [b[2], ym]];
  return pts.every((p) => pointInRegion(p, region, 0));
}

/** True when the polyline passes through the box grown by `pad` on every side (Liang-Barsky clip of each segment). */
function polylineHitsBox(pts: Pt[], b: Box, pad: number): boolean {
  const x0 = b[0] - pad, y0 = b[1] - pad, x1 = b[2] + pad, y1 = b[3] + pad;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, c = pts[i + 1]!;
    const dx = c[0] - a[0], dy = c[1] - a[1];
    let t0 = 0, t1 = 1;
    const p = [-dx, dx, -dy, dy];
    const q = [a[0] - x0, x1 - a[0], a[1] - y0, y1 - a[1]];
    let hit = true;
    for (let k = 0; k < 4 && hit; k++) {
      if (p[k] === 0) { if (q[k]! < 0) hit = false; }
      else {
        const r = q[k]! / p[k]!;
        if (p[k]! < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
        if (t0 > t1) hit = false;
      }
    }
    if (hit) return true;
  }
  return false;
}

const boxesOverlap = (a: Box, b: Box, gap: number): boolean => a[0] < b[2] + gap && b[0] < a[2] + gap && a[1] < b[3] + gap && b[1] < a[3] + gap;

/**
 * Place the numerals (rule at NUMERAL_WIDTH_PER_CHAR): inside the outline, not overlapping each other, one common height. Returns the
 * anchors of the numerals that fit and adds a warning for each one dropped.
 */
function placeNumerals(cands: NumeralCandidate[], region: ClipRegion, margin: number, heightMm: number, warnings: string[], obstacles: Pt[][] = []): NumeralAnchor[] {
  const inner = insetRegion(region, margin);
  const usable = cands.filter((c) => c.end !== null);
  if (!inner || usable.length === 0) {
    if (usable.length > 0) warnings.push('Numerals dropped: the outline is too small for the border margin.');
    return [];
  }
  const attempt = (h: number): { placed: NumeralAnchor[]; failed: NumeralCandidate[] } => {
    const placed: NumeralAnchor[] = [];
    const boxes: Box[] = [];
    const failed: NumeralCandidate[] = [];
    const gap = NUMERAL_GAP_FRACTION * h;
    for (const c of usable) {
      const e = c.end!;
      const dir = norm2([e.q[0] - e.p[0], e.q[1] - e.p[1]]);
      let found: V2 | null = null;
      if (c.beyond) {
        // Hour line cut at a solstice curve: stand just beyond its outer end, clear of the line and of the drawn solstice curves.
        // Positions go outward from the end (t) and a little sideways (s); the nearest one that fits wins, the straight one first.
        const out: V2 = [-dir[0], -dir[1]];
        const side: V2 = [-out[1], out[0]];
        const gapMm = NUMERAL_BEYOND_GAP_FRACTION * h;
        const spots: { t: number; s: number }[] = [];
        for (let t = 0; t <= NUMERAL_BEYOND_SEARCH_FRACTION * h + 1e-9; t += 0.2 * h) for (let k = -4; k <= 4; k++) spots.push({ t, s: k * 0.2 * h });
        spots.sort((u, v) => Math.hypot(u.t, u.s) - Math.hypot(v.t, v.s) || Math.abs(u.s) - Math.abs(v.s) || u.s - v.s);
        for (const sp of spots) {
          const pos: V2 = [e.p[0] + out[0] * sp.t + side[0] * sp.s, e.p[1] + out[1] * sp.t + side[1] * sp.s];
          const box = numeralBox(pos, c.text.length, h);
          // The end of the line must stay outside the box grown by the gap.
          if (e.p[0] > box[0] - gapMm && e.p[0] < box[2] + gapMm && e.p[1] > box[1] - gapMm && e.p[1] < box[3] + gapMm) continue;
          if (boxInside(box, inner) && !boxes.some((b) => boxesOverlap(box, b, gap)) && !obstacles.some((o) => polylineHitsBox(o, box, gapMm / 2))) {
            found = pos;
            boxes.push(box);
            break;
          }
        }
      }
      for (let t = 0; t <= e.len + 1e-9 && !found; t += 0.2 * h) {
        const pos: V2 = [e.p[0] + dir[0] * t, e.p[1] + dir[1] * t];
        const box = numeralBox(pos, c.text.length, h);
        if (boxInside(box, inner) && !boxes.some((b) => boxesOverlap(box, b, gap))) {
          found = pos;
          boxes.push(box);
        }
      }
      if (found) placed.push({ hours: c.hours, labelHours: c.labelHours, text: c.text, positionMm: found, angleDeg: 0, heightMm: h, widthMm: NUMERAL_WIDTH_PER_CHAR * h * c.text.length });
      else failed.push(c);
    }
    return { placed, failed };
  };
  const steps = Math.round((1 - NUMERAL_MIN_FRACTION) / 0.05);
  let last = attempt(heightMm);
  for (let k = 1; k <= steps && last.failed.length > 0; k++) last = attempt(heightMm * (1 - 0.05 * k));
  for (const c of last.failed) warnings.push(`Numeral ${c.text} (hour ${hhmm(c.hours)}) dropped: it does not fit inside the outline without overlapping another numeral at the minimum height ${(heightMm * NUMERAL_MIN_FRACTION).toFixed(1)} mm.`);
  return last.placed;
}

/** Zodiac ingresses whose declinations differ by less than this share one line (0.002 degree, under a stroke width on any dial). */
const ZODIAC_MERGE_RAD = 0.002 * D2R;

function declinationLines(doc: DialDocument): { key: string; label: string; dec: number; dateIso?: string }[] {
  const out: { key: string; label: string; dec: number; dateIso?: string }[] = [];
  const year = doc.time.epochYear;
  const leap = doc.time.leapCycleMean;
  const seen = new Set<string>();
  const push = (key: string, label: string, dec: number, dateIso?: string): void => {
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ key, label, dec, ...(dateIso ? { dateIso } : {}) });
  };
  const date = (m: number, d: number, label: string, key: string): void => {
    const s = dateSun(year, m, d, leap);
    push(key, `${label} (declination ${(s.dec * R2D).toFixed(2)} deg)`, s.dec, `${year}-${pad2(m)}-${pad2(d)}`);
  };
  for (const set of doc.lines.declination.sets as DeclinationSet[]) {
    if (set === 'solstices') {
      date(6, 21, 'Summer solstice, 21 June', 'solstice-jun');
      date(12, 21, 'Winter solstice, 21 December', 'solstice-dec');
    } else if (set === 'equinoxes') {
      push('equinox', 'Equinoxes (declination 0)', 0);
    } else if (set === 'zodiac') {
      // Exact apparent declination at each ingress (astronomy kernel). Signs symmetric about an equinox or solstice
      // (lambda and 180 - lambda) differ by under 0.001 degree, far below a stroke width: they share one line, drawn
      // at the mean of the group, which keeps the seven classical lines.
      const decs = zodiacDeclinations(year, leap);
      const groups: { first: number; members: number[] }[] = [];
      for (let k = 0; k < 12; k++) {
        const g = groups.find((x) => Math.abs(decs[x.first]! - decs[k]!) < ZODIAC_MERGE_RAD);
        if (g) g.members.push(k);
        else groups.push({ first: k, members: [k] });
      }
      for (const g of groups) {
        const dec = g.members.reduce((s, k) => s + decs[k]!, 0) / g.members.length;
        const k = g.first;
        push(`zodiac-${Math.round(dec * 1e9)}`, `Sun enters ${ZODIAC_SIGNS[k]!} (ecliptic longitude ${k * 30} deg)`, dec);
      }
    } else if (set === 'months') {
      for (let m = 1; m <= 12; m++) date(m, 21, `21 ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]!}`, `month-${pad2(m)}`);
    } else {
      date(set.month, set.day, `${pad2(set.day)}/${pad2(set.month)}`, `date-${pad2(set.month)}-${pad2(set.day)}`);
    }
  }
  return out;
}

interface AnalemmaSpec {
  base: string;
  kind: 'analemma' | 'noon';
  hourBasis: number;
  civil: boolean;
  longDiffDeg: number;
  branches: 'full' | 'halfYear';
  basis: 'mean' | 'civil';
  tol: number;
  focus: [number, number, number, number];
  capMm: number;
  layer: Layer;
}

/**
 * Analemma of a mean-time (or civil-time) hour: nodus shadow at the Sun's (declination, hour angle) of that clock time through the year.
 * H = 15 deg (N - dst - 12) + (lon - zoneMeridian) + EoT/240, EoT in seconds (conventions.md section 3).
 */
function emitAnalemma(em: Emitter, ctx: DialContext, rows: DateRow[], s: AnalemmaSpec): void {
  const last = rows.length - 1;
  const cuts = new Set<number>([0, last]);
  for (let i = 0; i < last; i++) if (rows[i]!.dst !== rows[i + 1]!.dst) cuts.add(i + 1);
  if (s.branches === 'halfYear') {
    rows.forEach((r, i) => {
      if (r.doy === DOY_JUN21 || r.doy === DOY_DEC21) cuts.add(i);
    });
  }
  const idx = [...cuts].sort((a, b) => a - b);
  for (let c = 0; c + 1 < idx.length; c++) {
    const i0 = idx[c]!;
    const i1 = idx[c + 1]!;
    if (i1 <= i0) continue;
    const mid = rows[Math.floor((i0 + i1) / 2)]!;
    const branch = s.branches === 'halfYear' ? (mid.doy > DOY_JUN21 && mid.doy < DOY_DEC21 ? 'summer' : 'winter') : 'full';
    const dst = rows[i0]!.dst;
    const f = (t: number): Pt | null => {
      const r = rowAt(rows, t);
      const Hdeg = 15 * (s.hourBasis - (s.civil ? dst : 0) - 12) + s.longDiffDeg + r.eot / 240;
      return declinationSamplerFn(ctx, r.dec, Hdeg * D2R, s.capMm);
    };
    const runs = sampleCurve(f, i0, i1, { toleranceMm: s.tol, initialSegments: Math.max(4, (i1 - i0) * 2), focus: s.focus });
    const hours = s.hourBasis;
    const label = s.kind === 'noon' ? `Noon mark: analemma of local mean noon` : `${hhmm(hours)} ${s.basis} time analemma${s.branches === 'halfYear' ? `, ${branch} branch` : ''}${dst ? ' (daylight saving)' : ''}`;
    const prov: Provenance = { kind: s.kind, family: s.kind, label, hours, timeBasis: s.basis, branch, reads: 'nodus' };
    em.polylines(s.layer, `${s.base}-${branch}${dst ? '-dst' : ''}${c}`, prov, runs, { strokeMm: 0.25, tone: 'accent' });
  }
}

function declinationSamplerFn(ctx: DialContext, dec: number, H: number, capMm: number): Pt | null {
  return declinationSampler(ctx, dec, capMm)(H);
}

function emitOutline(em: Emitter, o: OutlineSpec, tol: number): void {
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
    const n = Math.max(24, Math.ceil(Math.PI / Math.acos(Math.max(0, 1 - tol / Math.max(rmax, tol)))));
    pts = [];
    for (let i = 0; i < n; i++) pts.push([o.centerMm[0] + (o.widthMm / 2) * Math.cos((2 * Math.PI * i) / n), o.centerMm[1] + (o.heightMm / 2) * Math.sin((2 * Math.PI * i) / n)]);
  } else {
    pts = o.pointsMm.map((p) => [p[0], p[1]] as Pt);
  }
  em.entities.push({ id: em.uid('outline'), type: 'polyline', layer: 'cut', provenance: prov, points: pts, closed: true, style });
}

function emitBorder(em: Emitter, o: OutlineSpec, off: number, tol: number): void {
  const prov: Provenance = { kind: 'border', label: 'Border line' };
  const style: Style = { strokeMm: 0.3 };
  if (!(off > 0)) return;
  if (o.kind === 'rect') {
    const w = o.widthMm / 2 - off;
    const h = o.heightMm / 2 - off;
    if (w <= 0 || h <= 0) return;
    const [cx, cy] = o.centerMm;
    em.entities.push({ id: em.uid('border'), type: 'polyline', layer: 'engrave', provenance: prov, points: [[cx - w, cy - h], [cx + w, cy - h], [cx + w, cy + h], [cx - w, cy + h]], closed: true, style });
  } else if (o.kind === 'circle') {
    const r = o.diameterMm / 2 - off;
    if (r <= 0) return;
    em.entities.push({ id: em.uid('border'), type: 'circle', layer: 'engrave', provenance: prov, center: [o.centerMm[0], o.centerMm[1]], radiusMm: r, style });
  } else if (o.kind === 'ellipse') {
    const rx = o.widthMm / 2 - off;
    const ry = o.heightMm / 2 - off;
    if (rx <= 0 || ry <= 0) return;
    const n = Math.max(24, Math.ceil(Math.PI / Math.acos(Math.max(0, 1 - tol / Math.max(rx, ry, tol)))));
    const pts: Pt[] = [];
    for (let i = 0; i < n; i++) pts.push([o.centerMm[0] + rx * Math.cos((2 * Math.PI * i) / n), o.centerMm[1] + ry * Math.sin((2 * Math.PI * i) / n)]);
    em.entities.push({ id: em.uid('border'), type: 'polyline', layer: 'engrave', provenance: prov, points: pts, closed: true, style });
  } else {
    const inset = insetPolygon(o.pointsMm.map((p) => [p[0], p[1]] as Pt), off);
    if (inset) em.entities.push({ id: em.uid('border'), type: 'polyline', layer: 'engrave', provenance: prov, points: inset, closed: true, style });
  }
}

/** Mitre inset of a simple polygon by `d` mm; null when a vertex would leave the polygon. */
function insetPolygon(pts: Pt[], d: number): Pt[] | null {
  const n = pts.length;
  if (n < 3) return null;
  let area = 0;
  for (let i = 0; i < n; i++) area += pts[i]![0] * pts[(i + 1) % n]![1] - pts[(i + 1) % n]![0] * pts[i]![1];
  const sg = area >= 0 ? 1 : -1;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n]!;
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % n]!;
    const e1 = norm2([p1[0] - p0[0], p1[1] - p0[1]]);
    const e2 = norm2([p2[0] - p1[0], p2[1] - p1[1]]);
    const n1: V2 = [-e1[1] * sg, e1[0] * sg];
    const n2: V2 = [-e2[1] * sg, e2[0] * sg];
    const bx = n1[0] + n2[0];
    const by = n1[1] + n2[1];
    const den = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    if (den < 1e-9) return null;
    out.push([p1[0] + (d * bx) / den, p1[1] + (d * by) / den]);
  }
  const region: ClipRegion = { kind: 'polygon', points: pts };
  return out.every((p) => pointInRegion(p, region, 0)) ? out : null;
}

function emitFurniture(em: Emitter, ctx: DialContext, doc: DialDocument, bounds: [number, number, number, number]): Omit<RenderInfo, 'region' | 'sizeMm' | 'zoneMeridianDeg' | 'anchors' | 'warnings'> {
  const c = ctx.caster;
  const f = doc.lines.furniture;
  const a = ctx.axisPlane;
  const styleHeightDeg = Math.asin(Math.min(1, Math.abs(a[2]))) * R2D;
  let substyleDir: V2 | null = null;
  if (c.centre && c.styleBase) {
    const dx = c.styleBase[0] - c.centre[0];
    const dy = c.styleBase[1] - c.centre[1];
    substyleDir = Math.hypot(dx, dy) > 1e-12 ? norm2([dx, dy]) : norm2([a[0], a[1]]);
  } else if (c.kind === 'polarStyle') {
    substyleDir = norm2([a[0], a[1]]);
  }
  const showCentre = c.kind === 'polarStyle' && c.centre;
  if (f.centreMark && showCentre) {
    const [x, y] = c.centre!;
    const prov: Provenance = { kind: 'centre', family: 'furniture', label: 'Dial centre' };
    em.polylines('furniture', 'centre-h', prov, [[[x - 2, y], [x + 2, y]]], { strokeMm: 0.3 });
    em.polylines('furniture', 'centre-v', prov, [[[x, y - 2], [x, y + 2]]], { strokeMm: 0.3 });
  }
  if (f.substyleLine && substyleDir && c.kind === 'polarStyle') {
    const o: V2 = c.centre ?? [c.styleBase![0], c.styleBase![1]];
    const far = Math.hypot(bounds[2] - bounds[0], bounds[3] - bounds[1]) + Math.hypot(o[0] - bounds[0], o[1] - bounds[1]) + 1;
    const run: Pt[] = c.centre ? [o, [o[0] + substyleDir[0] * far, o[1] + substyleDir[1] * far]] : [[o[0] - substyleDir[0] * far, o[1] - substyleDir[1] * far], [o[0] + substyleDir[0] * far, o[1] + substyleDir[1] * far]];
    em.polylines('furniture', 'substyle', { kind: 'substyle', family: 'furniture', label: 'Substyle line' }, [run], { strokeMm: 0.2, dash: [3, 1], tone: 'muted' });
  }
  if (f.nodusFoot) {
    const [x, y] = c.foot;
    const prov: Provenance = { kind: 'nodusFoot', family: 'furniture', label: 'Foot of the nodus' };
    em.polylines('furniture', 'foot-h', prov, [[[x - 1.5, y], [x + 1.5, y]]], { strokeMm: 0.25 });
    em.polylines('furniture', 'foot-v', prov, [[[x, y - 1.5], [x, y + 1.5]]], { strokeMm: 0.25 });
  }
  if (f.styleOutline && c.kind === 'polarStyle' && c.styleBase && c.styleDir) {
    const tip: V2 = [c.styleBase[0] + c.styleLengthMm * c.styleDir[0], c.styleBase[1] + c.styleLengthMm * c.styleDir[1]];
    const base: V2 = [c.styleBase[0], c.styleBase[1]];
    const L = Math.hypot(tip[0] - base[0], tip[1] - base[1]);
    const prov: Provenance = { kind: 'style', family: 'furniture', label: 'Style footprint (projection on the plane)' };
    if (c.thicknessMm > 0 && L > 0) {
      const d = norm2([tip[0] - base[0], tip[1] - base[1]]);
      const w = c.thicknessMm / 2;
      const nx = -d[1] * w;
      const ny = d[0] * w;
      em.polylines('furniture', 'style', prov, [[[base[0] + nx, base[1] + ny], [tip[0] + nx, tip[1] + ny], [tip[0] - nx, tip[1] - ny], [base[0] - nx, base[1] - ny], [base[0] + nx, base[1] + ny]]], { strokeMm: 0.3 });
    } else {
      em.polylines('furniture', 'style', prov, [[base, L > 0 ? tip : [base[0] + 1e-3, base[1]]]], { strokeMm: 0.6 });
    }
  }
  return { centreMm: c.centre, styleHeightDeg, substyleDir, styleLengthMm: c.styleLengthMm, nodusFootMm: c.foot };
}
