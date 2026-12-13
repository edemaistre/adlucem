import type { DrawingIR } from '@adlucem/drawing';
import { parseSvg } from './parse-svg.ts';
import { parseDxf } from './parse-dxf.ts';
import { type PdfPage, ptToMm } from './parse-pdf.ts';
import type { TilePlan } from '../../src/index.ts';

/** Largest absolute coordinate difference between the IR and the SVG, mm. Throws on structural mismatch. */
export function svgMaxError(ir: DrawingIR, svg: string): number {
  const parsed = parseSvg(svg);
  const byId = new Map(parsed.items.map((i) => [i.dataId, i]));
  if (byId.size !== parsed.items.length) throw new Error('duplicate ids in SVG');
  let worst = 0;
  const upd = (a: number, b: number) => {
    const d = Math.abs(a - b);
    if (!(d <= worst)) worst = d;
  };
  for (const e of ir.entities) {
    const it = byId.get(e.id);
    if (!it) throw new Error('entity missing in SVG: ' + e.id);
    if (it.layer !== e.layer) throw new Error('wrong layer for ' + e.id);
    if (e.type === 'polyline') {
      if (it.kind !== (e.closed ? 'polygon' : 'polyline')) throw new Error('kind mismatch');
      if (it.points!.length !== e.points.length) throw new Error('point count mismatch');
      e.points.forEach((p, i) => {
        upd(p[0], it.points![i]![0]);
        upd(p[1], it.points![i]![1]);
      });
    } else if (e.type === 'circle') {
      upd(e.center[0], it.cx!);
      upd(e.center[1], it.cy!);
      upd(e.radiusMm, it.r!);
    } else {
      upd(e.position[0], it.x!);
      upd(e.position[1], it.y!);
      upd(e.heightMm, it.fontSize!);
    }
  }
  return worst;
}

export function dxfMaxError(ir: DrawingIR, dxf: string): number {
  const parsed = parseDxf(dxf);
  const list = parsed.entities;
  let worst = 0;
  const upd = (a: number, b: number) => {
    const d = Math.abs(a - b);
    if (!(d <= worst)) worst = d;
  };
  // DXF entities are grouped by layer in canonical order, so match by walking IR entities of each layer in order.
  const used = new Set<number>();
  for (const e of ir.entities) {
    const want = e.type === 'polyline' ? (e.points.length === 2 && !e.closed ? 'LINE' : 'POLYLINE') : e.type === 'circle' ? 'CIRCLE' : 'TEXT';
    const layerName = e.layer.toUpperCase();
    const idx = list.findIndex((d, i) => !used.has(i) && d.type === want && d.layer === layerName && matches(e, d));
    if (idx < 0) throw new Error('no DXF entity within tolerance for ' + e.id);
    used.add(idx);
    const d = list[idx]!;
    if (e.type === 'polyline') e.points.forEach((p, i) => { upd(p[0], d.pts[i]![0]); upd(p[1], d.pts[i]![1]); });
    else if (e.type === 'circle') { upd(e.center[0], d.pts[0]![0]); upd(e.center[1], d.pts[0]![1]); upd(e.radiusMm, d.radius!); }
    else { upd(e.position[0], d.pts[0]![0]); upd(e.position[1], d.pts[0]![1]); upd(e.heightMm, d.height!); }
  }
  return worst;
}

function matches(e: DrawingIR['entities'][number], d: ReturnType<typeof parseDxf>['entities'][number]): boolean {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
  if (e.type === 'polyline') return d.pts.length === e.points.length && e.points.every((p, i) => near(p[0], d.pts[i]![0]) && near(p[1], d.pts[i]![1]));
  if (e.type === 'circle') return near(e.center[0], d.pts[0]![0]) && near(e.center[1], d.pts[0]![1]) && near(e.radiusMm, d.radius!);
  return near(e.position[0], d.pts[0]![0]) && near(e.position[1], d.pts[0]![1]) && d.text !== undefined;
}

/** Points of a path as page millimetres. */
export function pathPointsMm(segs: { op: string; n: number[] }[]): [number, number][] {
  const out: [number, number][] = [];
  for (const s of segs) {
    if (s.op === 'm' || s.op === 'l') out.push([ptToMm(s.n[0]!), ptToMm(s.n[1]!)]);
    else if (s.op === 'c') out.push([ptToMm(s.n[4]!), ptToMm(s.n[5]!)]);
  }
  return out;
}

/**
 * Check IR coordinates against tiled PDF pages: for every tile whose window contains a vertex, a drawn path of that tile must carry
 * that vertex (page position converted back to drawing space with the tile offset). Circles are recovered from their Bezier junctions.
 * Returns the largest vertex error in mm over everything found, and the number of vertices checked.
 */
export function pdfTiledMaxError(ir: DrawingIR, pages: PdfPage[], plan: TilePlan): { worst: number; checked: number } {
  let worst = 0;
  let checked = 0;
  const drawn = pages.map((pg, ti) => {
    const t = plan.tiles[ti]!;
    const toGlobal = ([x, y]: [number, number]): [number, number] => [x - plan.marginMm + t.windowMm[0], y - (plan.marginMm + plan.stripMm) + t.windowMm[1]];
    return pg.paths.filter((p) => p.clipped && p.paint === 'S').map((p) => ({ segs: p.segs, pts: pathPointsMm(p.segs).map(toGlobal) }));
  });
  const inWindow = (t: TilePlan['tiles'][number], x: number, y: number) => x >= t.windowMm[0] - 1e-7 && x <= t.windowMm[2] + 1e-7 && y >= t.windowMm[1] - 1e-7 && y <= t.windowMm[3] + 1e-7;
  const nearestIn = (ti: number, x: number, y: number): number => {
    let best = Infinity;
    for (const p of drawn[ti]!) for (const q of p.pts) best = Math.min(best, Math.hypot(q[0] - x, q[1] - y));
    return best;
  };
  for (const e of ir.entities) {
    if (e.type === 'polyline') {
      e.points.forEach(([x, y]) => {
        plan.tiles.forEach((t, ti) => {
          if (!inWindow(t, x, y)) return;
          const d = nearestIn(ti, x, y);
          checked++;
          if (!(d <= worst)) worst = d;
        });
      });
    } else if (e.type === 'circle') {
      plan.tiles.forEach((t, ti) => {
        if (!(e.center[0] - e.radiusMm > t.windowMm[0] + 0.5 && e.center[0] + e.radiusMm < t.windowMm[2] - 0.5 && e.center[1] - e.radiusMm > t.windowMm[1] + 0.5 && e.center[1] + e.radiusMm < t.windowMm[3] - 0.5)) return;
        // Find the path made of 'c' segments whose junction centroid is the centre.
        const cands = drawn[ti]!.filter((p) => p.segs.some((s) => s.op === 'c'));
        let found = Infinity;
        for (const c of cands) {
          const pts = c.pts.slice(0, 16);
          const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
          const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
          const radii = pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy));
          const r = radii.reduce((a, b) => a + b, 0) / radii.length;
          const err = Math.max(Math.abs(cx - e.center[0]), Math.abs(cy - e.center[1]), Math.abs(r - e.radiusMm), ...radii.map((x) => Math.abs(x - r)));
          if (err < found) found = err;
        }
        checked++;
        if (!(found <= worst)) worst = found;
      });
    }
  }
  return { worst, checked };
}
