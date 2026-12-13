/**
 * Option lines.hours.hideOutsideSolstices: each hour line (and every subdivision line) is drawn only between the two solstice declination
 * curves. Docs: docs/DECISIONS.md 2026-12-13 "Hour lines stopped at the solstice curves".
 *
 * ORACLE. The expected end points are written here by hand from docs/conventions.md and share no code with general.ts or render.ts:
 *   section 5: n = (sin t sin An, sin t cos An, cos t), v = (-cos t sin An, -cos t cos An, sin t), u = v x n;
 *   section 4: s = (-cos d sin H, sin d cos p - cos d sin p cos H, sin p sin d + cos p cos d cos H);
 *   section 7: s' = (s.u, s.v, s.n), shadow of a nodus (xn, yn, zn): P = (xn - zn s'x / s'z, yn - zn s'y / s'z), lit when s'z > 0 and s_up > 0;
 *   style direction: the polar axis a = (0, cos p, sin p) in plane axes, flipped when a'z < 0; nodus = base + along x direction.
 * The two solstice declinations come from the astronomy kernel's public API (21 June and 21 December of the epoch year, as the solstice lines),
 * and a second test proves that the ends lie on the solstice curves that are drawn. Tolerances: END_TOL_MM = 1e-6 mm for an end point
 * against the oracle (double rounding of shadows of a few hundred mm), CURVE_TOL_MM = 0.05 mm for the distance of an end to the drawn
 * solstice polyline (that polyline is sampled to 0.02 mm), LINE_TOL = 1e-7 relative for collinearity.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { DialDocument } from '@adlucem/document';
import type { Entity } from '@adlucem/drawing';
import { checkInvariants } from '@adlucem/drawing';
import { declinationAndEotForDate } from '@adlucem/astro';
import { outlineRegion, render, renderDetailed } from './index.ts';
import { baseDoc } from '../test/helpers.ts';

type Poly = Extract<Entity, { type: 'polyline' }>;
type P2 = [number, number];
const D2R = Math.PI / 180;
const END_TOL_MM = 1e-6;
const CURVE_TOL_MM = 0.05;
const LINE_TOL = 1e-7;

// ---------------------------------------------------------------- independent oracle
const cross = (a: number[], b: number[]): number[] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const dot = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

interface Oracle {
  /** Shadow P(H, dec) of the nodus, or null when the Sun is down or behind the plane; `sz` is s'z (grazing margin). */
  shadow(Hdeg: number, decRad: number): { p: P2; sz: number; up: number } | null;
  /** Unit direction w = n x b of the thickness of a polar style, plane axes (null when none). */
  w: P2 | null;
}

function oracleOf(doc: DialDocument): Oracle {
  const p = doc.place.latitudeDeg * D2R;
  const A = doc.plane.normalAzimuthDeg * D2R;
  const t = doc.plane.tiltDeg * D2R;
  expect(doc.plane.rotationDeg ?? 0).toBe(0);
  const n = [Math.sin(t) * Math.sin(A), Math.sin(t) * Math.cos(A), Math.cos(t)];
  const v = [-Math.cos(t) * Math.sin(A), -Math.cos(t) * Math.cos(A), Math.sin(t)];
  const u = cross(v, n);
  const axis = [0, Math.cos(p), Math.sin(p)];
  const ap = [dot(axis, u), dot(axis, v), dot(axis, n)];
  const c = doc.caster;
  let nodus: number[];
  let w: P2 | null = null;
  if (c.kind === 'polarStyle') {
    const sg = ap[2]! < -1e-9 ? -1 : 1;
    const d = ap.map((x) => x * sg);
    nodus = [c.footMm[0] + c.nodusAlongStyleMm * d[0]!, c.footMm[1] + c.nodusAlongStyleMm * d[1]!, c.standOffMm + c.nodusAlongStyleMm * d[2]!];
    const l = Math.hypot(d[0]!, d[1]!);
    if (l > 1e-9) w = [-d[1]! / l, d[0]! / l];
  } else if (c.kind === 'perpendicular') nodus = [c.footMm[0], c.footMm[1], c.heightMm];
  else nodus = [c.positionMm[0], c.positionMm[1], c.positionMm[2]];
  return {
    w,
    shadow(Hdeg, dec) {
      const H = Hdeg * D2R;
      const s = [-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(p) - Math.cos(dec) * Math.sin(p) * Math.cos(H), Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H)];
      const sp = [dot(s, u), dot(s, v), dot(s, n)];
      if (!(s[2]! > 0) || !(sp[2]! > 1e-9)) return null;
      return { p: [nodus[0]! - (nodus[2]! * sp[0]!) / sp[2]!, nodus[1]! - (nodus[2]! * sp[1]!) / sp[2]!], sz: sp[2]!, up: s[2]! };
    },
  };
}

