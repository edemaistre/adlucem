import type { DrawingIR, Entity } from '@adlucem/drawing';
import {
  DEFAULT_TONES,
  type Bounds,
  type CommonOptions,
  type ToneColours,
  cleanDash,
  contentBounds,
  entityExtent,
  fmtNum,
  groupByLayer,
  parseHex,
  resolveColour,
  selectEntities,
  strokeOf,
  validBounds,
} from './common.ts';
import { Content, PdfDoc, type Rgb, pdfDate, pdfInfoString, pmm } from './pdf/doc.ts';
import { textWidthMm } from './pdf/font.ts';
import {
  DEFAULT_MARGIN_MM,
  DEFAULT_MAX_TILES,
  DEFAULT_OVERLAP_MM,
  DEFAULT_STRIP_MM,
  type Orientation,
  type Paper,
  type Tile,
  type TilePlan,
  planTiles,
  resolvePaper,
} from './tiling.ts';

/** Strings printed on every sheet. Override them to translate. */
export interface PdfLabels {
  /** e.g. "Sheet 2 of 6 (column 2, row 1)". */
  tile: (info: { index: number; count: number; column: number; row: number; columns: number; rows: number }) => string;
  /** Document scale line on tiled sheets. */
  scale: string;
  /** Text under the 100 mm ruler. */
  ruler: string;
  /** Preview scale line, given the printed scale as text such as "1:2.5". */
  fitScale: (scale: string) => string;
  /** Text under the bar on a fit page. */
  fitBar: string;
}

export const DEFAULT_PDF_LABELS: PdfLabels = {
  tile: ({ index, count, column, row }) => `Sheet ${index} of ${count} (column ${column}, row ${row})`,
  scale: '1:1, print at 100%, do not fit to page',
  ruler: 'Ruler: 100.00 mm between the outer ticks. Any other length means the print is scaled.',
  fitScale: (s) => `Preview at ${s}. Not a true-scale print: use the tiled export for 1:1.`,
  fitBar: 'Bar: 100 mm of the drawing at the preview scale.',
};

export interface PdfOptions extends CommonOptions {
  /** 'tiled' (default): true scale 1:1 over as many sheets as needed. 'fit': one preview page at a stated reduced scale. */
  mode?: 'tiled' | 'fit';
  /** Sheet size. Default A4. */
  paper?: Paper;
  orientation?: Orientation;
  /** Overlap between tiles, mm. Default 10. */
  overlapMm?: number;
  /** Unprinted sheet margin, mm. Default 10. */
  marginMm?: number;
  /** Height of the information strip, mm. Default 24. */
  stripMm?: number;
  /** Refuse more sheets than this. Default 400. */
  maxTiles?: number;
  /** Area to tile: 'content' (default) is the IR bounds united with every entity, 'bounds' is the IR bounds only. */
  area?: 'bounds' | 'content';
  /** Padding added around the area, mm. Default 2. */
  padMm?: number;
  tones?: Partial<ToneColours>;
  /** Draw the registration marks. Default true. */
  registrationMarks?: boolean;
  labels?: Partial<PdfLabels>;
  /** Document title for the Info dictionary. */
  title?: string;
  /** Creation date as ISO 8601 UTC text, e.g. "2026-12-12T10:00:00Z". Never read from a clock: omitted when not given. */
  creationDate?: string;
  /** Deflate content streams. Default true. */
  compress?: boolean;
  /** Fit mode only: allow scales above 1:1. Default false. */
  allowEnlarge?: boolean;
}

export interface PdfResult {
  data: Uint8Array;
  warnings: string[];
  /** The tile plan, null in fit mode. */
  plan: TilePlan | null;
  /** Fit mode: printed scale factor (page mm per drawing mm), 1 in tiled mode. */
  scale: number;
}

const BLACK: Rgb = [0, 0, 0];
/** Ruler length in mm. */
export const RULER_MM = 100;
/** Marked-content tag wrapped around the calibration ruler of every tiled sheet. */
// The marked-content tag keeps the name used before the rename to AdLucem: saved sample PDFs and the gate 3 parsers read it.
export const RULER_TAG = 'GnomonRuler';
export const PDF_MARK_ARM_MM = 3;

function toneRgb(layer: string, e: Entity, tones: ToneColours): Rgb {
  return parseHex(resolveColour(layer, e.style?.tone, tones)) ?? BLACK;
}

