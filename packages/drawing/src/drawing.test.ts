import { describe, expect, it } from 'vitest';
import { canonicalStringify, checkInvariants, clipPolygonToConvex, clipPolyline, emptyIR, pointInRegion, regionBounds, sampleCurve, segmentIntervals, serializeIR, type ClipRegion, type DrawingIR, type Pt } from './index.ts';

const rect: ClipRegion = { kind: 'rect', minX: -10, minY: -5, maxX: 10, maxY: 5 };
const circle: ClipRegion = { kind: 'circle', cx: 0, cy: 0, r: 10 };
const ellipse: ClipRegion = { kind: 'ellipse', cx: 0, cy: 0, rx: 10, ry: 5 };
const concave: ClipRegion = { kind: 'polygon', points: [[-10, -10], [10, -10], [10, 0], [0, 0], [0, 10], [-10, 10]] };

describe('regions', () => {
  it('bounds', () => {
    expect(regionBounds(rect)).toEqual([-10, -5, 10, 5]);
    expect(regionBounds(circle)).toEqual([-10, -10, 10, 10]);
    expect(regionBounds(ellipse)).toEqual([-10, -5, 10, 5]);
    expect(regionBounds(concave)).toEqual([-10, -10, 10, 10]);
  });
  it('point tests with epsilon on all shapes', () => {
    expect(pointInRegion([10, 5], rect)).toBe(true);
    expect(pointInRegion([10.1, 0], rect, 0.2)).toBe(true);
    expect(pointInRegion([10.5, 0], rect, 0.2)).toBe(false);
    expect(pointInRegion([10, 0], circle)).toBe(true);
    expect(pointInRegion([10.0001, 0], circle, 1e-3)).toBe(true);
    expect(pointInRegion([0, 5], ellipse)).toBe(true);
    expect(pointInRegion([0, 5 + 1e-9], ellipse, 1e-6)).toBe(true);
    expect(pointInRegion([0, 5.5], ellipse, 1e-6)).toBe(false);
    expect(pointInRegion([5, 5], concave)).toBe(false);
    expect(pointInRegion([-5, 5], concave)).toBe(true);
    expect(pointInRegion([5.0000001, 5], concave, 1e-3)).toBe(false);
    expect(pointInRegion([0.0000001, 5], concave, 1e-3)).toBe(true);
  });
});

describe('segment and polyline clipping', () => {
  it('rect: Liang-Barsky cases', () => {
    expect(segmentIntervals([-20, 0], [20, 0], rect)).toEqual([[0.25, 0.75]]);
    expect(segmentIntervals([-20, 10], [20, 10], rect)).toEqual([]);
    expect(segmentIntervals([0, -20], [0, -20], rect)).toEqual([]);
    expect(segmentIntervals([0, 0], [0, 0], rect)).toEqual([[0, 1]]);
    expect(segmentIntervals([-20, 0], [-15, 0], rect)).toEqual([]);
    expect(segmentIntervals([-20, 20], [20, -20], rect)).toEqual([[0.375, 0.625]]);
  });
  it('circle and ellipse: quadratic cases', () => {
    const iv = segmentIntervals([-20, 0], [20, 0], circle);
    expect(iv[0]![0]).toBeCloseTo(0.25, 12);
    expect(iv[0]![1]).toBeCloseTo(0.75, 12);
    expect(segmentIntervals([-20, 20], [20, 20], circle)).toEqual([]);
    expect(segmentIntervals([0, 0], [0, 0], circle)).toEqual([[0, 1]]);
    expect(segmentIntervals([20, 20], [20, 20], circle)).toEqual([]);
    expect(segmentIntervals([-20, 0], [-15, 0], circle)).toEqual([]);
    const ie = segmentIntervals([0, -20], [0, 20], ellipse);
    expect(ie[0]![0]).toBeCloseTo(0.375, 12);
  });
  it('polygon: concave region splits a segment into two pieces', () => {
    const iv = segmentIntervals([-20, 5], [20, 5], concave);
    expect(iv).toHaveLength(1);
    expect(iv[0]![0]).toBeCloseTo(0.25, 12);
    expect(iv[0]![1]).toBeCloseTo(0.5, 12);
    const two = segmentIntervals([-20, -2], [20, 2], { kind: 'polygon', points: [[-10, -10], [10, -10], [10, 10], [5, 0], [-5, 0], [-10, 10]] });
    expect(two.length).toBe(2);
    expect(segmentIntervals([5, 5], [20, 5], concave)).toEqual([]);
    // collinear with an edge
    expect(segmentIntervals([-20, -10], [20, -10], concave).length).toBeLessThanOrEqual(1);
  });
  it('clipPolyline joins pieces through vertices and splits at exits', () => {
    const pl: Pt[] = [[-20, 0], [0, 0], [0, 20], [0, 2], [5, 2]];
    const out = clipPolyline(pl, rect);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual([[-10, 0], [0, 0], [0, 5]]);
    expect(out[1]![0]).toEqual([0, 5]);
    expect(out[1]![out[1]!.length - 1]).toEqual([5, 2]);
    expect(clipPolyline([[30, 30], [40, 40]], rect)).toEqual([]);
    expect(clipPolyline([[1, 1]], rect)).toEqual([]);
    expect(clipPolyline([[0, 0], [1, 1], [2, 0]], rect)).toEqual([[[0, 0], [1, 1], [2, 0]]]);
    // degenerate zero-length segment inside
    expect(clipPolyline([[0, 0], [0, 0]], rect)).toEqual([[[0, 0], [0, 0]]]);
  });
  it('every clipped point lies inside, for random segments on every shape', () => {
    let s = 7;
    const rnd = (): number => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 60 - 30;
    for (const region of [rect, circle, ellipse, concave]) {
      for (let i = 0; i < 500; i++) {
        const pl: Pt[] = [[rnd(), rnd()], [rnd(), rnd()], [rnd(), rnd()]];
        for (const piece of clipPolyline(pl, region)) for (const p of piece) expect(pointInRegion(p, region, 1e-9)).toBe(true);
      }
    }
  });
  it('Sutherland-Hodgman clips a polygon to a convex polygon, either orientation', () => {
    const sq: Pt[] = [[-5, -5], [5, -5], [5, 5], [-5, 5]];
    const subject: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const out = clipPolygonToConvex(subject, sq);
    expect(out).toHaveLength(4);
    expect(Math.max(...out.map((p) => p[0]))).toBeCloseTo(5, 12);
    const cw = clipPolygonToConvex(subject, [...sq].reverse());
    expect(cw).toHaveLength(4);
    expect(clipPolygonToConvex([[20, 20], [30, 20], [30, 30]], sq)).toEqual([]);
  });
});

