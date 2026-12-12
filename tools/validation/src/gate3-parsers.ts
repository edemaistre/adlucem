/**
 * Gate 3 "scale truth": independent readers for the files the real application downloads (SVG, DXF, tiled PDF).
 *
 * Nothing here imports the exporters. Each reader is a small parser written from the file formats alone:
 *  - SVG: a regular expression pass over polyline, polygon, circle and text elements (millimetre user units, y down).
 *  - DXF: group-code pairs, R12 ENTITIES section (LINE, POLYLINE with VERTEX, CIRCLE, TEXT).
 *  - PDF: the pdfjs-dist operator list (vector paths with the current transformation matrix), the poppler tool pdftotext -bbox
 *    (word boxes) and pdftoppm at 600 dpi (raster, ruler measured in pixels).
 * The comparisons take a Drawing IR rendered from the same document by the kernel and report the worst coordinate error in mm.
 */
import { execFileSync } from 'node:child_process';
import type { DrawingIR, Entity } from '../../../packages/drawing/src/ir.ts';

export const PT_TO_MM = 25.4 / 72;
export type Pt = [number, number];

// ---------------------------------------------------------------------------------------------------------------- SVG

export interface SvgShape {
  id: string;
  kind: 'polyline' | 'polygon' | 'circle' | 'text';
  /** Points in drawing coordinates (mm, y up): the file stores y down, the reader flips it back. */
  points: Pt[];
  r?: number;
  text?: string;
  heightMm?: number;
}

export interface ParsedSvg {
  widthMm: number;
  heightMm: number;
  viewBox: [number, number, number, number];
  shapes: SvgShape[];
  layerGroups: string[];
}

const unescapeXml = (s: string): string => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, d: string) => String.fromCharCode(Number(d))).replace(/&amp;/g, '&');

export function parseSvg(svg: string): ParsedSvg {
  const root = /<svg\b[^>]*>/.exec(svg);
  if (!root) throw new Error('no <svg> element');
  const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  const w = attr(root[0], 'width');
  const h = attr(root[0], 'height');
  const vb = attr(root[0], 'viewBox');
  if (!w || !h || !vb) throw new Error('svg root without width, height or viewBox');
  if (!w.endsWith('mm') || !h.endsWith('mm')) throw new Error('svg size is not in mm');
  const viewBox = vb.split(/\s+/).map(Number) as [number, number, number, number];
  const shapes: SvgShape[] = [];
  for (const m of svg.matchAll(/<(polyline|polygon)\s+data-id="([^"]*)"\s+points="([^"]*)"/g)) {
    const points = m[3]!.trim() === '' ? [] : m[3]!.trim().split(/\s+/).map((p): Pt => {
      const [x, y] = p.split(',').map(Number);
      return [x!, -y!];
    });
    shapes.push({ id: unescapeXml(m[2]!), kind: m[1] as 'polyline' | 'polygon', points });
  }
  for (const m of svg.matchAll(/<circle\s+data-id="([^"]*)"\s+cx="([^"]*)"\s+cy="([^"]*)"\s+r="([^"]*)"/g)) {
    shapes.push({ id: unescapeXml(m[1]!), kind: 'circle', points: [[Number(m[2]), -Number(m[3])]], r: Number(m[4]) });
  }
  for (const m of svg.matchAll(/<text\s+data-id="([^"]*)"\s+x="([^"]*)"\s+y="([^"]*)"\s+font-size="([^"]*)"[^>]*>(?:<title>[^<]*<\/title>)?([^<]*)<\/text>/g)) {
    shapes.push({ id: unescapeXml(m[1]!), kind: 'text', points: [[Number(m[2]), -Number(m[3])]], heightMm: Number(m[4]), text: unescapeXml(m[5]!) });
  }
  const layerGroups = [...svg.matchAll(/<g\s+id="layer-([^"]*)"/g)].map((m) => m[1]!);
  return { widthMm: parseFloat(w), heightMm: parseFloat(h), viewBox, shapes, layerGroups };
}

// ---------------------------------------------------------------------------------------------------------------- DXF

export interface DxfEntity {
  kind: 'LINE' | 'POLYLINE' | 'CIRCLE' | 'TEXT';
  layer: string;
  points: Pt[];
  closed?: boolean;
  radius?: number;
  height?: number;
  text?: string;
}

export interface ParsedDxf {
  version: string;
  insUnits: number | null;
  measurement: number | null;
  layers: string[];
  entities: DxfEntity[];
  endsWithEof: boolean;
}

