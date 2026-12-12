/**
 * G2.6 performance: a fully featured plane dial recomputes in <= 10 ms median warm and <= 150 ms cold,
 * and a regression of more than 20 % against the stored baseline (bench/baseline.json) fails.
 * Record a new baseline with RECORD_BENCH=1 (only when the kernel or the astronomy kernel legitimately changed).
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { render } from './index.ts';
import { fullDoc } from '../test/helpers.ts';
import type { DialDocument } from '@gnomon/document';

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

/** Fixed arithmetic workload used to normalise timings against machine load (tests run in parallel workers). */
function reference(): number {
  const xs: number[] = [];
  for (let r = 0; r < 7; r++) {
    const s = performance.now();
    let acc = 0;
    for (let i = 1; i <= 150_000; i++) acc += Math.sin(i * 0.001) * Math.cos(i * 0.002) + Math.sqrt(i);
    if (acc === 0.5) throw new Error('unreachable');
    xs.push(performance.now() - s);
  }
  return Math.min(...xs);
}

describe('G2.6 performance', () => {
  it('fully featured plane dial: cold and warm timings against the targets and the stored baseline', () => {
    const doc = benchDoc();
    const ref0 = reference();
    const t0 = performance.now();
    const first = render(doc);
    const cold = performance.now() - t0;
    expect(first.entities.length).toBeGreaterThan(200);
    const measure = (): number => {
      const batches: number[] = [];
      for (let b = 0; b < 5; b++) {
        const xs: number[] = [];
        for (let i = 0; i < 60; i++) {
          const s = performance.now();
          render(doc);
          xs.push(performance.now() - s);
        }
        batches.push(median(xs));
      }
      return Math.min(...batches);
    };
    // The suite runs test files in parallel workers, so one measurement can land on a loaded machine.
    // The guard uses the best of up to 4 attempts: a real regression stays slow on every attempt.
    const base = existsSync(BASELINE) ? (JSON.parse(readFileSync(BASELINE, 'utf8')) as { warmMedianMs: number; warmOverReference: number; coldMs: number }) : null;
    let warm = measure();
    let ref = Math.min(ref0, reference());
    for (let attempt = 1; attempt < 4 && base && !process.env['RECORD_BENCH'] && warm / ref > base.warmOverReference * 1.2; attempt++) {
      warm = Math.min(warm, measure());
      ref = Math.min(ref, reference());
    }
    const ratio = warm / ref;
    console.log(`G2.6: entities ${first.entities.length}, cold ${cold.toFixed(2)} ms, warm median ${warm.toFixed(2)} ms, reference loop ${ref.toFixed(2)} ms, ratio ${ratio.toFixed(4)}`);
    expect(cold).toBeLessThanOrEqual(150);
    expect(warm).toBeLessThanOrEqual(10);
    if (process.env['RECORD_BENCH']) {
      writeFileSync(BASELINE, `${JSON.stringify({ warmMedianMs: Number(warm.toFixed(3)), warmOverReference: Number(ratio.toFixed(4)), referenceMs: Number(ref.toFixed(3)), coldMs: Number(cold.toFixed(2)), entities: first.entities.length, note: 'benchDoc() in src/perf.gate.test.ts; record with RECORD_BENCH=1' }, null, 2)}\n`);
    }
    expect(existsSync(BASELINE)).toBe(true);
    const baseNow = JSON.parse(readFileSync(BASELINE, 'utf8')) as { warmMedianMs: number; warmOverReference: number; coldMs: number };
    // 20 percent regression guard on the load-normalised warm time (warm median divided by a fixed reference loop).
    // Coverage instrumentation slows the kernel itself, so coverage runs set GNOMON_SKIP_BENCH_GUARD=1; the absolute targets still apply.
    if (!process.env['GNOMON_SKIP_BENCH_GUARD']) expect(ratio).toBeLessThanOrEqual(baseNow.warmOverReference * 1.2);
    expect(baseNow.warmMedianMs).toBeLessThanOrEqual(10);
  });
});
