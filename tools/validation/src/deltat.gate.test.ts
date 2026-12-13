import { describe, expect, it } from 'vitest';
import { deltaTSeconds, deltaTUncertaintySeconds } from '@adlucem/astro';
import { loadFixture, deltaTOutOfSampleStats } from './gate1-stats.ts';

describe('delta T model against the Horizons delta T (TT - UT1), years -1000 to 2026.9', () => {
  it('the stated uncertainty envelope covers the difference at every sample', () => {
    const fx = loadFixture<{ rows: number[][] }>('sun-eot.json');
    let n = 0;
    let worstRatio = 0;
    let worstDiff = 0;
    for (const [jdTt, , , tdbUt, dut1] of fx.rows as [number, number, number, number, number][]) {
      const year = 2000 + (jdTt - 2451545) / 365.2425;
      if (year >= 2026.9) continue;
      const dT = tdbUt - dut1;
      const t = (jdTt - 2440587.5) * 86_400_000 - (dT + dut1) * 1000; // the UTC Instant: TT - delta T - (UT1 - UTC)
      const diff = Math.abs(deltaTSeconds(t) - dT);
      const u = deltaTUncertaintySeconds(t);
      worstRatio = Math.max(worstRatio, diff / u);
      worstDiff = Math.max(worstDiff, diff);
      n++;
    }
    console.log('delta T', JSON.stringify({ n, worstRatioToStatedUncertainty: worstRatio, maxDifferenceSeconds: worstDiff }));
    expect(n).toBeGreaterThan(2000);
    expect(worstRatio).toBeLessThanOrEqual(1);
  });

  it('out of sample: the envelope covers 400 further Horizons instants (200 in -1000..1799, 200 in 1800..2026-10-25, seed 5150, the calibration set sun-eot.json used seed 777)', () => {
    const s = deltaTOutOfSampleStats();
    console.log('delta T out of sample', JSON.stringify(s));
    expect(s.n).toBeGreaterThanOrEqual(400);
    expect(s.nBefore1800).toBeGreaterThanOrEqual(200);
    expect(s.nFrom1800).toBeGreaterThanOrEqual(200);
    expect(s.coverage).toBe(1);
    expect(s.worstRatio).toBeLessThanOrEqual(1);
  });

  it('out of sample, by epoch: the largest difference to Horizons stays within the stated uncertainty in every epoch band', () => {
    const fx = loadFixture<{ rows: number[][] }>('sun-deltat-oos.json');
    const bands: Array<[number, number]> = [[-1000, 0], [0, 1000], [1000, 1600], [1600, 1800], [1800, 1900], [1900, 1962], [1962, 1972], [1972, 2027]];
    const out: Record<string, { n: number; maxDiff: number; maxRatio: number }> = {};
    for (const [jdTt, tdbUt, dut1] of fx.rows as [number, number, number][]) {
      const year = 2000 + (jdTt - 2451545) / 365.2425;
      const b = bands.find(([lo, hi]) => year >= lo && year < hi)!;
      const dT = tdbUt - dut1;
      const t = (jdTt - 2440587.5) * 86_400_000 - (dT + dut1) * 1000;
      const diff = Math.abs(deltaTSeconds(t) - dT);
      const e = (out[`${b[0]}..${b[1]}`] ??= { n: 0, maxDiff: 0, maxRatio: 0 });
      e.n++;
      e.maxDiff = Math.max(e.maxDiff, diff);
      e.maxRatio = Math.max(e.maxRatio, diff / deltaTUncertaintySeconds(t));
    }
    console.log('delta T out of sample by band', JSON.stringify(out));
    for (const [band, e] of Object.entries(out)) {
      expect(e.maxRatio, band).toBeLessThanOrEqual(1);
      expect(e.n, band).toBeGreaterThanOrEqual(5);
    }
  });
});
