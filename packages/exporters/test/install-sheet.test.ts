import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { buildInstallSheetPdf, buildInstallSheetPdfDetailed, textWidthMm, wrapText } from '../src/index.ts';
import { installInfo } from './helpers/install-info.ts';
import { pageList, winAnsiToUnicode } from './helpers/parse-pdf.ts';
import { haveQpdf, havePdfinfo, pdfinfo, qpdfCheck } from './helpers/tools.ts';
import { textFromPdfjs } from './helpers/pdfjs.ts';

const textsOf = (bytes: Uint8Array) => pageList(bytes).map((p) => p.texts.map((t) => winAnsiToUnicode(t.text)));

describe('Helvetica metrics come from the Adobe AFM files', () => {
  it('match widths of known glyphs in the AFM (1/1000 em)', () => {
    // Spot checks against Helvetica.afm and Helvetica-Bold.afm read directly from the AFM text in the generator source.
    expect(textWidthMm(' ', 1000, false)).toBe(278);
    expect(textWidthMm('A', 1000, false)).toBe(667);
    expect(textWidthMm('i', 1000, false)).toBe(222);
    expect(textWidthMm('W', 1000, false)).toBe(944);
    expect(textWidthMm('é', 1000, false)).toBe(556);
    expect(textWidthMm('°', 1000, false)).toBe(400);
    expect(textWidthMm('€', 1000, false)).toBe(556);
    expect(textWidthMm('A', 1000, true)).toBe(722);
    expect(textWidthMm('中', 1000, false)).toBe(556); // unencodable counts as '?'
    expect(textWidthMm('Hello', 2, false)).toBeCloseTo(((722 + 556 + 222 + 222 + 556) * 2) / 1000, 12);
  });
});

describe('wrapText', () => {
  it('never exceeds the line width and keeps every word in order (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[A-Za-zéè.,;]{1,14}$/), { minLength: 1, maxLength: 60 }), fc.double({ min: 20, max: 180, noNaN: true }), (words, rawWidth) => {
        // words wider than the line are split by design (tested below), so keep the width above the widest word here
        const width = Math.max(rawWidth, ...words.map((w) => textWidthMm(w, 3.6, false) + 0.01));
        const text = words.join(' ');
        const lines = wrapText(text, width, 3.6);
        for (const l of lines) expect(textWidthMm(l, 3.6, false)).toBeLessThanOrEqual(width + 1e-9);
        expect(lines.join(' ').split(' ')).toEqual(words);
      }),
      { numRuns: 200 },
    );
  });
  it('breaks a word wider than the line and honours explicit newlines', () => {
    const lines = wrapText('WWWWWWWWWWWWWWWWWWWWWWWW', 20, 3.6);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join('')).toBe('WWWWWWWWWWWWWWWWWWWWWWWW');
    lines.forEach((l) => expect(textWidthMm(l, 3.6, false)).toBeLessThanOrEqual(20 + 1e-9));
    expect(wrapText('a\n\nb', 100, 3)).toEqual(['a', '', 'b']);
    expect(wrapText('', 100, 3)).toEqual(['']);
  });
});

describe('E.9 build and install sheet', () => {
  for (const lang of ['en', 'fr'] as const) {
    it(`${lang}: a valid multi-page PDF carrying every supplied string`, () => {
      const info = installInfo(lang);
      const r = buildInstallSheetPdfDetailed(info);
      expect(r.warnings).toEqual([]);
      expect(r.pages).toBeGreaterThanOrEqual(2); // 6 long steps and 24 table rows need more than one A4 page
      const pages = pageList(r.data);
      expect(pages).toHaveLength(r.pages);
      const all = pages.flatMap((p) => p.texts.map((t) => winAnsiToUnicode(t.text)));
      const joined = all.join('\n');
      for (const s of [info.title.split(' ')[0]!, info.place.label + ': ', info.dimensions.heading, info.styleAngle.heading, info.styleAngle.value, info.alignment.heading, info.howToRead.heading, info.equationOfTime.heading]) expect(joined).toContain(s);
      for (const row of info.equationOfTime.rows) expect(all).toContain(row[0]);
      // the footer names the page and the page count in the caller's language
      pages.forEach((p, i) => expect(p.texts.map((t) => winAnsiToUnicode(t.text))).toContain(lang === 'en' ? `Page ${i + 1} of ${r.pages}` : `Page ${i + 1} sur ${r.pages}`));
      if (haveQpdf) expect(qpdfCheck(r.data).status).toBe(0);
      if (havePdfinfo) expect(pdfinfo(r.data)).toMatch(new RegExp(`Pages:\\s+${r.pages}\\b`));
    });
  }

  it('wrapped lines of the steps fit inside the page margins (measured from the PDF)', () => {
    const r = buildInstallSheetPdfDetailed(installInfo('en'), { marginMm: 18 });
    for (const pg of pageList(r.data)) {
      for (const t of pg.texts) {
        const sizeMm = (t.sizePt * 25.4) / 72;
        const w = textWidthMm(winAnsiToUnicode(t.text), sizeMm, t.font === 'F2');
        const x = (t.tm[4] * 25.4) / 72;
        expect(x).toBeGreaterThanOrEqual(18 - 1e-3 - 3); // footer is centred and may start left of the text block only if short
        expect(x + w).toBeLessThanOrEqual(210 - 18 + 1e-3 + 2);
      }
    }
  });

  it('long steps wrap onto several lines and a table that spans pages repeats its header', () => {
    const info = installInfo('en', 3, 60);
    const r = buildInstallSheetPdfDetailed(info);
    const pages = textsOf(r.data);
    expect(pages.length).toBeGreaterThanOrEqual(2);
    const headerCount = pages.filter((p) => p.includes(info.equationOfTime.columns[1]!)).length;
    expect(headerCount).toBeGreaterThanOrEqual(2);
    const step1Lines = pages.flat().filter((s) => s.includes('level the plate') || s.includes('spirit level') || s.includes('true north'));
    expect(step1Lines.length).toBeGreaterThan(3);
  });

  it('supports Letter paper, custom margins and a creation date passed in', () => {
    const r = buildInstallSheetPdfDetailed(installInfo('fr'), { paper: 'Letter', marginMm: 20, creationDate: '2026-12-12T08:00:00Z' });
    const pg = pageList(r.data)[0]!;
    expect(pg.mediaBoxPt[2]).toBeCloseTo(612, 3);
    expect(new TextDecoder('latin1').decode(r.data)).toContain('/CreationDate (D:20261212080000Z)');
  });

  it('reports characters outside WinAnsi instead of dropping them silently', () => {
    const info = installInfo('en');
    info.title = 'Cadran 中';
    const r = buildInstallSheetPdfDetailed(info);
    expect(r.warnings.join()).toContain('replaced by "?"');
    expect(buildInstallSheetPdf(info).length).toBe(r.data.length);
  });

  it('pdfjs reads the text of every page', async () => {
    const info = installInfo('fr');
    const r = buildInstallSheetPdfDetailed(info);
    const t = await textFromPdfjs(r.data);
    expect(t).toHaveLength(r.pages);
    expect(t[0]).toContain('Dimensions');
  });
});