interface Prepared {
  layer: string;
  e: Entity;
  ext: Bounds;
}

/** Draw the entities with page = origin + scale * (drawing - ref). All lengths scale with `scale`. */
function drawEntities(c: Content, items: Prepared[], tones: ToneColours, scale: number, ox: number, oy: number, rx: number, ry: number, clip: Bounds | null, warn: { replaced: number }): void {
  const mx = (x: number) => ox + scale * (x - rx);
  const my = (y: number) => oy + scale * (y - ry);
  c.round();
  let lastStroke = '';
  for (const { layer, e, ext } of items) {
    if (clip) {
      const pad = strokeOf(e) / 2 + 1e-6;
      if (ext[2] + pad < clip[0] || ext[0] - pad > clip[2] || ext[3] + pad < clip[1] || ext[1] - pad > clip[3]) continue;
    }
    const rgb = toneRgb(layer, e, tones);
    if (e.type === 'text') {
      const w = textWidthMm(e.text, e.heightMm, false);
      const dx = e.anchor === 'middle' ? -w / 2 : e.anchor === 'end' ? -w : 0;
      const a = ((e.angleDeg ?? 0) * Math.PI) / 180;
      const sx = e.position[0] + dx * Math.cos(a);
      const sy = e.position[1] + dx * Math.sin(a);
      const ang = typeof e.angleDeg === 'number' && Number.isFinite(e.angleDeg) ? e.angleDeg : 0;
      warn.replaced += c.text('F1', e.heightMm * scale, mx(sx), my(sy), ang, e.text, rgb);
      continue;
    }
    const dash = cleanDash(e.style?.dash);
    const key = `${rgb.join(',')}|${strokeOf(e)}|${dash ? dash.join(',') : ''}`;
    if (key !== lastStroke) {
      c.strokeColour(rgb);
      c.lineWidth(Math.max(strokeOf(e) * scale, scale === 1 ? 0 : 0.1));
      c.dash(dash ? dash.map((d) => d * scale) : null);
      lastStroke = key;
    }
    if (e.type === 'circle') c.circle(mx(e.center[0]), my(e.center[1]), e.radiusMm * scale);
    else if (e.points.length === 1) {
      // A one-point polyline is drawn as a round dot.
      const [x, y] = e.points[0]!;
      c.raw(`${pmm(mx(x))} ${pmm(my(y))} m ${pmm(mx(x))} ${pmm(my(y))} l S`);
    } else c.polyline(e.points.map(([x, y]) => [mx(x), my(y)] as [number, number]), !!e.closed);
  }
  c.dash(null);
}

function drawRuler(c: Content, x0: number, y0: number, unitMm: number, labelUnits: boolean, tag: string): void {
  // x0, y0: left end of the baseline, page mm. unitMm: printed mm per 10 drawing mm tick step is 10 * unit.
  c.save();
  c.butt();
  c.strokeColour(BLACK);
  c.beginMarked(tag);
  c.lineWidth(0.25);
  c.dash(null);
  c.line(x0, y0, x0 + RULER_MM * unitMm, y0);
  for (let i = 0; i <= 10; i++) {
    const x = x0 + i * 10 * unitMm;
    const tall = i === 0 || i === 5 || i === 10;
    c.line(x, y0, x, y0 + (tall ? 3.5 : 2));
  }
  c.endMarked();
  if (labelUnits) {
    for (let i = 0; i <= 10; i++) {
      const x = x0 + i * 10 * unitMm;
      c.textAnchored('F1', 2, x, y0 + 4.2, String(i * 10), 'middle', BLACK);
    }
  }
  c.restore();
}

function registrationMarks(c: Content, x: number, y: number, w: number, h: number): void {
  c.save();
  c.butt();
  c.strokeColour(BLACK);
  c.lineWidth(0.2);
  c.dash(null);
  for (const [cx, cy] of [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ] as [number, number][]) {
    c.line(cx - PDF_MARK_ARM_MM, cy, cx + PDF_MARK_ARM_MM, cy);
    c.line(cx, cy - PDF_MARK_ARM_MM, cx, cy + PDF_MARK_ARM_MM);
  }
  c.restore();
}

function formatScale(s: number): string {
  if (s >= 1) return `${fmtNum(s, 2)}:1`;
  return `1:${fmtNum(1 / s, 2)}`;
}

