/**
 * Canonical deterministic serialisation of a Drawing IR: object keys sorted, numbers in shortest
 * round-trip form with -0 written as 0, no whitespace. Identical input gives identical bytes.
 */
import type { DrawingIR } from './ir.ts';

export function canonicalStringify(value: unknown): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'number':
      if (!Number.isFinite(value)) throw new Error('canonicalStringify: non-finite number');
      return Object.is(value, -0) ? '0' : String(value);
    case 'string':
      return JSON.stringify(value);
    case 'boolean':
      return value ? 'true' : 'false';
    case 'object': {
      if (Array.isArray(value)) return `[${value.map((x) => canonicalStringify(x === undefined ? null : x)).join(',')}]`;
      const o = value as Record<string, unknown>;
      const keys = Object.keys(o)
        .filter((k) => o[k] !== undefined)
        .sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(o[k])}`).join(',')}}`;
    }
    default:
      throw new Error(`canonicalStringify: unsupported ${typeof value}`);
  }
}

export function serializeIR(ir: DrawingIR): string {
  return canonicalStringify(ir);
}
