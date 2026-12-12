import { describe, expect, it } from 'vitest';
import { deltaTSeconds, deltaTUncertaintySeconds } from '@gnomon/astro';
import { loadFixture } from './gate1-stats.ts';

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
      const t = (jdTt - 2440587.5) * 86_400_000 - dT * 1000;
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
});