export function parseDxf(dxf: string): ParsedDxf {
  const lines = dxf.split(/\r?\n/);
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([Number(lines[i]!.trim()), lines[i + 1]!.trim()]);
  let version = '';
  let insUnits: number | null = null;
  let measurement: number | null = null;
  const layers: string[] = [];
  const entities: DxfEntity[] = [];
  let i = 0;
  let section = '';
  let headerVar = '';
  let table = '';
  while (i < pairs.length) {
    const [code, val] = pairs[i]!;
    if (code === 0 && val === 'SECTION') {
      section = pairs[i + 1]![1];
      i += 2;
      continue;
    }
    if (code === 0 && val === 'ENDSEC') {
      section = '';
      i++;
      continue;
    }
    if (section === 'HEADER') {
      if (code === 9) headerVar = val;
      else if (headerVar === '$ACADVER' && code === 1) version = val;
      else if (headerVar === '$INSUNITS' && code === 70) insUnits = Number(val);
      else if (headerVar === '$MEASUREMENT' && code === 70) measurement = Number(val);
      i++;
      continue;
    }
    if (section === 'TABLES') {
      if (code === 0 && val === 'TABLE') table = pairs[i + 1]![1];
      if (code === 0 && val === 'LAYER' && table === 'LAYER') layers.push(pairs[i + 1]![1]);
      i++;
      continue;
    }
    if (section === 'ENTITIES' && code === 0 && ['LINE', 'CIRCLE', 'TEXT', 'POLYLINE'].includes(val)) {
      const kind = val as DxfEntity['kind'];
      i++;
      const body: [number, string][] = [];
      while (i < pairs.length && pairs[i]![0] !== 0) body.push(pairs[i++]!);
      const get = (c: number): string | undefined => body.find((p) => p[0] === c)?.[1];
      const num = (c: number): number => Number(get(c));
      const layer = get(8) ?? '';
      if (kind === 'LINE') entities.push({ kind, layer, points: [[num(10), num(20)], [num(11), num(21)]] });
      else if (kind === 'CIRCLE') entities.push({ kind, layer, points: [[num(10), num(20)]], radius: num(40) });
      else if (kind === 'TEXT') entities.push({ kind, layer, points: [[num(10), num(20)]], height: num(40), text: get(1) ?? '' });
      else {
        const closed = (Number(get(70) ?? '0') & 1) === 1;
        const pts: Pt[] = [];
        while (i < pairs.length && pairs[i]![0] === 0 && pairs[i]![1] === 'VERTEX') {
          i++;
          const vb: [number, string][] = [];
          while (i < pairs.length && pairs[i]![0] !== 0) vb.push(pairs[i++]!);
          pts.push([Number(vb.find((p) => p[0] === 10)![1]), Number(vb.find((p) => p[0] === 20)![1])]);
        }
        if (!(pairs[i] && pairs[i]![0] === 0 && pairs[i]![1] === 'SEQEND')) throw new Error('POLYLINE without SEQEND');
        i++;
        while (i < pairs.length && pairs[i]![0] !== 0) i++;
        entities.push({ kind, layer, points: pts, closed });
      }
      continue;
    }
    i++;
  }
  const last = pairs[pairs.length - 1];
  return { version, insUnits, measurement, layers, entities, endsWithEof: !!last && last[0] === 0 && last[1] === 'EOF' };
}

// ---------------------------------------------------------------------------------------------------------------- PDF

export interface PdfStroke {
  /** Vertices of the path (end points only), page millimetres, origin bottom-left. */
  points: Pt[];
  closed: boolean;
  /** Number of cubic segments. */
  curves: number;
  /** Marked-content tag active when the path was stroked, or null. */
  tag: string | null;
  /** True for strokes drawn inside a clipping rectangle (the drawing window); false for marks, ruler and text strip. */
  clipped: boolean;
}

export interface PdfPageModel {
  widthMm: number;
  heightMm: number;
  strokes: PdfStroke[];
  text: { str: string; xMm: number; yMm: number; widthMm: number }[];
}

type Matrix = [number, number, number, number, number, number];
const mul = (m: Matrix, n: Matrix): Matrix => [
  n[0] * m[0] + n[1] * m[2], n[0] * m[1] + n[1] * m[3],
  n[2] * m[0] + n[3] * m[2], n[2] * m[1] + n[3] * m[3],
  n[4] * m[0] + n[5] * m[2] + m[4], n[4] * m[1] + n[5] * m[3] + m[5],
];

export async function parsePdf(bytes: Uint8Array): Promise<PdfPageModel[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  const doc = await task.promise;
  const OPS = pdfjs.OPS;
  const pages: PdfPageModel[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const [x0, y0, x1, y1] = page.view as number[];
    const ol = await page.getOperatorList();
    const strokes: PdfStroke[] = [];
    let ctm: Matrix = [1, 0, 0, 1, 0, 0];
    const stack: { ctm: Matrix; clipped: boolean }[] = [];
    let clipped = false;
    let tag: string | null = null;
    for (let k = 0; k < ol.fnArray.length; k++) {
      const fn = ol.fnArray[k];
      const a = ol.argsArray[k] as unknown[];
      if (fn === OPS.save) stack.push({ ctm, clipped });
      else if (fn === OPS.restore) {
        const s = stack.pop();
        if (s) {
          ctm = s.ctm;
          clipped = s.clipped;
        }
      } else if (fn === OPS.transform) ctm = mul(ctm, a as unknown as Matrix);
      else if (fn === OPS.clip) clipped = true;
      else if (fn === OPS.beginMarkedContent) {
        const first = a?.[0] as unknown;
        tag = typeof first === 'string' ? first : ((first as { name?: string })?.name ?? null);
      } else if (fn === OPS.endMarkedContent) tag = null;
      else if (fn === OPS.constructPath) {
        const finalOp = a[0] as number;
        if (finalOp !== OPS.stroke && finalOp !== OPS.closeStroke) continue;
        const raw = (Array.isArray(a[1]) ? (a[1] as ArrayLike<number>[])[0] : a[1]) as ArrayLike<number>;
        const pts: Pt[] = [];
        let closed = finalOp === OPS.closeStroke;
        let curves = 0;
        const put = (x: number, y: number): void => {
          pts.push([(ctm[0] * x + ctm[2] * y + ctm[4]) * PT_TO_MM, (ctm[1] * x + ctm[3] * y + ctm[5]) * PT_TO_MM]);
        };
        for (let i = 0; i < raw.length; ) {
          const c = raw[i++]!;
          if (c === 0 || c === 1) {
            put(raw[i]!, raw[i + 1]!);
            i += 2;
          } else if (c === 2) {
            put(raw[i + 4]!, raw[i + 5]!);
            curves++;
            i += 6;
          } else if (c === 3) {
            put(raw[i + 2]!, raw[i + 3]!);
            curves++;
            i += 4;
          } else if (c === 4) closed = true;
          else throw new Error(`unknown path code ${c}`);
        }
        strokes.push({ points: pts, closed, curves, tag, clipped });
      }
    }
    const tc = await page.getTextContent();
    const text = tc.items.flatMap((it) => ('str' in it && it.str.trim() !== '' ? [{ str: it.str, xMm: it.transform[4]! * PT_TO_MM, yMm: it.transform[5]! * PT_TO_MM, widthMm: it.width * PT_TO_MM }] : []));
    pages.push({ widthMm: (x1! - x0!) * PT_TO_MM, heightMm: (y1! - y0!) * PT_TO_MM, strokes, text });
  }
  await task.destroy();
  return pages;
}

