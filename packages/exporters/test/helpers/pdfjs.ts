import { PT_TO_MM } from './consts.ts';

/** Ruler measured through pdfjs-dist's operator list: the extent of the paths inside the GnomonRuler marked-content section. */
export async function rulerFromPdfjs(bytes: Uint8Array): Promise<{ pages: number; lengthsMm: number[]; tickCounts: number[] }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  const doc = await task.promise;
  const lengthsMm: number[] = [];
  const tickCounts: number[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const ol = await page.getOperatorList();
    let inRuler = false;
    let minX = Infinity;
    let maxX = -Infinity;
    let ticks = 0;
    for (let k = 0; k < ol.fnArray.length; k++) {
      const fn = ol.fnArray[k];
      const a = ol.argsArray[k] as unknown[];
      if (fn === pdfjs.OPS.beginMarkedContent) {
        const first = a?.[0] as unknown;
        const name = typeof first === 'string' ? first : (first as { name?: string })?.name;
        inRuler = name === 'GnomonRuler';
      } else if (fn === pdfjs.OPS.endMarkedContent) inRuler = false;
      else if (inRuler && fn === pdfjs.OPS.constructPath) {
        const mm = a[2] as ArrayLike<number>; // [minX, minY, maxX, maxY] of the path, in points
        if (mm[0]! < minX) minX = mm[0]!;
        if (mm[2]! > maxX) maxX = mm[2]!;
        ticks++;
      }
    }
    lengthsMm.push((maxX - minX) * PT_TO_MM);
    tickCounts.push(ticks);
  }
  const pages = doc.numPages;
  await task.destroy();
  return { pages, lengthsMm, tickCounts };
}

/** Text of every page as seen by pdfjs (for a sanity check that a second reader agrees on the label). */
export async function textFromPdfjs(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  const doc = await task.promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    out.push(tc.items.map((it) => ('str' in it ? it.str : '')).join('\n'));
  }
  await task.destroy();
  return out;
}
