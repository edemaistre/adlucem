/**
 * Clipping of polylines to a receiver outline (rect, circle, ellipse, polygon).
 * Exact parametric clipping: each segment is intersected with the boundary analytically, so the
 * output never depends on a sampling tolerance. Curves are sampled before clipping (see sampling.ts).
 */
export type Pt = [number, number];

export type ClipRegion =
  | { kind: 'rect'; minX: number; minY: number; maxX: number; maxY: number }
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { kind: 'polygon'; points: Pt[] };

/** Axis-aligned bounding box [minX, minY, maxX, maxY] of a region. */
export function regionBounds(region: ClipRegion): [number, number, number, number] {
  switch (region.kind) {
    case 'rect':
      return [region.minX, region.minY, region.maxX, region.maxY];
    case 'circle':
      return [region.cx - region.r, region.cy - region.r, region.cx + region.r, region.cy + region.r];
    case 'ellipse':
      return [region.cx - region.rx, region.cy - region.ry, region.cx + region.rx, region.cy + region.ry];
    case 'polygon': {
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
      for (const [x, y] of region.points) {
        if (x < a) a = x;
        if (y < b) b = y;
        if (x > c) c = x;
        if (y > d) d = y;
      }
      return [a, b, c, d];
    }
  }
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function inPolygon(p: Pt, pts: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!;
    const [xj, yj] = pts[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** True when the point lies inside the region or within `eps` millimetres of its boundary. */
export function pointInRegion(p: Pt, region: ClipRegion, eps = 0): boolean {
  switch (region.kind) {
    case 'rect':
      return p[0] >= region.minX - eps && p[0] <= region.maxX + eps && p[1] >= region.minY - eps && p[1] <= region.maxY + eps;
    case 'circle':
      return Math.hypot(p[0] - region.cx, p[1] - region.cy) <= region.r + eps;
    case 'ellipse': {
      // First-order distance estimate of the implicit function; exact enough for an epsilon test.
      const dx = (p[0] - region.cx) / region.rx;
      const dy = (p[1] - region.cy) / region.ry;
      const f = Math.hypot(dx, dy);
      if (f <= 1) return true;
      const g = Math.hypot(dx / region.rx, dy / region.ry) / f;
      return (f - 1) / g <= eps;
    }
    case 'polygon': {
      if (inPolygon(p, region.points)) return true;
      if (eps <= 0) return false;
      const n = region.points.length;
      for (let i = 0; i < n; i++) if (distToSegment(p, region.points[i]!, region.points[(i + 1) % n]!) <= eps) return true;
      return false;
    }
  }
}

/** Parameter intervals of the segment a to b (t in [0, 1]) that lie inside the region, in increasing order. */
export function segmentIntervals(a: Pt, b: Pt, region: ClipRegion): [number, number][] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (region.kind === 'rect') {
    let t0 = 0;
    let t1 = 1;
    const p = [-dx, dx, -dy, dy];
    const q = [a[0] - region.minX, region.maxX - a[0], a[1] - region.minY, region.maxY - a[1]];
    for (let i = 0; i < 4; i++) {
      const pi = p[i]!;
      const qi = q[i]!;
      if (pi === 0) {
        if (qi < 0) return [];
      } else {
        const r = qi / pi;
        if (pi < 0) {
          if (r > t1) return [];
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return [];
          if (r < t1) t1 = r;
        }
      }
    }
    return [[t0, t1]];
  }
  if (region.kind === 'circle' || region.kind === 'ellipse') {
    const rx = region.kind === 'circle' ? region.r : region.rx;
    const ry = region.kind === 'circle' ? region.r : region.ry;
    const ax = (a[0] - region.cx) / rx;
    const ay = (a[1] - region.cy) / ry;
    const ux = dx / rx;
    const uy = dy / ry;
    const A = ux * ux + uy * uy;
    if (A === 0) return ax * ax + ay * ay <= 1 ? [[0, 1]] : [];
    const B = ax * ux + ay * uy;
    // Discriminant B^2 - A (|a|^2 - 1) = A - (ax uy - ay ux)^2 by the Lagrange identity: the cross product form does not cancel
    // catastrophically for a long segment whose far end is millions of times the radius away (nodus shadows near the horizon).
    const cross = ax * uy - ay * ux;
    const disc = A - cross * cross;
    if (disc < 0) return [];
    const sq = Math.sqrt(disc);
    const t0 = Math.max(0, (-B - sq) / A);
    const t1 = Math.min(1, (-B + sq) / A);
    return t0 <= t1 ? [[t0, t1]] : [];
  }
  // Polygon (convex or not): split at every boundary crossing, keep sub-intervals whose midpoint is inside.
  const pts = region.points;
  const n = pts.length;
  const ts: number[] = [0, 1];
  for (let i = 0; i < n; i++) {
    const c = pts[i]!;
    const d = pts[(i + 1) % n]!;
    const ex = d[0] - c[0];
    const ey = d[1] - c[1];
    const den = dx * ey - dy * ex;
    if (den === 0) continue;
    const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / den;
    const s = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / den;
    if (t > 0 && t < 1 && s >= 0 && s <= 1) ts.push(t);
  }
  ts.sort((x, y) => x - y);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < ts.length; i++) {
    const t0 = ts[i]!;
    const t1 = ts[i + 1]!;
    if (t1 <= t0) continue;
    const tm = (t0 + t1) / 2;
    if (!inPolygon([a[0] + tm * dx, a[1] + tm * dy], pts)) continue;
    const last = out[out.length - 1];
    if (last && last[1] === t0) last[1] = t1;
    else out.push([t0, t1]);
  }
  return out;
}

/**
 * Clip an open polyline. Returns the pieces inside the region; consecutive pieces that continue
 * through a vertex are joined, so a polyline that never leaves the region comes back unchanged.
 */
export function clipPolyline(points: readonly Pt[], region: ClipRegion): Pt[][] {
  const out: Pt[][] = [];
  let cur: Pt[] | null = null;
  const flush = (): void => {
    if (cur && cur.length >= 2) out.push(cur);
    cur = null;
  };
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const ivs = segmentIntervals(a, b, region);
    if (ivs.length === 0) {
      flush();
      continue;
    }
    for (const [t0, t1] of ivs) {
      const p0: Pt = t0 === 0 ? a : [a[0] + t0 * (b[0] - a[0]), a[1] + t0 * (b[1] - a[1])];
      const p1: Pt = t1 === 1 ? b : [a[0] + t1 * (b[0] - a[0]), a[1] + t1 * (b[1] - a[1])];
      if (t0 > 0 || cur === null) {
        flush();
        cur = [p0];
      }
      if (p1[0] !== p0[0] || p1[1] !== p0[1] || cur.length === 1) cur!.push(p1);
      if (t1 < 1) flush();
    }
  }
  flush();
  return out;
}