// ---------------------------------------------------------------------------------------------------------------- ruler

export interface RulerReading {
  /** Length of the horizontal baseline, mm. */
  baselineMm: number;
  /** Distance between the first and the last tick, mm. */
  outerTicksMm: number;
  /** Distance between consecutive ticks, mm. */
  spacingsMm: number[];
  tickCount: number;
}

/** Calibration ruler of one sheet from the pdfjs operator list: the paths inside the GnomonRuler marked-content section. */
export function rulerFromPdfjs(page: PdfPageModel): RulerReading {
  const r = page.strokes.filter((s) => s.tag === 'GnomonRuler' && s.points.length === 2);
  const horizontal = r.filter((s) => Math.abs(s.points[0]![1] - s.points[1]![1]) < 1e-6);
  const vertical = r.filter((s) => Math.abs(s.points[0]![0] - s.points[1]![0]) < 1e-6);
  if (horizontal.length !== 1) throw new Error(`expected one baseline, found ${horizontal.length}`);
  const base = horizontal[0]!;
  const xs = vertical.map((s) => s.points[0]![0]).sort((a, b) => a - b);
  return {
    baselineMm: Math.abs(base.points[1]![0] - base.points[0]![0]),
    outerTicksMm: xs[xs.length - 1]! - xs[0]!,
    spacingsMm: xs.slice(1).map((x, i) => x - xs[i]!),
    tickCount: xs.length,
  };
}

