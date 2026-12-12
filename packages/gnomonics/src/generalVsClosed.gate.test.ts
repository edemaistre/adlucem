/**
 * G2.2: the general path (shadow geometry) against the closed-form path (vector and trigonometric forms,
 * direct ray-plane intersection), on 100,000 seeded random dials, <= 1e-6 of dial size.
 */
import { describe, expect, it } from 'vitest';
import { buildContext, closedFormShadow, generalHourLine, hourRayTrig, hourRayVector, nodusShadow, type HourRay } from './index.ts';
import { baseDoc, mulberry32 } from '../test/helpers.ts';
import type { DialDocument } from '@gnomon/document';

const D2R = Math.PI / 180;
const N = 100_000;

function randomDial(rand: () => number): { doc: DialDocument; size: number } {
  const lat = rand() < 0.1 ? [0, 23.44, -23.44, 66.56, -66.56, 90, -90][Math.floor(rand() * 7)]! : (rand() * 2 - 1) * 90;
  const size = 100 + rand() * 900;
  const mode = rand();
  let An = rand() * 360;
  let tau = rand() * 180;
  if (mode < 0.05) {
    // polar plane: n . a = 0, i.e. tau = lat for a south-facing plane
    An = 180;
    tau = ((lat % 180) + 180) % 180;
  } else if (mode < 0.1) {
    // equatorial plane: normal along the axis
    An = lat >= 0 ? 0 : 180;
    tau = 90 - Math.abs(lat);
    if (rand() < 0.5) {
      An = (An + 180) % 360;
      tau = 180 - tau;
    }
  } else if (mode < 0.15) {
    An = rand() < 0.5 ? 90 : 270;
    tau = 90;
  }
  const rho = rand() < 0.5 ? 0 : rand() * 360 - 180;
  const foot: [number, number] = [(rand() - 0.5) * size * 0.6, (rand() - 0.5) * size * 0.6];
  const kind = rand();
  const standOff = 5 + rand() * 60;
  const caster: DialDocument['caster'] = kind < 0.6 ? { kind: 'polarStyle', footMm: foot, standOffMm: standOff, nodusAlongStyleMm: rand() * 80 } : kind < 0.8 ? { kind: 'perpendicular', footMm: foot, heightMm: standOff } : { kind: 'nodus', positionMm: [foot[0], foot[1], standOff] };
  return { doc: baseDoc({ lat, An, tau, rho, caster, outline: { kind: 'rect', widthMm: size, heightMm: size, centerMm: [0, 0] } }), size };
}

function lineGap(p: [number, number], r: HourRay): number {
  const o = r.kind === 'ray' ? r.origin : r.point;
  return Math.abs((p[0] - o[0]) * r.dir[1] - (p[1] - o[1]) * r.dir[0]);
}

describe('G2.2 general path against closed-form path, 100,000 random dials', () => {
  it('nodus shadow tips agree', () => {
    const rand = mulberry32(20261212);
    let tested = 0;
    let worst = 0;
    for (let i = 0; i < N; i++) {
      const { doc, size } = randomDial(rand);
      const ctx = buildContext(doc);
      for (let k = 0; k < 4; k++) {
        const dec = (rand() * 2 - 1) * 23.44 * D2R;
        const H = (rand() * 2 - 1) * Math.PI;
        const g = nodusShadow(ctx, dec, H);
        const c = closedFormShadow(doc.plane, ctx.latRad, ctx.caster.nodus, dec, H);
        if (g === null || c === null) {
          // Both must reject, except within rounding of the grazing threshold.
          if ((g === null) !== (c === null)) {
            const p = g ?? c!;
            expect(Math.hypot(p[0], p[1])).toBeGreaterThan(1e5 * size / 100);
          }
          continue;
        }
        if (Math.hypot(g[0], g[1]) > 20 * size) continue;
        tested++;
        const e = Math.max(Math.abs(g[0] - c[0]), Math.abs(g[1] - c[1])) / size;
        if (e > worst) worst = e;
        expect(e).toBeLessThanOrEqual(1e-6);
      }
    }
    expect(tested).toBeGreaterThan(90_000);
    console.log(`G2.2 tips: tested ${tested}, worst relative error ${worst.toExponential(2)}`);
  });

  it('polar-style hour lines agree with the vector and trigonometric forms', () => {
    const rand = mulberry32(777);
    let tested = 0;
    let worst = 0;
    for (let i = 0; i < N; i++) {
      const { doc, size } = randomDial(rand);
      if (doc.caster.kind !== 'polarStyle') continue;
      const ctx = buildContext(doc);
      const H = (rand() * 2 - 1) * Math.PI;
      const g = generalHourLine(ctx, H);
      if (!g) continue;
      const base = ctx.caster.styleRef!;
      const vec = hourRayVector(doc.plane, ctx.latRad, base, H);
      const trig = hourRayTrig(doc.plane, ctx.latRad, base, H);
      const ref = vec.kind === 'ray' ? vec.origin : vec.point;
      if (Math.hypot(ref[0], ref[1]) > 20 * size) continue;
      expect(g.kind === 'ray').toBe(vec.kind === 'ray');
      const pts: [number, number][] = g.kind === 'ray' ? [g.origin, [g.origin[0] + g.dir[0] * size, g.origin[1] + g.dir[1] * size]] : g.kind === 'line' ? [g.point, [g.point[0] + g.dir[0] * size, g.point[1] + g.dir[1] * size]] : [];
      for (const r of [vec, trig]) {
        for (const p of pts) {
          const e = lineGap(p, r) / size;
          if (e > worst) worst = e;
          expect(e).toBeLessThanOrEqual(1e-6);
          if (r.kind === 'ray' && g.kind === 'ray') {
            // Same side: the general ray's far point lies on the closed-form ray, not behind its origin.
            expect((p[0] - r.origin[0]) * r.dir[0] + (p[1] - r.origin[1]) * r.dir[1]).toBeGreaterThanOrEqual(-1e-6 * size);
          }
        }
      }
      tested++;
    }
    expect(tested).toBeGreaterThan(20_000);
    console.log(`G2.2 hour lines: tested ${tested}, worst relative error ${worst.toExponential(2)}`);
  });

  it('nodus-read hour lines are straight and agree with the vector form through the axis line', () => {
    const rand = mulberry32(31337);
    let tested = 0;
    for (let i = 0; i < 100_000; i++) {
      const { doc, size } = randomDial(rand);
      if (doc.caster.kind === 'polarStyle') continue;
      const ctx = buildContext(doc);
      const H = (rand() * 2 - 1) * Math.PI;
      const g = generalHourLine(ctx, H);
      if (!g || g.kind !== 'segment') continue;
      if (Math.hypot(g.a[0], g.a[1]) > 20 * size || Math.hypot(g.b[0], g.b[1]) > 20 * size) continue;
      const vec = hourRayVector(doc.plane, ctx.latRad, ctx.caster.nodus, H);
      expect(lineGap(g.a, vec) / size).toBeLessThanOrEqual(1e-6);
      expect(lineGap(g.b, vec) / size).toBeLessThanOrEqual(1e-6);
      tested++;
    }
    expect(tested).toBeGreaterThan(2_000);
    console.log(`G2.2 nodus-read hour lines: tested ${tested}`);
  });
});