// ---------------------------------------------------------------- scenarios
interface Scenario { name: string; doc: DialDocument; minChecked: number }

const BIG = { kind: 'rect', widthMm: 6000, heightMm: 6000, centerMm: [0, 0] } as const;
const STYLE = { kind: 'polarStyle', footMm: [0, 0], standOffMm: 0, nodusAlongStyleMm: 120 } as const;

function scenario(name: string, over: Parameters<typeof baseDoc>[0], minChecked: number, tweak?: (d: DialDocument) => void): Scenario {
  const d = baseDoc({ outline: BIG, caster: STYLE, ...over });
  d.lines.hours = { enabled: true, firstHour: 6, lastHour: 18, stepMinutes: 30, longitudeCorrected: false };
  d.lines.declination = { enabled: true, sets: ['solstices'] };
  tweak?.(d);
  return { name, doc: d, minChecked };
}

const SCENARIOS: Scenario[] = [
  scenario('horizontal, Lyon 45.76 N (polar style)', { lat: 45.76, An: 180, tau: 0 }, 12),
  scenario('horizontal, Sydney 33.87 S (polar style)', { lat: -33.87, An: 0, tau: 0 }, 12),
  scenario('vertical south, Lyon', { lat: 45.76, An: 180, tau: 90 }, 8),
  scenario('declining wall, Lyon, 30 degrees west', { lat: 45.76, An: 210, tau: 90 }, 8),
  scenario('inclined declining plane, Lyon, 20 degrees reclined', { lat: 45.76, An: 210, tau: 70 }, 8),
  scenario('declining wall, perpendicular gnomon', { lat: 45.76, An: 210, tau: 90, caster: { kind: 'perpendicular', footMm: [20, -30], heightMm: 90 } }, 8),
  scenario('inclined plane, free nodus', { lat: 45.76, An: 150, tau: 70, caster: { kind: 'nodus', positionMm: [-25, 40, 70] } }, 8),
  scenario('horizontal, thick polar style (6 mm), Lyon', { lat: 45.76, An: 180, tau: 0, caster: { ...STYLE, thicknessMm: 6 } }, 12),
  scenario('polar plane (parallel to the axis), polar style stood off', { lat: 45.76, An: 180, tau: 45.76, caster: { kind: 'polarStyle', footMm: [0, 0], standOffMm: 60, nodusAlongStyleMm: 120 } }, 4),
  scenario('equatorial plane, style along the axis', { lat: 45.76, An: 0, tau: 90 - 45.76, caster: { kind: 'polarStyle', footMm: [0, 0], standOffMm: 0, nodusAlongStyleMm: 60 } }, 4),
  scenario('meridian plane, perpendicular gnomon', { lat: 45.76, An: 90, tau: 90, caster: { kind: 'perpendicular', footMm: [0, 0], heightMm: 80 } }, 2),
];

const hourLines = (ir: { entities: Entity[] }): Poly[] => ir.entities.filter((e): e is Poly => e.type === 'polyline' && e.provenance.kind === 'hour');
const byId = (es: Poly[]): Map<string, Poly> => new Map(es.map((e) => [e.id, e]));

