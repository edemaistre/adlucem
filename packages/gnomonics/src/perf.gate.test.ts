/**
 * G2.6 performance: a fully featured plane dial recomputes in <= 10 ms median warm and <= 150 ms cold,
 * and a regression of more than 20 % against the stored baseline (bench/baseline.json) fails.
 * Record a new baseline with RECORD_BENCH=1 (only when the kernel or the astronomy kernel legitimately changed).
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { render } from './index.ts';
import { fullDoc, mulberry32 } from '../test/helpers.ts';
import type { DialDocument } from '@adlucem/document';

const BASELINE = fileURLToPath(new URL('../bench/baseline.json', import.meta.url));

export function benchDoc(): DialDocument {
  const d = fullDoc({ lat: 45.76, lon: 4.84, An: 195, tau: 90, rho: 0, outline: { kind: 'rect', widthMm: 400, heightMm: 400, centerMm: [0, -60] } });
  d.time = { basis: 'civil', daylightSaving: true, epochYear: 2026, leapCycleMean: true };
  d.place.timeZone = 'Europe/Paris';
  d.lines.sidereal.enabled = true;
  d.lines.analemmas.branches = 'halfYear';
  d.lines.hours.stepMinutes = 10;
  d.lines.declination.sets = ['solstices', 'equinoxes', 'zodiac', 'months'];
  return d;
}

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

/** One run of a fixed arithmetic workload (milliseconds), used to normalise timings against machine load (tests run in parallel workers). */
function referenceOnce(): number {
  const s = performance.now();
  let acc = 0;
  for (let i = 1; i <= 150_000; i++) acc += Math.sin(i * 0.001) * Math.cos(i * 0.002) + Math.sqrt(i);
  if (acc === 0.5) throw new Error('unreachable');
  return performance.now() - s;
}

/**
 * Measurement protocol (no best-of selection):
 *  1. Warm-up: WARMUP renders are run and discarded (JIT, the date and ephemeris caches).
 *  2. BATCHES batches of PER_BATCH renders are timed; a reference loop is timed between batches so that load changes
 *     during the measurement show up in the reference too.
 *  3. The warm time is the median of all BATCHES x PER_BATCH render timings; the reference is the median of the reference runs.
 * The same protocol records the baseline (RECORD_BENCH=1) and checks it.
 */
const WARMUP = 100;
const BATCHES = 9;
const PER_BATCH = 40;

function measureProtocol(doc: DialDocument): { warm: number; reference: number } {
  for (let i = 0; i < WARMUP; i++) render(doc);
  const samples: number[] = [];
  const refs: number[] = [];
  for (let b = 0; b < BATCHES; b++) {
    refs.push(referenceOnce());
    for (let i = 0; i < PER_BATCH; i++) {
      const s = performance.now();
      render(doc);
      samples.push(performance.now() - s);
    }
  }
  refs.push(referenceOnce());
  return { warm: median(samples), reference: median(refs) };
}

describe('G2.6 performance', () => {
  it('fully featured plane dial: cold and warm timings against the targets and the stored baseline', () => {
    const doc = benchDoc();
    const t0 = performance.now();
    const first = render(doc);
    const cold = performance.now() - t0;
    expect(first.entities.length).toBeGreaterThan(200);
    const { warm, reference: ref } = measureProtocol(doc);
    const ratio = warm / ref;
    console.log(`G2.6: entities ${first.entities.length}, cold ${cold.toFixed(2)} ms, warm median ${warm.toFixed(2)} ms (${BATCHES * PER_BATCH} timings after ${WARMUP} warm-up renders), reference loop median ${ref.toFixed(2)} ms, ratio ${ratio.toFixed(4)}`);
    expect(cold).toBeLessThanOrEqual(150);
    expect(warm).toBeLessThanOrEqual(10);
    if (process.env['RECORD_BENCH']) {
      writeFileSync(BASELINE, `${JSON.stringify({ warmMedianMs: Number(warm.toFixed(3)), warmOverReference: Number(ratio.toFixed(4)), referenceMs: Number(ref.toFixed(3)), coldMs: Number(cold.toFixed(2)), entities: first.entities.length, protocol: `${WARMUP} warm-up renders, ${BATCHES} batches of ${PER_BATCH}, median of all timings over the median of the reference loop runs`, note: 'benchDoc() in src/perf.gate.test.ts; record with RECORD_BENCH=1' }, null, 2)}\n`);
    }
    expect(existsSync(BASELINE)).toBe(true);
    const baseNow = JSON.parse(readFileSync(BASELINE, 'utf8')) as { warmMedianMs: number; warmOverReference: number; coldMs: number };
    // 20 percent regression guard on the load-normalised warm time (warm median divided by the median reference loop). One measurement, no retries.
    // Coverage instrumentation slows the kernel itself, so coverage runs set ADLUCEM_SKIP_BENCH_GUARD=1; the absolute targets still apply.
    if (!process.env['ADLUCEM_SKIP_BENCH_GUARD']) expect(ratio).toBeLessThanOrEqual(baseNow.warmOverReference * 1.2);
    expect(baseNow.warmMedianMs).toBeLessThanOrEqual(10);
  });

  it('300 random fully featured dials: every per-dial warm median stays under 10 ms (distribution reported)', () => {
    const rand = mulberry32(4242);
    const times: number[] = [];
    for (let i = 0; i < 300; i++) {
      const lat = (rand() * 2 - 1) * 85;
      const d = fullDoc({ lat, lon: rand() * 360 - 180, An: rand() * 360, tau: rand() * 180, rho: rand() * 360 - 180, outline: { kind: 'rect', widthMm: 200 + rand() * 600, heightMm: 200 + rand() * 600, centerMm: [0, 0] } });
      d.lines.sidereal.enabled = true;
      d.lines.hours.stepMinutes = 10;
      for (let w = 0; w < 3; w++) render(d);
      const xs: number[] = [];
      for (let w = 0; w < 5; w++) {
        const s = performance.now();
        render(d);
        xs.push(performance.now() - s);
      }
      times.push(median(xs));
    }
    const sorted = [...times].sort((a, b) => a - b);
    const q = (p: number): number => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
    console.log(`G2.6 random dials: median ${q(0.5).toFixed(2)} ms, p95 ${q(0.95).toFixed(2)} ms, worst ${sorted[sorted.length - 1]!.toFixed(2)} ms`);
    expect(q(0.5)).toBeLessThanOrEqual(10);
    expect(sorted[sorted.length - 1]!).toBeLessThanOrEqual(10);
  });
});
