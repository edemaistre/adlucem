import { type Paper, resolvePaper } from '../tiling.ts';
import { Content, type Rgb, pmm } from './doc.ts';
import { startDocument } from '../pdf.ts';
import { textWidthMm } from './font.ts';

export interface LabeledValue {
  label: string;
  value: string;
}

/**
 * Everything printed on the build-and-install sheet. All strings come from the caller, in whatever language it
 * chooses: this module holds no wording of its own. Text must be encodable as Helvetica WinAnsi (Latin-1 plus the
 * cp1252 extras); other characters print as "?" and are reported in the warnings.
 */
export interface BuildInstallInfo {
  title: string;
  subtitle?: string;
  place: LabeledValue;
  orientation: LabeledValue;
  dimensions: { heading: string; rows: LabeledValue[] };
  styleAngle: { heading: string; label: string; value: string; note?: string };
  alignment: { heading: string; steps: string[] };
  howToRead: { heading: string; paragraphs: string[] };
  equationOfTime: { heading: string; columns: string[]; rows: string[][]; note?: string };
  /** Footer on every page. "{page}" and "{pages}" are replaced. */
  footer?: string;
}

export interface BuildInstallOptions {
  paper?: Paper;
  /** Page margin, mm. Default 18. */
  marginMm?: number;
  /** Body text size, mm (em). Default 3.6, about 10 pt. */
  bodyMm?: number;
  creationDate?: string;
  compress?: boolean;
}

export interface BuildInstallResult {
  data: Uint8Array;
  pages: number;
  warnings: string[];
}

/**
 * Greedy line breaking with Helvetica advance widths. Explicit "\n" starts a new line. A word wider than the line is
 * split between characters. `maxWidthMm` is the line width, `sizeMm` the em size.
 */
export function wrapText(text: string, maxWidthMm: number, sizeMm: number, bold = false): string[] {
  const out: string[] = [];
  const w = (s: string) => textWidthMm(s, sizeMm, bold);
  for (const para of text.split(/\r\n|\r|\n/)) {
    const words = para.split(/[ \t]+/).filter((x) => x.length > 0);
    if (words.length === 0) {
      out.push('');
      continue;
    }
    let line = '';
    for (let word of words) {
      while (w(word) > maxWidthMm) {
        // Split an over-long word between characters.
        if (line !== '') {
          out.push(line);
          line = '';
        }
        let k = 1;
        const chars = Array.from(word);
        while (k < chars.length && w(chars.slice(0, k + 1).join('')) <= maxWidthMm) k++;
        out.push(chars.slice(0, k).join(''));
        word = chars.slice(k).join('');
        if (word === '') break;
      }
      if (word === '') continue;
      const trial = line === '' ? word : line + ' ' + word;
      if (line !== '' && w(trial) > maxWidthMm) {
        out.push(line);
        line = word;
      } else line = trial;
    }
    if (line !== '') out.push(line);
  }
  return out;
}

const INK: Rgb = [0.07, 0.07, 0.07];
const GREY: Rgb = [0.45, 0.45, 0.45];

/** Build-and-install sheet as a multi-page PDF (A4 by default). */
export function buildInstallSheetPdf(info: BuildInstallInfo, opts: BuildInstallOptions = {}): Uint8Array {
  return buildInstallSheetPdfDetailed(info, opts).data;
}