export interface Word {
  text: string;
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

/** Word boxes of one page from poppler (pdftotext -bbox), in points, origin top-left. */
export function wordsFromPoppler(pdfPath: string, pageNo: number): { words: Word[]; widthPt: number; heightPt: number } {
  const out = execFileSync('pdftotext', ['-bbox', '-f', String(pageNo), '-l', String(pageNo), pdfPath, '-'], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const pg = /<page width="([\d.]+)" height="([\d.]+)">/.exec(out)!;
  const words = [...out.matchAll(/<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">([^<]*)<\/word>/g)].map((m) => ({
    xMin: Number(m[1]), yMin: Number(m[2]), xMax: Number(m[3]), yMax: Number(m[4]), text: unescapeXml(m[5]!),
  }));
  return { words, widthPt: Number(pg[1]), heightPt: Number(pg[2]) };
}

/**
 * Ruler labels "10" and "90" have the same glyph count and the same advance widths in Helvetica, so the distance between their
 * centres is 80 mm whatever the font metrics. Returns that distance in mm, or null when a label is missing.
 */
export function labelSpanMmFromPoppler(pdfPath: string, pageNo: number): number | null {
  const { words } = wordsFromPoppler(pdfPath, pageNo);
  const pick = (t: string): Word | undefined => {
    // The ruler labels sit in a row together; take the ones with the lowest baseline (largest yMax) on the page.
    const c = words.filter((w) => w.text === t);
    return c.sort((a, b) => b.yMax - a.yMax)[0];
  };
  const a = pick('10');
  const b = pick('90');
  if (!a || !b) return null;
  return ((b.xMin + b.xMax) / 2 - (a.xMin + a.xMax) / 2) * PT_TO_MM;
}

export interface Grey {
  width: number;
  height: number;
  data: Uint8Array;
}

/** The bottom strip of a page rendered by pdftoppm at the given resolution, 8-bit grey (0 black, 255 white). */
export function rasterStrip(pdfPath: string, pageNo: number, pageWidthMm: number, pageHeightMm: number, dpi = 600, stripMm = 40): Grey {
  const pxPerMm = dpi / 25.4;
  const pageH = Math.ceil(pageHeightMm * pxPerMm);
  const h = Math.ceil(stripMm * pxPerMm);
  const buf = execFileSync(
    'pdftoppm',
    ['-r', String(dpi), '-gray', '-f', String(pageNo), '-l', String(pageNo), '-x', '0', '-y', String(Math.max(0, pageH - h)), '-W', String(Math.ceil(pageWidthMm * pxPerMm) + 2), '-H', String(h), pdfPath],
    { maxBuffer: 256 << 20 },
  );
  // binary PGM: "P5\n<w> <h>\n255\n" then bytes
  let pos = 0;
  const token = (): string => {
    while (buf[pos] === 0x0a || buf[pos] === 0x20 || buf[pos] === 0x0d) pos++;
    let s = '';
    while (buf[pos] !== 0x0a && buf[pos] !== 0x20 && buf[pos] !== 0x0d) s += String.fromCharCode(buf[pos++]!);
    return s;
  };
  if (token() !== 'P5') throw new Error('pdftoppm did not return a binary PGM');
  const width = Number(token());
  const height = Number(token());
  token();
  pos++;
  return { width, height, data: new Uint8Array(buf.buffer, buf.byteOffset + pos, width * height) };
}

export interface RasterRuler {
  /** Length of the baseline in mm, from stroke coverage including the partly covered end pixels. */
  baselineMm: number;
  /** Distance between the centroids of the first and the last tick, mm. */
  outerTicksMm: number;
  spacingsMm: number[];
  tickCount: number;
  /** Stroke thickness of the baseline in mm (nominal 0.25), a check of the vertical scale. */
  thicknessMm: number;
}

/**
 * Measures the printed ruler in a raster: the baseline is the row with the most ink; its length comes from the summed coverage
 * of rows below the centre line (where no tick is drawn), normalised by the coverage of that row; the ticks are the dark
 * column clusters in a band 0.6 to 1.6 mm above the baseline, measured by centroid.
 */
export function rulerFromRaster(img: Grey, dpi = 600): RasterRuler {
  const pxMm = 25.4 / dpi;
  const { width: W, height: H, data } = img;
  const d = (x: number, y: number): number => (255 - data[y * W + x]!) / 255;
  const rowSum = new Float64Array(H);
  for (let y = 0; y < H; y++) {
    let s = 0;
    for (let x = 0; x < W; x++) s += d(x, y);
    rowSum[y] = s;
  }
  let ymax = 0;
  for (let y = 1; y < H; y++) if (rowSum[y]! > rowSum[ymax]!) ymax = y;
  // extent of the dark run on that row, then a column in a gap between ticks (middle + 5 mm)
  let xl = 0;
  while (xl < W && d(xl, ymax) < 0.5) xl++;
  let xr = W - 1;
  while (xr > 0 && d(xr, ymax) < 0.5) xr--;
  const xMid = Math.round((xl + xr) / 2 + 5 / pxMm);
  const col = (y: number): number => d(xMid, y);
  let sumC = 0;
  let sumYC = 0;
  for (let y = Math.max(0, ymax - 30); y < Math.min(H, ymax + 30); y++) {
    sumC += col(y);
    sumYC += col(y) * (y + 0.5);
  }
  const yc = sumYC / sumC; // centre line of the baseline, pixel edge coordinates
  const lengths: number[] = [];
  for (let y = Math.floor(yc + 0.7); y < yc + 0.5 * sumC; y++) {
    const c = col(y);
    if (c < 0.3 || y + 0.5 < yc + 0.7) continue;
    // only the baseline can reach x beyond the outer ticks: sum the row between the dark extremes
    let s = 0;
    for (let x = Math.max(0, xl - 6); x <= Math.min(W - 1, xr + 6); x++) s += d(x, y);
    lengths.push(s / c);
  }
  if (lengths.length === 0) throw new Error('no clean baseline row found');
  const baselinePx = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  // ticks
  const y1 = Math.round(yc - 1.6 / pxMm);
  const y2 = Math.round(yc - 0.6 / pxMm);
  const prof = new Float64Array(W);
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = y1; y <= y2; y++) s += d(x, y);
    prof[x] = s / (y2 - y1 + 1);
  }
  const centroids: number[] = [];
  for (let x = Math.max(0, xl - 20); x <= Math.min(W - 1, xr + 20); ) {
    if (prof[x]! > 0.15) {
      let e = x;
      while (e + 1 < W && prof[e + 1]! > 0.05) e++;
      let s = 0;
      let sx = 0;
      for (let q = x - 3; q <= e + 3; q++) {
        if (q < 0 || q >= W) continue;
        s += prof[q]!;
        sx += prof[q]! * (q + 0.5);
      }
      centroids.push(sx / s);
      x = e + 4;
    } else x++;
  }
  return {
    baselineMm: baselinePx * pxMm,
    outerTicksMm: (centroids[centroids.length - 1]! - centroids[0]!) * pxMm,
    spacingsMm: centroids.slice(1).map((c, i) => (c - centroids[i]!) * pxMm),
    tickCount: centroids.length,
    thicknessMm: sumC * pxMm,
  };
}

// ---------------------------------------------------------------------------------------------------------------- comparisons

export interface Comparison {
  /** IR entities matched with a file entity. */
  matched: number;
  /** Worst coordinate error, mm. */
  maxErrMm: number;
  problems: string[];
}

