import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { JSDOM } from 'jsdom';
import type { DrawingIR, Entity } from '@adlucem/drawing';
import { exportCsv, exportCsvDetailed, exportDxf, exportDxfDetailed, exportPdf, exportPdfDetailed, exportSvg, exportSvgDetailed, hourLineAngles } from '../src/index.ts';
import { syntheticIr } from './helpers/synthetic.ts';
import { isAscii } from './helpers/ascii.ts';
import { parseSvg } from './helpers/parse-svg.ts';
import { parseDxf } from './helpers/parse-dxf.ts';
import { pageList, winAnsiToUnicode } from './helpers/parse-pdf.ts';
import { haveQpdf, qpdfCheck } from './helpers/tools.ts';

const prov = { kind: 'k', label: 'l' };
const empty: DrawingIR = { version: 1, bounds: [0, 0, 0, 0], entities: [] };

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.freeze(o);
    for (const v of Object.values(o as object)) deepFreeze(v);
  }
  return o;
}

describe('empty IR', () => {
  it('every writer returns a valid, small document', () => {
    new JSDOM(exportSvg(empty), { contentType: 'image/svg+xml' });
    expect(parseDxf(exportDxf(empty)).entities).toHaveLength(0);
    expect(exportCsv(empty)).toBe('entity_id,layer,kind,label,index,x_mm,y_mm,entity_type,radius_mm,text\r\n');
    const pdf = exportPdfDetailed(empty);
    expect(pdf.plan!.count).toBe(1);
    expect(pageList(pdf.data)).toHaveLength(1);
    expect(pageList(exportPdf(empty, { mode: 'fit' }))).toHaveLength(1);
    if (haveQpdf) expect(qpdfCheck(pdf.data).status).toBe(0);
  });
});

describe('unknown entity types and layers are skipped, counted and never mutate the IR', () => {
  const known = syntheticIr(41);
  const ir = {
    ...known,
    entities: [
      ...known.entities,
      { id: 'arc1', type: 'arc', layer: 'hours', center: [0, 0], radiusMm: 5, provenance: prov },
      { id: 'arc2', type: 'arc', layer: 'hours', center: [0, 0], radiusMm: 6, provenance: prov },
      { id: 'sp', type: 'spline', layer: 'text', provenance: prov },
      null,
      42,
      { id: 'future', type: 'polyline', layer: 'dimensions', points: [[0, 0], [10, 10]], provenance: prov },
    ],
  } as unknown as DrawingIR;
  deepFreeze(ir);
  const before = JSON.stringify(ir);

  it('SVG', () => {
    const r = exportSvgDetailed(ir);
    expect(r.warnings).toContain('skipped 2 entities of unknown type "arc"');
    expect(r.warnings).toContain('skipped 1 entity of unknown type "spline"');
    expect(r.warnings.some((w) => w.includes('"object"') || w.includes('"number"'))).toBe(true);
    const p = parseSvg(r.data);
    expect(p.items.some((i) => i.dataId === 'arc1')).toBe(false);
    expect(p.items.length).toBe(known.entities.length + 1);
    // an unknown *layer* on a known entity type is kept, after the canonical ones
    expect(p.layers[p.layers.length - 1]).toBe('dimensions');
  });
  it('DXF, CSV, PDF', () => {
    expect(exportDxfDetailed(ir).warnings.join('|')).toContain('unknown type "arc"');
    expect(exportCsvDetailed(ir).warnings.join('|')).toContain('unknown type "spline"');
    const pdf = exportPdfDetailed(ir);
    expect(pdf.warnings.join('|')).toContain('unknown type "arc"');
    expect(pageList(pdf.data).length).toBe(pdf.plan!.count);
    const sink: string[] = [];
    exportSvg(ir, { warnings: sink });
    expect(sink.length).toBeGreaterThan(0);
  });
  it('the IR is untouched (it was deep-frozen, so any write would have thrown)', () => {
    expect(JSON.stringify(ir)).toBe(before);
    expect(hourLineAngles(ir).rows.length).toBeGreaterThan(0);
  });
});

describe('invalid numbers are skipped with a warning', () => {
  const bad = (e: unknown) => ({ version: 1, bounds: [0, 0, 10, 10], entities: [e, { id: 'ok', type: 'circle', layer: 'hours', center: [1, 1], radiusMm: 1, provenance: prov }] }) as unknown as DrawingIR;
  for (const [name, e] of [
    ['NaN point', { id: 'a', type: 'polyline', layer: 'hours', points: [[0, 0], [Number.NaN, 1]], provenance: prov }],
    ['Infinity radius', { id: 'a', type: 'circle', layer: 'hours', center: [0, 0], radiusMm: Infinity, provenance: prov }],
    ['negative radius', { id: 'a', type: 'circle', layer: 'hours', center: [0, 0], radiusMm: -1, provenance: prov }],
    ['zero text height', { id: 'a', type: 'text', layer: 'hours', position: [0, 0], text: 'x', heightMm: 0, provenance: prov }],
    ['coordinate beyond 1e15', { id: 'a', type: 'polyline', layer: 'hours', points: [[0, 0], [1e16, 1]], provenance: prov }],
    ['empty polyline', { id: 'a', type: 'polyline', layer: 'hours', points: [], provenance: prov }],
  ] as const) {
    it(name, () => {
      const ir = bad(e);
      for (const r of [exportSvgDetailed(ir), exportDxfDetailed(ir), exportCsvDetailed(ir), exportPdfDetailed(ir)]) expect(r.warnings.join('|')).toContain('skipped 1 entity');
      expect(parseSvg(exportSvg(ir)).items).toHaveLength(1);
    });
  }
});

