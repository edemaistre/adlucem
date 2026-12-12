import { HELVETICA_BOLD_WIDTHS, HELVETICA_WIDTHS, WIN_ANSI_EXTRAS } from './metrics.ts';

/** Map a Unicode code point to a WinAnsi byte, or -1 when Helvetica base-14 with WinAnsi cannot show it. */
export function winAnsiCode(cp: number): number {
  if (cp >= 32 && cp <= 126) return cp;
  if (cp >= 160 && cp <= 255) return cp;
  const x = WIN_ANSI_EXTRAS[cp];
  return x === undefined ? -1 : x;
}

export interface EncodedText {
  /** WinAnsi bytes. Unencodable characters become '?' (63). */
  bytes: number[];
  /** Number of replaced characters. */
  replaced: number;
}

export function encodeWinAnsi(s: string): EncodedText {
  const bytes: number[] = [];
  let replaced = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    const c = winAnsiCode(cp);
    if (c < 0) {
      // Tabs and line breaks count as a space, other characters as '?'.
      if (cp === 9 || cp === 10 || cp === 13) bytes.push(32);
      else {
        bytes.push(63);
        replaced++;
      }
    } else bytes.push(c);
  }
  return { bytes, replaced };
}

/** Width of a string in 1/1000 em, using the Adobe AFM advance widths. Unencodable characters count as '?'. */
export function textWidthUnits(s: string, bold: boolean): number {
  const table = bold ? HELVETICA_BOLD_WIDTHS : HELVETICA_WIDTHS;
  let w = 0;
  for (const b of encodeWinAnsi(s).bytes) w += table[b] ?? 0;
  return w;
}

/** Width in mm of `s` set at `sizeMm` (the em size) in Helvetica. */
export function textWidthMm(s: string, sizeMm: number, bold: boolean): number {
  return (textWidthUnits(s, bold) * sizeMm) / 1000;
}
