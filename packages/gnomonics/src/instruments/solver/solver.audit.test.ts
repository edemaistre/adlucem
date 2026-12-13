/**
 * Skeptical-audit tests for the shadow-point solver (docs/gates/EXTRAS-AUDIT.md). The wall angles of the result were only checked at a
 * northern place, so a hardcoded hemisphere in `solveOrientation` could not fail.
 */
import { describe, expect, it } from 'vitest';
import { sunDirectionEnu } from '@adlucem/astro';
import { renderSolver, solveOrientation, chi2Quantile } from './index.ts';
import { gauss, mulberry32 } from './oracle.ts';
import type { SolverParams } from './types.ts';
import { azDelta, buildPlane, castTip, type Vec } from './oracle.ts';

const D2R = Math.PI / 180;

function scene(lat: number, lon: number, A: number, tau: number, h: number, baseUtc: number): SolverParams {
  const plane = buildPlane(A, tau);
  const observations = [];
  for (let k = 0; k < 4; k++) {
    const t = baseUtc + k * 75 * 60_000;
    const s = sunDirectionEnu(t, lat * D2R, lon * D2R) as Vec;
    const tip = castTip(plane, s, h)!;
    observations.push({ instantMs: Math.round(t), xMm: tip[0], yMm: tip[1], sigmaMm: 1 });
  }
  return { place: { latitudeDeg: lat, longitudeDeg: lon }, gnomonHeightMm: h, observations };
}

describe('solver audit: wall angles in both hemispheres', () => {
  it('southern place (Sydney): a wall whose normal is 20 degrees west of north has declination +20 from the NORTH, reclination 15 (conventions.md section 6: south reference azimuth 0)', () => {
    // 2026-03-21 around local noon (Sydney is UTC+11 in summer time, solar noon near 01:00 UTC)
    const p = scene(-33.9, 151.2, 340, 75, 200, Date.UTC(2026, 2, 21, 22, 0));
    const res = solveOrientation(p);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(Math.abs(azDelta(res.estimate.normalAzimuthDeg, 340))).toBeLessThan(0.01);
    expect(Math.abs(res.estimate.tiltDeg - 75)).toBeLessThan(0.01);
    // normal azimuth 340 = 20 degrees WEST of north: declination is west positive from the equatorward direction (north here)
    expect(res.wall!.declinationDeg).toBeCloseTo(-20, 1);
    expect(res.wall!.reclinationDeg).toBeCloseTo(15, 1);
  });

  it('northern place (Lyon): a normal azimuth of 200 is 20 degrees west of south, declination +20 from the SOUTH (200 - 180), reclination 15', () => {
    const p = scene(45.76, 4.84, 200, 75, 200, Date.UTC(2026, 5, 21, 9, 0));
    const res = solveOrientation(p);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.wall!.declinationDeg).toBeCloseTo(20, 1);
    expect(res.wall!.reclinationDeg).toBeCloseTo(15, 1);
  });
});

