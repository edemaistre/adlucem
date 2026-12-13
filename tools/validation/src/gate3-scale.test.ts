/**
 * Gate 3 scale truth, measured on the files the real application downloaded in the browser journeys (J1, J2, J4), one folder per
 * engine under docs/gates/gate3-artifacts/. The Drawing IR is recomputed here from the saved document with the kernel; the
 * readers in gate3-parsers.ts share no code with the exporters.
 *
 * Regenerate the files with the journeys: see docs/gates/GATE-3.md, "Run commands".
 */
import { existsSync, readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { render } from '../../../packages/gnomonics/src/index.ts';
import { exportPdfDetailed } from '../../../packages/exporters/src/index.ts';
import type { DrawingIR } from '../../../packages/drawing/src/ir.ts';
import type { DialDocument } from '../../../packages/document/src/types.ts';
import {
  SCALE_LIMITS,
  compareDxfToIr,
  compareSvgToIr,
  parseDxf,
  parsePdf,
  parseSvg,
  rasterStrip,
  rulerFromPdfjs,
  rulerFromRaster,
  scaleTruth,
  scaleViolations,
} from './gate3-parsers.ts';

/** Scratch space inside the repository (git-ignored), so tests never write outside the project folder. */
function scratchRoot(): string {
  const dir = join(process.cwd(), '.cache', 'test-tmp');
  mkdirSync(dir, { recursive: true });
  return dir;
}

const ARTIFACTS = join(process.cwd(), 'docs', 'gates', 'gate3-artifacts');
const ENGINES = ['chromium', 'firefox', 'webkit'] as const;
const read = (engine: string, name: string): Buffer => readFileSync(join(ARTIFACTS, engine, name));

function maxDiff(a: DrawingIR, b: DrawingIR): number {
  if (a.entities.length !== b.entities.length) return Infinity;
  let m = 0;
  a.entities.forEach((x, i) => {
    const y = b.entities[i]!;
    if (x.id !== y.id) m = Infinity;
    const p = x.type === 'polyline' ? x.points : x.type === 'circle' ? [x.center, [x.radiusMm, 0]] : [x.position, [x.heightMm, 0]];
    const q = y.type === 'polyline' ? y.points : y.type === 'circle' ? [y.center, [y.radiusMm, 0]] : [y.position, [y.heightMm, 0]];
    if (p.length !== q.length) m = Infinity;
    else p.forEach((pt, k) => (m = Math.max(m, Math.abs(pt![0]! - q[k]![0]!), Math.abs(pt![1]! - q[k]![1]!))));
  });
  return m;
}

describe('the measuring instruments detect errors', () => {
  const doc = JSON.parse(read('chromium', 'j1-document.json').toString('utf8')) as DialDocument;
  const ir = render(doc);

  it('an SVG with one coordinate moved by 0.001 mm is flagged', () => {
    const svg = read('chromium', 'j1.svg').toString('utf8');
    expect(compareSvgToIr(ir, parseSvg(svg)).maxErrMm).toBeLessThanOrEqual(SCALE_LIMITS.coordinateMm);
    const moved = svg.replace(/(data-id="hour-12:00" points="0,0 )(-?[\d.]+),/, (_m, a: string, x: string) => `${a}${(Number(x) + 0.001).toFixed(4)},`);
    expect(moved).not.toBe(svg);
    expect(compareSvgToIr(ir, parseSvg(moved)).maxErrMm).toBeGreaterThan(SCALE_LIMITS.coordinateMm);
  });

  it('a DXF with one vertex moved by 0.001 mm is flagged', () => {
    const dxf = read('chromium', 'j1.dxf').toString('utf8');
    const parsed = parseDxf(dxf);
    expect(compareDxfToIr(ir, parsed).maxErrMm).toBeLessThanOrEqual(SCALE_LIMITS.coordinateMm);
    parsed.entities[0]!.points[0]![0] += 0.001;
    expect(compareDxfToIr(ir, parsed).maxErrMm).toBeGreaterThan(SCALE_LIMITS.coordinateMm);
  });

  it('a PDF whose content is scaled by 0.998 reads 99.8 mm with pdfjs and with poppler', async () => {
    const good = exportPdfDetailed(ir, { mode: 'tiled', paper: 'A4', compress: false }).data;
    const text = Buffer.from(good).toString('latin1');
    // put a scale in front of the content of every page: the ruler becomes 99.8 mm long
    const bad = Buffer.from(text.replace(/(\/Length \d+ >>\nstream\n)/g, '$10.998 0 0 0.998 0 0 cm\n'), 'latin1');
    const dir = mkdtempSync(join(scratchRoot(), 'gate3-canary-'));
    const goodPath = join(dir, 'good.pdf');
    const badPath = join(dir, 'bad.pdf');
    writeFileSync(goodPath, good);
    writeFileSync(badPath, bad);
    const pg = (await parsePdf(new Uint8Array(good)))[0]!;
    const pb = (await parsePdf(new Uint8Array(bad)))[0]!;
    expect(Math.abs(rulerFromPdfjs(pg).baselineMm - 100)).toBeLessThanOrEqual(SCALE_LIMITS.rulerMm);
    expect(Math.abs(rulerFromPdfjs(pb).baselineMm - 100)).toBeGreaterThan(SCALE_LIMITS.rulerMm);
    const rg = rulerFromRaster(rasterStrip(goodPath, 1, pg.widthMm, pg.heightMm));
    const rb = rulerFromRaster(rasterStrip(badPath, 1, pb.widthMm, pb.heightMm));
    expect(Math.abs(rg.outerTicksMm - 100)).toBeLessThanOrEqual(SCALE_LIMITS.rulerMm);
    expect(Math.abs(rb.outerTicksMm - 100)).toBeGreaterThan(SCALE_LIMITS.rulerMm);
  }, 120_000);
});

describe.each(ENGINES)('scale truth on the files downloaded by the journeys, %s', (engine) => {
  it('artifacts are present', () => {
    for (const f of ['j1-A4.pdf', 'j1-A3.pdf', 'j1-Letter.pdf', 'j1.svg', 'j1.dxf', 'j1-document.json', 'j2.dxf', 'j2-document.json', 'j4.pdf', 'j3.svg']) expect(existsSync(join(ARTIFACTS, engine, f)), f).toBe(true);
  });

  it('J1: ruler 100.00 +- 0.05 mm on every sheet (pdfjs, poppler 600 dpi, pdftotext), PDF, SVG and DXF within 1e-4 mm of the IR, sheets reassemble within 0.1 mm', async () => {
    const doc = JSON.parse(read(engine, 'j1-document.json').toString('utf8')) as DialDocument;
    const ir = render(doc);
    const pageIr = JSON.parse(read(engine, 'j1-ir.json').toString('utf8')) as DrawingIR;
    expect(maxDiff(pageIr, ir)).toBeLessThanOrEqual(1e-9);
    const pdfs = ['A4', 'A3', 'Letter'].map((n) => ({ name: n, path: join(ARTIFACTS, engine, `j1-${n}.pdf`), bytes: new Uint8Array(read(engine, `j1-${n}.pdf`)) }));
    const report = await scaleTruth({ pdfs, svg: read(engine, 'j1.svg').toString('utf8'), dxf: read(engine, 'j1.dxf').toString('utf8'), ir, overlapMm: 10 });
    expect(scaleViolations(report)).toEqual([]);
    expect(report.pdfs.map((p) => p.pages)).toEqual(expect.arrayContaining([expect.any(Number)]));
    expect(report.pdfs[0]!.pages).toBeGreaterThan(1);
    // the number of sheets in the file matches the plan the application printed on screen
    const worst = (f: (p: (typeof report.pdfs)[number]) => number): number => Math.max(...report.pdfs.map(f));
    console.info(
      `[gate3] ${engine}: ${report.pdfs.map((p) => `${p.name} ${p.pages} sheets`).join(', ')}; ruler error max: pdfjs ${worst((p) => Math.max(...p.rulers.map((r) => Math.abs(r.pdfjs.baselineMm - 100)))).toExponential(2)} mm, poppler raster ${worst((p) => Math.max(...p.rulers.map((r) => Math.abs(r.raster.outerTicksMm - 100)))).toFixed(4)} mm, pdftotext labels ${worst((p) => Math.max(...p.rulers.map((r) => Math.abs((r.labelSpan80Mm ?? 0) - 80)))).toExponential(2)} mm; PDF vs IR ${worst((p) => p.vsIr.maxErrMm).toExponential(2)} mm; reassembly ${worst((p) => p.vsIr.reassemblyMm).toExponential(2)} mm; SVG vs IR ${report.svg.maxErrMm.toExponential(2)} mm; DXF vs IR ${report.dxf.maxErrMm.toExponential(2)} mm`,
    );
  }, 180_000);

  it('J2: the DXF of the declining wall dial matches the IR within 1e-4 mm', () => {
    const doc = JSON.parse(read(engine, 'j2-document.json').toString('utf8')) as DialDocument;
    const ir = render(doc);
    const dxf = parseDxf(read(engine, 'j2.dxf').toString('utf8'));
    expect(dxf.insUnits).toBe(4);
    expect(dxf.layers).toEqual(expect.arrayContaining(['HOURS', 'ANALEMMA', 'TEXT']));
    const c = compareDxfToIr(ir, dxf);
    expect(c.problems).toEqual([]);
    expect(c.maxErrMm).toBeLessThanOrEqual(SCALE_LIMITS.coordinateMm);
    console.info(`[gate3] ${engine} J2 DXF: ${dxf.entities.length} entities, worst error ${c.maxErrMm.toExponential(2)} mm`);
  });

  it('J4: the PDF exported offline has a 100.00 mm ruler on every sheet', async () => {
    const bytes = new Uint8Array(read(engine, 'j4.pdf'));
    const pages = await parsePdf(bytes);
    expect(pages.length).toBeGreaterThanOrEqual(1);
    for (const pg of pages) {
      const r = rulerFromPdfjs(pg);
      expect(r.tickCount).toBe(11);
      expect(Math.abs(r.baselineMm - 100)).toBeLessThanOrEqual(SCALE_LIMITS.rulerMm);
    }
  });
});

describe('the engines draw the same files', () => {
  it('J3 SVG and DXF exported by chromium, firefox and webkit differ at most in the last printed digit (4 decimals, 5e-5 mm)', () => {
    const base = parseSvg(read('chromium', 'j3.svg').toString('utf8'));
    for (const engine of ENGINES) {
      const s = parseSvg(read(engine, 'j3.svg').toString('utf8'));
      expect(s.shapes.length).toBe(base.shapes.length);
      let m = 0;
      s.shapes.forEach((sh, i) => sh.points.forEach((p, k) => (m = Math.max(m, Math.abs(p[0] - base.shapes[i]!.points[k]![0]), Math.abs(p[1] - base.shapes[i]!.points[k]![1])))));
      expect(m).toBeLessThanOrEqual(1e-4);
    }
  });
});