export function buildInstallSheetPdfDetailed(info: BuildInstallInfo, opts: BuildInstallOptions = {}): BuildInstallResult {
  const warnings: string[] = [];
  const paper = resolvePaper(opts.paper ?? 'A4');
  const W = paper.widthMm;
  const H = paper.heightMm;
  const m = opts.marginMm ?? 18;
  const body = opts.bodyMm ?? 3.6;
  const lineH = body * 1.4;
  const textW = W - 2 * m;
  const sd = startDocument({ title: info.title, creationDate: opts.creationDate, compress: opts.compress !== false }, warnings);
  let replaced = 0;

  const pages: Content[] = [];
  let c!: Content;
  let y = 0;
  const bottom = m + 8; // room for the footer
  const newPage = () => {
    c = new Content();
    pages.push(c);
    y = H - m;
  };
  const ensure = (h: number) => {
    if (y - h < bottom) newPage();
  };
  const put = (font: 'F1' | 'F2', size: number, x: number, s: string, colour: Rgb = INK, anchor: 'start' | 'middle' | 'end' = 'start') => {
    replaced += c.textAnchored(font, size, x, y, s, anchor, colour);
  };
  const paragraph = (text: string, size: number, font: 'F1' | 'F2', indent = 0, colour: Rgb = INK, gap = 0) => {
    const lines = wrapText(text, textW - indent, size, font === 'F2');
    const lh = size * 1.4;
    for (const ln of lines) {
      ensure(lh);
      y -= size; // baseline sits one em below the line top
      if (ln !== '') put(font, size, m + indent, ln, colour);
      y -= lh - size;
    }
    y -= gap;
  };
  const heading = (text: string) => {
    ensure(body * 4);
    y -= body * 0.8;
    const size = body * 1.25;
    const lines = wrapText(text, textW, size, true);
    for (const ln of lines) {
      y -= size;
      put('F2', size, m, ln);
      y -= size * 0.4;
    }
    c.save();
    c.strokeColour(GREY);
    c.lineWidth(0.2);
    c.line(m, y + size * 0.2, W - m, y + size * 0.2);
    c.restore();
    y -= body * 0.5;
  };

  newPage();
  // Title block
  for (const ln of wrapText(info.title, textW, body * 2.2, true)) {
    y -= body * 2.2;
    put('F2', body * 2.2, m, ln);
    y -= body * 0.5;
  }
  if (info.subtitle) paragraph(info.subtitle, body * 1.1, 'F1', 0, GREY, body * 0.4);
  y -= body * 0.4;
  for (const row of [info.place, info.orientation]) {
    const lab = row.label + ': ';
    const lw = textWidthMm(lab, body, true);
    const lines = wrapText(row.value, textW - lw, body, false);
    ensure(lineH * Math.max(1, lines.length));
    y -= body;
    put('F2', body, m, lab);
    if (lines[0] !== undefined) put('F1', body, m + lw, lines[0]);
    y -= lineH - body;
    for (const ln of lines.slice(1)) {
      y -= body;
      put('F1', body, m + lw, ln);
      y -= lineH - body;
    }
  }

  // Dimensions
  heading(info.dimensions.heading);
  const labW = Math.min(textW * 0.55, Math.max(...info.dimensions.rows.map((r) => textWidthMm(r.label, body, false)), 10) + 6);
  for (const r of info.dimensions.rows) {
    const ll = wrapText(r.label, labW - 3, body);
    const vl = wrapText(r.value, textW - labW, body, true);
    const n = Math.max(ll.length, vl.length, 1);
    ensure(lineH * n);
    for (let i = 0; i < n; i++) {
      y -= body;
      if (ll[i] !== undefined) put('F1', body, m, ll[i]!);
      if (vl[i] !== undefined) put('F2', body, m + labW, vl[i]!);
      y -= lineH - body;
    }
  }

  // Style angle
  heading(info.styleAngle.heading);
  {
    const lab = info.styleAngle.label + ': ';
    const lw = textWidthMm(lab, body, false);
    ensure(lineH * 2);
    y -= body * 1.4;
    put('F1', body, m, lab);
    put('F2', body * 1.4, m + lw, info.styleAngle.value);
    y -= lineH - body * 1.4 + body * 0.3;
    if (info.styleAngle.note) paragraph(info.styleAngle.note, body, 'F1', 0, GREY);
  }

  // Alignment steps
  heading(info.alignment.heading);
  info.alignment.steps.forEach((s, i) => {
    const num = `${i + 1}.`;
    const indent = 7;
    const lines = wrapText(s, textW - indent, body);
    ensure(lineH * Math.min(lines.length, 2));
    y -= body;
    put('F2', body, m, num);
    for (let k = 0; k < lines.length; k++) {
      if (k > 0) {
        ensure(lineH);
        y -= body;
      }
      if (lines[k] !== '') put('F1', body, m + indent, lines[k]!);
      y -= lineH - body;
    }
    y -= body * 0.25;
  });

  // How to read
  heading(info.howToRead.heading);
  for (const p of info.howToRead.paragraphs) paragraph(p, body, 'F1', 0, INK, body * 0.4);

  // Equation of time table
  heading(info.equationOfTime.heading);
  if (info.equationOfTime.note) paragraph(info.equationOfTime.note, body * 0.9, 'F1', 0, GREY, body * 0.3);
  const cols = Math.max(info.equationOfTime.columns.length, ...info.equationOfTime.rows.map((r) => r.length), 1);
  const cw = textW / cols;
  const cell = body * 0.95;
  const drawRow = (cells: string[], bold: boolean, shade: boolean) => {
    const wrapped = Array.from({ length: cols }, (_, i) => wrapText(cells[i] ?? '', cw - 3, cell, bold));
    const n = Math.max(...wrapped.map((x) => x.length), 1);
    const rh = n * cell * 1.35 + 1.6;
    if (y - rh < bottom) {
      newPage();
      drawRow(info.equationOfTime.columns, true, false);
    }
    if (shade) {
      c.save();
      c.fillColour([0.94, 0.94, 0.94]);
      c.raw(`${pmm(m)} ${pmm(y - rh)} ${pmm(textW)} ${pmm(rh)} re f`);
      c.restore();
    }
    let yy = y - 0.8;
    for (let i = 0; i < n; i++) {
      yy -= cell;
      wrapped.forEach((ls, ci) => {
        if (ls[i] !== undefined && ls[i] !== '') replaced += c.textAnchored(bold ? 'F2' : 'F1', cell, m + ci * cw + 1.5, yy, ls[i]!, 'start', INK);
      });
      yy -= cell * 0.35;
    }
    y -= rh;
  };
  drawRow(info.equationOfTime.columns, true, false);
  c.save();
  c.strokeColour(GREY);
  c.lineWidth(0.2);
  c.line(m, y, W - m, y);
  c.restore();
  info.equationOfTime.rows.forEach((r, i) => drawRow(r, false, i % 2 === 1));

  // Footers
  const total = pages.length;
  pages.forEach((pc, i) => {
    const text = (info.footer ?? '').split('{pages}').join(String(total)).split('{page}').join(String(i + 1));
    if (text) replaced += pc.textAnchored('F1', 2.8, W / 2, m - 4, text, 'middle', GREY);
    sd.addPage(W, H, pc);
  });
  if (replaced > 0) warnings.push(`${replaced} character${replaced === 1 ? '' : 's'} outside the Helvetica WinAnsi set replaced by "?"`);
  return { data: sd.finish(), pages: total, warnings };
}
