import type { DrawingIR, Entity } from '@adlucem/drawing';
import {
  type Bounds,
  type CommonOptions,
  type ExportResult,
  cleanDash,
  contentBounds,
  fmtNum,
  groupByLayer,
  selectEntities,
} from './common.ts';

/**
 * DXF writer: ASCII, release 12 (AC1009).
 *
 * Choice: R12 only. Polylines are written as LINE (two-point open polylines) or POLYLINE/VERTEX/SEQEND, never
 * LWPOLYLINE, because LWPOLYLINE does not exist before R2000 and every CAD, CAM and laser package reads R12.
 * R12 has no line weight and no unit header: stroke widths are not written, and units (millimetres) are stated
 * in $INSUNITS and $MEASUREMENT, which strict R12 readers ignore and newer readers honour.
 */
export interface DxfOptions extends CommonOptions {
  /** Decimal places for coordinates. Default 6. */
  precision?: number;
  /** ACI colour per IR layer. Missing layers use the defaults. */
  aci?: Record<string, number>;
  /** Maps an IR layer name to a DXF layer name. Default: upper case. */
  layerName?: (layer: string) => string;
}

export const DEFAULT_ACI: Readonly<Record<string, number>> = {
  hours: 7,
  declination: 5,
  analemma: 3,
  furniture: 8,
  construction: 9,
  text: 7,
  cut: 1,
  engrave: 4,
};

