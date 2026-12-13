/**
 * Gate 3 "scale truth" for the exporters, measured with readers that share no code with the writers:
 * - E.4 calibration ruler 100.00 +- 0.05 mm (content-stream parser, pdfjs operator list, poppler raster)
 * - E.5 SVG, PDF and DXF coordinates equal the IR within 1e-4 mm
 * - E.6 tiles reassemble within 0.1 mm
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { DrawingIR, Entity } from '@adlucem/drawing';
import { RULER_TAG, exportDxf, exportPdfDetailed, exportSvg, type PdfOptions } from '../src/index.ts';
import { prng, syntheticIr } from './helpers/synthetic.ts';
import { pageList, ptToMm, winAnsiToUnicode, type PdfPage } from './helpers/parse-pdf.ts';
import { dxfMaxError, pathPointsMm, pdfTiledMaxError, svgMaxError } from './helpers/compare.ts';
import { rulerFromPdfjs, textFromPdfjs } from './helpers/pdfjs.ts';
import { havePdftoppm, rasterGrey } from './helpers/tools.ts';

const TOL_MM = 1e-4;

/** Ruler length from the content stream: distance between the outer tick centres, and the baseline length. */
function rulerFromContent(page: PdfPage): { outerTicksMm: number; baselineMm: number; ticks: number } {
  const ruler = page.paths.filter((p) => p.tag === RULER_TAG && p.paint === 'S');
  const baseline = ruler.find((p) => Math.abs(p.segs[0]!.n[1]! - p.segs[1]!.n[1]!) < 1e-9)!;
  const ticks = ruler.filter((p) => Math.abs(p.segs[0]!.n[0]! - p.segs[1]!.n[0]!) < 1e-9);
  const xs = ticks.map((t) => t.segs[0]!.n[0]!).sort((a, b) => a - b);
  return {
    outerTicksMm: ptToMm(xs[xs.length - 1]! - xs[0]!),
    baselineMm: ptToMm(Math.abs(baseline.segs[1]!.n[0]! - baseline.segs[0]!.n[0]!)),
    ticks: ticks.length,
  };
}

const sheets: { name: string; opts: PdfOptions; ir: DrawingIR }[] = [
  { name: 'A4 portrait, 1 sheet', opts: { paper: 'A4', orientation: 'portrait' }, ir: syntheticIr(1, [120, 80]) },
  { name: 'A4 auto, tiled', opts: { paper: 'A4' }, ir: syntheticIr(2) },
  { name: 'A3 landscape, tiled', opts: { paper: 'A3', orientation: 'landscape' }, ir: syntheticIr(3, [900, 500]) },
  { name: 'Letter portrait, tiled', opts: { paper: 'Letter', orientation: 'portrait', overlapMm: 15 }, ir: syntheticIr(4, [700, 600]) },
  { name: 'custom 500 x 650, margin 12', opts: { paper: { name: 'poster', widthMm: 500, heightMm: 650 }, marginMm: 12 }, ir: syntheticIr(5, [1200, 900]) },
  { name: 'A5 portrait (narrowest), tiled', opts: { paper: 'A5', orientation: 'portrait' }, ir: syntheticIr(6, [300, 200]) },
];

