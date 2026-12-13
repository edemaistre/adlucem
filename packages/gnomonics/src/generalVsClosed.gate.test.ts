/**
 * G2.2: the general path (shadow geometry) against the closed-form path (vector and trigonometric forms,
 * direct ray-plane intersection), on at least 100,000 seeded random dials really compared, <= 1e-6 of dial size.
 * The closed-form side builds the plane axes (wall declination and reclination matrices), the Sun (textbook
 * altitude/azimuth) and the nodus (from the document caster) itself, and shares no helper with the general path.
 * A dial counts as compared only when a lit nodus tip exists: the Sun is redrawn (bounded retries) until it does.
 */
import { describe, expect, it } from 'vitest';
import { buildContext, classicalShadowTip, classifyPlane, closedFormNodus, closedFormShadow, closedFormStyleRef, generalHourLine, hourRayTrig, hourRayVector, nodusShadow, type HourRay } from './index.ts';
import { baseDoc, mulberry32 } from '../test/helpers.ts';
import type { DialDocument } from '@adlucem/document';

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

const MAX_SUN_DRAWS = 400;
const TARGET = 100_000;

describe('G2.2 general path against closed-form path, 100,000 random dials compared', () => {
  it('nodus shadow tips agree on at least 100,000 dials, each with a lit tip', () => {
    const rand = mulberry32(20261212);
    let compared = 0;
    let drawn = 0;
    let noLitTip = 0;
    let farSkipped = 0;
    let grazingDisagreements = 0;
    let sunDraws = 0;
    let worst = 0;
    let southern = 0;
    let steep = 0;
    let rotated = 0;
    while (compared < TARGET && drawn < 2 * TARGET) {
      drawn++;
      const { doc, size } = randomDial(rand);
      const ctx = buildContext(doc);
      // The closed-form side takes its nodus from the document, not from the context.
      const nodus = closedFormNodus(doc.caster, doc.plane, ctx.latRad);
      let done = false;
      for (let k = 0; k < MAX_SUN_DRAWS && !done; k++) {
        sunDraws++;
        const dec = (rand() * 2 - 1) * 23.44 * D2R;
        const H = (rand() * 2 - 1) * Math.PI;
        const g = nodusShadow(ctx, dec, H);
        const c = closedFormShadow(doc.plane, ctx.latRad, nodus, dec, H);
        if (g === null && c === null) continue;
        if (g === null || c === null) {
          // One path sees the face as lit and the other not: only allowed within rounding of the grazing threshold,
          // where the shadow is at least 1000 dial sizes away.
          const p = g ?? c!;
          expect(Math.hypot(p[0], p[1])).toBeGreaterThan(1e3 * size);
          grazingDisagreements++;
          continue;
        }
        if (Math.hypot(g[0], g[1]) > 20 * size) {
          farSkipped++;
          continue;
        }
        const e = Math.max(Math.abs(g[0] - c[0]), Math.abs(g[1] - c[1])) / size;
        if (e > worst) worst = e;
        expect(e).toBeLessThanOrEqual(1e-6);
        compared++;
        if (doc.place.latitudeDeg < 0) southern++;
        if (doc.plane.tiltDeg > 90) steep++;
        if ((doc.plane.rotationDeg ?? 0) !== 0) rotated++;
        done = true;
      }
      if (!done) noLitTip++;
    }
    console.log(`G2.2 tips: ${compared} dials compared (${drawn} drawn, ${noLitTip} without a lit tip after ${MAX_SUN_DRAWS} Sun draws each, ${sunDraws} Sun draws, ${farSkipped} tips beyond 20 sizes skipped, ${grazingDisagreements} grazing disagreements), worst relative error ${worst.toExponential(2)}; southern ${southern}, tilt above 90 ${steep}, rotated ${rotated}`);
    expect(compared).toBeGreaterThanOrEqual(TARGET);
    expect(southern).toBeGreaterThan(20_000);
    expect(steep).toBeGreaterThan(10_000);
    expect(rotated).toBeGreaterThan(20_000);
  });

  it('classical per-class tips (horizontal, vertical direct and declining) agree with both paths', () => {
    const rand = mulberry32(5150);
    let compared = 0;
    let worst = 0;
    const kinds = new Set<string>();
    for (let i = 0; i < 30_000; i++) {
      const lat = rand() < 0.1 ? [0, 23.44, -23.44, 66.56, -66.56, 90, -90][Math.floor(rand() * 7)]! : (rand() * 2 - 1) * 90;
      const size = 100 + rand() * 900;
      const mode = rand();
      const tau = mode < 0.4 ? 0 : 90;
      // Direct walls (south or north) on a fifth of the vertical draws, declining walls otherwise.
      const An = tau === 0 ? rand() * 360 : mode < 0.6 ? (rand() < 0.5 ? 0 : 180) : rand() * 360;
      const rho = rand() < 0.5 ? 0 : rand() * 360 - 180;
      const foot: [number, number] = [(rand() - 0.5) * size * 0.6, (rand() - 0.5) * size * 0.6];
      const doc = baseDoc({ lat, An, tau, rho, caster: { kind: 'nodus', positionMm: [foot[0], foot[1], 5 + rand() * 60] }, outline: { kind: 'rect', widthMm: size, heightMm: size, centerMm: [0, 0] } });
      const ctx = buildContext(doc);
      const kind = classifyPlane(doc.plane, lat);
      kinds.add(kind);
      for (let k = 0; k < MAX_SUN_DRAWS; k++) {
        const dec = (rand() * 2 - 1) * 23.44 * D2R;
        const H = (rand() * 2 - 1) * Math.PI;
        const g = nodusShadow(ctx, dec, H);
        const t = classicalShadowTip(kind, doc.plane, ctx.latRad, ctx.caster.nodus, dec, H);
        const c = closedFormShadow(doc.plane, ctx.latRad, ctx.caster.nodus, dec, H);
        if (g === null || t === null || c === null) continue;
        if (Math.hypot(g[0], g[1]) > 20 * size) continue;
        const e = Math.max(Math.abs(g[0] - t[0]), Math.abs(g[1] - t[1]), Math.abs(c[0] - t[0]), Math.abs(c[1] - t[1])) / size;
        if (e > worst) worst = e;
        expect(e).toBeLessThanOrEqual(1e-6);
        compared++;
        break;
      }
    }
    for (const k of ['horizontal', 'verticalDeclining', 'verticalDirect']) expect(kinds.has(k)).toBe(true);
    expect(compared).toBeGreaterThan(20_000);
    console.log(`G2.2 classical tips: ${compared} dials compared, worst relative error ${worst.toExponential(2)}`);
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
      const base = closedFormStyleRef(doc.caster, doc.plane, ctx.latRad)!;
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
      const vec = hourRayVector(doc.plane, ctx.latRad, closedFormNodus(doc.caster, doc.plane, ctx.latRad), H);
      expect(lineGap(g.a, vec) / size).toBeLessThanOrEqual(1e-6);
      expect(lineGap(g.b, vec) / size).toBeLessThanOrEqual(1e-6);
      tested++;
    }
    expect(tested).toBeGreaterThan(2_000);
    console.log(`G2.2 nodus-read hour lines: tested ${tested}`);
  });
});