/** Characters that DXF layer names forbid: < > / \ " : ; ? * | , = ` */
export function dxfLayerName(layer: string): string {
  const s = layer.toUpperCase().replace(/[<>/\\":;?*|,=`\s]/g, '_').replace(/[^\x20-\x7e]/g, '_');
  return s === '' ? '_' : s.slice(0, 255);
}

/**
 * Encode text for a DXF TEXT value: ASCII only. The degree and plus-minus signs use the classic %%d and %%p codes, other
 * non-ASCII characters use \U+XXXX, and '%' is written as %%037 so that user text can never form a %% code.
 */
export function dxfText(s: string): string {
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (cp === 37) out += '%%037';
    else if (cp === 0xb0) out += '%%d';
    else if (cp === 0xb1) out += '%%p';
    else if (cp === 92) out += '\\U+005C';
    else if (cp === 10 || cp === 13 || cp === 9) out += ' ';
    else if (cp < 32 || cp === 127) out += '';
    else if (cp < 127) out += ch;
    else if (cp > 0xffff) {
      const v = cp - 0x10000;
      const hi = 0xd800 + (v >> 10);
      const lo = 0xdc00 + (v & 0x3ff);
      out += `\\U+${hi.toString(16).toUpperCase()}\\U+${lo.toString(16).toUpperCase()}`;
    } else out += `\\U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  return out;
}

class Dxf {
  private lines: string[] = [];
  constructor(private dec: number) {}
  s(code: number, v: string): void {
    this.lines.push(String(code), v);
  }
  i(code: number, v: number): void {
    this.lines.push(String(code), String(v));
  }
  n(code: number, v: number): void {
    this.lines.push(String(code), fmtNum(v, this.dec));
  }
  toString(): string {
    return this.lines.join('\r\n') + '\r\n';
  }
}

export function exportDxfDetailed(ir: DrawingIR, opts: DxfOptions = {}): ExportResult<string> {
  const warnings: string[] = [];
  const entities = selectEntities(ir, opts, warnings);
  const dec = Math.max(0, Math.min(10, Math.floor(opts.precision ?? 6)));
  const nameOf = opts.layerName ?? dxfLayerName;
  const aci = { ...DEFAULT_ACI, ...opts.aci };
  const d = new Dxf(dec);
  const groups = groupByLayer(entities);
  const ext: Bounds = contentBounds(ir, entities.filter((e) => e.type !== 'text'));

  // Line types: CONTINUOUS plus one per distinct dash pattern.
  const dashNames = new Map<string, { name: string; pattern: number[] }>();
  for (const e of entities) {
    if (e.type === 'text') continue;
    const dash = cleanDash(e.style?.dash);
    if (!dash) continue;
    const key = dash.map((x) => fmtNum(x, dec)).join(',');
    if (!dashNames.has(key)) dashNames.set(key, { name: `GN_DASH_${dashNames.size + 1}`, pattern: dash });
  }

  // HEADER
  d.s(0, 'SECTION');
  d.s(2, 'HEADER');
  d.s(9, '$ACADVER');
  d.s(1, 'AC1009');
  d.s(9, '$INSBASE');
  d.n(10, 0); d.n(20, 0); d.n(30, 0);
  d.s(9, '$EXTMIN');
  d.n(10, ext[0]); d.n(20, ext[1]); d.n(30, 0);
  d.s(9, '$EXTMAX');
  d.n(10, ext[2]); d.n(20, ext[3]); d.n(30, 0);
  d.s(9, '$LIMMIN');
  d.n(10, ext[0]); d.n(20, ext[1]);
  d.s(9, '$LIMMAX');
  d.n(10, ext[2]); d.n(20, ext[3]);
  d.s(9, '$MEASUREMENT');
  d.i(70, 1);
  d.s(9, '$INSUNITS');
  d.i(70, 4);
  d.s(0, 'ENDSEC');

  // TABLES
  d.s(0, 'SECTION');
  d.s(2, 'TABLES');
  d.s(0, 'TABLE');
  d.s(2, 'LTYPE');
  d.i(70, 1 + dashNames.size);
  d.s(0, 'LTYPE');
  d.s(2, 'CONTINUOUS');
  d.i(70, 0);
  d.s(3, 'Solid line');
  d.i(72, 65);
  d.i(73, 0);
  d.n(40, 0);
  for (const { name, pattern } of dashNames.values()) {
    d.s(0, 'LTYPE');
    d.s(2, name);
    d.i(70, 0);
    d.s(3, 'Dash pattern');
    d.i(72, 65);
    d.i(73, pattern.length);
    d.n(40, pattern.reduce((a, b) => a + b, 0));
    pattern.forEach((v, idx) => d.n(49, idx % 2 === 0 ? v : -v));
  }
  d.s(0, 'ENDTAB');

  const usedNames = new Map<string, string>();
  for (const [layer] of groups) usedNames.set(layer, nameOf(layer));
  d.s(0, 'TABLE');
  d.s(2, 'LAYER');
  d.i(70, usedNames.size + 1);
  d.s(0, 'LAYER');
  d.s(2, '0');
  d.i(70, 0);
  d.i(62, 7);
  d.s(6, 'CONTINUOUS');
  for (const [layer, name] of usedNames) {
    d.s(0, 'LAYER');
    d.s(2, name);
    d.i(70, 0);
    d.i(62, aci[layer] ?? 7);
    d.s(6, 'CONTINUOUS');
  }
  d.s(0, 'ENDTAB');

  d.s(0, 'TABLE');
  d.s(2, 'STYLE');
  d.i(70, 1);
  d.s(0, 'STYLE');
  d.s(2, 'STANDARD');
  d.i(70, 0);
  d.n(40, 0);
  d.n(41, 1);
  d.n(50, 0);
  d.i(71, 0);
  d.n(42, 2.5);
  d.s(3, 'txt');
  d.s(4, '');
  d.s(0, 'ENDTAB');
  d.s(0, 'ENDSEC');

  // BLOCKS (empty)
  d.s(0, 'SECTION');
  d.s(2, 'BLOCKS');
  d.s(0, 'ENDSEC');

  // ENTITIES
  d.s(0, 'SECTION');
  d.s(2, 'ENTITIES');
  let degenerate = 0;
  for (const [layer, list] of groups) {
    const name = usedNames.get(layer)!;
    for (const e of list) {
      if (!writeEntity(d, e, name, dashNames, dec)) degenerate++;
    }
  }
  if (degenerate > 0) warnings.push(`skipped ${degenerate} degenerate entit${degenerate === 1 ? 'y' : 'ies'} (polyline with one point)`);
  d.s(0, 'ENDSEC');
  d.s(0, 'EOF');
  if (opts.warnings) opts.warnings.push(...warnings);
  return { data: d.toString(), warnings };
}

function ltypeOf(e: Entity, dashNames: Map<string, { name: string }>, dec: number): string | null {
  if (e.type === 'text') return null;
  const dash = cleanDash(e.style?.dash);
  if (!dash) return null;
  return dashNames.get(dash.map((x) => fmtNum(x, dec)).join(','))?.name ?? null;
}

function writeEntity(d: Dxf, e: Entity, layer: string, dashNames: Map<string, { name: string }>, dec: number): boolean {
  const lt = ltypeOf(e, dashNames, dec);
  if (e.type === 'circle') {
    d.s(0, 'CIRCLE');
    d.s(8, layer);
    if (lt) d.s(6, lt);
    d.n(10, e.center[0]); d.n(20, e.center[1]); d.n(30, 0);
    d.n(40, e.radiusMm);
    return true;
  }
  if (e.type === 'text') {
    const align = e.anchor === 'middle' ? 1 : e.anchor === 'end' ? 2 : 0;
    d.s(0, 'TEXT');
    d.s(8, layer);
    d.n(10, e.position[0]); d.n(20, e.position[1]); d.n(30, 0);
    d.n(40, e.heightMm);
    d.s(1, dxfText(e.text));
    const rot = typeof e.angleDeg === 'number' && Number.isFinite(e.angleDeg) ? e.angleDeg : 0;
    if (rot !== 0) d.n(50, rot);
    d.s(7, 'STANDARD');
    if (align !== 0) {
      d.i(72, align);
      d.n(11, e.position[0]); d.n(21, e.position[1]); d.n(31, 0);
      d.i(73, 0);
    }
    return true;
  }
  const pts = e.points;
  if (pts.length < 2) return false;
  if (pts.length === 2 && !e.closed) {
    d.s(0, 'LINE');
    d.s(8, layer);
    if (lt) d.s(6, lt);
    d.n(10, pts[0]![0]); d.n(20, pts[0]![1]); d.n(30, 0);
    d.n(11, pts[1]![0]); d.n(21, pts[1]![1]); d.n(31, 0);
    return true;
  }
  d.s(0, 'POLYLINE');
  d.s(8, layer);
  if (lt) d.s(6, lt);
  d.i(66, 1);
  d.n(10, 0); d.n(20, 0); d.n(30, 0);
  d.i(70, e.closed ? 1 : 0);
  for (const [x, y] of pts) {
    d.s(0, 'VERTEX');
    d.s(8, layer);
    d.n(10, x); d.n(20, y); d.n(30, 0);
    d.i(70, 0);
  }
  d.s(0, 'SEQEND');
  d.s(8, layer);
  return true;
}

/** DXF R12 ASCII as a string. */
export function exportDxf(ir: DrawingIR, opts: DxfOptions = {}): string {
  return exportDxfDetailed(ir, opts).data;
}