describe('E.4 calibration ruler is 100.00 +- 0.05 mm on every sheet', () => {
  for (const s of sheets) {
    it(`content-stream parser and pdfjs agree: ${s.name}`, async () => {
      for (const compress of [true, false]) {
        const r = exportPdfDetailed(s.ir, { ...s.opts, compress });
        const pages = pageList(r.data);
        expect(pages).toHaveLength(r.plan!.count);
        for (const pg of pages) {
          const m = rulerFromContent(pg);
          expect(m.ticks).toBe(11);
          expect(Math.abs(m.outerTicksMm - 100)).toBeLessThan(0.05);
          expect(Math.abs(m.baselineMm - 100)).toBeLessThan(0.05);
        }
        const pj = await rulerFromPdfjs(r.data);
        expect(pj.pages).toBe(pages.length);
        for (let i = 0; i < pj.pages; i++) {
          expect(pj.tickCounts[i]).toBe(12);
          // pdfjs reports path boxes in Float32: well inside the 0.05 mm budget.
          expect(Math.abs(pj.lengthsMm[i]! - 100)).toBeLessThan(0.05);
        }
      }
    });
  }

  it('pdfjs sees the same sheet label as the content parser', async () => {
    const r = exportPdfDetailed(syntheticIr(2), { paper: 'A4', orientation: 'portrait' });
    const t = await textFromPdfjs(r.data);
    t.forEach((txt, i) => {
      const tile = r.plan!.tiles[i]!;
      expect(txt).toContain(`Sheet ${tile.index} of ${r.plan!.count} (column ${tile.column}, row ${tile.row})`);
    });
  });

  it.skipIf(!havePdftoppm)('poppler raster at 600 dpi: outer tick centres are 100 mm apart', () => {
    const ir = syntheticIr(1, [120, 80]);
    const r = exportPdfDetailed(ir, { paper: 'A4', orientation: 'portrait' });
    const dpi = 600;
    const pxPerMm = dpi / 25.4;
    // Ruler baseline at 16.5 mm from the bottom edge, ticks from 16 mm to 116 mm from the left. Look 1.0 to 1.6 mm above the baseline,
    // where only the ticks are drawn. Page height 297 mm, image origin at the top.
    const yTop = Math.round((297 - 16.5 - 1.6) * pxPerMm);
    const x0 = Math.round(12 * pxPerMm);
    const img = rasterGrey(r.data, dpi, { x: x0, y: yTop, w: Math.round(112 * pxPerMm), h: Math.round(0.6 * pxPerMm) });
    const profile = new Float64Array(img.w);
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) profile[x]! += (255 - img.px[y * img.w + x]!) / 255 / img.h;
    // centroids of the dark runs
    const centroids: number[] = [];
    let x = 0;
    while (x < img.w) {
      if (profile[x]! > 0.2) {
        let mass = 0;
        let moment = 0;
        const start = x;
        while (x < img.w && profile[x]! > 0.02) {
          mass += profile[x]!;
          moment += profile[x]! * (x + 0.5);
          x++;
        }
        if (x - start > 2) centroids.push(moment / mass);
      } else x++;
    }
    expect(centroids).toHaveLength(11);
    const lengthMm = (centroids[10]! - centroids[0]!) / pxPerMm;
    expect(Math.abs(lengthMm - 100)).toBeLessThan(0.05);
    // and every 10 mm step is 10 mm
    for (let i = 1; i < 11; i++) expect(Math.abs((centroids[i]! - centroids[i - 1]!) / pxPerMm - 10)).toBeLessThan(0.05);
    // the first tick sits where the writer says: 16 mm from the left page edge
    expect(Math.abs((x0 + centroids[0]!) / pxPerMm - 16)).toBeLessThan(0.05);
  });
});

function randomIr(seed: number): DrawingIR {
  const r = prng(seed);
  const n = 1 + Math.floor(r() * 7);
  const entities: Entity[] = [];
  const c = () => -600 + 1200 * r();
  const layers = ['hours', 'declination', 'analemma', 'furniture', 'construction', 'text', 'cut', 'engrave'] as const;
  for (let i = 0; i < n; i++) {
    const layer = layers[Math.floor(r() * layers.length)]!;
    const prov = { kind: 'k', label: `e${i}` };
    const kind = r();
    if (kind < 0.55) {
      const m = 2 + Math.floor(r() * 6);
      entities.push({ id: `e${i}`, type: 'polyline', layer, closed: r() < 0.3, points: Array.from({ length: m }, () => [c(), c()] as [number, number]), provenance: prov });
    } else if (kind < 0.8) entities.push({ id: `e${i}`, type: 'circle', layer, center: [c(), c()], radiusMm: 0.5 + 50 * r(), provenance: prov });
    else entities.push({ id: `e${i}`, type: 'text', layer, position: [c(), c()], text: `t${i}`, heightMm: 1 + 9 * r(), provenance: prov });
  }
  return { version: 1, bounds: [-600, -600, 600, 600], entities };
}