describe('huge coordinates', () => {
  const big: DrawingIR = {
    version: 1,
    bounds: [-1e9, -1e9, 1e9, 1e9],
    entities: [
      { id: 'p', type: 'polyline', layer: 'hours', points: [[-1e9, -1e9], [1e9 + 0.1234, 1e9]], provenance: prov },
      { id: 'c', type: 'circle', layer: 'hours', center: [5e8, -5e8], radiusMm: 1e7, provenance: prov },
    ],
  };
  it('SVG, DXF and CSV write plain decimals, never exponents', () => {
    for (const s of [exportSvg(big), exportDxf(big), exportCsv(big)]) expect(s).not.toMatch(/\d[eE][-+]?\d/);
    expect(parseSvg(exportSvg(big)).items[0]!.points![1]![0]).toBeCloseTo(1e9 + 0.1234, 3);
    expect(parseDxf(exportDxf(big)).entities[0]!.pts[1]![0]).toBeCloseTo(1e9 + 0.1234, 5);
  });
  it('fit-mode PDF handles them and tiled PDF refuses with a clear error', () => {
    const fit = exportPdfDetailed(big, { mode: 'fit' });
    expect(fit.scale).toBeLessThan(1e-6);
    expect(pageList(fit.data)).toHaveLength(1);
    expect(() => exportPdf(big)).toThrow(/sheets/);
  });
});

describe('special characters', () => {
  const nasty = 'Q&A <b>"x"</b> \'y\' (a\\b) )( \\) % %% éèêç ° € \u2014 中文 \u{1F600}';
  const ir: DrawingIR = { version: 1, bounds: [0, 0, 100, 100], entities: [{ id: 'id<&>"', type: 'text', layer: 'text', position: [10, 10], text: nasty, heightMm: 4, provenance: { kind: 'k"', label: nasty } }] };

  it('SVG escapes and round-trips', () => {
    expect(parseSvg(exportSvg(ir)).items[0]!.text).toBe(nasty);
  });
  it('DXF stays ASCII and decodes back', () => {
    const d = exportDxf(ir);
    expect(isAscii(d)).toBe(true);
    expect(parseDxf(d).entities[0]!.text).toBe(nasty);
  });
  it('PDF escapes string delimiters; characters outside WinAnsi become "?" and are reported', () => {
    const r = exportPdfDetailed(ir, { compress: false, paper: 'A4', orientation: 'portrait' });
    const t = pageList(r.data)[0]!.texts.map((x) => winAnsiToUnicode(x.text));
    // CJK (2) and the emoji (1 code point) are not encodable
    expect(t).toContain('Q&A <b>"x"</b> \'y\' (a\\b) )( \\) % %% éèêç ° € \u2014 ?? ?');
    expect(r.warnings.join('|')).toMatch(/3 characters outside the Helvetica WinAnsi set/);
    if (haveQpdf) expect(qpdfCheck(r.data).status).toBe(0);
  });
  it('PDF text with any BMP characters never breaks the file structure (property)', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 30 }), (text) => {
        const e: Entity = { id: 't', type: 'text', layer: 'text', position: [10, 10], text, heightMm: 3, provenance: prov };
        const pg = pageList(exportPdf({ version: 1, bounds: [0, 0, 50, 50], entities: [e] }, { paper: 'A4' }));
        expect(pg.length).toBeGreaterThan(0);
      }),
      { numRuns: 100 },
    );
  });
  it('DXF text round-trips for any printable BMP text (property)', () => {
    const unit = fc.integer({ min: 32, max: 0xd7ff }).map((c) => String.fromCharCode(c)).filter((c) => c !== '\u007f');
    fc.assert(
      fc.property(fc.string({ unit, maxLength: 25 }), (text) => {
        const e: Entity = { id: 't', type: 'text', layer: 'text', position: [1, 1], text, heightMm: 3, provenance: prov };
        const d = exportDxf({ version: 1, bounds: [0, 0, 5, 5], entities: [e] });
        expect(parseDxf(d).entities[0]!.text).toBe(text);
      }),
      { numRuns: 300 },
    );
  });
  it('SVG text round-trips for printable BMP text (property)', () => {
    const unit = fc.integer({ min: 32, max: 0xd7ff }).map((c) => String.fromCharCode(c)).filter((c) => c !== '\u007f' && !/[\u0080-\u009f￾￿]/.test(c));
    fc.assert(
      fc.property(fc.string({ unit, maxLength: 25 }), (text) => {
        const e: Entity = { id: 't', type: 'text', layer: 'text', position: [1, 1], text, heightMm: 3, provenance: prov };
        expect(parseSvg(exportSvg({ version: 1, bounds: [0, 0, 5, 5], entities: [e] })).items[0]!.text).toBe(text);
      }),
      { numRuns: 300 },
    );
  });
});
