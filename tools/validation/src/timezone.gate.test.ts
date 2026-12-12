import { describe, expect, it } from 'vitest';
import { createIntlTimeZoneProvider } from '@gnomon/astro';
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

describe('Intl time zone provider against Python zoneinfo (independent tzdata copy), 1970-2037', () => {
  const fx = loadFixture<TzFixture>('tz-zoneinfo.json');
  const provider = createIntlTimeZoneProvider();

  it('fixture covers at least 50 zones, 10000 instants and DST transition days', () => {
    expect(fx.zones.length).toBeGreaterThanOrEqual(50);
    expect(fx.zones.reduce((s, z) => s + z.rows.length, 0)).toBeGreaterThanOrEqual(10_000);
    expect(fx.zones.filter((z) => z.transitions > 10).length).toBeGreaterThanOrEqual(25);
  });

  it('UTC offset is identical for every zone and instant, except two zones with differing tzdata content', () => {
    const mismatches: Record<string, number> = {};
    for (const z of fx.zones) {
      for (const [ms, off] of z.rows) {
        if (off === null) continue;
        if (provider.utcOffsetMinutes(z.zone, ms) !== off) mismatches[z.zone] = (mismatches[z.zone] ?? 0) + 1;
      }
    }
    expect(Object.keys(mismatches).filter((z) => !TZDATA_VERSION_DIFFERENCES.has(z))).toEqual([]);
    for (const z of TZDATA_VERSION_DIFFERENCES) expect(mismatches[z] ?? 0).toBeLessThan(60);
  });

  it('standard offset is identical for every regular DST zone; irregular zones are listed and bounded below 30 percent of samples (worst: Africa/Casablanca, negative DST)', () => {
    const bad: Record<string, number> = {};
    const total: Record<string, number> = {};
    for (const z of fx.zones) {
      for (const [ms, , std] of z.rows) {
        if (std === null) continue;
        total[z.zone] = (total[z.zone] ?? 0) + 1;
        if (provider.standardOffsetMinutes(z.zone, ms) !== std) bad[z.zone] = (bad[z.zone] ?? 0) + 1;
      }
    }
    expect(Object.keys(bad).filter((z) => !IRREGULAR_STANDARD.has(z))).toEqual([]);
    for (const [zone, n] of Object.entries(bad)) expect(n / total[zone]!).toBeLessThan(0.3);
  });
});