describe('E.5 coordinates equal the IR within 1e-4 mm', () => {
  it('SVG, DXF and tiled PDF on the synthetic dial', () => {
    const ir = syntheticIr(9);
    expect(svgMaxError(ir, exportSvg(ir))).toBeLessThanOrEqual(TOL_MM);
    expect(dxfMaxError(ir, exportDxf(ir))).toBeLessThanOrEqual(TOL_MM);
    const r = exportPdfDetailed(ir, { paper: 'A4' });
    const { worst, checked } = pdfTiledMaxError(ir, pageList(r.data), r.plan!);
    expect(checked).toBeGreaterThan(50);
    expect(worst).toBeLessThanOrEqual(TOL_MM);
  });

  it('SVG and DXF on random drawings (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 2 ** 31 }), (seed) => {
        const ir = randomIr(seed);
        expect(svgMaxError(ir, exportSvg(ir))).toBeLessThanOrEqual(TOL_MM);
        expect(dxfMaxError(ir, exportDxf(ir))).toBeLessThanOrEqual(TOL_MM);
      }),
      { numRuns: 200 },
    );
  });

  it('tiled PDF on random drawings (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 2 ** 31 }), fc.constantFrom('A4', 'A3', 'Letter') as fc.Arbitrary<'A4' | 'A3' | 'Letter'>, (seed, paper) => {
        const ir = randomIr(seed);
        const r = exportPdfDetailed(ir, { paper });
        const { worst } = pdfTiledMaxError(ir, pageList(r.data), r.plan!);
        expect(worst).toBeLessThanOrEqual(TOL_MM);
      }),
      { numRuns: 40 },
    );
  });

  it('PDF text is placed at the IR position', () => {
    const ir = syntheticIr(9);
    const r = exportPdfDetailed(ir, { paper: 'A4', orientation: 'portrait' });
    const pages = pageList(r.data);
    const m = r.plan!.marginMm;
    const wy = m + r.plan!.stripMm;
    // XII is anchored in the middle: its start x is the position minus half its Helvetica width (X 667 + I 278 + I 278 per 1000 em at 8 mm).
    let found = 0;
    pages.forEach((pg, i) => {
      const t = r.plan!.tiles[i]!;
      for (const tx of pg.texts) {
        if (winAnsiToUnicode(tx.text) !== 'XII' || !pg.paths.length) continue;
        const gx = ptToMm(tx.tm[4]) - m + t.windowMm[0];
        const gy = ptToMm(tx.tm[5]) - wy + t.windowMm[1];
        const width = ((667 + 278 + 278) * 8) / 1000;
        expect(Math.abs(gx - (0 - width / 2))).toBeLessThan(TOL_MM);
        expect(Math.abs(gy - 100)).toBeLessThan(TOL_MM);
        expect(Math.abs(tx.sizePt / (72 / 25.4) - 8)).toBeLessThan(TOL_MM);
        found++;
      }
    });
    expect(found).toBeGreaterThanOrEqual(1);
  });
});

