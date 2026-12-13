/**
 * Earth orientation data (UT1 - UTC, polar motion) of @adlucem/astro against the full daily IERS C04 series, against JPL Horizons, and by hindcast of the
 * extrapolation. Source of the data and its generation: tools/validation/scripts/generate-eop-data.ts.
 */
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  createEopModel, ut1MinusUtcSeconds, polarMotionArcsec, ut1MinusUtcUncertaintySeconds, polarMotionUncertaintyArcsec, ut1MinusUtcExtrapolationUncertaintySeconds,
  EOP_LAST_INSTANT, EOP_UT1_FIRST_INSTANT, EOP_POLAR_FIRST_INSTANT, taiMinusUtcSeconds, instantFromGregorian, deltaTSeconds,
} from '@adlucem/astro';
import { loadFixture, insideEopData } from './gate1-stats.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const MS_DAY = 86_400_000;

interface Daily {
  mjd: number[];
  x: number[];
  y: number[];
  dut1: number[];
}
function loadDaily(): Daily {
  const rows = readFileSync(join(here, '..', 'raw', 'eopc04.1962-now.txt'), 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '' && !l.startsWith('#'))
    .map((l) => l.trim().split(/\s+/).map(Number));
  return { mjd: rows.map((r) => r[4]!), x: rows.map((r) => r[5]!), y: rows.map((r) => r[6]!), dut1: rows.map((r) => r[7]!) };
}
const instantOfMjd = (mjd: number): number => (mjd - 40587) * MS_DAY;
const daily = loadDaily();

