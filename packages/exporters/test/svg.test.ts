import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import fc from 'fast-check';
import type { DrawingIR, Entity } from '@adlucem/drawing';
import { exportSvg, exportSvgDetailed, irToSvg } from '../src/index.ts';
import { syntheticIr } from './helpers/synthetic.ts';
import { parseSvg } from './helpers/parse-svg.ts';

function xmlOk(svg: string): Document {
  const dom = new JSDOM(svg, { contentType: 'image/svg+xml' });
  return dom.window.document;
}

describe('E.1 SVG writer', () => {
  const ir = syntheticIr(7);
  const svg = exportSvg(ir);

  it('is well-formed XML with mm size and a y-flipped viewBox from the IR bounds', () => {
    const doc = xmlOk(svg);
    const root = doc.documentElement;
    expect(root.localName).toBe('svg');
    expect(root.getAttribute('width')).toBe('320mm');
    expect(root.getAttribute('height')).toBe('220mm');
    expect(root.getAttribute('viewBox')).toBe('-160 -110 320 220');
  });

  it('writes one Inkscape layer group per non-empty layer, in canonical order', () => {
    const doc = xmlOk(svg);
    const groups = [...doc.getElementsByTagName('g')];
    expect(groups.map((g) => g.getAttribute('inkscape:label'))).toEqual(['hours', 'declination', 'furniture', 'construction', 'text', 'cut', 'engrave']);
    for (const g of groups) {
      expect(g.getAttribute('inkscape:groupmode')).toBe('layer');
      expect(g.getAttribute('id')).toBe('layer-' + g.getAttribute('inkscape:label'));
    }
  });

  it('puts the provenance in a <title> child and keeps styles', () => {
    const p = parseSvg(svg);
    const hour = p.items.find((i) => i.dataId === 'hour-0')!;
    expect(hour.title).toBe('12 h apparent solar time [hour]');
    expect(hour.strokeWidth).toBe(0.3);
    expect(hour.stroke).toBe('#b3261e');
    const decl = p.items.find((i) => i.dataId === 'decl-1')!;
    expect(decl.dash).toEqual([2, 1, 0.5, 1]);
    expect(decl.stroke).toBe('#8a8a8a');
    const cut = p.items.find((i) => i.dataId === 'outline')!;
    expect(cut.kind).toBe('polygon');
    expect(cut.stroke).toBe('#ff0000'); // cut layer without tone
  });

  it('maps tones through the options object', () => {
    const s = exportSvg(ir, { tones: { accent: '#00ff00' } });
    expect(parseSvg(s).items.find((i) => i.dataId === 'hour-0')!.stroke).toBe('#00ff00');
  });

  it('writes text with a font size in mm, anchor and rotation', () => {
    const p = parseSvg(svg);
    const t = p.items.find((i) => i.dataId === 'engr')!;
    expect(t.fontSize).toBe(3.5);
    expect(t.anchor).toBe('end');
    expect(t.rotateDeg).toBeCloseTo(-30, 6);
    expect(p.items.find((i) => i.dataId === 'num-12')!.anchor).toBe('middle');
  });

  it('escapes XML special characters and round-trips them', () => {
    const p = parseSvg(svg);
    expect(p.items.find((i) => i.dataId === 'motto')!.text).toBe('Tempus fugit & <more> "quoted" \'apos\' (par\\en) 45° éàü €');
    xmlOk(svg);
  });

  it('keeps irToSvg working: string result, no XML declaration, same body', () => {
    const s = irToSvg(ir);
    expect(typeof s).toBe('string');
    expect(s.startsWith('<svg')).toBe(true);
    expect(exportSvg(ir, { xmlDeclaration: false })).toBe(s);
  });

  it('supports a content viewBox with margin and a layer filter', () => {
    const wide = parseSvg(exportSvg(ir, { viewBox: 'content', marginMm: 5 }));
    expect(wide.viewBox[2]!).toBeGreaterThan(320);
    const only = parseSvg(exportSvg(ir, { layers: ['hours'] }));
    expect(only.layers).toEqual(['hours']);
    expect(only.items).toHaveLength(13);
  });

  it('survives text with any UTF-16 content (lone surrogates, control characters)', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 40 }), (text) => {
        const t: Entity = { id: 'a"b<c>&', type: 'text', layer: 'text', position: [1, 2], text, heightMm: 3, provenance: { kind: 'k"<', label: text } };
        const out = exportSvgDetailed({ version: 1, bounds: [0, 0, 1, 1], entities: [t] });
        xmlOk(out.data);
      }),
      { numRuns: 150 },
    );
  });

  it('coordinates have at most the configured decimals and never use exponents', () => {
    const e: Entity = { id: 'p', type: 'polyline', layer: 'hours', points: [[1e-9, 123456789.1234567], [-1e-9, 0.00004]], provenance: { kind: 'x', label: 'x' } };
    const s = exportSvg({ version: 1, bounds: [0, 0, 1, 1], entities: [e] });
    expect(s).not.toMatch(/\d[eE][-+]?\d/);
    expect(s).toContain('points="0,-123456789.1235 0,-0"'.replace('-0"', '0"'));
  });
});

describe('SVG with empty or odd input', () => {
  it('writes a valid empty document', () => {
    const s = exportSvg({ version: 1, bounds: [0, 0, 0, 0], entities: [] });
    const doc = xmlOk(s);
    expect(doc.getElementsByTagName('g')).toHaveLength(0);
  });
  it('falls back to entity extents when bounds are invalid', () => {
    const ir = { version: 1, bounds: [Number.NaN, 0, 1, 1], entities: [{ id: 'c', type: 'circle', layer: 'hours', center: [5, 5], radiusMm: 2, provenance: { kind: 'c', label: 'c' } }] } as unknown as DrawingIR;
    const r = exportSvgDetailed(ir);
    expect(r.warnings.join()).toContain('bounds');
    expect(parseSvg(r.data).viewBox).toEqual([3, -7, 4, 4]);
  });
});
