import { zlibSync } from 'fflate';
import { PT_PER_MM, fmtNum } from '../common.ts';
import { encodeWinAnsi, textWidthMm } from './font.ts';

/** ASCII string to bytes. Characters above 0xFF are not expected: PDF syntax written here is ASCII. */
export function ascii(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

export function concat(parts: Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Number in PDF user units with 4 decimals, no exponent. */
export function pn(n: number): string {
  return fmtNum(n, 4);
}

/** Millimetres to points, formatted. Exact factor 72 / 25.4. */
export function pmm(mm: number): string {
  return fmtNum(mm * PT_PER_MM, 4);
}

/** PDF literal string from WinAnsi bytes. */
export function pdfString(bytes: number[]): string {
  let s = '(';
  for (const b of bytes) {
    if (b === 40) s += '\\(';
    else if (b === 41) s += '\\)';
    else if (b === 92) s += '\\\\';
    else if (b < 32 || b > 126) s += '\\' + b.toString(8).padStart(3, '0');
    else s += String.fromCharCode(b);
  }
  return s + ')';
}

/** PDF text string (PDFDocEncoding or UTF-16BE with BOM) for the Info dictionary. */
export function pdfInfoString(s: string): string {
  if (/^[\x20-\x7e]*$/.test(s)) return pdfString(Array.from(s, (c) => c.charCodeAt(0)));
  const bytes: number[] = [0xfe, 0xff];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    bytes.push(c >> 8, c & 0xff);
  }
  return pdfString(bytes);
}

/** PDF date "D:YYYYMMDDHHmmSSZ" from an ISO 8601 UTC string such as 2026-12-12T10:00:00Z. Returns null when the string is not in that form. */
export function pdfDate(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?Z?)?$/.exec(iso);
  if (!m) return null;
  return `D:${m[1]}${m[2]}${m[3]}${m[4] ?? '00'}${m[5] ?? '00'}${m[6] ?? '00'}Z`;
}

/** A PDF file under construction: numbered objects, written with a byte-exact cross-reference table. */
export class PdfDoc {
  private objs: Uint8Array[] = [];
  /** Reserve an object number. */
  alloc(): number {
    this.objs.push(new Uint8Array(0));
    return this.objs.length;
  }
  set(num: number, body: string | Uint8Array): void {
    this.objs[num - 1] = typeof body === 'string' ? ascii(body) : body;
  }
  add(body: string): number {
    const n = this.alloc();
    this.set(n, body);
    return n;
  }
  /** A stream object. `dict` holds extra dictionary entries without the surrounding << >>. */
  addStream(dict: string, data: Uint8Array, compress: boolean): number {
    const payload = compress ? zlibSync(data, { level: 6 }) : data;
    const head = ascii(`<< ${dict}${compress ? ' /Filter /FlateDecode' : ''} /Length ${payload.length} >>\nstream\n`);
    const tail = ascii('\nendstream');
    const n = this.alloc();
    this.set(n, concat([head, payload, tail]));
    return n;
  }
  build(rootNum: number, infoNum?: number): Uint8Array {
    const parts: Uint8Array[] = [];
    let pos = 0;
    const push = (b: Uint8Array) => {
      parts.push(b);
      pos += b.length;
    };
    push(ascii('%PDF-1.4\n'));
    push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
    const offsets: number[] = [];
    this.objs.forEach((body, i) => {
      offsets.push(pos);
      push(ascii(`${i + 1} 0 obj\n`));
      push(body);
      push(ascii('\nendobj\n'));
    });
    const xrefPos = pos;
    let x = `xref\n0 ${this.objs.length + 1}\n0000000000 65535 f \n`;
    for (const o of offsets) x += `${String(o).padStart(10, '0')} 00000 n \n`;
    x += `trailer\n<< /Size ${this.objs.length + 1} /Root ${rootNum} 0 R${infoNum ? ` /Info ${infoNum} 0 R` : ''} >>\nstartxref\n${xrefPos}\n%%EOF\n`;
    push(ascii(x));
    return concat(parts);
  }
}

export type Rgb = [number, number, number];