/** The two solstice declinations of the epoch year, from the astronomy kernel's public API (the source the solstice lines are drawn from), radians. */
function solsticeDecs(doc: DialDocument): { jun: number; dec: number } {
  const at = (m: number, d: number): number => declinationAndEotForDate(doc.time.epochYear, m, d, doc.time.leapCycleMean ? 'leapCycleMean' : 'noonUtc').declinationRad;
  return { jun: at(6, 21), dec: at(12, 21) };
}

const withOption = (d: DialDocument, on: boolean | undefined): DialDocument => {
  const c = structuredClone(d);
  if (on !== undefined) c.lines.hours.hideOutsideSolstices = on;
  return c;
};

function distToPolyline(p: P2, pts: [number, number][]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy;
    const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return best;
}

/** p lies on the line a-b (relative tolerance LINE_TOL of the larger of 1 and the coordinates) and between a and b. */
function onSegment(p: P2, a: P2, b: P2): { dist: number; t: number; scale: number } {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = Math.hypot(dx, dy);
  const dist = Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / L;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (L * L);
  return { dist, t, scale: Math.max(1, Math.abs(p[0]), Math.abs(p[1]), Math.abs(a[0]), Math.abs(a[1]), Math.abs(b[0]), Math.abs(b[1])) };
}

describe('hideOutsideSolstices: end points against an independent oracle', () => {
  for (const sc of SCENARIOS) {
    it(`${sc.name}: each cut hour line runs from the tip at the winter solstice declination to the tip at the summer one, collinear with the full line`, () => {
      const off = render(withOption(sc.doc, undefined));
      const on = render(withOption(sc.doc, true));
      const { jun, dec } = solsticeDecs(sc.doc);
      const oracle = oracleOf(sc.doc);
      const offLines = byId(hourLines(off));
      const onLines = hourLines(on);
      expect(onLines.length).toBeGreaterThan(0);
      // Nothing appears and the order is kept. A line may disappear only when no point of its solstice band lies on the plate (checked below).
      const offIds = [...offLines.keys()];
      expect(onLines.map((e) => e.id)).toEqual(offIds.filter((id) => onLines.some((e) => e.id === id)));
      const half = (sc.doc.outline.kind === 'rect' ? sc.doc.outline.widthMm : 0) / 2;
      for (const id of offIds.filter((i) => !onLines.some((e) => e.id === i))) {
        const H = offLines.get(id)!.provenance.hourAngleDeg as number;
        for (let k = 0; k <= 2000; k++) {
          const t = oracle.shadow(H, Math.min(jun, dec) + ((Math.max(jun, dec) - Math.min(jun, dec)) * k) / 2000);
          if (t) expect(Math.max(Math.abs(t.p[0]), Math.abs(t.p[1])), `${id} dropped but its band reaches the plate`).toBeGreaterThan(half);
        }
      }
      let checked = 0;
      for (const e of onLines) {
        const full = offLines.get(e.id)!;
        expect(e.layer).toBe(full.layer);
        expect(e.style).toEqual(full.style);
        expect(e.provenance).toEqual(full.provenance);
        for (const q of e.points) expect(Number.isFinite(q[0]) && Number.isFinite(q[1])).toBe(true);
        expect(e.points.length).toBeGreaterThanOrEqual(2);
        // Sub-segment of the full line, collinear with it.
        const fa = full.points[0]!, fb = full.points[full.points.length - 1]!;
        for (const q of e.points) {
          const r = onSegment(q, fa, fb);
          expect(r.dist, `${e.id} collinear`).toBeLessThanOrEqual(LINE_TOL * r.scale);
          expect(r.t, `${e.id} inside the full line`).toBeGreaterThanOrEqual(-LINE_TOL);
          expect(r.t, `${e.id} inside the full line`).toBeLessThanOrEqual(1 + LINE_TOL);
        }
        // Each tip that is well inside the lit range (Sun at least 3 degrees up, face at least 3 degrees from grazing) is an end of the
        // line. An end fixed by the horizon or by the grazing limit is a limit, not a position: the property test covers those.
        const H = full.provenance.hourAngleDeg as number;
        const side = full.provenance.readingEdge === 'plus' ? 1 : full.provenance.readingEdge === 'minus' ? -1 : 0;
        const thick = (sc.doc.caster.kind === 'polarStyle' ? sc.doc.caster.thicknessMm ?? 0 : 0) / 2;
        const off2: P2 = oracle.w && side !== 0 ? [oracle.w[0] * side * thick, oracle.w[1] * side * thick] : [0, 0];
        const ends = [e.points[0]!, e.points[e.points.length - 1]!];
        expect(e.points.length).toBe(2);
        for (const decl of [jun, dec]) {
          const tip = oracle.shadow(H, decl);
          if (!tip || tip.sz < 0.05 || tip.up < 0.05) continue;
          const want: P2 = [tip.p[0] + off2[0], tip.p[1] + off2[1]];
          const d = Math.min(...ends.map((q) => Math.hypot(q[0] - want[0], q[1] - want[1])));
          expect(d, `${e.id} tip at declination ${(decl / D2R).toFixed(2)}`).toBeLessThanOrEqual(END_TOL_MM);
          checked++;
        }
      }
      expect(checked, 'tips compared with the oracle').toBeGreaterThanOrEqual(sc.minChecked);
    });

    it(`${sc.name}: the ends lie on the drawn solstice curves (centre line of the style or nodus)`, () => {
      const on = render(withOption(sc.doc, true));
      const curves = ['decl-solstice-jun', 'decl-solstice-dec'].map((id) => on.entities.filter((x): x is Poly => x.type === 'polyline' && (x.id === id || x.id.startsWith(`${id}.`))));
      const oracle = oracleOf(sc.doc);
      const thick = sc.doc.caster.kind === 'polarStyle' ? (sc.doc.caster.thicknessMm ?? 0) / 2 : 0;
      let near = 0;
      for (const e of hourLines(on)) {
        const side = e.provenance.readingEdge === 'plus' ? 1 : e.provenance.readingEdge === 'minus' ? -1 : 0;
        const off2: P2 = oracle.w && side !== 0 ? [oracle.w[0] * side * thick, oracle.w[1] * side * thick] : [0, 0];
        for (const q of [e.points[0]!, e.points[e.points.length - 1]!]) {
          const c: P2 = [q[0] - off2[0], q[1] - off2[1]];
          const d = Math.min(...curves.flat().map((cv) => distToPolyline(c, cv.points)));
          if (d <= CURVE_TOL_MM) near++;
        }
      }
      // At least the ends that the oracle test checks sit on a drawn curve (the far lit-limit ends sit on no curve by design).
      expect(near).toBeGreaterThanOrEqual(sc.minChecked * 2 - 2);
    });
  }
});

