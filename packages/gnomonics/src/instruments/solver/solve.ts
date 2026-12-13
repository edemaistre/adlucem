/**
 * Shadow-point orientation solver (master plan Phase 4 solver (a)).
 *
 * From two or more timed shadow tips of a temporary perpendicular gnomon, estimate the outward-normal azimuth A_n and
 * the tilt tau of an unknown plane (docs/conventions.md section 5), and optionally the gnomon height, with no compass
 * and no level. Weighted nonlinear least squares (Levenberg-Marquardt) on the kernel nodus-shadow model, many starts,
 * all distinct local minima kept, covariance from the Gauss-Newton normal equations, leave-one-out outlier test.
 */
import { sunDirectionEnu } from '@adlucem/astro';
import { planeToWall } from '@adlucem/document';
import { R2D, D2R, cross, dot, normalize, norm, type V3 } from '../../vec.ts';
import { chi2Quantile, invert, type Mat } from './linalg.ts';
import { levenbergMarquardt, linearise, predictTip, predictTipKernel, cost, type ObsData } from './model.ts';
import type { AlternativeSolution, ResidualInfo, SolverParams, SolverResult, SolverWarning, ValidationError } from './types.ts';
import { validateSolverParams } from './validate.ts';

export const OUTLIER_RULE_TEXT =
  'Sequential leave-one-out. For every observation still in the set, predict its tip from the fit of all the others and take the squared Mahalanobis distance d2 of the prediction error (tip noise plus the covariance of that fit). If the largest d2 exceeds the chi-squared quantile with 2 degrees of freedom at the outlier probability (0.9973 by default, about 11.83), that observation is flagged and removed, and the test is repeated on the rest. It stops when no d2 exceeds the quantile or when fewer than 3 observations remain (4 when the tip noise is estimated from the residuals). The reported leaveOneOutD2 is the first pass, on all observations.';

const TWO_PI = 2 * Math.PI;
const wrap2pi = (a: number): number => ((a % TWO_PI) + TWO_PI) % TWO_PI;
const wrapPi = (a: number): number => {
  const w = wrap2pi(a);
  return w > Math.PI ? w - TWO_PI : w;
};

export interface Sunlit {
  suns: V3[];
  errors: ValidationError[];
}

/** Sun direction for every observation (kernel astronomy), with an error for any instant when the Sun is not above the horizon. */
export function observationSuns(params: SolverParams): Sunlit {
  const lat = params.place.latitudeDeg * D2R;
  const lon = params.place.longitudeDeg * D2R;
  const errors: ValidationError[] = [];
  const suns = params.observations.map((o, i) => {
    const s = sunDirectionEnu(o.instantMs, lat, lon);
    if (!(s[2] > 0)) errors.push({ code: 'sun', field: `observations[${i}].instantMs`, message: 'the Sun is below the horizon at this instant: no shadow can have been observed' });
    return s;
  });
  return { suns, errors };
}

// ---------------------------------------------------------------- starts

function triadStart(s1: V3, s2: V3, o1: ObsData, o2: ObsData, h: number): [number, number] | null {
  const f = (o: ObsData): V3 => normalize([-o.x, -o.y, h]);
  const f1 = f(o1);
  const f2 = f(o2);
  const m = cross(s1, s2);
  const g = cross(f1, f2);
  if (norm(m) < 1e-6 || norm(g) < 1e-9) return null;
  const t1 = s1;
  const t2 = normalize(m);
  const t3 = cross(t1, t2);
  const u1 = f1;
  const u2 = normalize(g);
  const u3 = cross(u1, u2);
  // n (third row of the ENU -> plane map F = sum u_k t_k^T) = sum u_k[2] t_k
  const n: V3 = [0, 1, 2].map((i) => u1[2] * t1[i]! + u2[2] * t2[i]! + u3[2] * t3[i]!) as V3;
  return nToAngles(n);
}

function nToAngles(n: V3): [number, number] | null {
  const l = norm(n);
  if (!(l > 0.5)) return null;
  const nz = Math.max(-1, Math.min(1, n[2] / l));
  return [wrap2pi(Math.atan2(n[0], n[1])), Math.acos(nz)];
}

