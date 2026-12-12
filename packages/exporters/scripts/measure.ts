// One-off: print the measured scale-truth numbers (ruler by three readers, coordinate errors). Run: pnpm exec tsx packages/exporters/scripts/measure.ts
import { exportPdfDetailed, exportSvg, exportDxf } from '../src/index.ts';
import { syntheticIr } from '../test/helpers/synthetic.ts';
import { pageList, ptToMm } from '../test/helpers/parse-pdf.ts';
import { rulerFromPdfjs } from '../test/helpers/pdfjs.ts';
import { rasterGrey } from '../test/helpers/tools.ts';
import { dxfMaxError, pdfTiledMaxError, svgMaxError } from '../test/helpers/compare.ts';

const ir = syntheticIr(1, [120, 80]);
const r = exportPdfDetailed(ir, { paper: 'A4', orientation: 'portrait' });
const pg = pageList(r.data)[0]!;
const ruler = pg.paths.filter((p) => p.tag === 'GnomonRuler' && p.paint === 'S');
const xs = ruler.filter((p) => Math.abs(p.segs[0]!.n[0]! - p.segs[1]!.n[0]!) < 1e-9).map((p) => p.segs[0]!.n[0]!).sort((a, b) => a - b);
console.log('content parser: outer ticks', ptToMm(xs[10]! - xs[0]!).toFixed(5), 'mm');
const pj = await rulerFromPdfjs(r.data);
console.log('pdfjs operator list:', pj.lengthsMm[0]!.toFixed(5), 'mm');
for (const dpi of [300, 600, 1200]) {
  const ppm = dpi / 25.4;
  const img = rasterGrey(r.data, dpi, { x: Math.round(12 * ppm), y: Math.round((297 - 16.5 - 1.6) * ppm), w: Math.round(112 * ppm), h: Math.round(0.6 * ppm) });
  const prof = new Float64Array(img.w);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) prof[x]! += (255 - img.px[y * img.w + x]!) / 255 / img.h;
  const c: number[] = [];
  let x = 0;
  while (x < img.w) {
    if (prof[x]! > 0.2) { let m = 0, mo = 0; const s = x; while (x < img.w && prof[x]! > 0.02) { m += prof[x]!; mo += prof[x]! * (x + 0.5); x++; } if (x - s > 2) c.push(mo / m); } else x++;
  }
  console.log(`poppler ${dpi} dpi: ${c.length} ticks, outer`, ((c[c.length - 1]! - c[0]!) / ppm).toFixed(4), 'mm');
}
const s = syntheticIr(9);
const t = exportPdfDetailed(s, { paper: 'A4' });
console.log('SVG max err', svgMaxError(s, exportSvg(s)), 'DXF', dxfMaxError(s, exportDxf(s)), 'PDF', pdfTiledMaxError(s, pageList(t.data), t.plan!));
