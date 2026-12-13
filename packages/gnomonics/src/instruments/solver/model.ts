/**
 * Forward model and least-squares engine of the orientation solver.
 *
 * Model (docs/conventions.md sections 5 and 7): plane axes (u, v, n) from (A_n, tau) with no in-plane rotation, a
 * perpendicular gnomon of height h on the origin, Sun direction s in ENU. s' = (u.s, v.s, n.s) and
 * tip = (-h s'_x / s'_z, -h s'_y / s'_z). `predictTipKernel` evaluates exactly the kernel nodus shadow
 * (planeFrame, toPlane, shadowPoint); `predictTip` is the same formula written inline together with its analytic
 * derivatives, and a test ties the two together.
 */
import type { PlaneSpec } from '@adlucem/document';
import { LIT_EPS, planeFrame, toPlane } from '../../frames.ts';
import { shadowPoint } from '../../general.ts';
import type { V3 } from '../../vec.ts';
import { solveLinear } from './linalg.ts';

export interface ObsData {
  /** Unit Sun direction in ENU at the instant of the observation. */
  sun: V3;
  x: number;
  y: number;
  /** Weight 1 / sigma (sigma in mm). */
  w: number;
}

/** Tip predicted by the kernel for a plane (degrees) and gnomon height; null unless the plane is lit. */
export function predictTipKernel(normalAzimuthDeg: number, tiltDeg: number, heightMm: number, sun: V3): [number, number] | null {
  const plane: PlaneSpec = { normalAzimuthDeg, tiltDeg, rotationDeg: 0 };
  const f = planeFrame(plane);
  return shadowPoint([0, 0, heightMm], toPlane(f, sun));
}

interface TipAndGrad {
  tip: [number, number];
  /** d tip / d (A, tau, h): rows x, y. */
  grad: [[number, number, number], [number, number, number]];
}

/** Inline model with analytic derivatives (A and tau in radians); null when s'_z is not above LIT_EPS. */
export function predictTip(A: number, tau: number, h: number, s: V3): TipAndGrad | null {
  const sA = Math.sin(A);
  const cA = Math.cos(A);
  const sT = Math.sin(tau);
  const cT = Math.cos(tau);
  const [sx, sy, sz] = s;
  const px = -cA * sx + sA * sy;
  const py = -cT * sA * sx - cT * cA * sy + sT * sz;
  const pz = sT * sA * sx + sT * cA * sy + cT * sz;
  if (!(pz > LIT_EPS)) return null;
  // derivatives of (px, py, pz)
  const pxA = sA * sx + cA * sy;
  const pyA = -cT * cA * sx + cT * sA * sy;
  const pzA = sT * cA * sx - sT * sA * sy;
  const pxT = 0;
  const pyT = sT * sA * sx + sT * cA * sy + cT * sz;
  const pzT = cT * sA * sx + cT * cA * sy - sT * sz;
  const ipz = 1 / pz;
  const qx = px * ipz;
  const qy = py * ipz;
  return {
    tip: [-h * qx, -h * qy],
    grad: [
      [-h * (pxA - qx * pzA) * ipz, -h * (pxT - qx * pzT) * ipz, -qx],
      [-h * (pyA - qy * pzA) * ipz, -h * (pyT - qy * pzT) * ipz, -qy],
    ],
  };
}

export interface Linearisation {
  /** Whitened residuals (observed - predicted) / sigma, length 2n. */
  r: number[];
  /** Whitened Jacobian of the residuals with respect to the free parameters, 2n x np. */
  J: number[][];
}

