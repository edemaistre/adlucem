import { inflateSync } from 'node:zlib';

/** Independent PDF reader for tests. Handles the subset the writers emit: classic xref, FlateDecode or raw streams, no object streams. */
export interface PdfSeg {
  op: 'm' | 'l' | 'c' | 'h' | 're';
  n: number[];
}
export interface PdfPath {
  segs: PdfSeg[];
  paint: 'S' | 'f' | 'n';
  clip: boolean;
  /** True when a clipping rectangle was active (inside the drawing block of a sheet). */
  clipped: boolean;
  widthPt: number;
  dashPt: number[];
  tag: string | null;
  rgb: [number, number, number];
}
export interface PdfText {
  font: string;
  sizePt: number;
  /** Text matrix, points. */
  tm: [number, number, number, number, number, number];
  text: string;
}
export interface PdfPage {
  mediaBoxPt: [number, number, number, number];
  paths: PdfPath[];
  texts: PdfText[];
  content: string;
}

const MM_PER_PT = 25.4 / 72;
export const ptToMm = (v: number): number => v * MM_PER_PT;

function latin1(b: Uint8Array, from = 0, to = b.length): string {
  let s = '';
  for (let i = from; i < to; i++) s += String.fromCharCode(b[i]!);
  return s;
}

interface Obj {
  dict: string;
  stream?: Uint8Array;
}

export function readObjects(bytes: Uint8Array): { objs: Map<number, Obj>; startxref: number; trailer: string; xrefOffsets: number[] } {
  const text = latin1(bytes);
  const sx = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text);
  if (!sx) throw new Error('no startxref');
  const startxref = Number(sx[1]);
  const xr = text.slice(startxref);
  const m = /^xref\n0 (\d+)\n/.exec(xr);
  if (!m) throw new Error('xref not at startxref');
  const count = Number(m[1]);
  const xrefOffsets: number[] = [];
  let p = m[0].length;
  for (let i = 0; i < count; i++) {
    const entry = xr.slice(p, p + 20);
    if (!/^\d{10} \d{5} [nf] \n$/.test(entry)) throw new Error('bad xref entry ' + JSON.stringify(entry));
    xrefOffsets.push(Number(entry.slice(0, 10)));
    p += 20;
  }
  const trailer = /trailer\n(<<[\s\S]*?>>)\nstartxref/.exec(xr)![1]!;
  const objs = new Map<number, Obj>();
  for (let i = 1; i < count; i++) {
    const off = xrefOffsets[i]!;
    const head = new RegExp(`^${i} 0 obj\\n`).exec(text.slice(off, off + 30));
    if (!head) throw new Error(`xref offset of object ${i} does not point at "${i} 0 obj"`);
    const bodyStart = off + head[0].length;
    const sidx = text.indexOf('\nstream\n', bodyStart);
    const eidx = text.indexOf('\nendobj\n', bodyStart);
    if (sidx >= 0 && sidx < eidx) {
      const dict = text.slice(bodyStart, sidx);
      const len = Number(/\/Length (\d+)/.exec(dict)![1]);
      const dataStart = sidx + '\nstream\n'.length;
      let data = bytes.slice(dataStart, dataStart + len);
      if (text.slice(dataStart + len, dataStart + len + '\nendstream'.length) !== '\nendstream') throw new Error('stream length mismatch in object ' + i);
      if (/\/FlateDecode/.test(dict)) data = new Uint8Array(inflateSync(data));
      objs.set(i, { dict, stream: data });
    } else objs.set(i, { dict: text.slice(bodyStart, eidx) });
  }
  return { objs, startxref, trailer, xrefOffsets };
}

