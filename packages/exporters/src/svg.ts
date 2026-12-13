import type { DrawingIR, Entity } from '@adlucem/drawing';
import {
  DEFAULT_TONES,
  type Bounds,
  type CommonOptions,
  type ExportResult,
  type ToneColours,
  cleanDash,
  contentBounds,
  fmtNum,
  groupByLayer,
  resolveColour,
  selectEntities,
  strokeOf,
  validBounds,
  xmlEscape,
} from './common.ts';

export interface SvgOptions extends CommonOptions {
  /** Tone to colour map. Missing tones use the defaults. */
  tones?: Partial<ToneColours>;
  /** Decimal places for coordinates in mm. Default 4, which bounds the rounding error at 5e-5 mm. */
  precision?: number;
  /** 'bounds' (default): the viewBox is the IR bounds. 'content': the union of the bounds and every entity. */
  viewBox?: 'bounds' | 'content';
  /** Extra margin around the viewBox, mm. Default 0. */
  marginMm?: number;
  /** Font family for text. Default "Helvetica, Arial, sans-serif". */
  fontFamily?: string;
  /** Document title written as <title> of the root element. Omitted by default. */
  title?: string;
  /** Write the <?xml ...?> declaration. Default true for files; {@link irToSvg} defaults to false so the markup can be inlined in HTML. */
  xmlDeclaration?: boolean;
}

function layerId(layer: string): string {
  return 'layer-' + layer.replace(/[^A-Za-z0-9_-]/g, '_');
}

/** SVG writer returning the document and the warnings. Same output as {@link exportSvg}. */
export function exportSvgDetailed(ir: DrawingIR, opts: SvgOptions = {}): ExportResult<string> {
  const warnings: string[] = [];
  const tones: ToneColours = { ...DEFAULT_TONES, ...opts.tones };
  const dec = Math.max(0, Math.min(8, Math.floor(opts.precision ?? 4)));
  const f = (n: number) => fmtNum(n, dec);
  let stripped = 0;
  const esc = (s: string) => xmlEscape(s, () => stripped++);
  const entities = selectEntities(ir, opts, warnings);

  let vb: Bounds;
  if (opts.viewBox === 'content') vb = contentBounds(ir, entities);
  else if (validBounds(ir.bounds)) vb = [...ir.bounds];
  else {
    vb = contentBounds({ ...ir, bounds: undefined as unknown as Bounds }, entities);
    warnings.push('IR bounds are invalid: viewBox taken from the entities');
  }
  const m = typeof opts.marginMm === 'number' && Number.isFinite(opts.marginMm) && opts.marginMm > 0 ? opts.marginMm : 0;
  const minX = vb[0] - m, minY = vb[1] - m, maxX = vb[2] + m, maxY = vb[3] + m;
  const w = maxX - minX, h = maxY - minY;
  const font = esc(opts.fontFamily ?? 'Helvetica, Arial, sans-serif');

  const out: string[] = [];
  if (opts.xmlDeclaration !== false) out.push('<?xml version="1.0" encoding="UTF-8"?>\n');
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" version="1.1" width="${f(w)}mm" height="${f(h)}mm" viewBox="${f(minX)} ${f(-maxY)} ${f(w)} ${f(h)}">\n`,
  );
  if (opts.title) out.push(`<title>${esc(opts.title)}</title>\n`);

  for (const [layer, list] of groupByLayer(entities)) {
    out.push(`<g id="${layerId(layer)}" inkscape:groupmode="layer" inkscape:label="${esc(layer)}">\n`);
    for (const e of list) out.push(entityToSvg(e, layer, tones, f, esc, font) + '\n');
    out.push('</g>\n');
  }
  out.push('</svg>\n');
  if (stripped > 0) warnings.push(`removed ${stripped} character${stripped === 1 ? '' : 's'} that XML 1.0 cannot carry`);
  if (opts.warnings) opts.warnings.push(...warnings);
  return { data: out.join(''), warnings };
}

function title(e: Entity, esc: (s: string) => string): string {
  const p = e.provenance;
  const label = typeof p?.label === 'string' && p.label ? p.label : typeof p?.kind === 'string' ? p.kind : '';
  const kind = typeof p?.kind === 'string' && p.kind && p.label ? ` [${p.kind}]` : '';
  return label ? `<title>${esc(label + kind)}</title>` : '';
}

function entityToSvg(e: Entity, layer: string, tones: ToneColours, f: (n: number) => string, esc: (s: string) => string, font: string): string {
  const colour = resolveColour(layer, e.style?.tone, tones);
  const idAttr = ` data-id="${esc(String(e.id))}"`;
  const t = title(e, esc);
  if (e.type === 'text') {
    const [x, y] = e.position;
    const anchor = e.anchor === 'middle' ? ' text-anchor="middle"' : e.anchor === 'end' ? ' text-anchor="end"' : '';
    const ang = typeof e.angleDeg === 'number' && Number.isFinite(e.angleDeg) && e.angleDeg !== 0 ? ` transform="rotate(${f(-e.angleDeg)} ${f(x)} ${f(-y)})"` : '';
    return `<text${idAttr} x="${f(x)}" y="${f(-y)}" font-size="${f(e.heightMm)}" font-family="${font}"${anchor}${ang} fill="${colour}" xml:space="preserve">${t}${esc(e.text)}</text>`;
  }
  const dash = cleanDash(e.style?.dash);
  const common = `fill="none" stroke="${colour}" stroke-width="${f(strokeOf(e))}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash.map(f).join(' ')}"` : ''}`;
  if (e.type === 'circle') {
    return `<circle${idAttr} cx="${f(e.center[0])}" cy="${f(-e.center[1])}" r="${f(e.radiusMm)}" ${common}>${t}</circle>`;
  }
  const pts = e.points.map(([x, y]) => `${f(x)},${f(-y)}`).join(' ');
  return `<${e.closed ? 'polygon' : 'polyline'}${idAttr} points="${pts}" ${common}>${t}</${e.closed ? 'polygon' : 'polyline'}>`;
}

/** SVG as a string. Millimetre user units, y flipped, one Inkscape layer group per IR layer. */
export function exportSvg(ir: DrawingIR, opts: SvgOptions = {}): string {
  return exportSvgDetailed(ir, opts).data;
}

/** Kept for the web app: SVG with default options. */
export function irToSvg(ir: DrawingIR, opts: SvgOptions = {}): string {
  return exportSvg(ir, { xmlDeclaration: false, ...opts });
}
