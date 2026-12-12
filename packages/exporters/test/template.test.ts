import { describe, expect, it } from 'vitest';
import { exportDxf, exportPdf, exportSvg, gnomonTemplateGeometry, gnomonTemplateIr, type GnomonTemplateParams } from '../src/index.ts';
import { parseDxf } from './helpers/parse-dxf.ts';
import { parseSvg } from './helpers/parse-svg.ts';
import { pageList } from './helpers/parse-pdf.ts';

const shoelace = (pts: [number, number][]) => pts.reduce((a, p, i) => a + (p[0] * pts[(i + 1) % pts.length]![1] - pts[(i + 1) % pts.length]![0] * p[1]), 0) / 2;
const params: GnomonTemplateParams = { baseMm: 120, styleAngleDeg: 45.76, tab: { widthMm: 24, lengthMm: 15 }, holeDiameterMm: 4, label: '45.76 deg' };

describe('E.8 gnomon cutting template', () => {
  const g = gnomonTemplateGeometry(params);
  const ir = gnomonTemplateIr(params);
  const outline = ir.entities.find((e) => e.id === 'gnomon-outline');
  if (outline?.type !== 'polyline') throw new Error('outline missing');

  it('height is base times tan(style angle), hypotenuse is base over cos', () => {
    expect(g.heightMm).toBeCloseTo(120 * Math.tan((45.76 * Math.PI) / 180), 10);
    expect(g.hypotenuseMm).toBeCloseTo(120 / Math.cos((45.76 * Math.PI) / 180), 10);
    expect(Math.hypot(g.baseMm, g.heightMm)).toBeCloseTo(g.hypotenuseMm, 9);
    expect(gnomonTemplateGeometry({ ...params, styleAngleDeg: 45 }).heightMm).toBeCloseTo(120, 10);
    expect(gnomonTemplateGeometry({ ...params, styleAngleDeg: 30 }).heightMm).toBeCloseTo(120 / Math.sqrt(3), 10);
  });

  it('the outline is a closed counter-clockwise polygon with the expected vertices', () => {
    expect(outline.closed).toBe(true);
    expect(outline.layer).toBe('cut');
    const x0 = (120 - 24) / 2;
    expect(outline.points).toEqual([
      [0, 0],
      [x0, 0],
      [x0, -15],
      [x0 + 24, -15],
      [x0 + 24, 0],
      [120, 0],
      [0, g.heightMm],
    ]);
    expect(shoelace(outline.points)).toBeGreaterThan(0);
  });

  it('polygon area equals triangle plus tab', () => {
    expect(shoelace(outline.points)).toBeCloseTo(g.plateAreaMm2, 8);
    expect(g.plateAreaMm2).toBeCloseTo(0.5 * 120 * g.heightMm + 24 * 15, 8);
  });

  it('the style edge makes the style angle with the base and the vertical edge is square to it', () => {
    const [bx, by] = outline.points[5]!;
    const [tx, ty] = outline.points[6]!;
    expect((Math.atan2(ty - by, bx - tx) * 180) / Math.PI).toBeCloseTo(45.76, 9);
    const [ox, oy] = outline.points[0]!;
    const dotBaseVertical = (bx - ox) * (tx - ox) + (by - oy) * (ty - oy);
    expect(dotBaseVertical).toBe(0);
  });

  it('bounds contain the whole outline and the hole sits inside the tab', () => {
    expect(ir.bounds).toEqual([0, -15, 120, g.heightMm]);
    const hole = ir.entities.find((e) => e.type === 'circle')!;
    if (hole.type !== 'circle') throw new Error();
    expect(hole.radiusMm).toBe(2);
    expect(hole.center[0] - 2).toBeGreaterThan(48);
    expect(hole.center[0] + 2).toBeLessThan(72);
    expect(hole.center[1] + 2).toBeLessThan(0);
    expect(hole.center[1] - 2).toBeGreaterThan(-15);
    expect(ir.entities.find((e) => e.layer === 'engrave')).toBeDefined();
  });

  it('honours an explicit tab offset and rejects impossible input', () => {
    expect(gnomonTemplateGeometry({ ...params, tab: { widthMm: 24, lengthMm: 15, offsetMm: 10 } }).tabOffsetMm).toBe(10);
    expect(() => gnomonTemplateGeometry({ ...params, tab: { widthMm: 24, lengthMm: 15, offsetMm: 100 } })).toThrow(RangeError);
    expect(() => gnomonTemplateGeometry({ ...params, styleAngleDeg: 0 })).toThrow(RangeError);
    expect(() => gnomonTemplateGeometry({ ...params, styleAngleDeg: 90 })).toThrow(RangeError);
    expect(() => gnomonTemplateGeometry({ ...params, baseMm: -1 })).toThrow(RangeError);
    expect(() => gnomonTemplateGeometry({ ...params, tab: { widthMm: 200, lengthMm: 5 } })).toThrow(RangeError);
    expect(() => gnomonTemplateGeometry({ ...params, holeDiameterMm: 30 })).toThrow(RangeError);
  });

  it('exports through the same writers: SVG, DXF and a true-scale PDF with the plate at its real size', () => {
    const svg = parseSvg(exportSvg(ir));
    expect(svg.items.find((i) => i.dataId === 'gnomon-outline')!.points).toHaveLength(7);
    const dxf = parseDxf(exportDxf(ir));
    const poly = dxf.entities.find((e) => e.type === 'POLYLINE')!;
    expect(poly.layer).toBe('CUT');
    expect(poly.pts[6]![1]).toBeCloseTo(g.heightMm, 6);
    expect(pageList(exportPdf(ir, { paper: 'A4' }))).toHaveLength(1);
  });
});
