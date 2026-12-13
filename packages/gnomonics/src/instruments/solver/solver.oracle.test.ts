/**
 * Oracle tests of the shadow-point orientation solver. Every expected value comes from the test-local physical ray cast
 * (oracle.ts), an analytic identity, or an independent second solution method written in this file.
 */
import { describe, expect, it } from 'vitest';
import { sunDirectionEnu } from '@adlucem/astro';
import { planeToWall } from '@adlucem/document';
import { checkInvariants, serializeIR } from '@adlucem/drawing';
import { planeFrame } from '../../frames.ts';
import { predictTipKernel, predictTip } from './model.ts';
import { renderSolver, simulateSolver, solveOrientation, SOLVER_LAYERS, validateSolverParams } from './index.ts';
import type { SolverParams } from './types.ts';
import { azDelta, buildPlane, castTip, mulberry32, type Vec } from './oracle.ts';
import { drawScene, observationsOf } from './scene.ts';

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

function randomSun(rand: () => number): Vec {
  const az = 2 * Math.PI * rand();
  const alt = (5 + 80 * rand()) * D2R;
  return [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
}

describe('forward model against the physical ray cast', () => {
  it('kernel nodus shadow equals the ray cast (1e-9 mm) for random planes, heights and Suns', () => {
    const rand = mulberry32(11);
    let worst = 0;
    let n = 0;
    for (let i = 0; i < 20_000; i++) {
      const A = 360 * rand();
      const tau = 180 * rand();
      const h = 10 + 490 * rand();
      const s = randomSun(rand);
      const cast = castTip(buildPlane(A, tau), s, h);
      const ker = predictTipKernel(A, tau, h, s);
      if (!cast || !ker) {
        // lit at the ray cast threshold 1e-6 vs the kernel threshold 1e-9: only compare when both are lit
        continue;
      }
      n++;
      worst = Math.max(worst, Math.hypot(cast[0] - ker[0], cast[1] - ker[1]) / Math.max(1, Math.hypot(...cast)));
    }
    console.log(`model vs ray cast: ${n} lit cases, worst relative difference ${worst.toExponential(2)}`);
    expect(n).toBeGreaterThan(5000);
    expect(worst).toBeLessThan(1e-9);
  });

  it('a vertical wall facing south has u = East and v = Up (conventions.md section 5)', () => {
    const p = buildPlane(180, 90);
    expect(p.u[0]).toBeCloseTo(1, 12);
    expect(p.v[2]).toBeCloseTo(1, 12);
    const f = planeFrame({ normalAzimuthDeg: 180, tiltDeg: 90, rotationDeg: 0 });
    for (let k = 0; k < 3; k++) {
      expect(f.u[k]).toBeCloseTo(p.u[k]!, 12);
      expect(f.v[k]).toBeCloseTo(p.v[k]!, 12);
      expect(f.n[k]).toBeCloseTo(p.n[k]!, 12);
    }
  });

  it('the analytic Jacobian equals central differences of the kernel model (relative 1e-6)', () => {
    const rand = mulberry32(12);
    let worst = 0;
    for (let i = 0; i < 400; i++) {
      const A = 360 * rand() * D2R;
      const tau = (5 + 170 * rand()) * D2R;
      const h = 30 + 400 * rand();
      const s = randomSun(rand);
      const m = predictTip(A, tau, h, s);
      if (!m) continue;
      const eps = 1e-6;
      const f = (a: number, t: number, hh: number): [number, number] => predictTipKernel(a * R2D, t * R2D, hh, s)!;
      const num: [number, number][] = [
        [(f(A + eps, tau, h)[0] - f(A - eps, tau, h)[0]) / (2 * eps), (f(A + eps, tau, h)[1] - f(A - eps, tau, h)[1]) / (2 * eps)],
        [(f(A, tau + eps, h)[0] - f(A, tau - eps, h)[0]) / (2 * eps), (f(A, tau + eps, h)[1] - f(A, tau - eps, h)[1]) / (2 * eps)],
        [(f(A, tau, h + 0.01)[0] - f(A, tau, h - 0.01)[0]) / 0.02, (f(A, tau, h + 0.01)[1] - f(A, tau, h - 0.01)[1]) / 0.02],
      ];
      for (let c = 0; c < 3; c++) for (let r = 0; r < 2; r++) {
        const a = m.grad[r]![c]!;
        const b = num[c]![r]!;
        worst = Math.max(worst, Math.abs(a - b) / Math.max(1, Math.abs(b)));
      }
    }
    console.log(`analytic vs numeric Jacobian: worst relative difference ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(1e-6);
  });
});

describe('noise-free recovery (Gate 4: within 0.01 degree)', () => {
  for (const sunSource of ['kernel', 'engine'] as const) {
    it(`known height, 2 to 6 observations, Sun from the ${sunSource === 'kernel' ? 'kernel' : 'independent astronomy-engine'}`, () => {
      const rand = mulberry32(sunSource === 'kernel' ? 2024 : 2025);
      let worst = 0;
      let cases = 0;
      let guard = 0;
      while (cases < 300 && guard++ < 5000) {
        // the engine run uses better conditioned scenes (3 or more observations over 3 hours or more): its Sun differs from the kernel Sun by up to 0.003 degree
        const nObs = sunSource === 'kernel' ? 2 + Math.floor(rand() * 5) : 3 + Math.floor(rand() * 4);
        const sc = drawScene(rand, { nObs, minSpanHours: sunSource === 'kernel' ? 1 : 3, tipMin: 100, tipMax: 500, tiltRange: [3, 177], sun: sunSource });
        if (!sc) continue;
        const res = solveOrientation({ place: { latitudeDeg: sc.latitudeDeg, longitudeDeg: sc.longitudeDeg }, gnomonHeightMm: sc.heightMm, observations: observationsOf(sc, null, 0) });
        expect(res.ok).toBe(true);
        if (!res.ok) continue;
        const dA = Math.abs(azDelta(res.estimate.normalAzimuthDeg, sc.normalAzimuthDeg));
        const dT = Math.abs(res.estimate.tiltDeg - sc.tiltDeg);
        worst = Math.max(worst, dA, dT);
        cases++;
      }
      console.log(`noise-free recovery (${sunSource} Sun): ${cases} cases, worst angle error ${worst.toExponential(2)} degree`);
      expect(cases).toBe(300);
      expect(worst).toBeLessThan(0.01);
    });
  }

  it('unknown height: orientation and height recovered (3 to 6 observations)', () => {
    const rand = mulberry32(2026);
    let worstAngle = 0;
    let worstH = 0;
    let cases = 0;
    let guard = 0;
    while (cases < 200 && guard++ < 5000) {
      const nObs = 3 + Math.floor(rand() * 4);
      const sc = drawScene(rand, { nObs, minSpanHours: 2, tipMin: 100, tipMax: 500, tiltRange: [10, 170], sun: 'kernel' });
      if (!sc) continue;
      const res = solveOrientation({ place: { latitudeDeg: sc.latitudeDeg, longitudeDeg: sc.longitudeDeg }, observations: observationsOf(sc, null, 0) });
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      expect(res.heightEstimated).toBe(true);
      worstAngle = Math.max(worstAngle, Math.abs(azDelta(res.estimate.normalAzimuthDeg, sc.normalAzimuthDeg)), Math.abs(res.estimate.tiltDeg - sc.tiltDeg));
      worstH = Math.max(worstH, Math.abs(res.estimate.heightMm - sc.heightMm));
      cases++;
    }
    console.log(`noise-free recovery, unknown height: ${cases} cases, worst angle error ${worstAngle.toExponential(2)} degree, worst height error ${worstH.toExponential(2)} mm`);
    expect(worstAngle).toBeLessThan(0.01);
    expect(worstH).toBeLessThan(0.01);
  });

  it('horizontal and facing-down planes (tilt 0 and 180) are recovered', () => {
    const rand = mulberry32(77);
    let worst = 0;
    let cases = 0;
    for (const tilt of [0, 180]) {
      let guard = 0;
      let done = 0;
      while (done < 20 && guard++ < 2000) {
        const sc = drawScene(rand, { nObs: 3, minSpanHours: 1, tipMin: 100, tipMax: 500, tiltRange: [tilt, tilt], sun: 'kernel' });
        if (!sc) continue;
        const res = solveOrientation({ place: { latitudeDeg: sc.latitudeDeg, longitudeDeg: sc.longitudeDeg }, gnomonHeightMm: sc.heightMm, observations: observationsOf(sc, null, 0) });
        if (!res.ok) continue;
        worst = Math.max(worst, Math.abs(azDelta(res.estimate.normalAzimuthDeg, sc.normalAzimuthDeg)), Math.abs(res.estimate.tiltDeg - tilt));
        done++;
        cases++;
      }
    }
    console.log(`tilt 0 and 180: ${cases} cases, worst error ${worst.toExponential(2)} degree`);
    expect(cases).toBeGreaterThanOrEqual(10);
    expect(worst).toBeLessThan(0.01);
  });
});

// ------------------------------------------------------------------ the two-observation direct solution

type M3 = [Vec, Vec, Vec];
const dot3 = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = (a: Vec): Vec => {
  const l = Math.sqrt(dot3(a, a));
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * Direct two-point solution by rigid-frame alignment (TRIAD), a different method from the solver's least squares.
 * A shadow tip (x, y) of a gnomon of height h gives the Sun direction in plane axes: s' = (-x, -y, h) / |(-x, -y, h)|.
 * Two Sun directions known both in ENU (ephemeris) and in plane axes fix the rotation ENU -> plane exactly; the third
 * row of that rotation is the outward normal n, and A_n = atan2(n_E, n_N), tilt = acos(n_U).
 */
function triadDirect(s1: Vec, s2: Vec, t1: [number, number], t2: [number, number], h: number): { A: number; tau: number } {
  const p1 = unit3([-t1[0], -t1[1], h]);
  const p2 = unit3([-t2[0], -t2[1], h]);
  const a1 = s1;
  const a2 = unit3(cross3(s1, s2));
  const a3 = cross3(a1, a2);
  const b1 = p1;
  const b2 = unit3(cross3(p1, p2));
  const b3 = cross3(b1, b2);
  // F = sum_k b_k a_k^T ; its third row = sum_k b_k[2] a_k
  const n: Vec = [0, 1, 2].map((i) => b1[2] * a1[i]! + b2[2] * a2[i]! + b3[2] * a3[i]!) as Vec;
  void ([] as unknown as M3);
  return { A: ((Math.atan2(n[0], n[1]) * R2D) % 360 + 360) % 360, tau: Math.acos(Math.max(-1, Math.min(1, n[2]))) * R2D };
}

describe('exactly two observations against the direct two-point solution', () => {
  it('least squares equals the rigid-frame direct solution to 1e-9 degree', () => {
    const rand = mulberry32(31);
    let worst = 0;
    let cases = 0;
    let guard = 0;
    while (cases < 300 && guard++ < 5000) {
      const sc = drawScene(rand, { nObs: 2, minSpanHours: 0.5, tipMin: 30, tipMax: 800, tiltRange: [5, 175], sun: 'kernel' });
      if (!sc) continue;
      const lat = sc.latitudeDeg * D2R;
      const lon = sc.longitudeDeg * D2R;
      const s1 = sunDirectionEnu(sc.instants[0]!, lat, lon) as Vec;
      const s2 = sunDirectionEnu(sc.instants[1]!, lat, lon) as Vec;
      const direct = triadDirect(s1, s2, sc.tips[0]!, sc.tips[1]!, sc.heightMm);
      const res = solveOrientation({ place: { latitudeDeg: sc.latitudeDeg, longitudeDeg: sc.longitudeDeg }, gnomonHeightMm: sc.heightMm, observations: observationsOf(sc, null, 0) });
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      const dA = Math.abs(azDelta(res.estimate.normalAzimuthDeg, direct.A));
      const dT = Math.abs(res.estimate.tiltDeg - direct.tau);
      worst = Math.max(worst, dA, dT);
      // the direct solution is itself the truth to rounding
      expect(Math.abs(azDelta(direct.A, sc.normalAzimuthDeg))).toBeLessThan(1e-8);
      cases++;
    }
    console.log(`two observations vs direct rigid-frame solution: ${cases} cases, worst difference ${worst.toExponential(2)} degree`);
    expect(cases).toBe(300);
    expect(worst).toBeLessThan(1e-9);
  });

  it('with noisy tips the estimate is the minimum of the cost: an independent Nelder-Mead search written here finds the same point', () => {
    const rand = mulberry32(32);
    let worst = 0;
    let cases = 0;
    let guard = 0;
    while (cases < 25 && guard++ < 5000) {
      const sc = drawScene(rand, { nObs: 2, minSpanHours: 2, tipMin: 100, tipMax: 500, tiltRange: [20, 160], sun: 'kernel' });
      if (!sc) continue;
      const obs = observationsOf(sc, rand, 1);
      const res = solveOrientation({ place: { latitudeDeg: sc.latitudeDeg, longitudeDeg: sc.longitudeDeg }, gnomonHeightMm: sc.heightMm, observations: obs });
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      const suns = sc.instants.map((t) => sunDirectionEnu(t, sc.latitudeDeg * D2R, sc.longitudeDeg * D2R) as Vec);
      const costAt = (x: number[]): number => {
        const plane = buildPlane(x[0]!, x[1]!);
        let c = 0;
        for (let i = 0; i < 2; i++) {
          const tip = castTip(plane, suns[i]!, sc.heightMm);
          if (!tip) return 1e18;
          c += (tip[0] - obs[i]!.xMm) ** 2 + (tip[1] - obs[i]!.yMm) ** 2;
        }
        return c;
      };
      // Nelder-Mead from a start near the truth (not from the solver's answer)
      const best = nelderMead(costAt, [sc.normalAzimuthDeg + 1.5, sc.tiltDeg - 1.5], 1.0);
      const dA = Math.abs(azDelta(best[0]!, res.estimate.normalAzimuthDeg));
      const dT = Math.abs(best[1]! - res.estimate.tiltDeg);
      worst = Math.max(worst, dA, dT);
      expect(costAt([res.estimate.normalAzimuthDeg, res.estimate.tiltDeg])).toBeLessThanOrEqual(costAt(best) * (1 + 1e-9) + 1e-12);
      cases++;
    }
    console.log(`noisy two observations vs Nelder-Mead: ${cases} cases, worst difference ${worst.toExponential(2)} degree`);
    expect(worst).toBeLessThan(1e-4);
  });
});

function nelderMead(f: (x: number[]) => number, x0: number[], step: number): number[] {
  const n = x0.length;
  let pts = [x0, ...x0.map((_, i) => x0.map((v, j) => (i === j ? v + step : v)))];
  let vals = pts.map(f);
  for (let it = 0; it < 4000; it++) {
    const order = vals.map((_, i) => i).sort((a, b) => vals[a]! - vals[b]!);
    pts = order.map((i) => pts[i]!);
    vals = order.map((i) => vals[i]!);
    if (Math.abs(vals[n]! - vals[0]!) < 1e-22 && it > 50) break;
    const cen = x0.map((_, j) => pts.slice(0, n).reduce((a, p) => a + p[j]!, 0) / n);
    const refl = cen.map((c, j) => c + (c - pts[n]![j]!));
    const fr = f(refl);
    if (fr < vals[0]!) {
      const exp = cen.map((c, j) => c + 2 * (c - pts[n]![j]!));
      const fe = f(exp);
      if (fe < fr) { pts[n] = exp; vals[n] = fe; } else { pts[n] = refl; vals[n] = fr; }
    } else if (fr < vals[n - 1]!) {
      pts[n] = refl; vals[n] = fr;
    } else {
      const con = cen.map((c, j) => c + 0.5 * (pts[n]![j]! - c));
      const fc = f(con);
      if (fc < vals[n]!) { pts[n] = con; vals[n] = fc; } else {
        for (let i = 1; i <= n; i++) { pts[i] = pts[i]!.map((v, j) => pts[0]![j]! + 0.5 * (v - pts[0]![j]!)); vals[i] = f(pts[i]!); }
      }
    }
  }
  const k = vals.indexOf(Math.min(...vals));
  return pts[k]!;
}

describe('ambiguity, conditioning, outliers, validation', () => {
  const place = { latitudeDeg: 45.76, longitudeDeg: 4.84 };

  function wallScene(nObs: number, spanMin: number, A = 200, tau = 85, h = 150, startHourUtc = 10): SolverParams {
    const plane = buildPlane(A, tau);
    const base = Date.UTC(2026, 5, 21, startHourUtc, 0);
    const observations = [];
    for (let k = 0; k < nObs; k++) {
      const t = base + (k * spanMin * 60_000) / Math.max(1, nObs - 1);
      const s = sunDirectionEnu(t, place.latitudeDeg * D2R, place.longitudeDeg * D2R) as Vec;
      const tip = castTip(plane, s, h)!;
      observations.push({ instantMs: Math.round(t), xMm: tip[0], yMm: tip[1], sigmaMm: 1 });
    }
    return { place, gnomonHeightMm: h, observations };
  }

  it('the exact solution is unique for two distinct Suns: the distance-only mirror root is rejected by the in-plane directions', () => {
    // n . s_i = h / |(x_i, y_i, h)| has two roots n+ and n-; check by direct algebra that both satisfy the distance equations
    // and that the solver reports one orientation, equal to the truth, with no alternative.
    const p = wallScene(2, 180);
    const lat = place.latitudeDeg * D2R;
    const lon = place.longitudeDeg * D2R;
    const s1 = sunDirectionEnu(p.observations[0]!.instantMs, lat, lon) as Vec;
    const s2 = sunDirectionEnu(p.observations[1]!.instantMs, lat, lon) as Vec;
    const h = p.gnomonHeightMm!;
    const c1 = h / Math.hypot(p.observations[0]!.xMm, p.observations[0]!.yMm, h);
    const c2 = h / Math.hypot(p.observations[1]!.xMm, p.observations[1]!.yMm, h);
    const d = dot3(s1, s2);
    const a = (c1 - d * c2) / (1 - d * d);
    const b = (c2 - d * c1) / (1 - d * d);
    const m = cross3(s1, s2);
    const g = Math.sqrt((1 - (a * c1 + b * c2)) / dot3(m, m));
    const roots = [1, -1].map((sg) => [0, 1, 2].map((i) => a * s1[i]! + b * s2[i]! + sg * g * m[i]!) as Vec);
    for (const n of roots) {
      expect(dot3(n, s1)).toBeCloseTo(c1, 12);
      expect(dot3(n, s2)).toBeCloseTo(c2, 12);
      expect(dot3(n, n)).toBeCloseTo(1, 12);
    }
    const truth = buildPlane(200, 85).n;
    const dists = roots.map((n) => Math.hypot(n[0] - truth[0], n[1] - truth[1], n[2] - truth[2]));
    expect(Math.min(...dists)).toBeLessThan(1e-9);
    expect(Math.max(...dists)).toBeGreaterThan(0.01); // a genuinely different second normal exists
    const res = solveOrientation(p);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.ambiguous).toBe(false);
      expect(res.alternatives).toEqual([]);
    }
  });

  it('two noisy observations: whenever the solver reports an ambiguity, the truth is the primary or one of the alternatives', () => {
    const rand = mulberry32(5150);
    let ambiguous = 0;
    let covered = 0;
    let cases = 0;
    let guard = 0;
    while (cases < 600 && guard++ < 20_000) {
      const sc = drawScene(rand, { nObs: 2, minSpanHours: 0.4, maxSpanHours: 1.2, tipMin: 100, tipMax: 500, tiltRange: [10, 170], sun: 'kernel' });
      if (!sc) continue;
      const res = solveOrientation({ place: { latitudeDeg: sc.latitudeDeg, longitudeDeg: sc.longitudeDeg }, observations: observationsOf(sc, rand, 1) });
      cases++;
      if (!res.ok || !res.ambiguous) continue;
      ambiguous++;
      const sols = [res.estimate, ...res.alternatives];
      if (sols.some((s) => Math.abs(azDelta(s.normalAzimuthDeg, sc.normalAzimuthDeg)) < 8 && Math.abs(s.tiltDeg - sc.tiltDeg) < 8)) covered++;
    }
    console.log(`short-span, unknown height, 2 observations: ${cases} trials, ${ambiguous} flagged ambiguous, truth within 8 degrees of a reported solution in ${covered}`);
    expect(covered).toBeGreaterThanOrEqual(Math.floor(0.9 * ambiguous));
  });

  it('observations a few minutes apart give a TIME_SPAN_SHORT warning and a large standard error', () => {
    const p = wallScene(3, 6, 200, 85, 150, 12);
    const res = solveOrientation(p);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.warnings.some((w) => w.code === 'TIME_SPAN_SHORT')).toBe(true);
    expect(res.conditioning.wellConditioned).toBe(false);
    const good = solveOrientation(wallScene(3, 240, 200, 85, 150, 10));
    expect(good.ok).toBe(true);
    console.log(`conditioning: 6 min span se ${res.standardErrors!.normalAzimuthDeg.toFixed(3)} deg, cond ${res.conditioning.conditionNumber.toFixed(0)}; 240 min span se ${good.ok ? good.standardErrors!.normalAzimuthDeg.toFixed(3) : 'n/a'} deg`);
    expect(good.ok && good.standardErrors!.normalAzimuthDeg).toBeLessThan((res.standardErrors?.normalAzimuthDeg ?? Infinity) / 3);
  });

  it('leave-one-out flags a gross error and (almost) never a clean observation', () => {
    const rand = mulberry32(808);
    let hit = 0;
    let falseFlags = 0;
    let obsChecked = 0;
    let trials = 0;
    let guard = 0;
    while (trials < 300 && guard++ < 5000) {
      const sc = drawScene(rand, { nObs: 5, minSpanHours: 2, tipMin: 100, tipMax: 500, tiltRange: [20, 160], sun: 'kernel' });
      if (!sc) continue;
      const obs = observationsOf(sc, rand, 1);
      const bad = Math.floor(rand() * 5);
      obs[bad]!.xMm += 25; // 25 sigma slip
      const res = solveOrientation({ place: { latitudeDeg: sc.latitudeDeg, longitudeDeg: sc.longitudeDeg }, gnomonHeightMm: sc.heightMm, observations: obs });
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      trials++;
      if (res.residuals[bad]!.outlier) hit++;
      res.residuals.forEach((r, i) => {
        if (i !== bad) {
          obsChecked++;
          if (r.outlier) falseFlags++;
        }
      });
    }
    console.log(`outliers: 25 sigma slip flagged in ${hit}/${trials}; clean observations flagged ${falseFlags}/${obsChecked}`);
    expect(hit / trials).toBeGreaterThan(0.95);
    expect(falseFlags / obsChecked).toBeLessThan(0.05);
  });

  it('clean data: false-flag rate close to the nominal 0.27 percent', () => {
    const rand = mulberry32(809);
    let flags = 0;
    let n = 0;
    let trials = 0;
    let guard = 0;
    while (trials < 800 && guard++ < 8000) {
      const sc = drawScene(rand, { nObs: 4, minSpanHours: 2, tipMin: 100, tipMax: 500, tiltRange: [20, 160], sun: 'kernel' });
      if (!sc) continue;
      const res = solveOrientation({ place: { latitudeDeg: sc.latitudeDeg, longitudeDeg: sc.longitudeDeg }, gnomonHeightMm: sc.heightMm, observations: observationsOf(sc, rand, 1) });
      if (!res.ok) continue;
      trials++;
      for (const r of res.residuals) {
        n++;
        if (r.outlier) flags++;
      }
    }
    console.log(`clean data: ${flags} flags in ${n} observations (${((100 * flags) / n).toFixed(2)} percent; nominal 0.27)`);
    expect(flags / n).toBeLessThan(0.02);
  });

  it('excludeOutliers refits without the flagged observation and recovers the truth', () => {
    const p = wallScene(6, 360, 215, 80);
    p.observations[3]!.yMm += 40;
    const plain = solveOrientation(p);
    const cleaned = solveOrientation({ ...p, options: { excludeOutliers: true } });
    expect(plain.ok && cleaned.ok).toBe(true);
    if (plain.ok && cleaned.ok) {
      expect(plain.residuals[3]!.outlier).toBe(true);
      expect(cleaned.residuals[3]!.excluded).toBe(true);
      expect(Math.abs(azDelta(cleaned.estimate.normalAzimuthDeg, 215))).toBeLessThan(1e-6);
      expect(Math.abs(cleaned.estimate.tiltDeg - 80)).toBeLessThan(1e-6);
      expect(Math.abs(azDelta(plain.estimate.normalAzimuthDeg, 215))).toBeGreaterThan(0.05);
    }
  });

  it('wall declination and reclination agree with planeToWall and with the manual formula', () => {
    const res = solveOrientation(wallScene(4, 300, 225, 75));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.wall).toEqual(planeToWall(res.estimate.normalAzimuthDeg, res.estimate.tiltDeg, 'north'));
    expect(res.wall!.declinationDeg).toBeCloseTo(45, 6);
    expect(res.wall!.reclinationDeg).toBeCloseTo(15, 6);
  });

  it('bad input returns errors and never throws', () => {
    const rand = mulberry32(99);
    const junk: unknown[] = [null, undefined, 3, 'x', [], {}, { place: null }, { place, observations: [] }, { place, observations: [{}] },
      { place: { latitudeDeg: 91, longitudeDeg: 0 }, observations: [] }, { place, gnomonHeightMm: -5, observations: [] },
      { place, observations: [{ instantMs: NaN, xMm: 1, yMm: 1 }, { instantMs: 1, xMm: Infinity, yMm: 1 }] },
      { place, observations: [{ instantMs: 1, xMm: 1, yMm: 1, sigmaMm: -1 }, { instantMs: 2, xMm: 1, yMm: 1 }] },
      { place, observations: [{ instantMs: Date.UTC(2026, 0, 1, 0, 0), xMm: 100, yMm: 50 }, { instantMs: Date.UTC(2026, 0, 1, 1, 0), xMm: 100, yMm: 50 }] }];
    for (let i = 0; i < 200; i++) junk.push({ place: { latitudeDeg: 200 * rand() - 100, longitudeDeg: 400 * rand() - 200 }, gnomonHeightMm: rand() < 0.3 ? -1 : 100, observations: Array.from({ length: Math.floor(rand() * 4) }, () => ({ instantMs: rand() * 4e12, xMm: 1e4 * (rand() - 0.5), yMm: 1e4 * (rand() - 0.5) })) });
    let rejected = 0;
    for (const j of junk) {
      expect(() => validateSolverParams(j)).not.toThrow();
      expect(() => solveOrientation(j as SolverParams)).not.toThrow();
      expect(() => renderSolver(j as SolverParams)).not.toThrow();
      const r = solveOrientation(j as SolverParams);
      if (!r.ok) {
        rejected++;
        expect(r.errors.length).toBeGreaterThan(0);
      }
    }
    expect(rejected).toBeGreaterThan(100);
    // night observation: Sun below the horizon
    const night = solveOrientation({ place, observations: [{ instantMs: Date.UTC(2026, 0, 1, 0, 0), xMm: 100, yMm: 50 }, { instantMs: Date.UTC(2026, 0, 1, 1, 0), xMm: 100, yMm: 50 }] });
    expect(night.ok).toBe(false);
    if (!night.ok) expect(night.errors.every((e) => e.code === 'sun')).toBe(true);
  });
});

describe('Drawing IR and simulation', () => {
  const place = { latitudeDeg: 45.76, longitudeDeg: 4.84 };
  const rand = mulberry32(4242);
  const sc = drawScene(rand, { nObs: 4, minSpanHours: 3, tipMin: 100, tipMax: 500, tiltRange: [60, 100], sun: 'kernel' })!;
  const params: SolverParams = { place: { latitudeDeg: sc.latitudeDeg, longitudeDeg: sc.longitudeDeg }, gnomonHeightMm: sc.heightMm, observations: observationsOf(sc, mulberry32(1), 1) };
  void place;

  it('passes the IR invariants, carries provenance and uses every layer', () => {
    const ir = renderSolver(params);
    expect(checkInvariants(ir)).toEqual([]);
    const layers = new Set(ir.entities.map((e) => e.layer));
    for (const l of SOLVER_LAYERS) expect(layers.has(l), `layer ${l}`).toBe(true);
    for (const e of ir.entities) {
      expect(e.provenance.kind.length).toBeGreaterThan(0);
      expect(e.provenance.label.length).toBeGreaterThan(0);
    }
    expect(JSON.stringify(ir)).not.toContain(String.fromCharCode(0x2014));
  });

  it('is deterministic: canonical serialisation is byte-identical across runs', () => {
    const a = serializeIR(renderSolver(params));
    const b = serializeIR(renderSolver(JSON.parse(JSON.stringify(params)) as SolverParams));
    expect(a).toBe(b);
    const r1 = JSON.stringify(solveOrientation(params));
    const r2 = JSON.stringify(solveOrientation(JSON.parse(JSON.stringify(params)) as SolverParams));
    expect(r1).toBe(r2);
  });

  it('an invalid input renders an error sheet that still passes the invariants', () => {
    const ir = renderSolver({ place: { latitudeDeg: 99, longitudeDeg: 0 }, observations: [] });
    expect(ir.entities.length).toBeGreaterThan(0);
    expect(checkInvariants(ir)).toEqual([]);
  });

  it('simulateSolver equals the independent ray cast at the observed instants and at random instants', () => {
    const plane = buildPlane(sc.normalAzimuthDeg, sc.tiltDeg);
    const r = mulberry32(5);
    let worst = 0;
    let n = 0;
    for (let i = 0; i < 400; i++) {
      const t = Date.UTC(2026, 0, 1) + Math.floor(r() * 365 * 86_400_000);
      const st = simulateSolver(params.place, { normalAzimuthDeg: sc.normalAzimuthDeg, tiltDeg: sc.tiltDeg }, sc.heightMm, t);
      const s = sunDirectionEnu(t, params.place.latitudeDeg * D2R, params.place.longitudeDeg * D2R) as Vec;
      const cast = castTip(plane, s, sc.heightMm);
      if (cast && st.shadowTipMm) {
        worst = Math.max(worst, Math.hypot(cast[0] - st.shadowTipMm[0], cast[1] - st.shadowTipMm[1]) / Math.max(1, Math.hypot(...cast)));
        n++;
      }
      if (!st.sunlit) expect(st.shadowTipMm).toBeNull();
    }
    expect(n).toBeGreaterThan(50);
    expect(worst).toBeLessThan(1e-9);
  });
});
