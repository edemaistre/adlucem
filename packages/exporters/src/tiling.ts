import type { Bounds } from './common.ts';
import { inRange } from './common.ts';

export interface PaperSize {
  name: string;
  /** Width in portrait orientation, mm. */
  widthMm: number;
  /** Height in portrait orientation, mm. */
  heightMm: number;
}

/** Paper sizes in millimetres, portrait. ISO 216 sizes are exact; US sizes are inches times 25.4 exactly. */
export const PAPER_SIZES = {
  A5: { name: 'A5', widthMm: 148, heightMm: 210 },
  A4: { name: 'A4', widthMm: 210, heightMm: 297 },
  A3: { name: 'A3', widthMm: 297, heightMm: 420 },
  A2: { name: 'A2', widthMm: 420, heightMm: 594 },
  Letter: { name: 'Letter', widthMm: 8.5 * 25.4, heightMm: 11 * 25.4 },
  Legal: { name: 'Legal', widthMm: 8.5 * 25.4, heightMm: 14 * 25.4 },
  Tabloid: { name: 'Tabloid', widthMm: 11 * 25.4, heightMm: 17 * 25.4 },
} as const satisfies Record<string, PaperSize>;

export type PaperName = keyof typeof PAPER_SIZES;

export type Orientation = 'portrait' | 'landscape' | 'auto';

/** A sheet size: a name from the table or a custom size in millimetres. */
export type Paper = PaperName | PaperSize;

export function resolvePaper(p: Paper): PaperSize {
  if (typeof p === 'string') {
    const s = PAPER_SIZES[p];
    if (!s) throw new RangeError(`unknown paper size "${p}"`);
    return s;
  }
  if (!(inRange(p.widthMm) && inRange(p.heightMm) && p.widthMm > 0 && p.heightMm > 0)) throw new RangeError('custom paper size must be positive and finite');
  return p;
}

export interface TileOptions {
  /** Overlap between neighbouring tiles, mm. Default 10. */
  overlapMm?: number;
  /** Unprinted margin on every side of the sheet, mm. Default 10. */
  marginMm?: number;
  /** Height of the information strip at the foot of every sheet (label, scale text, ruler), mm. Default 24. */
  stripMm?: number;
  /** Default 'auto': the orientation that needs fewer sheets, portrait when equal. */
  orientation?: Orientation;
  /** Refuse plans with more sheets than this. Default 400. */
  maxTiles?: number;
}

export interface Tile {
  /** 1-based, row-major from the top-left tile. */
  index: number;
  /** 1-based. */
  column: number;
  /** 1-based, counted from the top. */
  row: number;
  /** Drawing-space window shown on this sheet, mm: [minX, minY, maxX, maxY]. */
  windowMm: Bounds;
}

export interface TilePlan {
  paper: PaperSize;
  orientation: 'portrait' | 'landscape';
  sheetWidthMm: number;
  sheetHeightMm: number;
  marginMm: number;
  stripMm: number;
  overlapMm: number;
  /** Size of the drawing window on each sheet, mm. */
  windowWidthMm: number;
  windowHeightMm: number;
  columns: number;
  rows: number;
  count: number;
  /** The area that must be covered, as given. */
  coverMm: Bounds;
  /** The drawing-space rectangle covered by the whole grid (at least coverMm). */
  gridMm: Bounds;
  tiles: Tile[];
}

export const DEFAULT_OVERLAP_MM = 10;
export const DEFAULT_MARGIN_MM = 10;
export const DEFAULT_STRIP_MM = 24;
export const DEFAULT_MAX_TILES = 400;
/** Smallest window width that holds the 100 mm calibration ruler with room around it. */
export const MIN_WINDOW_WIDTH_MM = 108;

function countFor(extent: number, window: number, overlap: number): number {
  if (extent <= window) return 1;
  return 1 + Math.ceil((extent - window) / (window - overlap) - 1e-9);
}

