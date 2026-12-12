/** Independent DXF reader for tests: group-code pairs, ENTITIES section only for geometry, TABLES for layers. */
export interface DxfEntity {
  type: string;
  layer: string;
  ltype?: string;
  pts: [number, number][];
  radius?: number;
  height?: number;
  rotation?: number;
  align?: number;
  alignPt?: [number, number];
  text?: string;
  closed?: boolean;
}

export function decodeDxfText(s: string): string {
  // One left-to-right pass, as a reader does: \U+XXXX, %%nnn (decimal code), %%d (degree), %%p (plus-minus).
  return s.replace(/\\U\+([0-9A-Fa-f]{4})|%%(\d{3})|%%([dp])/g, (_, h, d, c) => (h ? String.fromCharCode(parseInt(h, 16)) : d ? String.fromCharCode(Number(d)) : c === 'd' ? '\u00b0' : '\u00b1'));
}

export function dxfPairs(src: string): [number, string][] {
  const lines = src.split(/\r?\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  if (lines.length % 2 !== 0) throw new Error('odd number of lines');
  const out: [number, string][] = [];
  for (let i = 0; i < lines.length; i += 2) {
    const code = Number(lines[i]!.trim());
    if (!Number.isInteger(code)) throw new Error('bad group code ' + lines[i]);
    out.push([code, lines[i + 1]!]);
  }
  return out;
}

export function parseDxf(src: string): { version: string; header: Record<string, [number, string][]>; layers: { name: string; aci: number }[]; ltypes: string[]; entities: DxfEntity[] } {
  const pairs = dxfPairs(src);
  if (pairs[pairs.length - 1]![0] !== 0 || pairs[pairs.length - 1]![1] !== 'EOF') throw new Error('no EOF');
  // split sections
  const sections: Record<string, [number, string][]> = {};
  let i = 0;
  while (i < pairs.length) {
    if (pairs[i]![0] === 0 && pairs[i]![1] === 'SECTION') {
      const name = pairs[i + 1]![1];
      let j = i + 2;
      while (!(pairs[j]![0] === 0 && pairs[j]![1] === 'ENDSEC')) j++;
      sections[name] = pairs.slice(i + 2, j);
      i = j + 1;
    } else i++;
  }
  const header: Record<string, [number, string][]> = {};
  const hp = sections.HEADER ?? [];
  let cur = '';
  for (const [c, v] of hp) {
    if (c === 9) {
      cur = v;
      header[cur] = [];
    } else header[cur]!.push([c, v]);
  }
  const layers: { name: string; aci: number }[] = [];
  const ltypes: string[] = [];
  const tp = sections.TABLES ?? [];
  let table = '';
  let rec: [number, string][] | null = null;
  const flush = () => {
    if (!rec) return;
    const nm = rec.find((p) => p[0] === 2)?.[1] ?? '';
    if (table === 'LAYER') layers.push({ name: nm, aci: Number(rec.find((p) => p[0] === 62)?.[1]) });
    if (table === 'LTYPE') ltypes.push(nm);
    rec = null;
  };
  for (let k = 0; k < tp.length; k++) {
    const [c, v] = tp[k]!;
    if (c === 0 && v === 'TABLE') {
      table = tp[k + 1]![1];
      k++;
    } else if (c === 0 && v === 'ENDTAB') {
      flush();
      table = '';
    } else if (c === 0) {
      flush();
      rec = [];
    } else rec?.push([c, v]);
  }
  const ep = sections.ENTITIES ?? [];
  const entities: DxfEntity[] = [];
  let e: DxfEntity | null = null;
  let polyline: DxfEntity | null = null;
  const num = (v: string) => Number(v);
  for (const [c, v] of ep) {
    if (c === 0) {
      if (v === 'VERTEX') {
        e = { type: 'VERTEX', layer: '', pts: [[NaN, NaN]] };
        polyline!.pts.push(e.pts[0]!);
        continue;
      }
      if (v === 'SEQEND') {
        e = null;
        polyline = null;
        continue;
      }
      e = { type: v, layer: '', pts: [] };
      if (v === 'POLYLINE') {
        polyline = e;
        entities.push(e);
        e.pts = [[NaN, NaN]];
      } else entities.push(e);
      if (v === 'LINE') e.pts = [[NaN, NaN], [NaN, NaN]];
      if (v === 'CIRCLE' || v === 'TEXT') e.pts = [[NaN, NaN]];
      continue;
    }
    if (!e) continue;
    const target = e.type === 'VERTEX' ? e : e;
    switch (c) {
      case 8: if (e.type !== 'VERTEX') e.layer = v; break;
      case 6: e.ltype = v; break;
      case 10: target.pts[0]![0] = num(v); break;
      case 20: target.pts[0]![1] = num(v); break;
      case 11: if (e.type === 'LINE') e.pts[1]![0] = num(v); else { e.alignPt ??= [NaN, NaN]; e.alignPt[0] = num(v); } break;
      case 21: if (e.type === 'LINE') e.pts[1]![1] = num(v); else { e.alignPt ??= [NaN, NaN]; e.alignPt[1] = num(v); } break;
      case 40: if (e.type === 'CIRCLE') e.radius = num(v); else e.height = num(v); break;
      case 50: e.rotation = num(v); break;
      case 72: e.align = num(v); break;
      case 70: if (e.type === 'POLYLINE') e.closed = (num(v) & 1) === 1; break;
      case 1: e.text = decodeDxfText(v); break;
    }
  }
  // POLYLINE: header coordinates (10/20 of the POLYLINE itself) were stored in pts[0] before vertices: drop it.
  for (const en of entities) if (en.type === 'POLYLINE') en.pts = en.pts.slice(1);
  return { version: header.$ACADVER?.[0]?.[1] ?? '', header, layers, ltypes, entities };
}
