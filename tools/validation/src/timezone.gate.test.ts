import { describe, expect, it } from 'vitest';
import { createIntlTimeZoneProvider } from '@adlucem/astro';
import { loadFixture } from './gate1-stats.ts';

interface TzFixture {
  provenance: { source: string; seed: number };
  zones: Array<{ zone: string; transitions: number; rows: Array<[number, number | null, number | null]> }>;
}

/**
 * Zones where the two tzdata copies differ in content (Morocco, Iran 1979) or where the "standard offset" notion of tzdata
 * (utcoffset minus dst) is not the smaller of the January and July offsets: permanent changes of the standard offset, negative DST (Ireland),
 * double summer time (Moscow, Kaliningrad). docs/error-budget.md section on time zones.
 */
const IRREGULAR_STANDARD = new Set([
  'Africa/Casablanca', 'America/Argentina/Buenos_Aires', 'America/Caracas', 'America/Santiago', 'Asia/Colombo', 'Asia/Kathmandu', 'Asia/Pyongyang',
  'Asia/Singapore', 'Asia/Tehran', 'Atlantic/Azores', 'Australia/Lord_Howe', 'Europe/Dublin', 'Europe/Istanbul', 'Europe/Kaliningrad', 'Europe/Lisbon',
  'Europe/London', 'Europe/Moscow', 'Pacific/Apia', 'Pacific/Kiritimati',
]);
const TZDATA_VERSION_DIFFERENCES = new Set(['Africa/Casablanca', 'Asia/Tehran']);
/**
 * The fresh sample (seed 7340919) found a 20th zone: America/Anchorage, whose standard offset changed permanently on 1983-11-30 (from -10 h to -9 h), the
 * same class as Argentina, Venezuela, Chile, Sri Lanka, Nepal, North Korea, Singapore, Samoa and Kiribati. One row of 475 fell in the year of the change.
 */
const IRREGULAR_FOUND_BY_FRESH_SAMPLE = new Set(['America/Anchorage']);

describe.each([
  { file: 'tz-zoneinfo.json', seed: 20261212 },
  { file: 'tz-zoneinfo-seed7340919.json', seed: 7340919 },
])('Intl time zone provider against Python zoneinfo (independent tzdata copy), 1970-2037, sample $file', ({ file, seed }) => {
  const fx = loadFixture<TzFixture>(file);
  const provider = createIntlTimeZoneProvider();

  it('fixture covers at least 50 zones, 10000 instants and DST transition days, with the recorded seed', () => {
    expect(fx.provenance.seed).toBe(seed);
    expect(fx.zones.length).toBeGreaterThanOrEqual(50);
    expect(fx.zones.reduce((s, z) => s + z.rows.length, 0)).toBeGreaterThanOrEqual(10_000);
    expect(fx.zones.filter((z) => z.transitions > 10).length).toBeGreaterThanOrEqual(25);
  });

  it('UTC offset is identical for every zone and instant, except Africa/Casablanca (at most 50 rows of 560 measured 34 and 46) and Asia/Tehran (at most 5 rows, measured 3), whose tzdata copies differ in content', () => {
    const mismatches: Record<string, number> = {};
    for (const z of fx.zones) {
      for (const [ms, off] of z.rows) {
        if (off === null) continue;
        if (provider.utcOffsetMinutes(z.zone, ms) !== off) mismatches[z.zone] = (mismatches[z.zone] ?? 0) + 1;
      }
    }
    expect(Object.keys(mismatches).filter((z) => !TZDATA_VERSION_DIFFERENCES.has(z))).toEqual([]);
    expect(mismatches['Africa/Casablanca'] ?? 0).toBeLessThanOrEqual(50);
    expect(mismatches['Asia/Tehran'] ?? 0).toBeLessThanOrEqual(5);
  });

  it('standard offset is identical for every regular DST zone; irregular zones are listed and bounded: Africa/Casablanca below 30 percent (measured 27 and 29), the others below 8 percent (measured at most 6.6, Europe/Moscow)', () => {
    const bad: Record<string, number> = {};
    const total: Record<string, number> = {};
    for (const z of fx.zones) {
      for (const [ms, , std] of z.rows) {
        if (std === null) continue;
        total[z.zone] = (total[z.zone] ?? 0) + 1;
        if (provider.standardOffsetMinutes(z.zone, ms) !== std) bad[z.zone] = (bad[z.zone] ?? 0) + 1;
      }
    }
    const known = new Set([...IRREGULAR_STANDARD, ...IRREGULAR_FOUND_BY_FRESH_SAMPLE]);
    expect(Object.keys(bad).filter((z) => !known.has(z))).toEqual([]);
    for (const [zone, n] of Object.entries(bad)) {
      const bound = zone === 'Africa/Casablanca' ? 0.3 : IRREGULAR_FOUND_BY_FRESH_SAMPLE.has(zone) ? 0.005 : 0.08;
      expect(n / total[zone]!, zone).toBeLessThan(bound);
    }
  });
});

describe('the 19 plus 1 irregular zones are documented', () => {
  it('every irregular zone appears in packages/astro/README.md', async () => {
    const { readFileSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const readme = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'packages', 'astro', 'README.md'), 'utf8');
    for (const z of [...IRREGULAR_STANDARD, ...IRREGULAR_FOUND_BY_FRESH_SAMPLE]) expect(readme, z).toContain(z);
    expect(IRREGULAR_STANDARD.size).toBe(19);
  });
});