/** Residuals and Jacobian at p = [A, tau, (h)] (radians, mm). hFixed is used when p has two entries. Null when some observation is not lit. */
export function linearise(p: number[], obs: ObsData[], hFixed: number | null): Linearisation | null {
  const np = p.length;
  const h = np === 3 ? (p[2] as number) : (hFixed as number);
  const r: number[] = [];
  const J: number[][] = [];
  for (const o of obs) {
    const m = predictTip(p[0] as number, p[1] as number, h, o.sun);
    if (!m) return null;
    r.push(o.w * (o.x - m.tip[0]), o.w * (o.y - m.tip[1]));
    for (let k = 0; k < 2; k++) {
      const g = m.grad[k] as [number, number, number];
      J.push(np === 3 ? [-o.w * g[0], -o.w * g[1], -o.w * g[2]] : [-o.w * g[0], -o.w * g[1]]);
    }
  }
  return { r, J };
}

export function cost(p: number[], obs: ObsData[], hFixed: number | null): number {
  const m = linearise(p, obs, hFixed);
  if (!m) return Infinity;
  let s = 0;
  for (const v of m.r) s += v * v;
  return s;
}

export interface LmResult {
  p: number[];
  cost: number;
  iterations: number;
  converged: boolean;
}

/**
 * Levenberg-Marquardt with diagonal (Marquardt) scaling. `frozen` lists parameter indices held fixed.
 * A step that leaves the lit domain counts as a failed step (cost infinite).
 */
export function levenbergMarquardt(p0: number[], obs: ObsData[], hFixed: number | null, maxIterations = 200, frozen: number[] = []): LmResult | null {
  let p = [...p0];
  let cur = cost(p, obs, hFixed);
  if (!Number.isFinite(cur)) return null;
  const np = p.length;
  const free: number[] = [];
  for (let k = 0; k < np; k++) if (!frozen.includes(k)) free.push(k);
  let lambda = 1e-3;
  let converged = false;
  let it = 0;
  for (; it < maxIterations; it++) {
    if (cur === 0) {
      converged = true;
      break;
    }
    const lin = linearise(p, obs, hFixed);
    if (!lin) return null;
    const nf = free.length;
    const N: number[][] = Array.from({ length: nf }, () => new Array<number>(nf).fill(0));
    const g = new Array<number>(nf).fill(0);
    for (let i = 0; i < lin.r.length; i++) {
      const row = lin.J[i] as number[];
      const ri = lin.r[i] as number;
      for (let a = 0; a < nf; a++) {
        const ja = row[free[a] as number] as number;
        g[a] = (g[a] as number) + ja * ri;
        for (let b = a; b < nf; b++) (N[a] as number[])[b] = ((N[a] as number[])[b] as number) + ja * (row[free[b] as number] as number);
      }
    }
    for (let a = 0; a < nf; a++) for (let b = 0; b < a; b++) (N[a] as number[])[b] = (N[b] as number[])[a] as number;
    let accepted = false;
    let stepSize = 0;
    for (let tries = 0; tries < 40; tries++) {
      const M = N.map((row, a) => row.map((v, b) => (a === b ? v + lambda * Math.max(v, 1e-12) : v)));
      const delta = solveLinear(M, g.map((v) => -v));
      if (!delta) {
        lambda *= 10;
        continue;
      }
      const q = [...p];
      for (let a = 0; a < nf; a++) q[free[a] as number] = (q[free[a] as number] as number) + (delta[a] as number);
      const c = cost(q, obs, hFixed);
      if (c < cur) {
        stepSize = 0;
        for (let a = 0; a < nf; a++) {
          const k = free[a] as number;
          stepSize = Math.max(stepSize, Math.abs(delta[a] as number) / (k === 2 ? Math.max(1, Math.abs(p[2] as number)) : 1));
        }
        p = q;
        cur = c;
        lambda = Math.max(lambda * 0.3, 1e-15);
        accepted = true;
        break;
      }
      lambda *= 4;
      if (lambda > 1e15) break;
    }
    if (!accepted) {
      converged = true; // no downhill step exists at working precision
      break;
    }
    if (stepSize < 1e-13) {
      converged = true;
      break;
    }
  }
  return { p, cost: cur, iterations: it, converged };
}
