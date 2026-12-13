/** Small dense linear algebra and chi-squared helpers (pure, no dependencies). */

export type Mat = number[][];

/** Solves A x = b by Gaussian elimination with partial pivoting; null when singular (relative pivot below 1e-14). */
export function solveLinear(A: Mat, b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i] as number]);
  let scale = 0;
  for (const row of A) for (const v of row) scale = Math.max(scale, Math.abs(v));
  if (!(scale > 0)) return null;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs((M[r] as number[])[c] as number) > Math.abs((M[p] as number[])[c] as number)) p = r;
    const pivRow = M[p] as number[];
    if (Math.abs(pivRow[c] as number) < 1e-14 * scale) return null;
    M[p] = M[c] as number[];
    M[c] = pivRow;
    for (let r = c + 1; r < n; r++) {
      const row = M[r] as number[];
      const f = (row[c] as number) / (pivRow[c] as number);
      if (f === 0) continue;
      for (let k = c; k <= n; k++) row[k] = (row[k] as number) - f * (pivRow[k] as number);
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    const row = M[r] as number[];
    let s = row[n] as number;
    for (let k = r + 1; k < n; k++) s -= (row[k] as number) * (x[k] as number);
    x[r] = s / (row[r] as number);
  }
  return x;
}

export function invert(A: Mat): Mat | null {
  const n = A.length;
  const cols: number[][] = [];
  for (let j = 0; j < n; j++) {
    const e = new Array<number>(n).fill(0);
    e[j] = 1;
    const x = solveLinear(A, e);
    if (!x) return null;
    cols.push(x);
  }
  const out: Mat = [];
  for (let i = 0; i < n; i++) out.push(cols.map((c) => c[i] as number));
  // symmetrise: the input is a normal-equations matrix
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const m = 0.5 * ((out[i] as number[])[j] as number + ((out[j] as number[])[i] as number));
    (out[i] as number[])[j] = m;
    (out[j] as number[])[i] = m;
  }
  return out;
}

/** erf by its Maclaurin series (x up to 6 is enough here; saturates beyond). */
export function erf(x: number): number {
  const ax = Math.abs(x);
  if (ax > 6) return Math.sign(x);
  let term = ax;
  let sum = ax;
  for (let k = 1; k < 200; k++) {
    term *= (-ax * ax) / k;
    const add = term / (2 * k + 1);
    sum += add;
    if (Math.abs(add) < 1e-18 * Math.abs(sum)) break;
  }
  return Math.sign(x) * (2 / Math.sqrt(Math.PI)) * sum;
}

/** CDF of the chi-squared distribution for 1, 2 or 3 degrees of freedom (closed forms). */
export function chi2Cdf(x: number, dof: 1 | 2 | 3): number {
  if (!(x > 0)) return 0;
  if (dof === 1) return erf(Math.sqrt(x / 2));
  if (dof === 2) return 1 - Math.exp(-x / 2);
  return erf(Math.sqrt(x / 2)) - Math.sqrt((2 * x) / Math.PI) * Math.exp(-x / 2);
}

/** Quantile of the chi-squared distribution (1, 2 or 3 degrees of freedom) by bisection on the closed-form CDF. */
export function chi2Quantile(p: number, dof: 1 | 2 | 3): number {
  if (dof === 2) return -2 * Math.log(1 - p);
  let lo = 0;
  let hi = 1;
  while (chi2Cdf(hi, dof) < p) hi *= 2;
  for (let i = 0; i < 200; i++) {
    const mid = 0.5 * (lo + hi);
    if (chi2Cdf(mid, dof) < p) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}
