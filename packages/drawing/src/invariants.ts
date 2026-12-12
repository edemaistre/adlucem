/** IR invariants (Gate 2, G2.5): finite coordinates, inside the outline, provenance, unique ids. */
import type { DrawingIR } from './ir.ts';
import { pointInRegion, type ClipRegion, type Pt } from './clip.ts';

export interface Violation {
  code: 'version' | 'bounds' | 'id' | 'provenance' | 'finite' | 'outside' | 'shape' | 'style';
  entityId: string;
  detail: string;
}

export interface InvariantOptions {
  /** Tolerance in mm for the "inside the outline" test. Default 1e-6. */
  epsMm?: number;
  /** Layers exempt from the inside test (the outline itself lies on the boundary). Default none: eps covers it. */
  skipInsideLayers?: string[];
}

const fin = (x: unknown): boolean => typeof x === 'number' && Number.isFinite(x);
const finPt = (p: Pt): boolean => Array.isArray(p) && p.length === 2 && fin(p[0]) && fin(p[1]);

export function checkInvariants(ir: DrawingIR, region?: ClipRegion, opts: InvariantOptions = {}): Violation[] {
  const eps = opts.epsMm ?? 1e-6;
  const out: Violation[] = [];
  const v = (code: Violation['code'], entityId: string, detail: string): void => {
    out.push({ code, entityId, detail });
  };
  if (ir.version !== 1) v('version', '', `version ${String(ir.version)}`);
  if (!Array.isArray(ir.bounds) || ir.bounds.length !== 4 || !ir.bounds.every(fin)) v('bounds', '', 'bounds not four finite numbers');
  const ids = new Set<string>();
  for (const e of ir.entities) {
    if (typeof e.id !== 'string' || e.id.length === 0) v('id', String(e.id), 'empty id');
    else if (ids.has(e.id)) v('id', e.id, 'duplicate id');
    ids.add(e.id);
    const p = e.provenance;
    if (!p || typeof p.kind !== 'string' || p.kind.length === 0 || typeof p.label !== 'string' || p.label.length === 0) v('provenance', e.id, 'missing kind or label');
    else {
      for (const k of ['hourAngleDeg', 'declinationDeg', 'hours', 'azimuthDeg', 'altitudeDeg'] as const) {
        const val = p[k];
        if (val !== undefined && !fin(val)) v('provenance', e.id, `${k} not finite`);
      }
    }
    if (e.style) {
      if (e.style.strokeMm !== undefined && (!fin(e.style.strokeMm) || e.style.strokeMm < 0)) v('style', e.id, 'bad strokeMm');
      if (e.style.dash && !e.style.dash.every((d) => fin(d) && d >= 0)) v('style', e.id, 'bad dash');
    }
    const inside = (pt: Pt): void => {
      if (region && !opts.skipInsideLayers?.includes(e.layer) && !pointInRegion(pt, region, eps)) v('outside', e.id, `point ${pt[0]},${pt[1]} outside outline`);
    };
    if (e.type === 'polyline') {
      if (!Array.isArray(e.points) || e.points.length < 2) v('shape', e.id, 'polyline with fewer than 2 points');
      else for (const pt of e.points) {
        if (!finPt(pt)) {
          v('finite', e.id, 'non-finite point');
          break;
        }
        inside(pt);
      }
    } else if (e.type === 'circle') {
      if (!finPt(e.center) || !fin(e.radiusMm) || e.radiusMm <= 0) v('finite', e.id, 'bad circle');
      else inside(e.center);
    } else {
      if (!finPt(e.position) || !fin(e.heightMm) || e.heightMm <= 0 || (e.angleDeg !== undefined && !fin(e.angleDeg))) v('finite', e.id, 'bad text');
      else {
        inside(e.position);
        if (e.text.length === 0) v('shape', e.id, 'empty text');
      }
    }
  }
  return out;
}