describe('Earth orientation data module', () => {
  it('the gzipped data module is below 25 kB (documented size budget)', () => {
    const src = readFileSync(join(root, 'packages', 'astro', 'src', 'data', 'eop-data.ts'));
    const gz = gzipSync(src).length;
    console.log('EOP module', JSON.stringify({ bytes: src.length, gzipBytes: gz }));
    expect(gz).toBeLessThan(25_000);
  });

  it('interpolation error against the full daily C04 series: UT1 - UTC within 2 ms (rms 0.3 ms), polar motion within 0.04 arcsec (rms 1.5 mas, 99th percentile 4 mas)', () => {
    const eu: number[] = [];
    const ep: number[] = [];
    let wu = 0;
    let wp = 0;
    for (let i = 0; i < daily.mjd.length; i++) {
      const t = instantOfMjd(daily.mjd[i]!);
      if (t > EOP_LAST_INSTANT) continue;
      const [x, y] = polarMotionArcsec(t);
      const e = Math.hypot(x - daily.x[i]!, y - daily.y[i]!);
      ep.push(e);
      wp = Math.max(wp, e);
      if (t >= EOP_UT1_FIRST_INSTANT) {
        const d = Math.abs(ut1MinusUtcSeconds(t) - daily.dut1[i]!);
        eu.push(d);
        wu = Math.max(wu, d);
      }
    }
    const rms = (a: number[]): number => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
    const p99 = (a: number[]): number => [...a].sort((p, q) => p - q)[Math.floor(a.length * 0.99)]!;
    const stats = { nUt1: eu.length, nPolar: ep.length, ut1MaxSeconds: wu, ut1RmsSeconds: rms(eu), ut1P99Seconds: p99(eu), polarMaxArcsec: wp, polarRmsArcsec: rms(ep), polarP99Arcsec: p99(ep) };
    console.log('EOP interpolation', JSON.stringify(stats));
    expect(eu.length).toBeGreaterThan(19_000);
    expect(ep.length).toBeGreaterThan(23_000);
    expect(wu).toBeLessThanOrEqual(0.002);
    expect(rms(eu)).toBeLessThanOrEqual(0.0003);
    expect(wp).toBeLessThanOrEqual(0.04);
    expect(rms(ep)).toBeLessThanOrEqual(0.0015);
    expect(p99(ep)).toBeLessThanOrEqual(0.004);
    // The stated uncertainties cover what was measured.
    expect(ut1MinusUtcUncertaintySeconds(instantFromGregorian(2000, 1, 1))).toBeGreaterThanOrEqual(wu);
    expect(polarMotionUncertaintyArcsec(instantFromGregorian(2000, 1, 1))).toBeGreaterThanOrEqual(wp);
  });

  it('UT1 - UTC jumps by +1 s at every positive leap second of the table and is within the +-0.9 s bound everywhere in the data', () => {
    let leaps = 0;
    let maxAbs = 0;
    for (let i = 1; i < daily.mjd.length; i++) {
      const t1 = instantOfMjd(daily.mjd[i]!);
      if (t1 < EOP_UT1_FIRST_INSTANT || t1 > EOP_LAST_INSTANT) continue;
      maxAbs = Math.max(maxAbs, Math.abs(ut1MinusUtcSeconds(t1)));
      const step = (taiMinusUtcSeconds(t1) ?? 0) - (taiMinusUtcSeconds(t1 - 1) ?? 0);
      if (step === 1) {
        leaps++;
        expect(ut1MinusUtcSeconds(t1) - ut1MinusUtcSeconds(t1 - 1)).toBeCloseTo(1, 2);
        // The daily series shows the same jump.
        expect(daily.dut1[i]! - daily.dut1[i - 1]!).toBeGreaterThan(0.99);
      }
    }
    console.log('EOP leap seconds', JSON.stringify({ leaps, maxAbsUt1MinusUtc: maxAbs }));
    expect(leaps).toBe(27);
    expect(maxAbs).toBeLessThan(0.9);
  });

  it('UT1 - UTC agrees with the Horizons value (its own EOP file) within 5 ms at every fixture instant inside the data from 1972', () => {
    let n = 0;
    let worst = 0;
    const check = (jdTt: number, tdbUt: number, dut1: number): void => {
      const jdUt1 = jdTt - (tdbUt - dut1) / 86400;
      const t = (jdUt1 - 2440587.5) * MS_DAY - dut1 * 1000; // the UTC Instant
      if (!insideEopData(jdUt1) || t < EOP_UT1_FIRST_INSTANT) return;
      worst = Math.max(worst, Math.abs(ut1MinusUtcSeconds(t) - dut1));
      n++;
    };
    for (const site of loadFixture<{ sites: Array<{ rows: number[][] }> }>('sun-topocentric.json').sites) for (const r of site.rows) check(r[0]!, r[5]!, r[6]!);
    for (const site of loadFixture<{ sites: Array<{ rows: number[][] }> }>('sun-topocentric-polar.json').sites) for (const r of site.rows) check(r[0]!, r[3]!, r[4]!);
    for (const r of loadFixture<{ rows: number[][] }>('sun-deltat-oos.json').rows) check(r[0]!, r[1]!, r[2]!);
    console.log('EOP against Horizons', JSON.stringify({ n, maxDifferenceSeconds: worst }));
    expect(n).toBeGreaterThan(3000);
    expect(worst).toBeLessThanOrEqual(0.005);
  });

  it('delta T = TT - UT1 inside the data agrees with Horizons (TDB-UT minus UT1-UTC, which neglects TDB-TT below 1.7 ms) within 5 ms from 1972', () => {
    let n = 0;
    let worst = 0;
    for (const [jdTt, tdbUt, dut1] of loadFixture<{ rows: number[][] }>('sun-deltat-oos.json').rows as [number, number, number][]) {
      const dT = tdbUt - dut1;
      const t = (jdTt - 2440587.5) * MS_DAY - (dT + dut1) * 1000;
      if (t < EOP_UT1_FIRST_INSTANT || t > EOP_LAST_INSTANT) continue;
      worst = Math.max(worst, Math.abs(deltaTSeconds(t) - dT));
      n++;
    }
    console.log('delta T in the EOP era, out of sample', JSON.stringify({ n, maxDifferenceSeconds: worst }));
    expect(n).toBeGreaterThan(30);
    expect(worst).toBeLessThanOrEqual(0.005);
  });
});