function plan(cover: Bounds, paper: PaperSize, orient: 'portrait' | 'landscape', o: Required<Omit<TileOptions, 'orientation'>>): TilePlan {
  const sw = orient === 'portrait' ? paper.widthMm : paper.heightMm;
  const sh = orient === 'portrait' ? paper.heightMm : paper.widthMm;
  const ww = sw - 2 * o.marginMm;
  const wh = sh - 2 * o.marginMm - o.stripMm;
  if (!(ww >= MIN_WINDOW_WIDTH_MM)) throw new RangeError(`sheet too narrow: the drawing window is ${ww} mm wide, at least ${MIN_WINDOW_WIDTH_MM} mm is needed for the 100 mm ruler`);
  if (!(wh > 0)) throw new RangeError('sheet too short for the margins and the information strip');
  if (!(o.overlapMm >= 0 && o.overlapMm < Math.min(ww, wh))) throw new RangeError('overlap must be at least 0 and smaller than the drawing window');
  const dw = cover[2] - cover[0];
  const dh = cover[3] - cover[1];
  const columns = countFor(dw, ww, o.overlapMm);
  const rows = countFor(dh, wh, o.overlapMm);
  if (columns * rows > o.maxTiles) throw new RangeError(`the drawing needs ${columns * rows} sheets, more than the limit of ${o.maxTiles}`);
  const gridW = columns * ww - (columns - 1) * o.overlapMm;
  const gridH = rows * wh - (rows - 1) * o.overlapMm;
  const cx = (cover[0] + cover[2]) / 2;
  const cy = (cover[1] + cover[3]) / 2;
  const gx0 = cx - gridW / 2;
  const gy1 = cy + gridH / 2;
  const tiles: Tile[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const x0 = gx0 + c * (ww - o.overlapMm);
      const top = gy1 - r * (wh - o.overlapMm);
      tiles.push({ index: r * columns + c + 1, column: c + 1, row: r + 1, windowMm: [x0, top - wh, x0 + ww, top] });
    }
  }
  return {
    paper,
    orientation: orient,
    sheetWidthMm: sw,
    sheetHeightMm: sh,
    marginMm: o.marginMm,
    stripMm: o.stripMm,
    overlapMm: o.overlapMm,
    windowWidthMm: ww,
    windowHeightMm: wh,
    columns,
    rows,
    count: columns * rows,
    coverMm: cover,
    gridMm: [gx0, gy1 - gridH, gx0 + gridW, gy1],
    tiles,
  };
}

/**
 * Plan the sheets that cover `bounds` (mm, [minX, minY, maxX, maxY]) on the given paper.
 *
 * Each sheet shows a drawing window of (sheet - 2 margin) wide and (sheet - 2 margin - strip) high. Neighbouring windows
 * overlap by `overlap` mm. The grid is centred on the area to cover. Tiles are numbered row-major from the top-left.
 */
export function planTiles(bounds: Bounds, paper: Paper, overlap: number = DEFAULT_OVERLAP_MM, options: Omit<TileOptions, 'overlapMm'> = {}): TilePlan {
  if (!(Array.isArray(bounds) && bounds.length === 4 && bounds.every(inRange) && bounds[2] >= bounds[0] && bounds[3] >= bounds[1])) {
    throw new RangeError('bounds must be four finite numbers [minX, minY, maxX, maxY] with max >= min');
  }
  const p = resolvePaper(paper);
  const o = {
    overlapMm: overlap,
    marginMm: options.marginMm ?? DEFAULT_MARGIN_MM,
    stripMm: options.stripMm ?? DEFAULT_STRIP_MM,
    maxTiles: options.maxTiles ?? DEFAULT_MAX_TILES,
  };
  if (!(o.marginMm >= 4)) throw new RangeError('margin must be at least 4 mm so that the registration marks fit');
  if (!(o.stripMm >= 20)) throw new RangeError('strip must be at least 20 mm');
  const orientation = options.orientation ?? 'auto';
  if (orientation !== 'auto') return plan(bounds, p, orientation, o);
  let a: TilePlan | null = null;
  let b: TilePlan | null = null;
  let firstError: unknown;
  try {
    a = plan(bounds, p, 'portrait', o);
  } catch (e) {
    firstError = e;
  }
  try {
    b = plan(bounds, p, 'landscape', o);
  } catch (e) {
    firstError ??= e;
  }
  if (a && b) return b.count < a.count ? b : a;
  const r = a ?? b;
  if (!r) throw firstError;
  return r;
}
