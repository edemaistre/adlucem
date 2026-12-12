/**
 * Adaptive sampling of parametric curves with a stated tolerance in millimetres.
 * The curve is sampled on a uniform grid, then every segment is bisected while the midpoint of the
 * curve deviates from the chord by more than `toleranceMm`. Segments whose bounding box misses the
 * `focus` box (the receiver outline) are not refined, because they are discarded by clipping.
 */
import type { Pt } from './clip.ts';

export interface SampleOptions {
  /** Maximum distance in mm between the curve midpoint of a segment and its chord. */
  toleranceMm: number;
  /** Number of uniform parameter intervals before refinement. Default 32. */
  initialSegments?: number;
  /** Maximum bisection depth per initial interval. Default 14. */
  maxDepth?: number;
  /** Only segments touching this box [minX, minY, maxX, maxY] are refined. */
  focus?: [number, number, number, number];
}

function distToChord(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  if (l === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  return Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / l;
}

/**
 * Sample f on [t0, t1]. f returns null where the curve is undefined or not visible; the result is
 * split into runs at those places, and the boundary between defined and undefined is located by bisection.
 */
export function sampleCurve(f: (t: number) => Pt | null, t0: number, t1: number, opts: SampleOptions): Pt[][] {
  const n = Math.max(2, opts.initialSegments ?? 32);
  const maxDepth = opts.maxDepth ?? 14;
  const tol = opts.toleranceMm;
  const focus = opts.focus;
  const ts: number[] = [];
  const ps: (Pt | null)[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i === n ? t1 : t0 + ((t1 - t0) * i) / n;
    ts.push(t);
    ps.push(f(t));
  }
  const touches = (a: Pt, b: Pt): boolean => {
    if (!focus) return true;
    return !(Math.max(a[0], b[0]) < focus[0] - tol || Math.min(a[0], b[0]) > focus[2] + tol || Math.max(a[1], b[1]) < focus[1] - tol || Math.min(a[1], b[1]) > focus[3] + tol);
  };
  const refine = (ta: number, pa: Pt, tb: number, pb: Pt, depth: number, out: Pt[]): void => {
    if (depth < maxDepth && touches(pa, pb)) {
      const tm = (ta + tb) / 2;
      const pm = f(tm);
      if (pm && distToChord(pm, pa, pb) > tol) {
        refine(ta, pa, tm, pm, depth + 1, out);
        out.push(pm);
        refine(tm, pm, tb, pb, depth + 1, out);
        return;
      }
    }
  };
  // Last defined parameter between a defined (tIn) and an undefined (tOut) sample.
  const boundary = (tIn: number, pIn: Pt, tOut: number): { t: number; p: Pt } => {
    let a = tIn;
    let pa = pIn;
    let b = tOut;
    for (let i = 0; i < 48; i++) {
      const m = (a + b) / 2;
      const pm = f(m);
      if (pm) {
        a = m;
        pa = pm;
      } else b = m;
    }
    return { t: a, p: pa };
  };
  const runs: Pt[][] = [];
  let cur: Pt[] = [];
  let curT = 0;
  const flush = (): void => {
    if (cur.length >= 2) runs.push(cur);
    cur = [];
  };
  for (let i = 0; i <= n; i++) {
    const p = ps[i]!;
    const t = ts[i]!;
    if (p) {
      if (cur.length === 0 && i > 0 && ps[i - 1] === null) {
        const b = boundary(t, p, ts[i - 1]!);
        cur.push(b.p);
        if (b.t !== t) {
          const mid: Pt[] = [];
          refine(b.t, b.p, t, p, 0, mid);
          cur.push(...mid);
        }
      } else if (cur.length > 0) {
        refine(curT, cur[cur.length - 1]!, t, p, 0, cur);
      }
      cur.push(p);
      curT = t;
    } else if (cur.length > 0) {
      const last = cur[cur.length - 1]!;
      const b = boundary(curT, last, t);
      if (b.t !== curT) {
        refine(curT, last, b.t, b.p, 0, cur);
        cur.push(b.p);
      }
      flush();
    }
  }
  flush();
  return runs;
}