const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** SVG against the IR, by element id. */
export function compareSvgToIr(ir: DrawingIR, svg: ParsedSvg): Comparison {
  const problems: string[] = [];
  let maxErr = 0;
  let matched = 0;
  const byId = new Map(svg.shapes.map((s) => [s.id, s]));
  const [bx0, by0, bx1, by1] = ir.bounds;
  const vb = svg.viewBox;
  const vbErr = Math.max(Math.abs(vb[0] - bx0), Math.abs(vb[1] + by1), Math.abs(vb[2] - (bx1 - bx0)), Math.abs(vb[3] - (by1 - by0)));
  if (vbErr > 1e-4) problems.push(`viewBox differs from the IR bounds by ${vbErr}`);
  maxErr = Math.max(maxErr, vbErr, Math.abs(svg.widthMm - (bx1 - bx0)), Math.abs(svg.heightMm - (by1 - by0)));
  for (const e of ir.entities) {
    const s = byId.get(e.id);
    if (!s) {
      problems.push(`IR entity ${e.id} not in the SVG`);
      continue;
    }
    matched++;
    if (e.type === 'polyline') {
      if (s.points.length !== e.points.length) problems.push(`${e.id}: ${s.points.length} points, IR ${e.points.length}`);
      else for (let i = 0; i < e.points.length; i++) maxErr = Math.max(maxErr, dist(s.points[i]!, e.points[i]!));
      if ((s.kind === 'polygon') !== !!e.closed) problems.push(`${e.id}: closed flag differs`);
    } else if (e.type === 'circle') {
      if (s.kind !== 'circle') problems.push(`${e.id}: not a circle`);
      else maxErr = Math.max(maxErr, dist(s.points[0]!, e.center), Math.abs(s.r! - e.radiusMm));
    } else {
      if (s.kind !== 'text' || s.text !== e.text) problems.push(`${e.id}: text differs`);
      else maxErr = Math.max(maxErr, dist(s.points[0]!, e.position), Math.abs(s.heightMm! - e.heightMm));
    }
  }
  if (svg.shapes.length !== ir.entities.length) problems.push(`SVG has ${svg.shapes.length} shapes, IR ${ir.entities.length} entities`);
  return { matched, maxErrMm: maxErr, problems };
}

const LAYER_ORDER = ['hours', 'declination', 'analemma', 'furniture', 'construction', 'text', 'cut', 'engrave'];

/** DXF against the IR: entities of each layer in IR order (the file lists them layer by layer). One-point polylines are not written. */
export function compareDxfToIr(ir: DrawingIR, dxf: ParsedDxf): Comparison {
  const problems: string[] = [];
  let maxErr = 0;
  let matched = 0;
  const layers = [...new Set(ir.entities.map((e) => e.layer))].sort((a, b) => (LAYER_ORDER.indexOf(a) + 1 || 99) - (LAYER_ORDER.indexOf(b) + 1 || 99));
  const expected: { layer: string; e: Entity }[] = [];
  for (const l of layers) for (const e of ir.entities) if (e.layer === l && !(e.type === 'polyline' && e.points.length < 2)) expected.push({ layer: l.toUpperCase(), e });
  if (expected.length !== dxf.entities.length) problems.push(`DXF has ${dxf.entities.length} entities, IR gives ${expected.length}`);
  for (let i = 0; i < Math.min(expected.length, dxf.entities.length); i++) {
    const { layer, e } = expected[i]!;
    const f = dxf.entities[i]!;
    if (f.layer !== layer) {
      problems.push(`entity ${i} (${e.id}): layer ${f.layer}, expected ${layer}`);
      continue;
    }
    matched++;
    if (e.type === 'polyline') {
      if (f.kind !== 'LINE' && f.kind !== 'POLYLINE') problems.push(`${e.id}: kind ${f.kind}`);
      else if (f.points.length !== e.points.length) problems.push(`${e.id}: ${f.points.length} vertices, IR ${e.points.length}`);
      else for (let k = 0; k < e.points.length; k++) maxErr = Math.max(maxErr, dist(f.points[k]!, e.points[k]!));
    } else if (e.type === 'circle') {
      if (f.kind !== 'CIRCLE') problems.push(`${e.id}: kind ${f.kind}`);
      else maxErr = Math.max(maxErr, dist(f.points[0]!, e.center), Math.abs(f.radius! - e.radiusMm));
    } else if (f.kind !== 'TEXT') problems.push(`${e.id}: kind ${f.kind}`);
    else maxErr = Math.max(maxErr, dist(f.points[0]!, e.position), Math.abs(f.height! - e.heightMm));
  }
  return { matched, maxErrMm: maxErr, problems };
}

export interface TileFit {
  /** Page index, 1-based. */
  page: number;
  /** page position = drawing position + shift, mm. */
  shiftMm: Pt;
  /** Drawing window shown on the sheet, from the registration crosses: [minX, minY, maxX, maxY], mm. */
  windowMm: [number, number, number, number];
  strokes: number;
  matched: number;
  maxErrMm: number;
  /** Spread of the per-entity shift estimates around the fitted shift, mm. */
  shiftSpreadMm: number;
}

export interface PdfComparison extends Comparison {
  tiles: TileFit[];
  /** Largest deviation of a neighbour window offset from (window size - overlap), mm. */
  reassemblyMm: number;
  /** IR entities drawn on no sheet although their box meets a window. */
  missing: string[];
  textFound: number;
  textExpected: number;
}

