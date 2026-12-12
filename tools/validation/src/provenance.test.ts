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

  it('the time-zone fixture records its source and seed', () => {
    const p = JSON.parse(readFileSync(join(fixtureDir, 'tz-zoneinfo.json'), 'utf8')).provenance;
    expect(p.source).toContain('zoneinfo');
    expect(p.seed).toBe(20261212);
  });

  it('docs/error-budget.md lists every error source with a size in arcseconds and in seconds of dial time (G1.6)', () => {
    const doc = readFileSync(join(here, '..', '..', '..', 'docs', 'error-budget.md'), 'utf8');
    const table = doc.split('## 2.')[0]!;
    const rows = table.split('\n').filter((l) => /^\| \d+ \|/.test(l));
    expect(rows.length).toBeGreaterThanOrEqual(10);
    for (const r of rows) {
      const cells = r.split('|').map((c) => c.trim());
      expect(cells[3], r).toMatch(/\d/); // arcseconds
      expect(cells[4], r).toMatch(/\d/); // seconds of dial time
    }
    for (const topic of ['VSOP87D', 'nutation', 'delta T', 'UT1', 'Polar motion', 'Parallax', 'Refraction', 'Time-zone', 'Leap-cycle', 'Floating point']) expect(table.toLowerCase()).toContain(topic.toLowerCase());
  });
});