/** Distance-only starts: n . s_i = h / |(x_i, y_i, h)| for a pair gives two unit normals (the mirror pair). */
function quadraticStarts(s1: V3, s2: V3, o1: ObsData, o2: ObsData, h: number): [number, number][] {
  const c1 = h / Math.hypot(o1.x, o1.y, h);
  const c2 = h / Math.hypot(o2.x, o2.y, h);
  const d = dot(s1, s2);
  const det = 1 - d * d;
  if (!(det > 1e-12)) return [];
  const a = (c1 - d * c2) / det;
  const b = (c2 - d * c1) / det;
  const m = cross(s1, s2);
  const g2 = (1 - (a * c1 + b * c2)) / dot(m, m);
  if (!(g2 >= 0)) return [];
  const g = Math.sqrt(g2);
  const out: [number, number][] = [];
  for (const sg of g === 0 ? [1] : [1, -1]) {
    const n: V3 = [a * s1[0] + b * s2[0] + sg * g * m[0], a * s1[1] + b * s2[1] + sg * g * m[1], a * s1[2] + b * s2[2] + sg * g * m[2]];
    const ang = nToAngles(n);
    if (ang) out.push(ang);
  }
  return out;
}

/** Linear least-squares height for given angles (the model is linear in h). */
function heightFor(A: number, tau: number, obs: ObsData[]): number | null {
  let num = 0;
  let den = 0;
  for (const o of obs) {
    const m = predictTip(A, tau, 1, o.sun);
    if (!m) return null;
    num += o.w * o.w * (o.x * m.tip[0] + o.y * m.tip[1]);
    den += o.w * o.w * (m.tip[0] * m.tip[0] + m.tip[1] * m.tip[1]);
  }
  if (!(den > 0)) return null;
  const h = num / den;
  return h > 0 ? h : null;
}

function buildStarts(obs: ObsData[], hKnown: number | null): number[][] {
  const starts: number[][] = [];
  const push = (A: number, tau: number, hGuess?: number): void => {
    if (hKnown !== null) starts.push([A, tau]);
    else {
      const h = heightFor(A, tau, obs);
      if (h !== null) starts.push([A, tau, h]);
      else if (hGuess !== undefined) starts.push([A, tau, hGuess]);
    }
  };
  const directStarts = (h: number): void => {
    const n = obs.length;
    const pairs: [number, number][] = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (n <= 6 || j === i + 1 || (i === 0 && j === n - 1)) pairs.push([i, j]);
    for (const [i, j] of pairs) {
      const a = obs[i] as ObsData;
      const b = obs[j] as ObsData;
      const t = triadStart(a.sun, b.sun, a, b, h);
      if (t) push(t[0], t[1], h);
      for (const q of quadraticStarts(a.sun, b.sun, a, b, h)) push(q[0], q[1], h);
    }
  };
  const lens = obs.map((o) => Math.hypot(o.x, o.y)).sort((a, b) => a - b);
  const med = Math.max(lens[Math.floor(lens.length / 2)] as number, 1);
  if (hKnown !== null) directStarts(hKnown);
  else {
    // height unknown: direct starts for a spread of guesses around the typical tip length
    for (const f of [0.3, 0.6, 1, 1.6, 2.6]) directStarts(med * f);
  }
  for (const tauDeg of [5, 30, 60, 90, 120, 150, 175]) for (let k = 0; k < 8; k++) push(k * (Math.PI / 4), tauDeg * D2R, med);
  return starts;
}

// ---------------------------------------------------------------- minima

interface Minimum {
  p: number[];
  /** True when tau is in [0, pi] and the height is positive: a physical plane with v the steepest ascent. */
  proper?: boolean;
  cost: number;
  iterations: number;
  converged: boolean;
}

/**
 * The model is unchanged by (A, tau, h) -> (A + pi, -tau, -h) and by adding 2 pi to an angle (the two flips of u and v
 * and of the sign of the height cancel). Bring a parameter vector to A in [0, 2 pi), tau in (-pi, pi], h > 0.
 */
