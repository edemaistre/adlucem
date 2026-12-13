/**
 * Gate 4 statistical criterion for the orientation solver: with tip noise of 1 mm (sigma, per coordinate) on tips of
 * 100 to 500 mm, the estimator is unbiased and its 95 percent confidence region contains the truth in 93 to 97
 * percent of 10,000 seeded trials. Data come from the test-local physical ray cast (oracle.ts) plus seeded Gaussian
 * noise; the Sun is the kernel Sun, so the only error source is the tip noise.
 *
 * Protocol (fixed before the run, not tuned afterwards): random place (latitude -60 to 65, any longitude), random
 * day, random plane (azimuth 0 to 360, tilt 15 to 165), gnomon 60 to 300 mm, 3 to 5 observations on one day, at
 * 20 minute grid instants where the Sun is above 5.7 degrees (sin 0.1), the plane is lit, tip length 100 to 500 mm,
 * time span of at least 1.5 hours.
 */
import { describe, expect, it } from 'vitest';
import { invert } from './linalg.ts';
import { chi2Quantile } from './linalg.ts';
import { solveOrientation } from './index.ts';
import { azDelta, mulberry32 } from './oracle.ts';
import { drawScene, observationsOf } from './scene.ts';

interface Tally {
  trials: number;
  inside: number;
  sumDA: number;
  sumDT: number;
  sumDH: number;
  sumZA: number;
  sumZT: number;
  sumZA2: number;
  sumZT2: number;
  failed: number;
  warned: number;
  ambiguous: number;
  byN: Record<number, { n: number; inside: number }>;
}

function run(unknownHeight: boolean, seed: number, trials: number, minSpanHours: number, maxSpanHours = 24): Tally {
  const rand = mulberry32(seed);
  const q = chi2Quantile(0.95, unknownHeight ? 3 : 2);
  const t: Tally = { trials: 0, inside: 0, sumDA: 0, sumDT: 0, sumDH: 0, sumZA: 0, sumZT: 0, sumZA2: 0, sumZT2: 0, failed: 0, warned: 0, ambiguous: 0, byN: {} };
  let guard = 0;
  while (t.trials < trials && guard++ < trials * 50) {
    const nObs = 3 + Math.floor(rand() * 3);
    const sc = drawScene(rand, { nObs, minSpanHours, maxSpanHours, tipMin: 100, tipMax: 500, tiltRange: [15, 165], sun: 'kernel' });
    if (!sc) continue;
    const obs = observationsOf(sc, rand, 1);
    const res = solveOrientation({
      place: { latitudeDeg: sc.latitudeDeg, longitudeDeg: sc.longitudeDeg },
      ...(unknownHeight ? {} : { gnomonHeightMm: sc.heightMm }),
      observations: obs,
      options: { skipOutlierTest: true },
    });
    t.trials++;
    if (!res.ok || !res.covariance) {
      t.failed++;
      continue;
    }
    const d = [azDelta(res.estimate.normalAzimuthDeg, sc.normalAzimuthDeg), res.estimate.tiltDeg - sc.tiltDeg];
    if (unknownHeight) d.push(res.estimate.heightMm - sc.heightMm);
    const inv = invert(res.covariance);
    let m2 = Infinity;
    if (inv) {
      m2 = 0;
      for (let i = 0; i < d.length; i++) for (let j = 0; j < d.length; j++) m2 += (d[i] as number) * ((inv[i] as number[])[j] as number) * (d[j] as number);
    }
    const inside = m2 <= q;
    if (inside) t.inside++;
    t.sumDA += d[0] as number;
    t.sumDT += d[1] as number;
    if (unknownHeight) t.sumDH += d[2] as number;
    const zA = (d[0] as number) / res.standardErrors!.normalAzimuthDeg;
    const zT = (d[1] as number) / res.standardErrors!.tiltDeg;
    t.sumZA += zA;
    t.sumZT += zT;
    t.sumZA2 += zA * zA;
    t.sumZT2 += zT * zT;
    if (res.warnings.some((w) => w.code === 'ILL_CONDITIONED' || w.code === 'TIME_SPAN_SHORT')) t.warned++;
    if (res.ambiguous) t.ambiguous++;
    const b = (t.byN[nObs] ??= { n: 0, inside: 0 });
    b.n++;
    if (inside) b.inside++;
  }
  return t;
}

function report(label: string, t: Tally, unknownHeight: boolean): void {
  const ok = t.trials - t.failed;
  const strata = Object.entries(t.byN).map(([k, v]) => `n=${k}: ${((100 * v.inside) / v.n).toFixed(2)}% of ${v.n}`).join('; ');
  console.log(
    `${label}: ${t.trials} trials, ${t.failed} failed solves, coverage ${((100 * t.inside) / ok).toFixed(2)}%` +
      ` (${strata}); mean error A ${(t.sumDA / ok).toExponential(2)} deg, tilt ${(t.sumDT / ok).toExponential(2)} deg${unknownHeight ? `, height ${(t.sumDH / ok).toExponential(2)} mm` : ''};` +
      ` mean z A ${(t.sumZA / ok).toFixed(4)}, tilt ${(t.sumZT / ok).toFixed(4)}; rms z A ${Math.sqrt(t.sumZA2 / ok).toFixed(4)}, tilt ${Math.sqrt(t.sumZT2 / ok).toFixed(4)};` +
      ` conditioning warnings ${t.warned}, ambiguous ${t.ambiguous}`,
  );
}

describe('informational: short time spans (0.3 to 1 hour), outside the Gate 4 protocol', () => {
  it('reports the coverage and the share of runs that carry a conditioning warning', () => {
    const t = run(false, 100_003, 3000, 0.3, 1);
    report('known height, span 0.3 to 1 h', t, false);
    const t2 = run(true, 100_004, 3000, 0.3, 1);
    report('unknown height, span 0.3 to 1 h', t2, true);
    expect(t.failed + t2.failed).toBe(0);
  }, 600_000);
});

describe('Gate 4 coverage: 10,000 seeded trials, sigma 1 mm on tips of 100 to 500 mm', () => {
  it('known gnomon height: unbiased, 95 percent region covers 93 to 97 percent', () => {
    const t = run(false, 100_001, 10_000, 1.5);
    report('known height', t, false);
    const ok = t.trials - t.failed;
    expect(t.failed).toBe(0);
    const cov = t.inside / ok;
    expect(cov).toBeGreaterThanOrEqual(0.93);
    expect(cov).toBeLessThanOrEqual(0.97);
    // unbiased: the mean standardised error is within 4 standard errors of zero (1 / sqrt(N) each)
    expect(Math.abs(t.sumZA / ok)).toBeLessThan(4 / Math.sqrt(ok));
    expect(Math.abs(t.sumZT / ok)).toBeLessThan(4 / Math.sqrt(ok));
  }, 600_000);

  it('unknown gnomon height: unbiased, 95 percent region (3 parameters) covers 93 to 97 percent', () => {
    const t = run(true, 100_002, 10_000, 1.5);
    report('unknown height', t, true);
    const ok = t.trials - t.failed;
    expect(t.failed).toBe(0);
    const cov = t.inside / ok;
    expect(cov).toBeGreaterThanOrEqual(0.93);
    expect(cov).toBeLessThanOrEqual(0.97);
    expect(Math.abs(t.sumZA / ok)).toBeLessThan(4 / Math.sqrt(ok));
    expect(Math.abs(t.sumZT / ok)).toBeLessThan(4 / Math.sqrt(ok));
  }, 900_000);
});
