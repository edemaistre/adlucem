import type { DrawingIR } from '@gnomon/drawing';

const fmt = (n: number) => (Math.round(n * 1e4) / 1e4).toString();

/** Skeleton SVG writer: y flipped (IR is y up), 1 user unit = 1 mm. Replaced by the Phase 3 exporter. */
export function irToSvg(ir: DrawingIR): string {
  const [minX, minY, maxX, maxY] = ir.bounds;
  const w = maxX - minX;
  const h = maxY - minY;
  const parts: string[] = [];
  for (const e of ir.entities) {
    const sw = e.style?.strokeMm ?? 0.25;
    if (e.type === 'polyline') {
      const pts = e.points.map(([x, y]) => `${fmt(x)},${fmt(-y)}`).join(' ');
      parts.push(`<${e.closed ? 'polygon' : 'polyline'} data-id="${e.id}" points="${pts}" fill="none" stroke="#111" stroke-width="${sw}"/>`);
    } else if (e.type === 'circle') {
      parts.push(`<circle data-id="${e.id}" cx="${fmt(e.center[0])}" cy="${fmt(-e.center[1])}" r="${fmt(e.radiusMm)}" fill="none" stroke="#111" stroke-width="${sw}"/>`);
    } else {
      parts.push(`<text data-id="${e.id}" x="${fmt(e.position[0])}" y="${fmt(-e.position[1])}" font-size="${fmt(e.heightMm)}">${e.text}</text>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(w)}mm" height="${fmt(h)}mm" viewBox="${fmt(minX)} ${fmt(-maxY)} ${fmt(w)} ${fmt(h)}">${parts.join('')}</svg>`;
}