function canonical(q: number[]): number[] {
  const p = [...q];
  p[1] = wrapPi(p[1] as number);
  if (p.length === 3 && (p[2] as number) < 0) {
    p[2] = -(p[2] as number);
    p[0] = (p[0] as number) + Math.PI;
    p[1] = wrapPi(-(p[1] as number));
  }
  p[0] = wrap2pi(p[0] as number);
  return p;
}

const isProper = (p: number[]): boolean => (p[1] as number) >= 0 && (p[1] as number) <= Math.PI && (p.length < 3 || (p[2] as number) > 0);

function findMinima(obs: ObsData[], hKnown: number | null, maxIterations: number): Minimum[] {
  const found: Minimum[] = [];
  for (const s of buildStarts(obs, hKnown)) {
    if (!Number.isFinite(cost(s, obs, hKnown))) continue;
    const r = levenbergMarquardt(s, obs, hKnown, maxIterations);
    if (!r || !Number.isFinite(r.cost)) continue;
    const p = canonical(r.p);
    found.push({ p, cost: r.cost, iterations: r.iterations, converged: r.converged, proper: isProper(p) });
  }
  found.sort((a, b) => a.cost - b.cost || (a.p[0] as number) - (b.p[0] as number) || (a.p[1] as number) - (b.p[1] as number));
  const distinct: Minimum[] = [];
  for (const m of found) {
    const dup = distinct.some((d) => Math.abs(wrapPi((d.p[0] as number) - (m.p[0] as number))) < 2e-4 && Math.abs((d.p[1] as number) - (m.p[1] as number)) < 2e-4 && (m.p.length < 3 || Math.abs((d.p[2] as number) - (m.p[2] as number)) < 0.01));
    if (!dup) distinct.push(m);
  }
  return distinct;
}

/** Brings tau into [0, pi] (the range of a physical plane whose v axis is the steepest ascent) and refits the azimuth there when it left. Returns the point and whether it sits on the bound. */
function toPhysicalRange(m: Minimum, obs: ObsData[], hKnown: number | null, maxIterations: number): { m: Minimum; atBound: boolean } {
  const tau = m.p[1] as number;
  if (tau >= 0 && tau <= Math.PI) return { m, atBound: false };
  const p = [...m.p];
  p[1] = tau < 0 ? 0 : Math.PI;
  if (p.length === 3 && (p[2] as number) <= 0) p[2] = Math.abs(p[2] as number) + 1;
  let best: Minimum | null = null;
  for (let k = 0; k < 8; k++) {
    const q = [...p];
    q[0] = wrap2pi((m.p[0] as number) + k * (Math.PI / 4));
    const r = levenbergMarquardt(q, obs, hKnown, maxIterations, [1]);
    if (r && Number.isFinite(r.cost) && (!best || r.cost < best.cost)) best = { p: [...r.p], cost: r.cost, iterations: r.iterations, converged: r.converged };
  }
  if (!best) return { m: { ...m, p, cost: Infinity }, atBound: true };
  best.p[0] = wrap2pi(best.p[0] as number);
  return { m: best, atBound: true };
}

// ---------------------------------------------------------------- statistics

function normalMatrix(p: number[], obs: ObsData[], hKnown: number | null): Mat | null {
  const lin = linearise(p, obs, hKnown);
  if (!lin) return null;
  const np = p.length;
  const N: Mat = Array.from({ length: np }, () => new Array<number>(np).fill(0));
  for (const row of lin.J) for (let a = 0; a < np; a++) for (let b = 0; b < np; b++) (N[a] as number[])[b] = ((N[a] as number[])[b] as number) + (row[a] as number) * (row[b] as number);
  return N;
}