describe('clipping a segment whose far end is millions of times the radius away', () => {
  it('circle and ellipse: the cut points lie on the boundary and on the line (no cancellation)', () => {
    for (const region of [circle, ellipse, { kind: 'circle', cx: 40, cy: -25, r: 150 } as ClipRegion]) {
      for (const far of [1e4, 1e7, 3e10]) {
        for (const ang of [-2.7, -0.13, 0.9, 2.2]) {
          const dir: Pt = [Math.cos(ang), Math.sin(ang)];
          const a: Pt = [dir[0] * far, dir[1] * far];
          const b: Pt = [dir[0] * 3.2, dir[1] * 3.2]; // inside every region above
          const pieces = clipPolyline([a, b], region);
          expect(pieces.length).toBe(1);
          const cut = pieces[0]![0]!;
          // On the line through a and b to 1e-5 mm (the unavoidable rounding of a position 3e10 mm away is about 5e-6 mm).
          expect(Math.abs(cut[0] * dir[1] - cut[1] * dir[0])).toBeLessThan(1e-5);
          expect(pointInRegion(cut, region, 1e-4)).toBe(true);
          expect(pointInRegion([cut[0] + dir[0] * 1e-3, cut[1] + dir[1] * 1e-3], region, 0)).toBe(false);
        }
      }
    }
  });
});

describe('adaptive sampling', () => {
  it('meets the stated tolerance on a circle and uses few points on a line', () => {
    const f = (t: number): Pt => [100 * Math.cos(t), 100 * Math.sin(t)];
    const runs = sampleCurve(f, 0, Math.PI, { toleranceMm: 0.01, initialSegments: 8 });
    expect(runs).toHaveLength(1);
    const pts = runs[0]!;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      expect(100 - Math.hypot(mid[0], mid[1])).toBeLessThanOrEqual(0.01 * 1.0001);
    }
    const line = sampleCurve((t) => [t, 2 * t], 0, 10, { toleranceMm: 0.01, initialSegments: 4 });
    expect(line[0]).toHaveLength(5);
  });
  it('splits at undefined samples and locates the boundary by bisection', () => {
    const f = (t: number): Pt | null => (t > 2 && t < 7 ? [t, 0] : null);
    const runs = sampleCurve(f, 0, 10, { toleranceMm: 0.01, initialSegments: 10 });
    expect(runs).toHaveLength(1);
    expect(runs[0]![0]![0]).toBeGreaterThan(2);
    expect(runs[0]![0]![0]).toBeLessThan(2.0001);
    expect(runs[0]![runs[0]!.length - 1]![0]).toBeGreaterThan(6.9999);
    const gap = sampleCurve((t) => (t > 4 && t < 6 ? null : [t, 0]), 0, 10, { toleranceMm: 0.01, initialSegments: 10 });
    expect(gap).toHaveLength(2);
    expect(sampleCurve(() => null, 0, 1, { toleranceMm: 0.1 })).toEqual([]);
  });
  it('does not refine segments away from the focus box', () => {
    let calls = 0;
    const f = (t: number): Pt => {
      calls++;
      return [1000 + 50 * Math.cos(t), 1000 + 50 * Math.sin(t)];
    };
    sampleCurve(f, 0, 6.28, { toleranceMm: 0.001, initialSegments: 8, focus: [-10, -10, 10, 10] });
    expect(calls).toBe(9);
    calls = 0;
    sampleCurve(f, 0, 6.28, { toleranceMm: 0.001, initialSegments: 8, maxDepth: 3 });
    expect(calls).toBeGreaterThan(9);
  });
});

