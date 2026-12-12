import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { buildInstallSheetPdf, exportCsv, exportDxf, exportPdf, exportSvg, gnomonTemplateIr } from '../src/index.ts';
import { prng, syntheticIr } from './helpers/synthetic.ts';
import { installInfo } from './helpers/install-info.ts';

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

describe('E.7 determinism: identical input gives identical bytes', () => {
  const ir = syntheticIr(31);
  const clone = structuredClone(ir);

  it('SVG, DXF and CSV', () => {
    expect(exportSvg(ir)).toBe(exportSvg(ir));
    expect(exportSvg(ir)).toBe(exportSvg(clone));
    expect(exportDxf(ir)).toBe(exportDxf(clone));
    expect(exportCsv(ir)).toBe(exportCsv(clone));
  });

  it('PDF, every mode, with and without compression', () => {
    for (const opts of [{}, { compress: false }, { mode: 'fit' as const }, { paper: 'Letter' as const, orientation: 'portrait' as const }, { creationDate: '2026-12-12T10:00:00Z', title: 'x' }]) {
      const a = exportPdf(ir, opts);
      expect(same(a, exportPdf(ir, opts))).toBe(true);
      expect(same(a, exportPdf(clone, opts))).toBe(true);
    }
  });

  it('PDF does not depend on the clock: no date unless passed in', () => {
    const a = exportPdf(ir);
    const s = new TextDecoder('latin1').decode(a);
    expect(/CreationDate|ModDate/.test(s)).toBe(false);
  });

  it('build-and-install sheet and gnomon template', () => {
    const info = installInfo('en');
    expect(same(buildInstallSheetPdf(info), buildInstallSheetPdf(structuredClone(info)))).toBe(true);
    const p = { baseMm: 120, styleAngleDeg: 45.76, tab: { widthMm: 20, lengthMm: 12 }, holeDiameterMm: 3, label: '45.76' };
    expect(JSON.stringify(gnomonTemplateIr(p))).toBe(JSON.stringify(gnomonTemplateIr(p)));
  });

  it('random drawings (property): two runs are byte identical', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 2 ** 31 }), (seed) => {
        const r = prng(seed);
        const d = syntheticIr(seed, [100 + 400 * r(), 100 + 300 * r()]);
        expect(exportSvg(d)).toBe(exportSvg(d));
        expect(exportDxf(d)).toBe(exportDxf(d));
        expect(same(exportPdf(d), exportPdf(d))).toBe(true);
      }),
      { numRuns: 25 },
    );
  });
});