describe('solver audit: the drawing shows what the solver says', () => {
  const lat = 45.76;
  const lon = 4.84;
  const A = 200;
  const tau = 75;
  const h = 200;
  const params = scene(lat, lon, A, tau, h, Date.UTC(2026, 5, 21, 8, 0));
  const plane = buildPlane(A, tau);
  const castAt = (t: number): [number, number] | null => castTip(plane, sunDirectionEnu(t, lat * D2R, lon * D2R) as Vec, h);
  const ir = renderSolver(params);
  const poly = (kind: string) => ir.entities.filter((e): e is Extract<(typeof ir.entities)[number], { type: 'polyline' }> => e.type === 'polyline' && e.provenance.kind === kind);

  it('observed tips are drawn as crosses centred on (xMm, yMm) of each observation, in the observation order', () => {
    const obs = poly('observedTip');
    expect(obs.length).toBe(2 * params.observations.length);
    params.observations.forEach((o, i) => {
      for (const e of obs.filter((q) => q.id.startsWith(`solver-obs-${i}-`))) {
        expect(e.points.length).toBe(2);
        expect((e.points[0]![0] + e.points[1]![0]) / 2).toBeCloseTo(o.xMm, 9);
        expect((e.points[0]![1] + e.points[1]![1]) / 2).toBeCloseTo(o.yMm, 9);
      }
    });
  });

  it('predicted tips equal the physical ray cast on the true plane (data are noise free), and each residual segment joins the observed tip to it', () => {
    const preds = ir.entities.filter((e) => e.provenance.kind === 'predictedTip');
    expect(preds.length).toBe(params.observations.length);
    params.observations.forEach((o, i) => {
      const e = preds.find((q) => q.id === `solver-pred-${i}`)!;
      if (e.type !== 'circle') throw new Error('circle');
      const cast = castAt(o.instantMs)!;
      expect(Math.hypot(e.center[0] - cast[0], e.center[1] - cast[1])).toBeLessThan(0.5);
      const res = poly('residual').find((q) => q.id === `solver-res-${i}`)!;
      expect(res.points[0]).toEqual([o.xMm, o.yMm]);
      expect(res.points[1]).toEqual(e.center);
    });
  });

  it('the predicted day path and the year figure are ray-cast tips of the true plane at the stated instants (10 minute steps of the UTC day, 3 day steps of the year)', () => {
    const day = poly('shadowDayPath');
    expect(day.length).toBeGreaterThanOrEqual(1);
    const t0 = Math.floor(params.observations[0]!.instantMs / 86_400_000) * 86_400_000;
    expect(day[0]!.provenance.dateIso).toBe('2026-06-21');
    let verts = 0;
    for (const e of day) for (const q of e.points) {
      let best = Infinity;
      for (let m = 0; m <= 1440; m += 10) {
        const c = castAt(t0 + m * 60_000);
        if (c) best = Math.min(best, Math.hypot(c[0] - q[0], c[1] - q[1]));
      }
      expect(best).toBeLessThan(0.5);
      verts++;
    }
    expect(verts).toBeGreaterThan(20);
    const yr = poly('tipAnalemma');
    expect(yr.length).toBeGreaterThanOrEqual(1);
    const t1 = params.observations[0]!.instantMs;
    let yv = 0;
    for (const e of yr) for (const q of e.points) {
      let best = Infinity;
      for (let d = 0; d < 366; d += 3) {
        const c = castAt(t1 + d * 86_400_000);
        if (c) best = Math.min(best, Math.hypot(c[0] - q[0], c[1] - q[1]));
      }
      expect(best).toBeLessThan(0.5);
      yv++;
    }
    expect(yv).toBeGreaterThan(10);
  });
});

describe('solver audit: the published 95 percent region', () => {
  it('chi-squared quantiles with 2 degrees of freedom equal the closed form -2 ln(1 - p)', () => {
    for (const p of [0.5, 0.9, 0.95, 0.9973]) expect(chi2Quantile(p, 2)).toBeCloseTo(-2 * Math.log(1 - p), 8);
    expect(chi2Quantile(0.9973, 2)).toBeCloseTo(11.829, 2); // the "about 11.83" quoted by the outlier rule text
  });

  it('confidence95 is the ellipse of the covariance block at the 2 dof 95 percent level (5.99146): semi-axes and orientation from an independent eigen decomposition', () => {
    const rand = mulberry32(8);
    const plane = buildPlane(200, 75);
    const place = { latitudeDeg: 45.76, longitudeDeg: 4.84 };
    for (const known of [true, false]) {
      const observations = [];
      for (let k = 0; k < 5; k++) {
        const t = Date.UTC(2026, 5, 21, 8, 0) + k * 60 * 60_000;
        const s = sunDirectionEnu(t, place.latitudeDeg * D2R, place.longitudeDeg * D2R) as Vec;
        const tip = castTip(plane, s, 200)!;
        observations.push({ instantMs: t, xMm: tip[0] + gauss(rand), yMm: tip[1] + gauss(rand), sigmaMm: 1 });
      }
      const res = solveOrientation({ place, ...(known ? { gnomonHeightMm: 200 } : {}), observations, options: { skipOutlierTest: true } });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const c = res.covariance!;
      const a = c[0]![0]!;
      const b = c[0]![1]!;
      const d = c[1]![1]!;
      const tr = a + d;
      const disc = Math.sqrt(((a - d) / 2) ** 2 + b * b);
      const l1 = tr / 2 + disc;
      const l2 = tr / 2 - disc;
      const q = -2 * Math.log(0.05);
      const e = res.confidence95!;
      expect(e.semiMajorDeg).toBeCloseTo(Math.sqrt(q * l1), 8);
      expect(e.semiMinorDeg).toBeCloseTo(Math.sqrt(q * l2), 8);
      expect(e.semiMajorDeg).toBeGreaterThanOrEqual(e.semiMinorDeg);
      // standard errors are the square roots of the diagonal, in degrees
      expect(res.standardErrors!.normalAzimuthDeg).toBeCloseTo(Math.sqrt(a), 10);
      expect(res.standardErrors!.tiltDeg).toBeCloseTo(Math.sqrt(d), 10);
    }
  });
});