/** Clip a closed polygon (list of vertices) to a convex region given as a polygon (Sutherland-Hodgman). */
export function clipPolygonToConvex(subject: readonly Pt[], clip: readonly Pt[]): Pt[] {
  let output: Pt[] = subject.map((p) => [p[0], p[1]] as Pt);
  // Orientation of the clip polygon decides which side is inside.
  let area = 0;
  for (let i = 0; i < clip.length; i++) {
    const p = clip[i]!;
    const q = clip[(i + 1) % clip.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  }
  const sign = area >= 0 ? 1 : -1;
  for (let i = 0; i < clip.length && output.length > 0; i++) {
    const a = clip[i]!;
    const b = clip[(i + 1) % clip.length]!;
    const inside = (p: Pt): boolean => sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= 0;
    const input = output;
    output = [];
    for (let j = 0; j < input.length; j++) {
      const cur = input[j]!;
      const prev = input[(j + input.length - 1) % input.length]!;
      const ci = inside(cur);
      const pi = inside(prev);
      if (ci !== pi) {
        const d1x = cur[0] - prev[0];
        const d1y = cur[1] - prev[1];
        const d2x = b[0] - a[0];
        const d2y = b[1] - a[1];
        const den = d1x * d2y - d1y * d2x;
        const t = ((a[0] - prev[0]) * d2y - (a[1] - prev[1]) * d2x) / den;
        output.push([prev[0] + t * d1x, prev[1] + t * d1y]);
      }
      if (ci) output.push(cur);
    }
  }
  return output;
}