/** Content stream builder. All drawing methods take millimetres on the page, origin bottom-left, and write points. */
export class Content {
  private ops: string[] = [];
  raw(s: string): void {
    this.ops.push(s);
  }
  save(): void {
    this.ops.push('q');
  }
  restore(): void {
    this.ops.push('Q');
  }
  strokeColour([r, g, b]: Rgb): void {
    this.ops.push(`${fmtNum(r, 4)} ${fmtNum(g, 4)} ${fmtNum(b, 4)} RG`);
  }
  fillColour([r, g, b]: Rgb): void {
    this.ops.push(`${fmtNum(r, 4)} ${fmtNum(g, 4)} ${fmtNum(b, 4)} rg`);
  }
  lineWidth(mm: number): void {
    this.ops.push(`${pmm(mm)} w`);
  }
  dash(pattern: number[] | null): void {
    this.ops.push(pattern ? `[${pattern.map(pmm).join(' ')}] 0 d` : '[] 0 d');
  }
  round(): void {
    this.ops.push('1 J 1 j');
  }
  butt(): void {
    this.ops.push('0 J 0 j');
  }
  /** Open path from points then stroke. */
  polyline(pts: [number, number][], closed: boolean): void {
    const [x0, y0] = pts[0]!;
    let s = `${pmm(x0)} ${pmm(y0)} m`;
    for (let i = 1; i < pts.length; i++) s += ` ${pmm(pts[i]![0])} ${pmm(pts[i]![1])} l`;
    this.ops.push(s + (closed ? ' h S' : ' S'));
  }
  line(x0: number, y0: number, x1: number, y1: number): void {
    this.ops.push(`${pmm(x0)} ${pmm(y0)} m ${pmm(x1)} ${pmm(y1)} l S`);
  }
  /** Circle as 16 cubic Bezier arcs: every junction lies exactly on the circle. */
  circle(cx: number, cy: number, r: number): void {
    const n = 16;
    const k = (4 / 3) * Math.tan(Math.PI / (2 * n));
    const pt = (a: number): [number, number] => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    const d = (a: number): [number, number] => [-r * Math.sin(a), r * Math.cos(a)];
    let s = '';
    const p0 = pt(0);
    s += `${pmm(p0[0])} ${pmm(p0[1])} m`;
    for (let i = 0; i < n; i++) {
      const a0 = (2 * Math.PI * i) / n;
      const a1 = (2 * Math.PI * (i + 1)) / n;
      const q0 = pt(a0), q1 = pt(a1);
      const t0 = d(a0), t1 = d(a1);
      const c1: [number, number] = [q0[0] + k * t0[0], q0[1] + k * t0[1]];
      const c2: [number, number] = [q1[0] - k * t1[0], q1[1] - k * t1[1]];
      const end: [number, number] = i === n - 1 ? p0 : q1;
      s += ` ${pmm(c1[0])} ${pmm(c1[1])} ${pmm(c2[0])} ${pmm(c2[1])} ${pmm(end[0])} ${pmm(end[1])} c`;
    }
    this.ops.push(s + ' h S');
  }
  clipRect(x: number, y: number, w: number, h: number): void {
    this.ops.push(`${pmm(x)} ${pmm(y)} ${pmm(w)} ${pmm(h)} re W n`);
  }
  /**
   * Text with its start point (left end of the baseline before rotation) at (x, y) mm, em size `sizeMm`, rotation `angleDeg`
   * counter-clockwise. Returns the number of characters that could not be encoded.
   */
  text(font: 'F1' | 'F2', sizeMm: number, x: number, y: number, angleDeg: number, s: string, colour?: Rgb): number {
    const enc = encodeWinAnsi(s);
    const a = (angleDeg * Math.PI) / 180;
    const c = fmtNum(Math.cos(a), 8), sn = fmtNum(Math.sin(a), 8), nsn = fmtNum(-Math.sin(a), 8);
    let op = 'BT';
    if (colour) op += ` ${fmtNum(colour[0], 4)} ${fmtNum(colour[1], 4)} ${fmtNum(colour[2], 4)} rg`;
    op += ` /${font} ${pmm(sizeMm)} Tf ${c} ${sn} ${nsn} ${c} ${pmm(x)} ${pmm(y)} Tm ${pdfString(enc.bytes)} Tj ET`;
    this.ops.push(op);
    return enc.replaced;
  }
  /** Text aligned on `anchor` of its baseline. */
  textAnchored(font: 'F1' | 'F2', sizeMm: number, x: number, y: number, s: string, anchor: 'start' | 'middle' | 'end' = 'start', colour?: Rgb): number {
    const w = textWidthMm(s, sizeMm, font === 'F2');
    const dx = anchor === 'middle' ? -w / 2 : anchor === 'end' ? -w : 0;
    return this.text(font, sizeMm, x + dx, y, 0, s, colour);
  }
  beginMarked(tag: string): void {
    this.ops.push(`/${tag} BMC`);
  }
  endMarked(): void {
    this.ops.push('EMC');
  }
  toBytes(): Uint8Array {
    return ascii(this.ops.join('\n') + '\n');
  }
}