describe('extrapolation beyond the last sample, hindcast over the series itself', () => {
  // The kernel extrapolates UT1 - TAI with the secant of the last 364 days (91 samples of 4 days) and keeps the last polar motion. For each cut date the
  // model is rebuilt from the daily series truncated at the cut, sampled every 4 days like the packaged data, and compared with the series after the cut.
  const stepDays = 4;
  function truncatedModel(cutMjd: number): ReturnType<typeof createEopModel> {
    const idx0 = daily.mjd.indexOf(cutMjd);
    const w: number[] = [];
    const px: number[] = [];
    const py: number[] = [];
    const first = cutMjd - 100 * stepDays;
    for (let m = first; m <= cutMjd; m += stepDays) {
      const i = daily.mjd.indexOf(m);
      const t = instantOfMjd(m);
      w.push(daily.dut1[i]! - (taiMinusUtcSeconds(t) ?? 0));
      px.push(daily.x[i]!);
      py.push(daily.y[i]!);
    }
    expect(idx0).toBeGreaterThanOrEqual(0);
    return createEopModel({ x: { startMjd: first, stepDays, values: px }, y: { startMjd: first, stepDays, values: py }, ut1MinusTai: { startMjd: first, stepDays, values: w } });
  }
  const horizons = [5, 15, 30, 60, 90, 135, 180, 270, 365, 545, 730, 910, 1095];

  it('the stated UT1 - UTC extrapolation envelope covers every hindcast error at horizons up to 1095 days (cut dates every 30 days, 1973 to 2023)', () => {
    let n = 0;
    let covered = 0;
    const maxByHorizon: Record<number, number> = {};
    const lastMjd = daily.mjd[daily.mjd.length - 1]!;
    for (let cut = 41317 + 400; cut <= lastMjd - 1095; cut += 30) {
      const c = cut - ((cut - 37665) % stepDays); // on the 4-day grid
      const model = truncatedModel(c);
      for (const h of horizons) {
        const m = c + h;
        const i = daily.mjd.indexOf(m);
        const t = instantOfMjd(m);
        const err = Math.abs(model.ut1MinusUtcSeconds(t) - daily.dut1[i]!);
        maxByHorizon[h] = Math.max(maxByHorizon[h] ?? 0, err);
        n++;
        if (err <= ut1MinusUtcExtrapolationUncertaintySeconds(h)) covered++;
      }
    }
    console.log('UT1 - UTC hindcast', JSON.stringify({ n, covered, maxByHorizonDays: maxByHorizon }));
    expect(n).toBeGreaterThan(5000);
    expect(covered).toBe(n);
    expect(maxByHorizon[365]!).toBeLessThan(0.31);
  });

  it('after the data polar motion is held at its last value: the hindcast error stays within the stated 0.6 arcsec and is smaller than the error of a zero pole at 30 days', () => {
    let worst = 0;
    let worst30 = 0;
    let zero30 = 0;
    const lastMjd = daily.mjd[daily.mjd.length - 1]!;
    for (let cut = 41317; cut <= lastMjd - 1095; cut += 30) {
      const c = cut - ((cut - 37665) % stepDays);
      const model = truncatedModel(c);
      for (const h of horizons) {
        const i = daily.mjd.indexOf(c + h);
        const [x, y] = model.polarMotionArcsec(instantOfMjd(c + h));
        const e = Math.hypot(x - daily.x[i]!, y - daily.y[i]!);
        worst = Math.max(worst, e);
        if (h === 30) {
          worst30 = Math.max(worst30, e);
          zero30 = Math.max(zero30, Math.hypot(daily.x[i]!, daily.y[i]!));
        }
      }
    }
    console.log('polar motion hindcast', JSON.stringify({ worstArcsec: worst, held30: worst30, zero30 }));
    expect(worst).toBeLessThanOrEqual(0.6);
    expect(worst30).toBeLessThan(zero30);
    expect(polarMotionUncertaintyArcsec(EOP_LAST_INSTANT + 10 * MS_DAY)).toBe(0.6);
  });

  it('fallbacks: UT1 - UTC is 0 before 1972 and polar motion 0 before 1962; UT1 - UTC stays within +-0.9 s far in the future; the data end is 2026-11-09', () => {
    expect(ut1MinusUtcSeconds(instantFromGregorian(1971, 12, 31))).toBe(0);
    expect(ut1MinusUtcSeconds(instantFromGregorian(1800, 1, 1))).toBe(0);
    expect(polarMotionArcsec(instantFromGregorian(1961, 12, 31))).toEqual([0, 0]);
    expect(polarMotionArcsec(EOP_POLAR_FIRST_INSTANT)[1]).not.toBe(0);
    for (const y of [2030, 2060, 2100, 3000]) expect(Math.abs(ut1MinusUtcSeconds(instantFromGregorian(y, 1, 1)))).toBeLessThanOrEqual(0.9);
    expect(new Date(EOP_LAST_INSTANT).toISOString()).toBe('2026-11-09T00:00:00.000Z');
    expect(ut1MinusUtcUncertaintySeconds(EOP_LAST_INSTANT + 365 * MS_DAY)).toBeCloseTo(0.31, 2);
    expect(ut1MinusUtcUncertaintySeconds(EOP_LAST_INSTANT + 5000 * MS_DAY)).toBe(1.8);
    expect(ut1MinusUtcUncertaintySeconds(instantFromGregorian(1965, 1, 1))).toBe(0.15);
    expect(ut1MinusUtcUncertaintySeconds(instantFromGregorian(1950, 1, 1))).toBe(0);
  });
});