describe('hideOutsideSolstices: option off is today\'s drawing, byte for byte', () => {
  for (const sc of SCENARIOS) {
    it(`${sc.name}: absent, false and the pre-change document give deep-equal IR`, () => {
      const a = render(withOption(sc.doc, undefined));
      const b = render(withOption(sc.doc, false));
      expect(b).toEqual(a);
      expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    });
  }
});

describe('hideOutsideSolstices: independent of the solstice lines being drawn', () => {
  it('cuts the same hour lines whether or not the declination lines are shown', () => {
    for (const sc of SCENARIOS.slice(0, 5)) {
      const shown = hourLines(render(withOption(sc.doc, true)));
      const d2 = withOption(sc.doc, true);
      d2.lines.declination = { enabled: false, sets: [] };
      const hidden = hourLines(render(d2));
      expect(hidden.map((e) => ({ id: e.id, points: e.points }))).toEqual(shown.map((e) => ({ id: e.id, points: e.points })));
    }
  });
});

describe('hideOutsideSolstices: lines never lit inside the band keep the existing rule', () => {
  it('draws nothing where the full line is not drawn, and the full line where the band is missed (no NaN, no empty entity)', () => {
    // Hour lines of a horizontal dial at 80 N with a very wide hour range: many are never lit at all.
    const d = baseDoc({ lat: 80, An: 180, tau: 0, outline: BIG, caster: STYLE });
    d.lines.hours = { enabled: true, firstHour: 0, lastHour: 24, stepMinutes: 60, longitudeCorrected: false };
    d.lines.declination = { enabled: true, sets: ['solstices'] };
    const off = byId(hourLines(render(withOption(d, undefined))));
    const on = hourLines(render(withOption(d, true)));
    expect(on.map((e) => e.id)).toEqual([...off.keys()]);
    for (const e of on) {
      expect(e.points.length).toBeGreaterThanOrEqual(2);
      expect(e.points.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]))).toBe(true);
      const len = Math.hypot(e.points[e.points.length - 1]![0] - e.points[0]![0], e.points[e.points.length - 1]![1] - e.points[0]![1]);
      expect(len).toBeGreaterThan(0);
    }
  });
});