function pageObjects(doc: PdfDoc, fonts: { f1: number; f2: number }, pagesNum: number, widthMm: number, heightMm: number, content: Content, compress: boolean): number {
  const cs = doc.addStream('', content.toBytes(), compress);
  return doc.add(`<< /Type /Page /Parent ${pagesNum} 0 R /MediaBox [0 0 ${pmm(widthMm)} ${pmm(heightMm)}] /Resources << /Font << /F1 ${fonts.f1} 0 R /F2 ${fonts.f2} 0 R >> /ProcSet [/PDF /Text] >> /Contents ${cs} 0 R >>`);
}

/** Shared document skeleton: fonts, pages tree, catalog, info. Returns a function that finishes the file. */
export function startDocument(opts: { title?: string; creationDate?: string; compress: boolean }, warnings: string[]) {
  const doc = new PdfDoc();
  const catalog = doc.alloc();
  const pages = doc.alloc();
  const info = doc.alloc();
  const f1 = doc.add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = doc.add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids: number[] = [];
  return {
    doc,
    addPage(widthMm: number, heightMm: number, content: Content): void {
      kids.push(pageObjects(doc, { f1, f2 }, pages, widthMm, heightMm, content, opts.compress));
    },
    finish(): Uint8Array {
      doc.set(pages, `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`);
      doc.set(catalog, `<< /Type /Catalog /Pages ${pages} 0 R >>`);
      let i = '<< /Producer (AdLucem exporters)';
      if (opts.title) i += ` /Title ${pdfInfoString(opts.title)}`;
      if (opts.creationDate) {
        const d = pdfDate(opts.creationDate);
        if (d) i += ` /CreationDate (${d})`;
        else warnings.push(`creationDate "${opts.creationDate}" is not an ISO 8601 UTC date: omitted`);
      }
      doc.set(info, i + ' >>');
      return doc.build(catalog, info);
    },
  };
}

