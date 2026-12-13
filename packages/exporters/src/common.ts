import type { DrawingIR, Entity, Layer } from '@adlucem/drawing';
import { textWidthMm } from './pdf/font.ts';

/** Canonical layer order. Layers outside this list (added later by the drawing package) follow, in first-seen order. */
export const LAYER_ORDER: readonly Layer[] = ['hours', 'declination', 'analemma', 'furniture', 'construction', 'text', 'cut', 'engrave'];

export type Tone = 'ink' | 'accent' | 'muted';

/** Semantic tone to CSS hex colour. */
export type ToneColours = Record<Tone, string>;

export const DEFAULT_TONES: ToneColours = { ink: '#111111', accent: '#b3261e', muted: '#8a8a8a' };

/** Colour used when an entity has no tone: laser convention (cut red, engrave black), everything else ink. */
export function defaultLayerColour(layer: string, tones: ToneColours): string {
  return layer === 'cut' ? '#ff0000' : tones.ink;
}

export const DEFAULT_STROKE_MM = 0.25;

/** Options shared by every writer. */
export interface CommonOptions {
  /** Receives one message per skipped or altered item (unknown entity types, invalid numbers, text characters that cannot be encoded). */
  warnings?: string[];
  /** Export only these layers. Default: all. */
  layers?: readonly string[];
}

/** Result of the `*Detailed` variants of the writers. */
export interface ExportResult<T> {
  data: T;
  warnings: string[];
}

export function isFiniteNum(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n);
}

/** Largest absolute coordinate accepted by the writers, in mm. Beyond this decimal output could switch to exponent notation. */
export const MAX_ABS_COORD_MM = 1e15;

export function inRange(n: unknown): n is number {
  return isFiniteNum(n) && Math.abs(n) < MAX_ABS_COORD_MM;
}

/**
 * Fixed-precision decimal: no exponent, no trailing zeros, no "-0". Error is at most 0.5 * 10^-decimals.
 * Only meaningful for finite |n| < 1e21.
 */
export function fmtNum(n: number, decimals: number): string {
  let s = n.toFixed(decimals);
  if (s.indexOf('.') >= 0) {
    let end = s.length;
    while (s.charCodeAt(end - 1) === 48) end--;
    if (s.charCodeAt(end - 1) === 46) end--;
    s = s.slice(0, end);
  }
  return s === '-0' ? '0' : s;
}

/** Escape text for XML character data and attribute values. Strips characters that XML 1.0 forbids. */
export function xmlEscape(s: string, onStripped?: () => void): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 38) out += '&amp;';
    else if (c === 60) out += '&lt;';
    else if (c === 62) out += '&gt;';
    else if (c === 34) out += '&quot;';
    else if (c === 39) out += '&apos;';
    else if (c === 9 || c === 10 || c === 13) out += c === 9 ? '&#9;' : c === 10 ? '&#10;' : '&#13;';
    else if (c < 32 || c === 0xfffe || c === 0xffff) onStripped?.();
    else if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        out += s[i]! + s[i + 1]!;
        i++;
      } else onStripped?.();
    } else if (c >= 0xdc00 && c <= 0xdfff) onStripped?.();
    else out += s[i]!;
  }
  return out;
}

export function knownEntity(e: unknown): e is Entity {
  if (typeof e !== 'object' || e === null) return false;
  const t = (e as { type?: unknown }).type;
  return t === 'polyline' || t === 'circle' || t === 'text';
}

function entityTypeName(e: unknown): string {
  const t = typeof e === 'object' && e !== null ? (e as { type?: unknown }).type : undefined;
  return typeof t === 'string' ? t : typeof e;
}

/** True when the entity has the numeric fields its type requires. */
export function entityIsValid(e: Entity): boolean {
  if (e.type === 'polyline') return Array.isArray(e.points) && e.points.length > 0 && e.points.every((p) => Array.isArray(p) && inRange(p[0]) && inRange(p[1]));
  if (e.type === 'circle') return Array.isArray(e.center) && inRange(e.center[0]) && inRange(e.center[1]) && inRange(e.radiusMm) && e.radiusMm >= 0;
  return Array.isArray(e.position) && inRange(e.position[0]) && inRange(e.position[1]) && typeof e.text === 'string' && inRange(e.heightMm) && e.heightMm > 0;
}

export interface Selection {
  /** Entities to write, in IR order, grouped later by layer. */
  entities: Entity[];
}

/**
 * Select the entities a writer will emit: known types with valid numbers on the requested layers.
 * Everything else is skipped and counted in the warnings list. The IR is never modified.
 */