/** Eigenvalues of a small symmetric matrix by Jacobi rotations. */
function symEigenvalues(A: Mat): number[] {
  const n = A.length;
  const M = A.map((r) => [...r]);
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += ((M[i] as number[])[j] as number) ** 2;
    if (off < 1e-30) break;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const aij = (M[i] as number[])[j] as number;
      if (Math.abs(aij) < 1e-300) continue;
      const aii = (M[i] as number[])[i] as number;
      const ajj = (M[j] as number[])[j] as number;
      const th = 0.5 * Math.atan2(2 * aij, ajj - aii);
      const c = Math.cos(th);
      const s = Math.sin(th);
      for (let k = 0; k < n; k++) {
        const ki = (M[k] as number[])[i] as number;
        const kj = (M[k] as number[])[j] as number;
        (M[k] as number[])[i] = c * ki - s * kj;
        (M[k] as number[])[j] = s * ki + c * kj;
      }
      for (let k = 0; k < n; k++) {
        const ik = (M[i] as number[])[k] as number;
        const jk = (M[j] as number[])[k] as number;
        (M[i] as number[])[k] = c * ik - s * jk;
        (M[j] as number[])[k] = s * ik + c * jk;
      }
    }
  }
  return M.map((r, i) => r[i] as number);
}

/** Condition number of the normal matrix after unit-diagonal scaling (collinearity between the parameter columns). */
function scaledCondition(N: Mat): number {
  const n = N.length;
  const C: Mat = N.map((row, i) => row.map((v, j) => v / Math.sqrt(Math.max((N[i] as number[])[i] as number, 1e-300) * Math.max((N[j] as number[])[j] as number, 1e-300))));
  const ev = symEigenvalues(C);
  const mx = Math.max(...ev);
  const mn = Math.min(...ev);
  if (n === 0 || !(mn > 0)) return Infinity;
  return Math.sqrt(mx / mn);
}

function toObsData(params: SolverParams, suns: V3[], sigmaFill: number | null): ObsData[] {
  return params.observations.map((o, i) => ({ sun: suns[i] as V3, x: o.xMm, y: o.yMm, w: 1 / (o.sigmaMm ?? sigmaFill ?? 1) }));
}

/**
 * Orientation of the unknown plane from timed shadow tips.
 * Never throws on bad input: returns { ok: false, errors }.
 */
