import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fixtureDir } from './gate1-stats.ts';

const here = dirname(fileURLToPath(import.meta.url));
const raw = join(here, '..', 'raw');
const data = join(here, '..', '..', '..', 'packages', 'astro', 'src', 'data');

describe('provenance of generated data and fixtures', () => {
  it('every generated data module records the sha256 of the raw file it was generated from, and the raw file still has that hash', () => {
    for (const [mod, rawFile] of [['vsop87d-earth.ts', 'VSOP87D.ear'], ['nut00b-data.ts', 'nut00b.c'], ['leap-seconds-data.ts', 'leap-seconds.list']] as const) {
      const src = readFileSync(join(data, mod), 'utf8');
      const m = /sha256 ([0-9a-f]{64})/.exec(src);
      expect(m, mod).not.toBeNull();
      expect(createHash('sha256').update(readFileSync(join(raw, rawFile))).digest('hex')).toBe(m![1]);
      expect(src).toContain('Source:');
      expect(src).toContain('Licence:');
    }
  });

  it('the VSOP87D raw file is the Earth, version D, with the expected term counts per series', () => {
    const lines = readFileSync(join(raw, 'VSOP87D.ear'), 'utf8').split('\n').filter((l) => l.includes('VSOP87 VERSION'));
    expect(lines).toHaveLength(17);
    expect(lines.every((l) => l.includes('EARTH') && l.includes('VERSION D'))).toBe(true);
  });

  it('every number in the delta T polynomials appears in the stored Espenak and Meeus page', () => {
    const html = readFileSync(join(raw, 'espenak-deltat-polynomials.html'), 'latin1');
    const src = readFileSync(join(here, '..', '..', '..', 'packages', 'astro', 'src', 'deltat.ts'), 'utf8');
    const body = src.slice(src.indexOf('export function deltaTEspenakMeeus'), src.indexOf('const LAST_TABLE_DELTA_T'));
    const tokens = new Set([...body.matchAll(/(?<![\w.])(\d+\.?\d*)(?![\w.])/g)].map((m) => m[1]!));
    const missing = [...tokens].filter((x) => !html.includes(x.replace(/\.0+$/, '')));
    expect(missing).toEqual([]);
    expect(tokens.size).toBeGreaterThan(60);
  });

  it('every Horizons fixture carries a provenance header with URL, retrieval time, ephemeris and PRNG seed', () => {
    const files = readdirSync(fixtureDir).filter((f) => f.startsWith('sun-') && f.endsWith('.json'));
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const f of files) {
      const p = JSON.parse(readFileSync(join(fixtureDir, f), 'utf8')).provenance;
      expect(p.url, f).toContain('ssd.jpl.nasa.gov/api/horizons.api');
      expect(p.retrieved, f).toMatch(/^20\d\d-/);
      expect(p.ephemeris, f).toMatch(/DE\d+/);
      expect(typeof p.seed, f).toBe('number');
    }
  });

  it('the time-zone fixtures record their source and distinct seeds', () => {
    const seeds: number[] = [];
    for (const [f, seed] of [['tz-zoneinfo.json', 20261212], ['tz-zoneinfo-seed7340919.json', 7340919]] as const) {
      const p = JSON.parse(readFileSync(join(fixtureDir, f), 'utf8')).provenance;
      expect(p.source, f).toContain('zoneinfo');
      expect(p.seed, f).toBe(seed);
      seeds.push(p.seed);
    }
    expect(new Set(seeds).size).toBe(seeds.length);
  });

  it('the EOP data file is the one the module records (sha256), with source URL and retrieval date in the module header', () => {
    const src = readFileSync(join(data, 'eop-data.ts'), 'utf8');
    const m = /sha256 ([0-9a-f]{64})/.exec(src);
    expect(m).not.toBeNull();
    expect(createHash('sha256').update(readFileSync(join(raw, 'eopc04.1962-now.txt'))).digest('hex')).toBe(m![1]);
    expect(src).toMatch(/Source:\s+https:\/\/\S+eopc04/);
    expect(src).toMatch(/Retrieved: 20\d\d-\d\d-\d\d/);
    expect(src).toContain('Licence:');
  });

  describe('docs/error-budget.md summary table (G1.6)', () => {
    /**
     * First numeric value of a table cell: thousands separators removed, references such as "section 4" or "G1.3" ignored. Returns null when the cell
     * carries no number of its own, so a cell that only points elsewhere fails the check.
     */
    function firstNumber(cell: string): number | null {
      const cleaned = cell.replace(/section \d+/gi, '').replace(/\bG\d\.\d\b/g, '').replace(/(\d),(\d{3})/g, '$1$2');
      const m = /\d+(?:\.\d+)?/.exec(cleaned);
      return m ? Number(m[0]) : null;
    }
    const doc = readFileSync(join(here, '..', '..', '..', 'docs', 'error-budget.md'), 'utf8');
    const table = doc.split('## 2.')[0]!;
    const header = table.split('\n').find((l) => l.startsWith('| # |'))!;
    const rows = table.split('\n').filter((l) => /^\| \d+ \|/.test(l)).map((l) => l.split('|').map((c) => c.trim()));

    it('the number parser reads the first number of a cell and rejects a cell that only points elsewhere', () => {
      expect(firstNumber('1,739 at the horizon, 580 at 5 degrees')).toBe(1739);
      expect(firstNumber('up to 13.5 (0.9 s of rotation)')).toBe(13.5);
      expect(firstNumber('0.041 per second of delta T error')).toBe(0.041);
      expect(firstNumber('see section 4')).toBeNull();
      expect(firstNumber('measured, G1.3')).toBeNull();
      expect(firstNumber('negligible')).toBeNull();
    });

    it('the table has the columns Source, Size (arcsec), Dial time (s), and at least 10 rows numbered 1 to n', () => {
      const cols = header.split('|').map((c) => c.trim());
      expect(cols[2]).toBe('Source');
      expect(cols[3]).toMatch(/arcsec/);
      expect(cols[4]).toMatch(/\(s\)/);
      expect(rows.length).toBeGreaterThanOrEqual(10);
      expect(rows.map((r) => Number(r[1]))).toEqual(rows.map((_, i) => i + 1));
    });

    it('every row has a numeric arcsecond value and a numeric seconds value of its own', () => {
      for (const r of rows) {
        const arcsec = firstNumber(r[3]!);
        const seconds = firstNumber(r[4]!);
        expect(arcsec, `arcsec of row ${r[1]}: ${r[3]}`).not.toBeNull();
        expect(Number.isFinite(arcsec!) && arcsec! >= 0, `arcsec of row ${r[1]}`).toBe(true);
        expect(seconds, `seconds of row ${r[1]}: ${r[4]}`).not.toBeNull();
        expect(Number.isFinite(seconds!) && seconds! >= 0, `seconds of row ${r[1]}`).toBe(true);
      }
    });

    it('for the rows that are pure angular errors (Sun place, UT1, delta T effect, parallax) the seconds value is the arcsecond value over 15, to 5 percent', () => {
      const byNumber = new Map(rows.map((r) => [Number(r[1]), r]));
      for (const n of [1, 2, 3, 6]) {
        const r = byNumber.get(n)!;
        const arcsec = firstNumber(r[3]!)!;
        const seconds = firstNumber(r[4]!)!;
        expect(Math.abs(seconds / (arcsec / 15) - 1), `row ${n}: ${arcsec} arcsec is ${arcsec / 15} s, the table says ${seconds}`).toBeLessThan(0.05);
      }
    });

    it('every error source of the gate is named', () => {
      for (const topic of ['VSOP87D', 'nutation', 'delta T', 'UT1', 'Polar motion', 'Parallax', 'Refraction', 'Time-zone', 'Leap-cycle', 'Floating point']) {
        expect(table.toLowerCase()).toContain(topic.toLowerCase());
      }
    });
  });
});
