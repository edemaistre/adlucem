import { canonicalStringify } from '@adlucem/drawing';

export interface IrComparison {
  /** Canonical bytes of the two values are identical. */
  identical: boolean;
  /** Differences that are not a number against a number: keys, strings, booleans, array lengths, types. Must be empty. */
  structural: string[];
  /** Number of numeric leaves that differ. */
  numericDiffs: number;
  /** Largest absolute difference between two differing numbers. */
  maxAbs: number;
  /** Paths (up to 20) of the first differing numbers. */
  samples: string[];
}

/**
 * Compares two Drawing IRs by canonical bytes first. When the bytes differ, walks both trees: anything other than a number
 * against a number is a structural difference, and numbers are reported with their largest gap, so that the caller can bound it.
 */
export function compareIr(a: unknown, b: unknown): IrComparison {
  const r: IrComparison = { identical: canonicalStringify(a as never) === canonicalStringify(b as never), structural: [], numericDiffs: 0, maxAbs: 0, samples: [] };
  if (r.identical) return r;
  const walk = (x: unknown, y: unknown, path: string): void => {
    if (typeof x === 'number' && typeof y === 'number') {
      if (!Object.is(x, y)) {
        r.numericDiffs += 1;
        r.maxAbs = Math.max(r.maxAbs, Math.abs(x - y));
        if (r.samples.length < 20) r.samples.push(path);
      }
      return;
    }
    if (typeof x !== typeof y || Array.isArray(x) !== Array.isArray(y) || (x === null) !== (y === null)) {
      r.structural.push(`${path}: type ${typeof x} against ${typeof y}`);
      return;
    }
    if (Array.isArray(x) && Array.isArray(y)) {
      if (x.length !== y.length) r.structural.push(`${path}: length ${x.length} against ${y.length}`);
      for (let i = 0; i < Math.min(x.length, y.length); i++) walk(x[i], y[i], `${path}/${i}`);
      return;
    }
    if (x !== null && typeof x === 'object' && y !== null && typeof y === 'object') {
      const xo = x as Record<string, unknown>;
      const yo = y as Record<string, unknown>;
      for (const k of new Set([...Object.keys(xo), ...Object.keys(yo)])) {
        if (!(k in xo) || !(k in yo)) r.structural.push(`${path}/${k}: present in ${k in xo ? 'first' : 'second'} only`);
        else walk(xo[k], yo[k], `${path}/${k}`);
      }
      return;
    }
    if (x !== y) r.structural.push(`${path}: ${JSON.stringify(x)} against ${JSON.stringify(y)}`);
  };
  walk(a, b, '');
  return r;
}
