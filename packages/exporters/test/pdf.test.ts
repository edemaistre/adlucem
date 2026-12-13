import { describe, expect, it } from 'vitest';
import type { DrawingIR } from '@adlucem/drawing';
import { RULER_TAG, exportPdf, exportPdfDetailed, PAPER_SIZES } from '../src/index.ts';
import { syntheticIr } from './helpers/synthetic.ts';
import { pageList, readObjects, ptToMm, winAnsiToUnicode } from './helpers/parse-pdf.ts';
import { haveQpdf, havePdfinfo, pdfinfo, qpdfCheck } from './helpers/tools.ts';

const ir = syntheticIr(21);
const pageTexts = (bytes: Uint8Array) => pageList(bytes).map((p) => p.texts.map((t) => winAnsiToUnicode(t.text)));

describe('E.4 PDF structure', () => {
  const r = exportPdfDetailed(ir, { paper: 'A4', orientation: 'portrait', title: 'Dial', overlapMm: 10 });
  const pages = pageList(r.data);

  it('is PDF 1.4 with a byte-exact xref table', () => {
    expect(new TextDecoder('latin1').decode(r.data.subarray(0, 8))).toBe('%PDF-1.4');
    const { objs, xrefOffsets } = readObjects(r.data); // throws when an offset does not hit "N 0 obj"
    expect(xrefOffsets[0]).toBe(0);
    expect(objs.size).toBe(xrefOffsets.length - 1);
  });

  it.skipIf(!haveQpdf)('passes qpdf --check', () => {
    const q = qpdfCheck(r.data);
    expect(q.out).toContain('No syntax or stream encoding errors found');
    expect(q.status).toBe(0);
    expect(qpdfCheck(exportPdf(ir, { compress: false })).status).toBe(0);
    expect(qpdfCheck(exportPdf(ir, { mode: 'fit' })).status).toBe(0);
  });

  it.skipIf(!havePdfinfo)('is read by pdfinfo with the page count and an exact A4 page size', () => {
    const info = pdfinfo(r.data);
    expect(info).toMatch(new RegExp(`Pages:\\s+${r.plan!.count}\\b`));
    expect(info).toMatch(/Page size:\s+595\.276 x 841\.89 pts \(A4\)/);
    expect(info).toMatch(/Title:\s+Dial/);
  });

  it('has one page per tile with the MediaBox computed exactly from the paper size', () => {
    expect(pages).toHaveLength(r.plan!.count);
    for (const p of pages) {
      expect(p.mediaBoxPt[0]).toBe(0);
      expect(p.mediaBoxPt[1]).toBe(0);
      expect(Math.abs(ptToMm(p.mediaBoxPt[2]) - 210)).toBeLessThan(1e-4);
      expect(Math.abs(ptToMm(p.mediaBoxPt[3]) - 297)).toBeLessThan(1e-4);
    }
  });

  it('supports Letter, A3, landscape and custom sheets', () => {
    const letter = pageList(exportPdf(ir, { paper: 'Letter', orientation: 'portrait' }))[0]!;
    expect(letter.mediaBoxPt[2]).toBeCloseTo(612, 3);
    expect(letter.mediaBoxPt[3]).toBeCloseTo(792, 3);
    const a3 = pageList(exportPdf(ir, { paper: 'A3', orientation: 'landscape' }))[0]!;
    expect(ptToMm(a3.mediaBoxPt[2])).toBeCloseTo(420, 4);
    const custom = pageList(exportPdf(ir, { paper: { name: 'poster', widthMm: 500, heightMm: 650 } }));
    expect(ptToMm(custom[0]!.mediaBoxPt[2]!)).toBeCloseTo(500, 3);
  });

  it('prints the tile label, the scale statement and a marked ruler on every sheet', () => {
    const texts = pageTexts(r.data);
    texts.forEach((t, i) => {
      const plan = r.plan!;
      const tile = plan.tiles[i]!;
      expect(t).toContain(`Sheet ${tile.index} of ${plan.count} (column ${tile.column}, row ${tile.row})`);
      expect(t).toContain('1:1, print at 100%, do not fit to page');
      expect(t.filter((s) => /^(0|10|20|30|40|50|60|70|80|90|100)$/.test(s))).toHaveLength(11);
    });
    for (const p of pages) {
      const ruler = p.paths.filter((x) => x.tag === RULER_TAG);
      expect(ruler).toHaveLength(12); // baseline plus 11 ticks
    }
  });

  it('draws four registration marks (two strokes each) per sheet and clips the drawing to the tile window', () => {
    for (const p of pages) {
      const marks = p.paths.filter((x) => x.paint === 'S' && !x.clipped && x.tag === null && x.segs.length === 2 && x.widthPt < 0.6);
      expect(marks.length).toBeGreaterThanOrEqual(8);
      expect(p.paths.some((x) => x.clip && x.segs[0]!.op === 're')).toBe(true);
    }
  });

  it('labels are replaceable for other languages', () => {
    const fr = exportPdf(ir, {
      paper: 'A4',
      labels: { tile: ({ index, count, column, row }) => `Feuille ${index} sur ${count} (colonne ${column}, ligne ${row})`, scale: '1:1, imprimer à 100 %, sans ajuster à la page' },
    });
    const t = pageTexts(fr)[0]!;
    expect(t.some((s) => s.startsWith('Feuille 1 sur'))).toBe(true);
    expect(t).toContain('1:1, imprimer à 100 %, sans ajuster à la page');
  });

  it('writes a creation date only when one is passed in', () => {
    const none = new TextDecoder('latin1').decode(exportPdf(ir, { compress: false }));
    expect(none).not.toContain('/CreationDate');
    const some = new TextDecoder('latin1').decode(exportPdf(ir, { compress: false, creationDate: '2026-12-12T10:30:00Z' }));
    expect(some).toContain('/CreationDate (D:20261212103000Z)');
    const bad = exportPdfDetailed(ir, { creationDate: 'yesterday' });
    expect(bad.warnings.join()).toContain('creationDate');
  });

  it('fit mode is one page that states its reduced scale', () => {
    const big: DrawingIR = syntheticIr(3, [900, 700]);
    const f = exportPdfDetailed(big, { mode: 'fit', paper: 'A4' });
    expect(f.plan).toBeNull();
    expect(f.scale).toBeLessThan(1);
    const pg = pageList(f.data);
    expect(pg).toHaveLength(1);
    const text = pg[0]!.texts.map((t) => t.text).join('\n');
    expect(text).toMatch(/Preview at 1:\d+(\.\d+)?\. Not a true-scale print/);
    const stated = Number(/Preview at 1:(\d+(?:\.\d+)?)/.exec(text)![1]);
    expect(Math.abs(stated - 1 / f.scale)).toBeLessThan(0.006);
  });

  it('fit mode never enlarges unless asked', () => {
    const small: DrawingIR = { version: 1, bounds: [0, 0, 40, 30], entities: [{ id: 'a', type: 'polyline', layer: 'cut', closed: true, points: [[0, 0], [40, 0], [40, 30], [0, 30]], provenance: { kind: 'outline', label: 'o' } }] };
    expect(exportPdfDetailed(small, { mode: 'fit' }).scale).toBe(1);
    expect(exportPdfDetailed(small, { mode: 'fit', allowEnlarge: true }).scale).toBeGreaterThan(1);
  });

  it('embeds Helvetica as a base-14 font with WinAnsi encoding', () => {
    const s = new TextDecoder('latin1').decode(exportPdf(ir, { compress: false }));
    expect(s).toContain('/BaseFont /Helvetica /Encoding /WinAnsiEncoding');
    expect(s).toContain('/BaseFont /Helvetica-Bold');
  });

  it('paper table agrees with the MediaBox of every named size', () => {
    for (const name of ['A5', 'A4', 'A3', 'Letter', 'Legal', 'Tabloid'] as const) {
      const pg = pageList(exportPdf(ir, { paper: name, orientation: 'portrait' }))[0]!;
      expect(Math.abs(ptToMm(pg.mediaBoxPt[2]) - PAPER_SIZES[name].widthMm)).toBeLessThan(1e-4);
      expect(Math.abs(ptToMm(pg.mediaBoxPt[3]) - PAPER_SIZES[name].heightMm)).toBeLessThan(1e-4);
    }
  });
});
