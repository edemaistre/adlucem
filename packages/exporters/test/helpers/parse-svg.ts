/** Independent SVG reader for tests: tokenises the markup with its own regular expressions. Returns IR-space (y up) numbers. */
export interface SvgItem {
  kind: 'polyline' | 'polygon' | 'circle' | 'text';
  layer: string;
  dataId: string;
  points?: [number, number][];
  cx?: number;
  cy?: number;
  r?: number;
  x?: number;
  y?: number;
  fontSize?: number;
  text?: string;
  anchor?: string;
  rotateDeg?: number;
  stroke?: string;
  strokeWidth?: number;
  dash?: number[];
  title?: string;
}

export function unescapeXml(s: string): string {
  return s.replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&#x([0-9a-fA-F]+);/g, (_, d) => String.fromCodePoint(parseInt(d, 16))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([A-Za-z_:][\w:.-]*)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) out[m[1]!] = unescapeXml(m[2]!);
  return out;
}

export function parseSvg(svg: string): { widthMm: number; heightMm: number; viewBox: number[]; layers: string[]; items: SvgItem[] } {
  const root = /<svg\b[^>]*>/.exec(svg)![0];
  const ra = attrs(root);
  const wm = /^([\d.]+)mm$/.exec(ra.width ?? '');
  const hm = /^([\d.]+)mm$/.exec(ra.height ?? '');
  const items: SvgItem[] = [];
  const layers: string[] = [];
  let layer = '';
  const tokenRe = /<g\b[^>]*>|<\/g>|<(polyline|polygon|circle)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)|<text\b([^>]*)>([\s\S]*?)<\/text>/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(svg))) {
    const tok = m[0];
    if (tok.startsWith('<g')) {
      const a = attrs(tok);
      layer = a['inkscape:label'] ?? '';
      layers.push(layer);
      if (a['inkscape:groupmode'] !== 'layer') throw new Error('group without inkscape:groupmode=layer');
      if (a.id !== 'layer-' + layer.replace(/[^A-Za-z0-9_-]/g, '_')) throw new Error('layer id mismatch ' + a.id);
    } else if (tok === '</g>') layer = '';
    else if (m[1]) {
      const a = attrs('<x ' + m[2]! + '>');
      const title = m[3] ? /<title>([\s\S]*?)<\/title>/.exec(m[3])?.[1] : undefined;
      const base = { layer, dataId: a['data-id'] ?? '', stroke: a.stroke, strokeWidth: a['stroke-width'] ? Number(a['stroke-width']) : undefined, dash: a['stroke-dasharray'] ? a['stroke-dasharray'].split(/\s+/).map(Number) : undefined, title: title ? unescapeXml(title) : undefined };
      if (m[1] === 'circle') items.push({ ...base, kind: 'circle', cx: Number(a.cx), cy: -Number(a.cy), r: Number(a.r) });
      else {
        const pts = a.points!.trim().split(/\s+/).map((p) => {
          const [x, y] = p.split(',').map(Number);
          return [x!, -y!] as [number, number];
        });
        items.push({ ...base, kind: m[1] as 'polyline' | 'polygon', points: pts });
      }
    } else {
      const a = attrs('<x ' + m[4]! + '>');
      const inner = m[5]!;
      const title = /<title>([\s\S]*?)<\/title>/.exec(inner)?.[1];
      const body = inner.replace(/<title>[\s\S]*?<\/title>/, '');
      const rot = a.transform ? /^rotate\(([-\d.]+) ([-\d.]+) ([-\d.]+)\)$/.exec(a.transform) : null;
      items.push({
        kind: 'text',
        layer,
        dataId: a['data-id'] ?? '',
        x: Number(a.x),
        y: -Number(a.y),
        fontSize: Number(a['font-size']),
        text: unescapeXml(body),
        anchor: a['text-anchor'] ?? 'start',
        rotateDeg: rot ? -Number(rot[1]) : 0,
        title: title ? unescapeXml(title) : undefined,
      });
    }
  }
  return { widthMm: Number(wm?.[1]), heightMm: Number(hm?.[1]), viewBox: ra.viewBox!.split(/\s+/).map(Number), layers, items };
}