/** PDF writer returning bytes, warnings and the tile plan. */
export function exportPdfDetailed(ir: DrawingIR, opts: PdfOptions = {}): PdfResult {
  const warnings: string[] = [];
  const tones: ToneColours = { ...DEFAULT_TONES, ...opts.tones };
  const labels: PdfLabels = { ...DEFAULT_PDF_LABELS, ...opts.labels };
  const entities = selectEntities(ir, opts, warnings);
  const compress = opts.compress !== false;
  const pad = typeof opts.padMm === 'number' && Number.isFinite(opts.padMm) && opts.padMm >= 0 ? opts.padMm : 2;
  const items: Prepared[] = [];
  for (const [layer, list] of groupByLayer(entities)) for (const e of list) items.push({ layer, e, ext: entityExtent(e) });

  let area: Bounds;
  if (opts.area === 'bounds') {
    area = validBounds(ir.bounds) ? [...ir.bounds] : contentBounds({ ...ir, bounds: undefined as unknown as Bounds }, entities);
  } else area = contentBounds(ir, entities);
  area = [area[0] - pad, area[1] - pad, area[2] + pad, area[3] + pad];

  const stripMm = opts.stripMm ?? DEFAULT_STRIP_MM;
  const marginMm = opts.marginMm ?? DEFAULT_MARGIN_MM;
  const sd = startDocument({ title: opts.title, creationDate: opts.creationDate, compress }, warnings);
  const warn = { replaced: 0 };
  const orient = opts.orientation ?? 'auto';

  if (opts.mode === 'fit') {
    const paper = resolvePaper(opts.paper ?? 'A4');
    const fitPage = (o: 'portrait' | 'landscape') => {
      const sw = o === 'portrait' ? paper.widthMm : paper.heightMm;
      const sh = o === 'portrait' ? paper.heightMm : paper.widthMm;
      const ww = sw - 2 * marginMm;
      const wh = sh - 2 * marginMm - stripMm;
      const dw = Math.max(area[2] - area[0], 1e-6);
      const dh = Math.max(area[3] - area[1], 1e-6);
      let s = Math.min(ww / dw, wh / dh);
      if (!opts.allowEnlarge) s = Math.min(s, 1);
      return { o, sw, sh, ww, wh, s };
    };
    if (!(paper.widthMm - 2 * marginMm > 20 && paper.heightMm - 2 * marginMm - stripMm > 20)) throw new RangeError('sheet too small for the margins and the information strip');
    const cands = orient === 'auto' ? [fitPage('portrait'), fitPage('landscape')] : [fitPage(orient)];
    const best = cands.reduce((a, b) => (b.s > a.s + 1e-12 ? b : a));
    const { sw, sh, ww, wh, s } = best;
    const dw = area[2] - area[0];
    const dh = area[3] - area[1];
    const c = new Content();
    const ox = marginMm + (ww - s * dw) / 2;
    const oy = marginMm + stripMm + (wh - s * dh) / 2;
    c.save();
    c.clipRect(marginMm, marginMm + stripMm, ww, wh);
    drawEntities(c, items, tones, s, ox, oy, area[0], area[1], null, warn);
    c.restore();
    c.save();
    c.strokeColour(BLACK);
    c.lineWidth(0.2);
    c.raw(`${pmm(marginMm)} ${pmm(marginMm + stripMm)} ${pmm(ww)} ${pmm(wh)} re S`);
    c.restore();
    const scaleText = formatScale(s);
    warn.replaced += c.textAnchored('F2', 3.6, marginMm, marginMm + stripMm - 6, labels.fitScale(scaleText), 'start', BLACK);
    drawRuler(c, marginMm + 4, marginMm + 8, s, false, 'GnomonScaleBar');
    warn.replaced += c.textAnchored('F1', 2.8, marginMm + 4, marginMm + 2.5, labels.fitBar, 'start', BLACK);
    sd.addPage(sw, sh, c);
    if (warn.replaced > 0) warnings.push(`${warn.replaced} character${warn.replaced === 1 ? '' : 's'} outside the Helvetica WinAnsi set replaced by "?"`);
    if (opts.warnings) opts.warnings.push(...warnings);
    return { data: sd.finish(), warnings, plan: null, scale: s };
  }

  const plan = planTiles(area, opts.paper ?? 'A4', opts.overlapMm ?? DEFAULT_OVERLAP_MM, { marginMm, stripMm, orientation: orient, maxTiles: opts.maxTiles ?? DEFAULT_MAX_TILES });
  for (const t of plan.tiles) sd.addPage(plan.sheetWidthMm, plan.sheetHeightMm, tileContent(plan, t, items, tones, labels, opts.registrationMarks !== false, warn));
  if (warn.replaced > 0) warnings.push(`${warn.replaced} character${warn.replaced === 1 ? '' : 's'} outside the Helvetica WinAnsi set replaced by "?"`);
  if (opts.warnings) opts.warnings.push(...warnings);
  return { data: sd.finish(), warnings, plan, scale: 1 };
}

/** Content of one sheet. Page position (mm) = margin + (drawing - window origin), so the scale is exactly 1. */
function tileContent(plan: TilePlan, t: Tile, items: Prepared[], tones: ToneColours, labels: PdfLabels, marks: boolean, warn: { replaced: number }): Content {
  const m = plan.marginMm;
  const b = m; // bottom of the strip
  const wy = m + plan.stripMm; // bottom of the window
  const c = new Content();
  c.save();
  c.clipRect(m, wy, plan.windowWidthMm, plan.windowHeightMm);
  drawEntities(c, items, tones, 1, m, wy, t.windowMm[0], t.windowMm[1], t.windowMm, warn);
  c.restore();
  if (marks) registrationMarks(c, m, wy, plan.windowWidthMm, plan.windowHeightMm);
  const top = b + plan.stripMm;
  warn.replaced += c.textAnchored('F2', 3.6, m + 6, top - 5, labels.tile({ index: t.index, count: plan.count, column: t.column, row: t.row, columns: plan.columns, rows: plan.rows }), 'start', BLACK);
  warn.replaced += c.textAnchored('F1', 3, m + 6, top - 9.5, labels.scale, 'start', BLACK);
  drawRuler(c, m + 6, b + 6.5, 1, true, RULER_TAG);
  warn.replaced += c.textAnchored('F1', 2.4, m + 6, b + 1.8, labels.ruler, 'start', BLACK);
  return c;
}

/** True-scale tiled PDF (default) or single fit page, as bytes. */
export function exportPdf(ir: DrawingIR, opts: PdfOptions = {}): Uint8Array {
  return exportPdfDetailed(ir, opts).data;
}