describe('invariants checker', () => {
  const good: DrawingIR = {
    version: 1, bounds: [-10, -5, 10, 5],
    entities: [
      { id: 'a', type: 'polyline', layer: 'hours', provenance: { kind: 'hour', label: 'x', hourAngleDeg: 3 }, points: [[0, 0], [1, 1]], style: { strokeMm: 0.2, dash: [1, 1] } },
      { id: 'b', type: 'circle', layer: 'furniture', provenance: { kind: 'c', label: 'c' }, center: [0, 0], radiusMm: 1 },
      { id: 'c', type: 'text', layer: 'text', provenance: { kind: 't', label: 't' }, position: [0, 0], text: 'XII', heightMm: 5 },
    ],
  };
  it('accepts a good IR and the empty IR', () => {
    expect(checkInvariants(good, rect)).toEqual([]);
    expect(checkInvariants(good)).toEqual([]);
    expect(checkInvariants({ ...emptyIR(), bounds: [0, 0, 0, 0] })).toEqual([]);
  });
  it('reports every class of violation', () => {
    const bad = {
      version: 2, bounds: [0, NaN, 1, 1],
      entities: [
        { id: 'a', type: 'polyline', layer: 'hours', provenance: { kind: '', label: '' }, points: [[0, 0]] },
        { id: 'a', type: 'polyline', layer: 'hours', provenance: { kind: 'k', label: 'l', hourAngleDeg: Infinity }, points: [[0, 0], [NaN, 1]] },
        { id: '', type: 'polyline', layer: 'hours', provenance: { kind: 'k', label: 'l' }, points: [[0, 0], [100, 1]], style: { strokeMm: -1, dash: [-1] } },
        { id: 'd', type: 'circle', layer: 'hours', provenance: { kind: 'k', label: 'l' }, center: [0, 0], radiusMm: 0 },
        { id: 'e', type: 'circle', layer: 'hours', provenance: { kind: 'k', label: 'l' }, center: [50, 0], radiusMm: 1 },
        { id: 'f', type: 'text', layer: 'text', provenance: { kind: 'k', label: 'l' }, position: [0, 0], text: '', heightMm: 5 },
        { id: 'g', type: 'text', layer: 'text', provenance: { kind: 'k', label: 'l' }, position: [0, 0], text: 'a', heightMm: -1 },
        { id: 'h', type: 'text', layer: 'text', provenance: undefined, position: [99, 0], text: 'a', heightMm: 1 },
      ],
    } as unknown as DrawingIR;
    const codes = new Set(checkInvariants(bad, rect).map((v) => v.code));
    for (const c of ['version', 'bounds', 'id', 'provenance', 'finite', 'outside', 'shape', 'style']) expect(codes.has(c as never)).toBe(true);
    expect(checkInvariants(bad, rect, { skipInsideLayers: ['hours', 'text'] }).some((v) => v.code === 'outside')).toBe(false);
  });
});

describe('canonical serialisation', () => {
  it('sorts keys, normalises -0, drops undefined, rejects non-finite', () => {
    expect(canonicalStringify({ b: 1, a: [2, { d: -0, c: undefined }] })).toBe('{"a":[2,{"d":0}],"b":1}');
    expect(canonicalStringify([undefined, null, true, false, 'x"y'])).toBe('[null,null,true,false,"x\\"y"]');
    expect(() => canonicalStringify(NaN)).toThrow();
    expect(() => canonicalStringify(() => 1)).toThrow();
    expect(serializeIR(emptyIR())).toBe('{"bounds":[0,0,0,0],"entities":[],"version":1}');
    const a: DrawingIR = { version: 1, bounds: [0, 0, 1, 1], entities: [{ id: 'x', type: 'polyline', layer: 'hours', provenance: { label: 'l', kind: 'k' }, points: [[0.1, 0.2], [0.3, 0.4]] }] };
    const b: DrawingIR = { entities: [{ points: [[0.1, 0.2], [0.3, 0.4]], provenance: { kind: 'k', label: 'l' }, layer: 'hours', type: 'polyline', id: 'x' }], bounds: [0, 0, 1, 1], version: 1 };
    expect(serializeIR(a)).toBe(serializeIR(b));
  });
});
