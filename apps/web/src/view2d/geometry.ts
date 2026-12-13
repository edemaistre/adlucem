import type { DrawingIR, Entity } from '@adlucem/drawing';

export type Box = [number, number, number, number];

function entityBox(e: Entity): Box | null {
  if (e.type === 'polyline') {
    if (e.points.length === 0) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of e.points) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    return [x0, y0, x1, y1];
  }
  if (e.type === 'circle') return [e.center[0] - e.radiusMm, e.center[1] - e.radiusMm, e.center[0] + e.radiusMm, e.center[1] + e.radiusMm];
  return [e.position[0] - e.heightMm, e.position[1] - e.heightMm, e.position[0] + e.heightMm, e.position[1] + e.heightMm];
}

/** Bounds of the outline united with every entity (the gnomon foot can lie outside the plate). */
export function contentBox(ir: DrawingIR): Box {
  let b: Box = [...ir.bounds] as Box;
  if (b[2] - b[0] <= 0 || b[3] - b[1] <= 0) b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const e of ir.entities) {
    const eb = entityBox(e);
    if (!eb) continue;
    b = [Math.min(b[0], eb[0]), Math.min(b[1], eb[1]), Math.max(b[2], eb[2]), Math.max(b[3], eb[3])];
  }
  if (!Number.isFinite(b[0])) return [-100, -100, 100, 100];
  return b;
}

/** Distance from point p to segment ab. */
export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Entity nearest to a point in drawing coordinates, within `tolMm`; the entities given are the visible ones. */
export function nearestEntity(entities: readonly Entity[], x: number, y: number, tolMm: number): Entity | null {
  let best: Entity | null = null;
  let bestD = tolMm;
  for (const e of entities) {
    let d = Infinity;
    if (e.type === 'polyline') {
      const p = e.points;
      for (let i = 0; i + 1 < p.length; i++) {
        d = Math.min(d, distToSegment(x, y, p[i]![0], p[i]![1], p[i + 1]![0], p[i + 1]![1]));
      }
      if (e.closed && p.length > 2) d = Math.min(d, distToSegment(x, y, p[p.length - 1]![0], p[p.length - 1]![1], p[0]![0], p[0]![1]));
    } else if (e.type === 'circle') {
      d = Math.abs(Math.hypot(x - e.center[0], y - e.center[1]) - e.radiusMm);
    } else {
      d = Math.hypot(x - e.position[0], y - e.position[1]) - e.heightMm;
      d = Math.max(0, d);
    }
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}
