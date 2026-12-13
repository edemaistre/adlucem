import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { Entity } from '@adlucem/drawing';
import { dxfLayerName, dxfText, exportDxf, exportDxfDetailed } from '../src/index.ts';
import { syntheticIr } from './helpers/synthetic.ts';
import { isAscii } from './helpers/ascii.ts';
import { decodeDxfText, dxfPairs, parseDxf } from './helpers/parse-dxf.ts';

describe('E.2 DXF writer', () => {
  const ir = syntheticIr(11);
  const dxf = exportDxf(ir);
  const p = parseDxf(dxf);

  it('is ASCII R12 (AC1009), millimetres, ends with EOF, uses CRLF', () => {
    expect(p.version).toBe('AC1009');
    expect(isAscii(dxf)).toBe(true);
    expect(dxf.endsWith('0\r\nEOF\r\n')).toBe(true);
    expect(p.header.$INSUNITS).toEqual([[70, '4']]);
    expect(p.header.$MEASUREMENT).toEqual([[70, '1']]);
    expect(dxfPairs(dxf).length).toBeGreaterThan(100);
  });

  it('has one DXF layer per IR layer in use, with ACI colours, plus layer 0', () => {
    expect(p.layers.map((l) => l.name)).toEqual(['0', 'HOURS', 'DECLINATION', 'FURNITURE', 'CONSTRUCTION', 'TEXT', 'CUT', 'ENGRAVE']);
    expect(p.layers.find((l) => l.name === 'CUT')!.aci).toBe(1);
    expect(p.layers.find((l) => l.name === 'HOURS')!.aci).toBe(7);
    const custom = parseDxf(exportDxf(ir, { aci: { hours: 2 } }));
    expect(custom.layers.find((l) => l.name === 'HOURS')!.aci).toBe(2);
  });

  it('uses LINE, POLYLINE with VERTEX and SEQEND, CIRCLE and TEXT, never LWPOLYLINE', () => {
    const types = new Set(p.entities.map((e) => e.type));
    expect([...types].sort()).toEqual(['CIRCLE', 'LINE', 'POLYLINE', 'TEXT']);
    expect(dxf).not.toContain('LWPOLYLINE');
    const outline = p.entities.find((e) => e.type === 'POLYLINE' && e.layer === 'CUT')!;
    expect(outline.closed).toBe(true);
    expect(outline.pts).toHaveLength(4);
  });

  it('keeps y up: coordinates are the IR coordinates, unflipped', () => {
    const line = p.entities.find((e) => e.type === 'LINE' && e.layer === 'HOURS')!;
    expect(line.pts[0]).toEqual([0, 0]);
    expect(line.pts[1]![1]).toBeGreaterThan(0);
  });

  it('writes TEXT with height, rotation and alignment', () => {
    const t = p.entities.filter((e) => e.type === 'TEXT');
    const num = t.find((e) => e.text === 'XII')!;
    expect(num.height).toBe(8);
    expect(num.align).toBe(1);
    expect(num.alignPt).toEqual([0, 100]);
    const eng = t.find((e) => e.text === 'Lat 45.7600')!;
    expect(eng.rotation).toBe(-30);
    expect(eng.align).toBe(2);
    const motto = t.find((e) => e.text?.startsWith('Tempus'))!;
    expect(motto.rotation).toBe(12.5);
    expect(motto.align).toBeUndefined();
  });

  it('encodes special characters in ASCII: backslash, percent, non-ASCII, astral', () => {
    const motto = p.entities.find((e) => e.text?.startsWith('Tempus'))!;
    expect(motto.text).toBe('Tempus fugit & <more> "quoted" \'apos\' (par\\en) 45° éàü €');
    expect(dxfText('100%%d')).toBe('100%%037%%037d');
    expect(dxfText('a\nb\tc')).toBe('a b c');
    expect(dxfText('45\u00b0 \u00b12')).toBe('45%%d %%p2');
    expect(decodeDxfText('100%%037%%037d')).toBe('100%%d');
    expect(dxfText('\u{1F600}')).toBe('\\U+D83D\\U+DE00');
  });

  it('defines dash line types and references them', () => {
    expect(p.ltypes).toContain('CONTINUOUS');
    expect(p.ltypes.some((n) => n.startsWith('GN_DASH_'))).toBe(true);
    const poly = p.entities.find((e) => e.layer === 'DECLINATION')!;
    expect(poly.ltype).toMatch(/^GN_DASH_/);
  });

  it('sanitises layer names and allows a custom mapper', () => {
    expect(dxfLayerName('my layer:1')).toBe('MY_LAYER_1');
    expect(dxfLayerName('')).toBe('_');
    const q = parseDxf(exportDxf(ir, { layerName: (l) => 'GN_' + l.toUpperCase() }));
    expect(q.layers.map((l) => l.name)).toContain('GN_CUT');
  });

  it('skips one-point polylines with a warning and writes valid empty files', () => {
    const e: Entity = { id: 'p', type: 'polyline', layer: 'hours', points: [[1, 1]], provenance: { kind: 'x', label: 'x' } };
    const r = exportDxfDetailed({ version: 1, bounds: [0, 0, 1, 1], entities: [e] });
    expect(r.warnings.join()).toContain('degenerate');
    expect(parseDxf(r.data).entities).toHaveLength(0);
    expect(parseDxf(exportDxf({ version: 1, bounds: [0, 0, 0, 0], entities: [] })).entities).toHaveLength(0);
  });

  it('writes any string safely: pairs stay well-formed (property)', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 30 }), (text) => {
        const t: Entity = { id: 't', type: 'text', layer: 'text', position: [1, 2], text, heightMm: 2, provenance: { kind: 'k', label: 'l' } };
        const out = exportDxf({ version: 1, bounds: [0, 0, 1, 1], entities: [t] });
        const parsed = parseDxf(out);
        expect(parsed.entities).toHaveLength(1);
        expect(isAscii(out)).toBe(true);
      }),
      { numRuns: 150 },
    );
  });
});