export function solveOrientation(params: SolverParams): SolverResult {
  const errors = validateSolverParams(params);
  if (errors.length > 0) return { ok: false, errors };
  const opts = params.options ?? {};
  const maxIt = opts.maxIterations ?? 200;
  const { suns, errors: sunErrors } = observationSuns(params);
  if (sunErrors.length > 0) return { ok: false, errors: sunErrors };

  const hKnown = params.gnomonHeightMm === undefined || params.gnomonHeightMm === null ? null : params.gnomonHeightMm;
  const allSigma = params.observations.every((o) => o.sigmaMm !== undefined) || opts.defaultSigmaMm !== undefined;
  const obsAll = toObsData(params, suns, opts.defaultSigmaMm ?? null);
  const warnings: SolverWarning[] = [];
  const nPar = hKnown === null ? 3 : 2;
  const nObs = params.observations.length;

  const fitAll = (obs: ObsData[]): { primary: Minimum; minima: Minimum[]; atBound: boolean } | null => {
    const minima = findMinima(obs, hKnown, maxIt);
    if (minima.length === 0) return null;
    const proper = minima.filter((m) => m.proper);
    const first = (proper[0] ?? minima[0]) as Minimum;
    const phys = first.proper ? { m: first, atBound: false } : toPhysicalRange(first, obs, hKnown, maxIt);
    return { primary: phys.m, minima: proper.length > 0 ? proper : minima, atBound: phys.atBound };
  };

  const full = fitAll(obsAll);
  if (!full || !Number.isFinite(full.primary.cost)) {
    return { ok: false, errors: [{ code: 'solve', field: 'observations', message: 'no orientation of a plane lit at every observed instant explains these tips' }] };
  }

  // ---- outlier test (leave one out) on the full data set
  let sigmaScale = 1;
  const dofFull = 2 * nObs - nPar;
  let sigmaEstimated = false;
  let sigmaAssumed = false;
  if (!allSigma) {
    if (dofFull > 0) {
      sigmaScale = Math.sqrt(full.primary.cost / dofFull);
      sigmaEstimated = true;
      warnings.push({ code: 'SIGMA_ESTIMATED', message: 'No tip uncertainty was given: it is estimated from the residuals (relative weights 1 mm per observation).' });
    } else {
      sigmaAssumed = true;
      warnings.push({ code: 'SIGMA_ASSUMED', message: 'No tip uncertainty was given and there is no residual degree of freedom: 1 mm per coordinate is assumed.' });
    }
  }
  const outlierQ = chi2Quantile(opts.outlierProbability ?? 0.9973, 2);
  const d2s: (number | null)[] = new Array<number | null>(nObs).fill(null);
  const flagged: boolean[] = new Array<boolean>(nObs).fill(false);
  const minTest = allSigma ? 3 : 4;
  const canTest = !opts.skipOutlierTest && nObs >= minTest;

  /** Squared Mahalanobis distance of observation i predicted from the fit of the other members of `active`. */
  const looD2 = (active: number[], i: number): number | null => {
    const rest = active.filter((k) => k !== i).map((k) => obsAll[k] as ObsData);
    const fit = levenbergMarquardt(full.primary.p, rest, hKnown, maxIt);
    if (!fit) return null;
    const N = normalMatrix(fit.p, rest, hKnown);
    const Ninv = N ? invert(N) : null;
    const o = obsAll[i] as ObsData;
    const h = nPar === 3 ? (fit.p[2] as number) : (hKnown as number);
    const m = predictTip(fit.p[0] as number, fit.p[1] as number, h, o.sun);
    if (!Ninv || !m) return null;
    let scale = sigmaScale;
    if (!allSigma) {
      const dofRest = 2 * rest.length - nPar;
      if (dofRest > 0) scale = Math.sqrt(fit.cost / dofRest);
    }
    const rx = o.x - m.tip[0];
    const ry = o.y - m.tip[1];
    const sg = (1 / o.w) * scale;
    const G = m.grad.map((row) => (nPar === 3 ? [row[0], row[1], row[2]] : [row[0], row[1]]));
    const S: number[][] = [[sg * sg, 0], [0, sg * sg]];
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      let acc = 0;
      for (let k = 0; k < nPar; k++) for (let l = 0; l < nPar; l++) acc += ((G[a] as number[])[k] as number) * ((Ninv[k] as number[])[l] as number) * ((G[b] as number[])[l] as number);
      (S[a] as number[])[b] = ((S[a] as number[])[b] as number) + scale * scale * acc;
    }
    const s00 = (S[0] as number[])[0] as number;
    const s01 = (S[0] as number[])[1] as number;
    const s11 = (S[1] as number[])[1] as number;
    const det = s00 * s11 - s01 * s01;
    if (!(det > 0)) return null;
    return (s11 * rx * rx - 2 * s01 * rx * ry + s00 * ry * ry) / det;
  };

  if (canTest) {
    let active = Array.from({ length: nObs }, (_, i) => i);
    for (let pass = 0; active.length >= minTest; pass++) {
      let worst = -1;
      let worstD2 = -Infinity;
      for (const i of active) {
        const d2 = looD2(active, i);
        if (pass === 0) d2s[i] = d2;
        if (d2 !== null && d2 > worstD2) {
          worstD2 = d2;
          worst = i;
        }
      }
      if (worst < 0 || !(worstD2 > outlierQ)) break;
      flagged[worst] = true;
      active = active.filter((k) => k !== worst);
    }
  } else if (!opts.skipOutlierTest) {
    warnings.push({ code: 'OUTLIER_TEST_UNAVAILABLE', message: `The outlier test needs at least ${minTest} observations${allSigma ? '' : ' when the tip noise is estimated'}.` });
  }

  // ---- optional refit without the outliers
  let obsUsed = obsAll;
  let excluded: boolean[] = new Array<boolean>(nObs).fill(false);
  let result = full;
  if (opts.excludeOutliers && flagged.some(Boolean) && flagged.filter((f) => !f).length >= 2) {
    const keep = obsAll.filter((_, i) => !flagged[i]);
    const refit = fitAll(keep);
    if (refit && Number.isFinite(refit.primary.cost)) {
      result = refit;
      obsUsed = keep;
      excluded = flagged.slice();
    }
  }
  if (flagged.some(Boolean)) {
    warnings.push({ code: 'OUTLIERS', message: `Observation(s) ${flagged.map((f, i) => (f ? i + 1 : 0)).filter(Boolean).join(', ')} flagged as outliers${opts.excludeOutliers && excluded.some(Boolean) ? ' and left out of the final fit' : ''}.` });
  }

  const primary = result.primary;
  const nUsed = obsUsed.length;
  const dof = 2 * nUsed - nPar;
  if (excluded.some(Boolean) && !allSigma && dof > 0) {
    sigmaScale = Math.sqrt(primary.cost / dof);
    sigmaEstimated = true;
  }
  if (!primary.converged) warnings.push({ code: 'NOT_CONVERGED', message: 'The least-squares iteration stopped at its iteration limit.' });
  if (result.atBound) warnings.push({ code: 'TILT_AT_BOUND', message: 'The best fit lies outside the physical range of tilt; the tilt was held at 0 or 180 degrees. The covariance is only indicative.' });

  // ---- report in the kernel model
  const Adeg = wrap2pi(primary.p[0] as number) * R2D;
  const tDeg = Math.max(0, Math.min(180, (primary.p[1] as number) * R2D));
  const hFinal = nPar === 3 ? (primary.p[2] as number) : (hKnown as number);
  let chi2 = 0;
  let sumSq = 0;
  const residuals: ResidualInfo[] = params.observations.map((o, i) => {
    const pred = predictTipKernel(Adeg, tDeg, hFinal, (suns[i] as V3)) ?? [NaN, NaN];
    const dx = o.xMm - pred[0];
    const dy = o.yMm - pred[1];
    if (!excluded[i]) {
      const w = (obsAll[i] as ObsData).w;
      chi2 += w * w * (dx * dx + dy * dy);
      sumSq += dx * dx + dy * dy;
    }
    return { index: i, instantMs: o.instantMs, predictedXMm: pred[0], predictedYMm: pred[1], dxMm: dx, dyMm: dy, normMm: Math.hypot(dx, dy), leaveOneOutD2: d2s[i] ?? null, outlier: flagged[i] as boolean, excluded: excluded[i] as boolean };
  });
  const rms = Math.sqrt(sumSq / Math.max(1, nUsed));
  const sigmaUsed = sigmaEstimated
    ? sigmaScale
    : Math.sqrt(obsUsed.reduce((a, o) => a + 1 / (o.w * o.w), 0) / Math.max(1, nUsed));

  // ---- covariance
  const N = normalMatrix(primary.p, obsUsed, hKnown);
  const Ninv = N ? invert(N) : null;
  let covariance: number[][] | null = null;
  let standardErrors: { normalAzimuthDeg: number; tiltDeg: number; heightMm?: number } | null = null;
  let confidence95 = null as ReturnType<typeof ellipse> | null;
  if (Ninv) {
    const unit = [R2D, R2D, 1];
    covariance = Ninv.map((row, i) => row.map((v, j) => v * sigmaScale * sigmaScale * (unit[i] as number) * (unit[j] as number)));
    standardErrors = { normalAzimuthDeg: Math.sqrt(Math.max(0, (covariance[0] as number[])[0] as number)), tiltDeg: Math.sqrt(Math.max(0, (covariance[1] as number[])[1] as number)) };
    if (nPar === 3) standardErrors.heightMm = Math.sqrt(Math.max(0, (covariance[2] as number[])[2] as number));
    confidence95 = ellipse(covariance, chi2Quantile(0.95, 2));
  }

  // ---- conditioning
  const instants = params.observations.map((o) => o.instantMs);
  const spanMin = (Math.max(...instants) - Math.min(...instants)) / 60_000;
  const cond = N ? scaledCondition(N) : Infinity;
  const maxAngleSe = standardErrors ? Math.max(standardErrors.normalAzimuthDeg, standardErrors.tiltDeg) : Infinity;
  const spanShort = spanMin < 20;
  const wellConditioned = !spanShort && cond < 100 && maxAngleSe < 5;
  if (spanShort) warnings.push({ code: 'TIME_SPAN_SHORT', message: `The observations span ${spanMin.toFixed(1)} minutes: the Sun hardly moves, so they carry little information on the orientation. Spread them over at least an hour.` });
  else if (!wellConditioned) warnings.push({ code: 'ILL_CONDITIONED', message: 'The observations carry little information on the orientation (parameters strongly correlated or standard error above 5 degrees). Add observations at other times of the day.' });
  if (new Set(instants).size < instants.length) warnings.push({ code: 'DUPLICATE_INSTANTS', message: 'Two observations have the same instant.' });

  // ---- alternatives (other local minima within a chi-squared difference of 4)
  const alternatives: AlternativeSolution[] = [];
  const baseCost = primary.cost;
  const chiScale = sigmaScale * sigmaScale;
  for (const m of result.minima) {
    const dup = Math.abs(wrapPi((m.p[0] as number) - (primary.p[0] as number))) < 2e-4 && Math.abs((m.p[1] as number) - (primary.p[1] as number)) < 2e-4;
    if (dup) continue;
    const t = m.p[1] as number;
    if (t < 0 || t > Math.PI) continue;
    const dchi = (m.cost - baseCost) / chiScale;
    if (dchi <= 4) alternatives.push({ normalAzimuthDeg: wrap2pi(m.p[0] as number) * R2D, tiltDeg: t * R2D, heightMm: nPar === 3 ? (m.p[2] as number) : (hKnown as number), chiSquared: m.cost / chiScale, deltaChiSquared: dchi });
  }
  alternatives.sort((a, b) => a.deltaChiSquared - b.deltaChiSquared || a.normalAzimuthDeg - b.normalAzimuthDeg);
  if (alternatives.length > 0) warnings.push({ code: 'AMBIGUOUS', message: `${alternatives.length} other orientation(s) fit the observations almost as well (chi-squared within 4). The listed alternatives are mirror or near-mirror solutions: add an observation at another time.` });

  const wall = ((): { declinationDeg: number; reclinationDeg: number } | null => {
    try {
      return planeToWall(Adeg, tDeg, params.place.latitudeDeg >= 0 ? 'north' : 'south');
    } catch {
      return null;
    }
  })();

  return {
    ok: true,
    estimate: { normalAzimuthDeg: Adeg, tiltDeg: tDeg, heightMm: hFinal },
    heightEstimated: nPar === 3,
    covariance,
    standardErrors,
    confidence95,
    wall,
    residuals,
    chiSquared: chi2 / chiScale,
    degreesOfFreedom: dof,
    sigmaUsedMm: sigmaUsed,
    sigmaAssumed,
    sigmaEstimated,
    rmsResidualMm: rms,
    alternatives,
    ambiguous: alternatives.length > 0,
    conditioning: { conditionNumber: cond, timeSpanMinutes: spanMin, wellConditioned },
    warnings,
    outlierRule: OUTLIER_RULE_TEXT,
    iterations: primary.iterations,
    converged: primary.converged,
  };
}

function ellipse(cov: number[][], q: number): { semiMajorDeg: number; semiMinorDeg: number; angleDeg: number } {
  const a = (cov[0] as number[])[0] as number;
  const b = (cov[0] as number[])[1] as number;
  const d = (cov[1] as number[])[1] as number;
  const tr = a + d;
  const disc = Math.sqrt(Math.max(0, ((a - d) / 2) ** 2 + b * b));
  const l1 = tr / 2 + disc;
  const l2 = Math.max(0, tr / 2 - disc);
  return { semiMajorDeg: Math.sqrt(q * l1), semiMinorDeg: Math.sqrt(q * l2), angleDeg: 0.5 * Math.atan2(2 * b, a - d) * R2D };
}