interface Item {
  id: string;
  pts: Pt[];
  closed: boolean;
  isCircle: boolean;
  bbox: [number, number, number, number];
}

const bboxOf = (pts: Pt[]): [number, number, number, number] => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];

/**
 * Tiled PDF against the IR. Every drawn path of a sheet must equal an IR path plus one common shift (the sheet position), within
 * the tolerance; the registration crosses give the window of the sheet, from which neighbouring sheets are checked for the
 * overlap they claim. The reader does not use the tile plan of the writer.
 */
export function comparePdfToIr(ir: DrawingIR, pages: PdfPageModel[], overlapMm: number): PdfComparison {
  const problems: string[] = [];
  const items: Item[] = [];
  for (const e of ir.entities) {
    if (e.type === 'polyline') {
      const pts = e.points.length === 1 ? [e.points[0]!, e.points[0]!] : e.points;
      items.push({ id: e.id, pts, closed: !!e.closed, isCircle: false, bbox: bboxOf(e.points) });
    } else if (e.type === 'circle') {
      const [cx, cy] = e.center;
      const r = e.radiusMm;
      items.push({ id: e.id, pts: [[cx + r, cy], [cx, cy + r], [cx - r, cy], [cx, cy - r]], closed: true, isCircle: true, bbox: [cx - r, cy - r, cx + r, cy + r] });
    }
  }
  const tiles: TileFit[] = [];
  const drawnIds = new Set<string>();
  const windowsDrawing: [number, number, number, number][] = [];
  let maxErr = 0;
  let matchedTotal = 0;
  for (let pi = 0; pi < pages.length; pi++) {
    const pg = pages[pi]!;
    const strokes = pg.strokes.filter((s) => s.clipped && s.tag === null);
    // normalise a stroke to comparable points: circles keep the four extreme points of their bounding box
    const norm = strokes.map((s) => {
      if (s.curves > 0) {
        const b = bboxOf(s.points);
        const cx = (b[0] + b[2]) / 2;
        const cy = (b[1] + b[3]) / 2;
        const r = (b[2] - b[0]) / 2;
        return { pts: [[cx + r, cy], [cx, cy + r], [cx - r, cy], [cx, cy - r]] as Pt[], circle: true, closed: true };
      }
      return { pts: s.points, circle: false, closed: s.closed };
    });
    // candidate shifts by shape
    const SHAPE = 2e-3;
    const cand: { it: Item; shift: Pt }[][] = norm.map((s) => {
      const out: { it: Item; shift: Pt }[] = [];
      for (const it of items) {
        if (it.isCircle !== s.circle || it.pts.length !== s.pts.length || it.closed !== s.closed) continue;
        let ok = true;
        for (let j = 1; j < it.pts.length && ok; j++) ok = Math.abs(s.pts[j]![0] - s.pts[0]![0] - (it.pts[j]![0] - it.pts[0]![0])) < SHAPE && Math.abs(s.pts[j]![1] - s.pts[0]![1] - (it.pts[j]![1] - it.pts[0]![1])) < SHAPE;
        if (ok) out.push({ it, shift: [s.pts[0]![0] - it.pts[0]![0], s.pts[0]![1] - it.pts[0]![1]] });
      }
      return out;
    });
    // the sheet shift is the most voted shift (rounded to 0.01 mm)
    const votes = new Map<string, { n: number; shift: Pt }>();
    for (const c of cand) for (const { shift } of c) {
      const key = `${Math.round(shift[0] * 100)},${Math.round(shift[1] * 100)}`;
      const v = votes.get(key);
      if (v) v.n++;
      else votes.set(key, { n: 1, shift });
    }
    let best: { n: number; shift: Pt } | null = null;
    for (const v of votes.values()) if (!best || v.n > best.n) best = v;
    if (!best) {
      if (strokes.length > 0) problems.push(`page ${pi + 1}: ${strokes.length} drawn paths, none matches an IR path`);
      tiles.push({ page: pi + 1, shiftMm: [0, 0], windowMm: [0, 0, 0, 0], strokes: strokes.length, matched: 0, maxErrMm: 0, shiftSpreadMm: 0 });
      continue;
    }
    // refine the shift with the matches that agree with the vote, then measure every vertex
    const agree: { it: Item; k: number }[] = [];
    const usedOnPage = new Set<Item>();
    cand.forEach((c, k) => {
      // two IR paths can coincide (the noon hour line and the substyle line): each drawn path takes a path not taken yet
      const hit = c.find((x) => !usedOnPage.has(x.it) && Math.abs(x.shift[0] - best!.shift[0]) < 0.02 && Math.abs(x.shift[1] - best!.shift[1]) < 0.02);
      if (hit) {
        usedOnPage.add(hit.it);
        agree.push({ it: hit.it, k });
      } else problems.push(`page ${pi + 1}: drawn path ${k} (${norm[k]!.pts.length} points) does not match any IR path at the sheet shift`);
    });
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (const { it, k } of agree) for (let j = 0; j < it.pts.length; j++) {
      sx += norm[k]!.pts[j]![0] - it.pts[j]![0];
      sy += norm[k]!.pts[j]![1] - it.pts[j]![1];
      n++;
    }
    const shift: Pt = [sx / n, sy / n];
    let pageErr = 0;
    let spread = 0;
    for (const { it, k } of agree) {
      let ex = 0;
      let ey = 0;
      for (let j = 0; j < it.pts.length; j++) {
        const dx = norm[k]!.pts[j]![0] - (it.pts[j]![0] + shift[0]);
        const dy = norm[k]!.pts[j]![1] - (it.pts[j]![1] + shift[1]);
        pageErr = Math.max(pageErr, Math.hypot(dx, dy));
        ex += dx;
        ey += dy;
      }
      spread = Math.max(spread, Math.hypot(ex / it.pts.length, ey / it.pts.length));
      drawnIds.add(it.id);
    }
    // window from the registration crosses: strokes outside the clip and the ruler, short horizontal arms
    const arms = pg.strokes.filter((s) => !s.clipped && s.tag === null && s.points.length === 2 && Math.abs(s.points[0]![1] - s.points[1]![1]) < 1e-6 && Math.abs(s.points[0]![0] - s.points[1]![0]) < 10);
    const cx = arms.map((s) => (s.points[0]![0] + s.points[1]![0]) / 2);
    const cy = arms.map((s) => s.points[0]![1]);
    if (arms.length !== 4) problems.push(`page ${pi + 1}: ${arms.length} registration cross arms found, expected 4`);
    const winPage: [number, number, number, number] = [Math.min(...cx), Math.min(...cy), Math.max(...cx), Math.max(...cy)];
    const win: [number, number, number, number] = [winPage[0] - shift[0], winPage[1] - shift[1], winPage[2] - shift[0], winPage[3] - shift[1]];
    windowsDrawing.push(win);
    maxErr = Math.max(maxErr, pageErr);
    matchedTotal += agree.length;
    tiles.push({ page: pi + 1, shiftMm: shift, windowMm: win, strokes: strokes.length, matched: agree.length, maxErrMm: pageErr, shiftSpreadMm: spread });
  }
  // completeness: every IR path whose box meets a window by more than 1 mm is drawn on that sheet's page set
  const missing: string[] = [];
  for (const it of items) {
    const meets = windowsDrawing.some((w) => it.bbox[2] > w[0] + 1 && it.bbox[0] < w[2] - 1 && it.bbox[3] > w[1] + 1 && it.bbox[1] < w[3] - 1);
    if (meets && !drawnIds.has(it.id)) missing.push(it.id);
  }
  if (missing.length > 0) problems.push(`${missing.length} IR paths meet a sheet window but are not drawn: ${missing.slice(0, 5).join(', ')}`);
  // reassembly: windows of neighbouring sheets overlap by the stated overlap
  let reassembly = 0;
  const xs = [...new Set(windowsDrawing.map((w) => Math.round(w[0] * 2) / 2))].sort((a, b) => a - b);
  const ys = [...new Set(windowsDrawing.map((w) => Math.round(w[1] * 2) / 2))].sort((a, b) => a - b);
  const winAt = (x: number, y: number): [number, number, number, number] | undefined => windowsDrawing.find((w) => Math.abs(w[0] - x) < 0.6 && Math.abs(w[1] - y) < 0.6);
  for (const y of ys) {
    for (let c = 0; c + 1 < xs.length; c++) {
      const a = winAt(xs[c]!, y);
      const b = winAt(xs[c + 1]!, y);
      if (a && b) reassembly = Math.max(reassembly, Math.abs(a[2] - b[0] - overlapMm), Math.abs(a[1] - b[1]), Math.abs(a[3] - b[3]));
    }
  }
  for (const x of xs) {
    for (let r = 0; r + 1 < ys.length; r++) {
      const lo = winAt(x, ys[r]!);
      const hi = winAt(x, ys[r + 1]!);
      if (lo && hi) reassembly = Math.max(reassembly, Math.abs(lo[3] - hi[1] - overlapMm), Math.abs(lo[0] - hi[0]), Math.abs(lo[2] - hi[2]));
    }
  }
  // the union of the windows covers the IR bounds
  const [b0, b1, b2, b3] = ir.bounds;
  const u: [number, number, number, number] = [Math.min(...windowsDrawing.map((w) => w[0])), Math.min(...windowsDrawing.map((w) => w[1])), Math.max(...windowsDrawing.map((w) => w[2])), Math.max(...windowsDrawing.map((w) => w[3]))];
  if (!(u[0] <= b0 + 1e-6 && u[1] <= b1 + 1e-6 && u[2] >= b2 - 1e-6 && u[3] >= b3 - 1e-6)) problems.push(`the sheets cover [${u.map((v) => v.toFixed(2)).join(', ')}], the IR bounds are [${ir.bounds.map((v) => v.toFixed(2)).join(', ')}]`);
  // text: every IR text string is printed on some sheet
  const printed = new Set(pages.flatMap((p) => p.text.map((t) => t.str)));
  const irText = ir.entities.filter((e): e is Extract<Entity, { type: 'text' }> => e.type === 'text');
  const textFound = irText.filter((t) => printed.has(t.text)).length;
  return { matched: matchedTotal, maxErrMm: maxErr, problems, tiles, reassemblyMm: reassembly, missing, textFound, textExpected: irText.length };
}