describe('hideOutsideSolstices: numerals', () => {
  it('stand beyond the cut outer end of their line, not on it, and every numeral sits inside the outline', () => {
    const d = baseDoc({ lat: 45.76, An: 180, tau: 90, outline: { kind: 'rect', widthMm: 700, heightMm: 700, centerMm: [0, -300] }, caster: STYLE });
    d.lines.hours = { enabled: true, firstHour: 8, lastHour: 16, stepMinutes: 60, longitudeCorrected: false };
    d.layout.numerals = { enabled: true, style: 'arabic', heightMm: 12 };
    const { ir, info } = renderDetailed(withOption(d, true));
    expect(checkInvariants(ir, outlineRegion(d.outline))).toEqual([]);
    expect(info.anchors.length).toBeGreaterThanOrEqual(7);
    const lines = byId(hourLines(ir));
    for (const a of info.anchors) {
      const e = lines.get(`hour-${String(Math.floor(a.hours)).padStart(2, '0')}:00`)!;
      const centre: P2 = info.centreMm!;
      const far = [e.points[0]!, e.points[e.points.length - 1]!].sort((p, q) => Math.hypot(q[0] - centre[0], q[1] - centre[1]) - Math.hypot(p[0] - centre[0], p[1] - centre[1]))[0]!;
      // The numeral box (centred, 0.2 h below to h above the position) does not contain the end of its line.
      const w = a.widthMm / 2;
      const inside = far[0] > a.positionMm[0] - w && far[0] < a.positionMm[0] + w && far[1] > a.positionMm[1] - 0.2 * a.heightMm && far[1] < a.positionMm[1] + a.heightMm;
      expect(inside, `numeral ${a.text} keeps clear of its line end`).toBe(false);
      // and it is next to it: within three numeral heights of the end.
      expect(Math.hypot(far[0] - a.positionMm[0], far[1] - a.positionMm[1])).toBeLessThanOrEqual(3 * a.heightMm + 20);
    }
  });
});