export function pageList(bytes: Uint8Array): PdfPage[] {
  const { objs, trailer } = readObjects(bytes);
  const root = Number(/\/Root (\d+) 0 R/.exec(trailer)![1]);
  const pagesNum = Number(/\/Pages (\d+) 0 R/.exec(objs.get(root)!.dict)![1]);
  const kids = /\/Kids \[([^\]]*)\]/.exec(objs.get(pagesNum)!.dict)![1]!.match(/(\d+) 0 R/g)!.map((s) => Number(s.split(' ')[0]));
  const count = Number(/\/Count (\d+)/.exec(objs.get(pagesNum)!.dict)![1]);
  if (count !== kids.length) throw new Error('/Count mismatch');
  return kids.map((k) => {
    const d = objs.get(k)!.dict;
    const mb = /\/MediaBox \[([^\]]*)\]/.exec(d)![1]!.trim().split(/\s+/).map(Number) as [number, number, number, number];
    const cn = Number(/\/Contents (\d+) 0 R/.exec(d)![1]);
    const content = latin1(objs.get(cn)!.stream!);
    return { mediaBoxPt: mb, content, ...parseContent(content) };
  });
}

type Tok = { t: 'num'; v: number } | { t: 'name'; v: string } | { t: 'str'; v: string } | { t: 'arr'; v: Tok[] } | { t: 'op'; v: string };

function tokenise(s: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const stack: Tok[][] = [];
  const push = (t: Tok) => (stack.length ? stack[stack.length - 1]!.push(t) : out.push(t));
  while (i < s.length) {
    const ch = s[i]!;
    if (/\s/.test(ch)) i++;
    else if (ch === '(') {
      let depth = 1;
      let str = '';
      i++;
      while (depth > 0) {
        const c = s[i++]!;
        if (c === '\\') {
          const n = s[i++]!;
          if (/[0-7]/.test(n)) {
            let oct = n;
            while (oct.length < 3 && /[0-7]/.test(s[i]!)) oct += s[i++];
            str += String.fromCharCode(parseInt(oct, 8));
          } else str += n === 'n' ? '\n' : n === 'r' ? '\r' : n === 't' ? '\t' : n;
        } else if (c === '(') {
          depth++;
          str += c;
        } else if (c === ')') {
          depth--;
          if (depth > 0) str += c;
        } else str += c;
      }
      push({ t: 'str', v: str });
    } else if (ch === '[') {
      stack.push([]);
      i++;
    } else if (ch === ']') {
      const a = stack.pop()!;
      push({ t: 'arr', v: a });
      i++;
    } else if (ch === '/') {
      const m = /^\/[^\s/[\]()<>]*/.exec(s.slice(i))!;
      push({ t: 'name', v: m[0].slice(1) });
      i += m[0].length;
    } else {
      const m = /^[^\s/[\]()<>]+/.exec(s.slice(i))!;
      const w = m[0];
      i += w.length;
      if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(w)) push({ t: 'num', v: Number(w) });
      else push({ t: 'op', v: w });
    }
  }
  return out;
}