// ---------------------------------------------------------------------------------------------------------------- report

export interface SheetRuler {
  page: number;
  pdfjs: RulerReading;
  raster: RasterRuler;
  /** Distance between the centres of the printed labels "10" and "90" (nominal 80 mm), from pdftotext -bbox. */
  labelSpan80Mm: number | null;
}

export interface PdfReport {
  name: string;
  pages: number;
  paperMm: [number, number];
  rulers: SheetRuler[];
  vsIr: PdfComparison;
}

export interface ScaleReport {
  pdfs: PdfReport[];
  svg: Comparison & { shapes: number; layers: string[] };
  dxf: Comparison & { entities: number; version: string; insUnits: number | null; layers: string[]; endsWithEof: boolean };
  irEntities: number;
}

export interface ScaleInputs {
  pdfs: { name: string; path: string; bytes: Uint8Array }[];
  svg: string;
  dxf: string;
  ir: DrawingIR;
  overlapMm: number;
}

/** Runs every reader on the files of one journey and returns the numbers. */
export async function scaleTruth(input: ScaleInputs): Promise<ScaleReport> {
  const pdfs: PdfReport[] = [];
  for (const f of input.pdfs) {
    const pages = await parsePdf(f.bytes);
    const rulers: SheetRuler[] = pages.map((pg, i) => ({
      page: i + 1,
      pdfjs: rulerFromPdfjs(pg),
      raster: rulerFromRaster(rasterStrip(f.path, i + 1, pg.widthMm, pg.heightMm)),
      labelSpan80Mm: labelSpanMmFromPoppler(f.path, i + 1),
    }));
    pdfs.push({ name: f.name, pages: pages.length, paperMm: [pages[0]!.widthMm, pages[0]!.heightMm], rulers, vsIr: comparePdfToIr(input.ir, pages, input.overlapMm) });
  }
  const svg = parseSvg(input.svg);
  const dxf = parseDxf(input.dxf);
  return {
    pdfs,
    svg: { ...compareSvgToIr(input.ir, svg), shapes: svg.shapes.length, layers: svg.layerGroups },
    dxf: { ...compareDxfToIr(input.ir, dxf), entities: dxf.entities.length, version: dxf.version, insUnits: dxf.insUnits, layers: dxf.layers, endsWithEof: dxf.endsWithEof },
    irEntities: input.ir.entities.length,
  };
}

