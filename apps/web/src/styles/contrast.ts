/** WCAG 2.x contrast of the text and background token pairs of tokens.css. Used by tokens.test.ts and design/tools/contrast-report.ts. */
export type Rgb = [number, number, number];
export type Theme = 'light' | 'dark';

export function parseColour(v: string): { rgb: Rgb; alpha: number } {
  const s = v.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const h = hex[1]!;
    return { rgb: [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)], alpha: 1 };
  }
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(s);
  if (m) return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: m[4] === undefined ? 1 : Number(m[4]) };
  throw new Error(`cannot parse colour ${v}`);
}

/** Custom properties declared in the given block of tokens.css (`:root {` for light, `:root[data-theme="dark"] {` for dark), values as written. */
export function readTokens(css: string, theme: Theme): Record<string, string> {
  const head = theme === 'light' ? ':root {' : ':root[data-theme="dark"] {';
  const start = css.indexOf(head);
  if (start < 0) throw new Error(`block ${head} not found`);
  const body = css.slice(start + head.length, css.indexOf('\n}', start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]!.slice(2)] = m[2]!.trim();
  return out;
}

const lin = (c: number): number => {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};
export const luminance = (c: Rgb): number => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
export function ratio(a: Rgb, b: Rgb): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export const over = (fg: Rgb, alpha: number, bg: Rgb): Rgb => [0, 1, 2].map((i) => fg[i]! * alpha + bg[i]! * (1 - alpha)) as Rgb;

export interface PairResult {
  fg: string;
  bg: string;
  ratio: number;
  min: number;
  ok: boolean;
}

/** Text pairs that occur in the interface. Every one must reach 4.5:1 (11 px labels included). */
export const TEXT_PAIRS: Record<string, string[]> = {
  ink: ['bg', 'surface', 'well', 'canvas', 'paper', 'sky-soft', 'sun-soft'],
  'ink-2': ['bg', 'surface', 'well', 'canvas', 'paper'],
  'ink-3': ['bg', 'surface', 'well', 'canvas', 'paper'],
  'on-ink': ['ink'],
  'sun-ink': ['bg', 'surface', 'well', 'canvas', 'paper', 'sun-soft'],
  danger: ['bg', 'surface', 'well', 'canvas', 'paper'],
  ok: ['bg', 'surface', 'well', 'canvas', 'paper'],
  sky: ['bg', 'surface', 'paper', 'sky-soft'],
};
/** Hover and press fills sit over these surfaces; the text colours that can be on them. ink-3 is absent on purpose: hover raises resting ink-3 text to ink-2 or ink, so ink-3 is never on a hover or press fill. */
export const STATE_TEXT: Record<string, string[]> = { ink: ['bg', 'surface', 'canvas', 'well'], 'ink-2': ['bg', 'surface', 'canvas', 'well'] };
/** Non-text elements that must reach 3:1 against the surfaces they sit on (WCAG 1.4.11): focus ring, sun (shadow, slider thumb), the dial strokes on the paper. d-half is the one drawing token below 3:1: it is a faint construction line, told apart by weight and tone, see the addendum. */
export const GRAPHIC_PAIRS: Record<string, string[]> = {
  focus: ['bg', 'surface', 'canvas', 'well', 'paper'],
  sun: ['surface', 'paper'],
  'd-cut': ['paper'], 'd-hour': ['paper'], 'd-decl': ['paper'], 'd-shadow': ['paper'], 'd-engrave': ['paper'], 'd-mark': ['paper'], 'd-text': ['paper'],
};

export function textPairs(t: Record<string, string>): PairResult[] {
  const get = (n: string): Rgb => parseColour(t[n] ?? '').rgb;
  const out: PairResult[] = [];
  for (const [fg, bgs] of Object.entries(TEXT_PAIRS)) for (const bg of bgs) out.push(mk(fg, bg, ratio(get(fg), get(bg)), 4.5));
  for (const st of ['hover', 'press']) {
    const { rgb, alpha } = parseColour(t[st] ?? '');
    for (const [fg, bgs] of Object.entries(STATE_TEXT)) for (const bg of bgs) out.push(mk(fg, `${st} over ${bg}`, ratio(get(fg), over(rgb, alpha, get(bg))), 4.5));
  }
  return out;
}
export function graphicPairs(t: Record<string, string>): PairResult[] {
  const get = (n: string): Rgb => parseColour(t[n] ?? '').rgb;
  const out: PairResult[] = [];
  for (const [fg, bgs] of Object.entries(GRAPHIC_PAIRS)) for (const bg of bgs) out.push(mk(fg, bg, ratio(get(fg), get(bg)), 3));
  return out;
}
const mk = (fg: string, bg: string, r: number, min: number): PairResult => ({ fg, bg, ratio: r, min, ok: r >= min });