describe('E.6 tiles reassemble within 0.1 mm', () => {
  /** Drawing made of geometry only, with a known extent, so the tile offsets can be derived without the writer's plan. */
  function geometryIr(seed: number, spanX: number, spanY: number): { ir: DrawingIR; cover: [number, number, number, number] } {
    const r = prng(seed);
    const entities: Entity[] = [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const see = (x: number, y: number, pad = 0) => {
      x0 = Math.min(x0, x - pad);
      x1 = Math.max(x1, x + pad);
      y0 = Math.min(y0, y - pad);
      y1 = Math.max(y1, y + pad);
    };
    for (let i = 0; i < 60; i++) {
      const pts: [number, number][] = Array.from({ length: 2 + Math.floor(r() * 4) }, () => [spanX * (r() - 0.5), spanY * (r() - 0.5)]);
      pts.forEach(([x, y]) => see(x, y));
      entities.push({ id: `p${i}`, type: 'polyline', layer: 'hours', points: pts, provenance: { kind: 'k', label: 'l' } });
    }
    for (let i = 0; i < 6; i++) {
      const center: [number, number] = [spanX * (r() - 0.5) * 0.8, spanY * (r() - 0.5) * 0.8];
      const radiusMm = 3 + 20 * r();
      see(center[0], center[1], radiusMm);
      entities.push({ id: `c${i}`, type: 'circle', layer: 'furniture', center, radiusMm, provenance: { kind: 'k', label: 'l' } });
    }
    return { ir: { version: 1, bounds: [x0, y0, x1, y1], entities }, cover: [x0, y0, x1, y1] };
  }

  const cases: { name: string; seed: number; span: [number, number]; opts: PdfOptions }[] = [
    { name: 'A4 portrait 3 x 2', seed: 1, span: [420, 380], opts: { paper: 'A4', orientation: 'portrait' } },
    { name: 'A4 landscape, overlap 25', seed: 2, span: [800, 300], opts: { paper: 'A4', orientation: 'landscape', overlapMm: 25 } },
    { name: 'Letter, overlap 0', seed: 3, span: [500, 500], opts: { paper: 'Letter', orientation: 'portrait', overlapMm: 0 } },
    { name: 'A3, 15 mm margin', seed: 4, span: [1000, 900], opts: { paper: 'A3', orientation: 'portrait', marginMm: 15 } },
  ];

  for (const c of cases) {
    it(`reconstructs global coordinates from the sheet labels and sheet geometry: ${c.name}`, () => {
      const { ir, cover } = geometryIr(c.seed, c.span[0], c.span[1]);
      const pad = 2; // default padding of the PDF writer
      const area = [cover[0] - pad, cover[1] - pad, cover[2] + pad, cover[3] + pad] as const;
      const res = exportPdfDetailed(ir, c.opts);
      const pages = pageList(res.data);
      const m = c.opts.marginMm ?? 10;
      const strip = 24;
      const O = c.opts.overlapMm ?? 10;
      // geometry taken from the pages themselves
      const labels = pages.map((pg) => {
        const t = pg.texts.map((x) => winAnsiToUnicode(x.text)).find((s) => /^Sheet \d+ of \d+/.test(s))!;
        const mm = /^Sheet (\d+) of (\d+) \(column (\d+), row (\d+)\)$/.exec(t)!;
        return { index: Number(mm[1]), count: Number(mm[2]), col: Number(mm[3]), row: Number(mm[4]) };
      });
      const cols = Math.max(...labels.map((l) => l.col));
      const rows = Math.max(...labels.map((l) => l.row));
      expect(cols * rows).toBe(pages.length);
      expect(labels.map((l) => l.index)).toEqual(labels.map((_, i) => i + 1));
      const sheetW = ptToMm(pages[0]!.mediaBoxPt[2]);
      const sheetH = ptToMm(pages[0]!.mediaBoxPt[3]);
      const W = sheetW - 2 * m;
      const H = sheetH - 2 * m - strip;
      const gridW = cols * W - (cols - 1) * O;
      const gridH = rows * H - (rows - 1) * O;
      expect(gridW).toBeGreaterThanOrEqual(area[2] - area[0] - 1e-9);
      expect(gridH).toBeGreaterThanOrEqual(area[3] - area[1] - 1e-9);
      const gx0 = (area[0] + area[2]) / 2 - gridW / 2;
      const gy1 = (area[1] + area[3]) / 2 + gridH / 2;

      const seen = new Map<string, number[][]>(); // vertex key -> global positions seen on each tile
      let worstOverlap = 0;
      let covered = 0;
      let total = 0;
      pages.forEach((pg, i) => {
        const l = labels[i]!;
        const left = gx0 + (l.col - 1) * (W - O);
        const top = gy1 - (l.row - 1) * (H - O);
        const toGlobal = ([x, y]: [number, number]): [number, number] => [x - m + left, y - (m + strip) + (top - H)];
        const verts: [number, number][] = [];
        for (const p of pg.paths) if (p.clipped && p.paint === 'S' && !p.segs.some((s) => s.op === 'c')) verts.push(...pathPointsMm(p.segs).map(toGlobal));
        for (const e of ir.entities) {
          if (e.type !== 'polyline') continue;
          e.points.forEach(([x, y], k) => {
            if (x < left || x > left + W || y < top - H || y > top) return;
            let best = Infinity;
            let bv: [number, number] = [0, 0];
            for (const v of verts) {
              const d = Math.hypot(v[0] - x, v[1] - y);
              if (d < best) {
                best = d;
                bv = v;
              }
            }
            expect(best).toBeLessThan(0.1);
            const key = `${e.id}:${k}`;
            const arr = seen.get(key) ?? [];
            arr.push(bv);
            seen.set(key, arr);
          });
        }
      });
      for (const e of ir.entities) {
        if (e.type !== 'polyline') continue;
        e.points.forEach((_p, k) => {
          total++;
          const arr = seen.get(`${e.id}:${k}`);
          if (arr) covered++;
          // vertices that fall in the overlap of two tiles must agree between the two renderings
          if (arr && arr.length > 1) for (const a of arr) for (const b of arr) worstOverlap = Math.max(worstOverlap, Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!));
        });
      }
      expect(covered).toBe(total); // every vertex lies in at least one window and is drawn there
      expect(worstOverlap).toBeLessThan(0.1);
    });
  }

  it('overlap zones carry the same drawing on both sheets (vertices appear in both tiles)', () => {
    const { ir } = geometryIr(11, 420, 380);
    const res = exportPdfDetailed(ir, { paper: 'A4', orientation: 'portrait', overlapMm: 30 });
    const plan = res.plan!;
    const pages = pageList(res.data);
    let inBoth = 0;
    for (const e of ir.entities) {
      if (e.type !== 'polyline') continue;
      for (const [x, y] of e.points) {
        const holders = plan.tiles.filter((t) => x >= t.windowMm[0] && x <= t.windowMm[2] && y >= t.windowMm[1] && y <= t.windowMm[3]);
        if (holders.length > 1) {
          inBoth++;
          for (const t of holders) {
            const pg = pages[t.index - 1]!;
            const found = pg.paths.some((p) => p.clipped && pathPointsMm(p.segs).some(([px, py]) => Math.hypot(px - plan.marginMm + t.windowMm[0] - x, py - (plan.marginMm + plan.stripMm) + t.windowMm[1] - y) < 1e-3));
            expect(found).toBe(true);
          }
        }
      }
    }
    expect(inBoth).toBeGreaterThan(0);
  });
});