export const SCALE_LIMITS = { rulerMm: 0.05, coordinateMm: 1e-4, reassemblyMm: 0.1 } as const;

/** Every way the report misses the Gate 3 scale-truth limits; empty when it meets them. */
export function scaleViolations(r: ScaleReport): string[] {
  const v: string[] = [];
  const lim = SCALE_LIMITS;
  for (const p of r.pdfs) {
    if (p.rulers.length !== p.pages) v.push(`${p.name}: ruler read on ${p.rulers.length} of ${p.pages} sheets`);
    for (const s of p.rulers) {
      const at = `${p.name} sheet ${s.page}`;
      if (s.pdfjs.tickCount !== 11) v.push(`${at}: pdfjs sees ${s.pdfjs.tickCount} ticks`);
      if (Math.abs(s.pdfjs.baselineMm - 100) > lim.rulerMm) v.push(`${at}: pdfjs baseline ${s.pdfjs.baselineMm}`);
      if (Math.abs(s.pdfjs.outerTicksMm - 100) > lim.rulerMm) v.push(`${at}: pdfjs outer ticks ${s.pdfjs.outerTicksMm}`);
      if (s.raster.tickCount !== 11) v.push(`${at}: raster sees ${s.raster.tickCount} ticks`);
      if (Math.abs(s.raster.baselineMm - 100) > lim.rulerMm) v.push(`${at}: raster baseline ${s.raster.baselineMm}`);
      if (Math.abs(s.raster.outerTicksMm - 100) > lim.rulerMm) v.push(`${at}: raster outer ticks ${s.raster.outerTicksMm}`);
      if (s.labelSpan80Mm === null || Math.abs(s.labelSpan80Mm - 80) > lim.rulerMm) v.push(`${at}: label span ${s.labelSpan80Mm}`);
    }
    if (p.vsIr.maxErrMm > lim.coordinateMm) v.push(`${p.name}: PDF coordinates differ from the IR by ${p.vsIr.maxErrMm} mm`);
    if (p.vsIr.reassemblyMm > lim.reassemblyMm) v.push(`${p.name}: sheets reassemble within ${p.vsIr.reassemblyMm} mm`);
    if (p.vsIr.textFound !== p.vsIr.textExpected) v.push(`${p.name}: ${p.vsIr.textFound} of ${p.vsIr.textExpected} IR texts printed`);
    for (const x of p.vsIr.problems) v.push(`${p.name}: ${x}`);
  }
  if (r.svg.maxErrMm > lim.coordinateMm) v.push(`SVG coordinates differ from the IR by ${r.svg.maxErrMm} mm`);
  for (const x of r.svg.problems) v.push(`SVG: ${x}`);
  if (r.dxf.maxErrMm > lim.coordinateMm) v.push(`DXF coordinates differ from the IR by ${r.dxf.maxErrMm} mm`);
  for (const x of r.dxf.problems) v.push(`DXF: ${x}`);
  if (r.dxf.insUnits !== 4 || !r.dxf.endsWithEof) v.push('DXF header does not state millimetres or the file does not end with EOF');
  return v;
}