type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const apply = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Interpret path, clip, colour, dash, text and marked-content operators. Path coordinates are returned in page points (CTM applied). */
export function parseContent(s: string): { paths: PdfPath[]; texts: PdfText[] } {
  const toks = tokenise(s);
  const paths: PdfPath[] = [];
  const texts: PdfText[] = [];
  let ctm: M = [1, 0, 0, 1, 0, 0];
  const gs: { ctm: M; w: number; dash: number[]; rgb: [number, number, number]; clipped: boolean }[] = [];
  let clipped = false;
  let w = 1;
  let dash: number[] = [];
  let rgb: [number, number, number] = [0, 0, 0];
  let cur: PdfSeg[] = [];
  let clipPending = false;
  const tags: string[] = [];
  let args: Tok[] = [];
  let font = '';
  let size = 0;
  let tm: M = [1, 0, 0, 1, 0, 0];
  const nums = () => args.filter((a): a is { t: 'num'; v: number } => a.t === 'num').map((a) => a.v);
  const transform = (segs: PdfSeg[]): PdfSeg[] =>
    segs.map((sg) => {
      if (sg.op === 're') {
        const [x, y, ww, hh] = sg.n as [number, number, number, number];
        const a = apply(ctm, x, y), b = apply(ctm, x + ww, y + hh);
        return { op: 're', n: [a[0], a[1], b[0] - a[0], b[1] - a[1]] };
      }
      const n: number[] = [];
      for (let i = 0; i < sg.n.length; i += 2) n.push(...apply(ctm, sg.n[i]!, sg.n[i + 1]!));
      return { op: sg.op, n };
    });
  const paint = (p: 'S' | 'f' | 'n') => {
    if (clipPending) clipped = true;
    paths.push({ segs: transform(cur), paint: p, clip: clipPending, clipped: clipped && !clipPending, widthPt: w * Math.hypot(ctm[0], ctm[1]), dashPt: dash.map((d) => d * Math.hypot(ctm[0], ctm[1])), tag: tags.length ? tags[tags.length - 1]! : null, rgb });
    cur = [];
    clipPending = false;
  };
  for (const t of toks) {
    if (t.t !== 'op') {
      args.push(t);
      continue;
    }
    const n = nums();
    switch (t.v) {
      case 'q': gs.push({ ctm, w, dash, rgb, clipped }); break;
      case 'Q': { const g = gs.pop()!; ctm = g.ctm; w = g.w; dash = g.dash; rgb = g.rgb; clipped = g.clipped; break; }
      case 'cm': ctm = mul(n as M, ctm); break;
      case 'w': w = n[0]!; break;
      case 'd': dash = (args[0] as { t: 'arr'; v: Tok[] }).v.map((x) => (x as { v: number }).v); break;
      case 'RG': case 'rg': rgb = [n[0]!, n[1]!, n[2]!]; break;
      case 'J': case 'j': break;
      case 'm': cur.push({ op: 'm', n }); break;
      case 'l': cur.push({ op: 'l', n }); break;
      case 'c': cur.push({ op: 'c', n }); break;
      case 'h': cur.push({ op: 'h', n: [] }); break;
      case 're': cur.push({ op: 're', n }); break;
      case 'W': clipPending = true; break;
      case 'S': paint('S'); break;
      case 's': cur.push({ op: 'h', n: [] }); paint('S'); break;
      case 'f': paint('f'); break;
      case 'n': paint('n'); break;
      case 'BMC': tags.push((args[0] as { v: string }).v); break;
      case 'EMC': tags.pop(); break;
      case 'BT': tm = [1, 0, 0, 1, 0, 0]; break;
      case 'ET': break;
      case 'Tf': font = (args[0] as { v: string }).v; size = n[0]!; break;
      case 'Tm': tm = n as M; break;
      case 'Tj': {
        const str = (args[0] as { v: string }).v;
        texts.push({ font, sizePt: size, tm: mul(tm, ctm), text: str });
        break;
      }
      default: throw new Error('unhandled operator ' + t.v);
    }
    args = [];
  }
  if (tags.length || gs.length) throw new Error('unbalanced q/Q or BMC/EMC');
  return { paths, texts };
}

/** Decode WinAnsi bytes held in a latin1 string back to Unicode (cp1252 extras included). */
export function winAnsiToUnicode(s: string): string {
  const extras: Record<number, string> = { 128: '€', 130: '‚', 131: 'ƒ', 132: '„', 133: '…', 134: '†', 135: '‡', 136: 'ˆ', 137: '‰', 138: 'Š', 139: '‹', 140: 'Œ', 142: 'Ž', 145: '‘', 146: '’', 147: '“', 148: '”', 149: '•', 150: '–', 151: '\u2014', 152: '˜', 153: '™', 154: 'š', 155: '›', 156: 'œ', 158: 'ž', 159: 'Ÿ' };
  let out = '';
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    out += extras[c] ?? ch;
  }
  return out;
}