describe('hideOutsideSolstices: numerals keep clear of the drawn solstice curves', () => {
  for (const [name, over] of [
    ['horizontal, Lyon', { lat: 45.76, An: 180, tau: 0 }],
    ['declining wall, Lyon', { lat: 45.76, An: 210, tau: 90 }],
  ] as const) {
    it(name, () => {
      const d = baseDoc({ ...over, outline: { kind: 'rect', widthMm: 500, heightMm: 500, centerMm: [0, over.tau === 0 ? 100 : -150] }, caster: { ...STYLE, nodusAlongStyleMm: 60 } });
      d.lines.hours = { enabled: true, firstHour: 7, lastHour: 17, stepMinutes: 30, longitudeCorrected: false };
      d.lines.declination = { enabled: true, sets: ['solstices'] };
      d.layout.numerals = { enabled: true, style: 'roman', heightMm: 12 };
      d.layout.border = { enabled: true, offsetMm: 5 };
      d.lines.hours.hideOutsideSolstices = true;
      const { ir, info } = renderDetailed(d);
      const curves = ir.entities.filter((e): e is Poly => e.type === 'polyline' && e.id.startsWith('decl-solstice'));
      expect(curves.length).toBeGreaterThanOrEqual(2);
      expect(info.anchors.length).toBeGreaterThanOrEqual(6);
      for (const a of info.anchors) {
        const w = a.widthMm / 2;
        const box: [number, number, number, number] = [a.positionMm[0] - w, a.positionMm[1] - 0.2 * a.heightMm, a.positionMm[0] + w, a.positionMm[1] + a.heightMm];
        // sample every curve finely and require that no sample lies strictly inside the box
        for (const c of curves) {
          for (let i = 0; i + 1 < c.points.length; i++) {
            const p0 = c.points[i]!, p1 = c.points[i + 1]!;
            for (let k = 0; k <= 20; k++) {
              const x = p0[0] + ((p1[0] - p0[0]) * k) / 20, y = p0[1] + ((p1[1] - p0[1]) * k) / 20;
              expect(x > box[0] && x < box[2] && y > box[1] && y < box[3], `numeral ${a.text} sits on a solstice curve at ${x.toFixed(1)}, ${y.toFixed(1)}`).toBe(false);
            }
          }
        }
      }
    });
  }
});

describe('hideOutsideSolstices: property test over random places, planes and hours', () => {
  const arbCase = fc.record({
    lat: fc.double({ min: -80, max: 80, noNaN: true }),
    An: fc.double({ min: 0, max: 360, noNaN: true, maxExcluded: true }),
    tau: fc.double({ min: 0, max: 180, noNaN: true }),
    caster: fc.constantFrom('polar', 'perpendicular', 'nodus', 'thick'),
    first: fc.integer({ min: 3, max: 11 }),
    step: fc.constantFrom(60, 30, 20, 15),
  });
  it('never NaN, ends inside the full line, ids and styles unchanged, option off identical', () => {
    fc.assert(
      fc.property(arbCase, (c) => {
        const caster: DialDocument['caster'] =
          c.caster === 'perpendicular' ? { kind: 'perpendicular', footMm: [10, 15], heightMm: 70 }
          : c.caster === 'nodus' ? { kind: 'nodus', positionMm: [-12, 20, 55] }
          : c.caster === 'thick' ? { ...STYLE, nodusAlongStyleMm: 80, thicknessMm: 4 } : { ...STYLE, nodusAlongStyleMm: 80 };
        const d = baseDoc({ lat: c.lat, An: c.An, tau: c.tau, outline: { kind: 'rect', widthMm: 2000, heightMm: 2000, centerMm: [0, 0] }, caster });
        d.lines.hours = { enabled: true, firstHour: c.first, lastHour: c.first + 8, stepMinutes: c.step, longitudeCorrected: false };
        d.lines.declination = { enabled: true, sets: ['solstices'] };
        const absent = render(d);
        expect(render(withOption(d, false))).toEqual(absent);
        const on = render(withOption(d, true));
        const full = byId(hourLines(absent));
        const cut = hourLines(on);
        expect(cut.map((e) => e.id)).toEqual([...full.keys()]);
        for (const e of cut) {
          const f = full.get(e.id)!;
          expect(e.layer).toBe(f.layer);
          expect(e.style).toEqual(f.style);
          expect(e.points.length).toBeGreaterThanOrEqual(2);
          for (const q of e.points) expect(Number.isFinite(q[0]) && Number.isFinite(q[1])).toBe(true);
          const fa = f.points[0]!, fb = f.points[f.points.length - 1]!;
          for (const q of e.points) {
            const r = onSegment(q, fa, fb);
            // Relative tolerance 1e-6: a shadow near the horizon is hundreds of metres away and ill-conditioned.
            expect(r.dist).toBeLessThanOrEqual(1e-6 * r.scale);
            expect(r.t).toBeGreaterThanOrEqual(-1e-6);
            expect(r.t).toBeLessThanOrEqual(1 + 1e-6);
          }
        }
      }),
      { numRuns: 150, seed: 20261213 },
    );
  });
});