export function selectEntities(ir: DrawingIR, opts: CommonOptions, warnings: string[]): Entity[] {
  const layerFilter = opts.layers ? new Set(opts.layers) : null;
  const out: Entity[] = [];
  const unknown = new Map<string, number>();
  let invalid = 0;
  for (const e of ir.entities ?? []) {
    if (!knownEntity(e)) {
      const n = entityTypeName(e);
      unknown.set(n, (unknown.get(n) ?? 0) + 1);
      continue;
    }
    if (layerFilter && !layerFilter.has(e.layer)) continue;
    if (!entityIsValid(e)) {
      invalid++;
      continue;
    }
    out.push(e);
  }
  for (const [name, n] of [...unknown.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    warnings.push(`skipped ${n} entit${n === 1 ? 'y' : 'ies'} of unknown type "${name}"`);
  }
  if (invalid > 0) warnings.push(`skipped ${invalid} entit${invalid === 1 ? 'y' : 'ies'} with missing or non-finite or out-of-range numbers`);
  return out;
}

/** Group entities by layer in canonical order, then unknown layers in first-seen order. */
export function groupByLayer(entities: Entity[]): [string, Entity[]][] {
  const map = new Map<string, Entity[]>();
  for (const e of entities) {
    const k = String(e.layer);
    const a = map.get(k);
    if (a) a.push(e);
    else map.set(k, [e]);
  }
  const out: [string, Entity[]][] = [];
  for (const l of LAYER_ORDER) {
    const a = map.get(l);
    if (a) out.push([l, a]);
  }
  for (const [k, a] of map) if (!(LAYER_ORDER as readonly string[]).includes(k)) out.push([k, a]);
  return out;
}

export type Bounds = [number, number, number, number];

export function validBounds(b: unknown): b is Bounds {
  return Array.isArray(b) && b.length === 4 && b.every(inRange) && b[2]! >= b[0]! && b[3]! >= b[1]!;
}

/** Extent of one entity, mm. Text uses Helvetica metrics for its width. */
export function entityExtent(e: Entity): Bounds {
  if (e.type === 'polyline') {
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
  const w = textWidthMm(e.text, e.heightMm, false);
  const a = ((e.angleDeg ?? 0) * Math.PI) / 180;
  const dx = e.anchor === 'middle' ? -w / 2 : e.anchor === 'end' ? -w : 0;
  const h = e.heightMm;
  const pts: [number, number][] = [
    [dx, -0.25 * h],
    [dx + w, -0.25 * h],
    [dx + w, h],
    [dx, h],
  ];
  const c = Math.cos(a), s = Math.sin(a);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [px, py] of pts) {
    const x = e.position[0] + px * c - py * s;
    const y = e.position[1] + px * s + py * c;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

/** Union of the IR bounds (when valid) and the extent of every given entity. */
export function contentBounds(ir: DrawingIR, entities: Entity[]): Bounds {
  let b: Bounds | null = validBounds(ir.bounds) ? [...ir.bounds] : null;
  for (const e of entities) {
    const x = entityExtent(e);
    if (!b) b = [...x];
    else {
      if (x[0] < b[0]) b[0] = x[0];
      if (x[1] < b[1]) b[1] = x[1];
      if (x[2] > b[2]) b[2] = x[2];
      if (x[3] > b[3]) b[3] = x[3];
    }
  }
  return b ?? [0, 0, 0, 0];
}

/** Parse "#rgb" or "#rrggbb" into 0..1 components. Returns null when invalid. */
export function parseHex(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(hex);
  if (!m) return null;
  let h = m[1]!;
  if (h.length === 3) h = h[0]! + h[0]! + h[1]! + h[1]! + h[2]! + h[2]!;
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}

export function resolveColour(layer: string, tone: Tone | undefined, tones: ToneColours): string {
  if (tone && tones[tone]) return tones[tone];
  return defaultLayerColour(layer, tones);
}

/** Dash pattern as drawn: odd-length SVG patterns repeat to even length. Returns null for an invalid or empty pattern. */
export function cleanDash(d: number[] | undefined): number[] | null {
  if (!Array.isArray(d) || d.length === 0 || !d.every((x) => isFiniteNum(x) && x >= 0)) return null;
  if (d.every((x) => x === 0)) return null;
  return d.length % 2 === 1 ? [...d, ...d] : [...d];
}

export function strokeOf(e: Entity): number {
  const s = e.style?.strokeMm;
  return isFiniteNum(s) && s > 0 ? s : DEFAULT_STROKE_MM;
}

export const MM_PER_INCH = 25.4;
/** Points per millimetre, exactly 72 / 25.4. */
export const PT_PER_MM = 72 / MM_PER_INCH;
