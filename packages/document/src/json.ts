/**
 * Small JSON helpers shared by the document package: plain-object test, deep equality,
 * deep clone and canonical (stable key order) serialisation. Pure TypeScript, no host API.
 */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

/** Maximum nesting accepted by clone, equality and canonical serialisation. */
export const MAX_JSON_DEPTH = 64;

export function isPlainObject(x: unknown): x is Record<string, unknown> {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return false;
  const proto = Object.getPrototypeOf(x) as unknown;
  return proto === Object.prototype || proto === null;
}

/** Assign an own property without ever touching the prototype chain (`__proto__` is a normal key here). */
export function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
}

/** Structural equality of JSON values. Numbers compare with `===` (so 0 equals -0), NaN equals NaN. */
export function deepEqual(a: unknown, b: unknown, depth = 0): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Number.isNaN(a) && Number.isNaN(b);
  if (depth > MAX_JSON_DEPTH) throw new RangeError('JSON nesting too deep');
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i], depth + 1)) return false;
    return true;
  }
  if (isPlainObject(a)) {
    if (!isPlainObject(b)) return false;
    const ka = Object.keys(a);
    if (ka.length !== Object.keys(b).length) return false;
    for (const k of ka) {
      if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
      if (!deepEqual(a[k], b[k], depth + 1)) return false;
    }
    return true;
  }
  return false;
}

/** Deep copy of a JSON value (own enumerable properties only). Throws RangeError on nesting deeper than MAX_JSON_DEPTH. */
export function cloneJson<T>(x: T, depth = 0): T {
  if (typeof x !== 'object' || x === null) return x;
  if (depth > MAX_JSON_DEPTH) throw new RangeError('JSON nesting too deep');
  if (Array.isArray(x)) return x.map((v) => cloneJson(v as unknown, depth + 1)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(x)) setOwn(out, k, cloneJson((x as Record<string, unknown>)[k], depth + 1));
  return out as T;
}

export interface CanonicalOptions {
  /** Indent with this many spaces; omit for the minified form. */
  indent?: number;
  /** Keys of the top-level object written first, in this order; every other key follows alphabetically. */
  topLevelFirst?: readonly string[];
}

function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Canonical JSON: object keys sorted by UTF-16 code unit order (optionally with a fixed list of
 * leading top-level keys), no insignificant whitespace unless `indent` is given, `undefined`
 * properties omitted. Throws TypeError on non-finite numbers or values JSON cannot carry, and
 * RangeError on nesting deeper than MAX_JSON_DEPTH. Equal values give identical text whatever the
 * key order of the input.
 */
export function canonicalJson(value: unknown, options: CanonicalOptions = {}): string {
  const indent = options.indent && options.indent > 0 ? ' '.repeat(Math.min(options.indent, 8)) : '';
  const first = options.topLevelFirst ?? [];
  const nl = (level: number): string => (indent ? '\n' + indent.repeat(level) : '');

  const write = (v: unknown, level: number): string => {
    if (level > MAX_JSON_DEPTH) throw new RangeError('JSON nesting too deep');
    if (v === null) return 'null';
    switch (typeof v) {
      case 'boolean':
        return v ? 'true' : 'false';
      case 'number':
        if (!Number.isFinite(v)) throw new TypeError('canonicalJson: non-finite number');
        return JSON.stringify(v);
      case 'string':
        return JSON.stringify(v);
      case 'object': {
        if (Array.isArray(v)) {
          if (v.length === 0) return '[]';
          const items = v.map((item) => (item === undefined ? 'null' : write(item, level + 1)));
          return '[' + nl(level + 1) + items.join(',' + nl(level + 1)) + nl(level) + ']';
        }
        const rec = v as Record<string, unknown>;
        let keys = Object.keys(rec).filter((k) => rec[k] !== undefined);
        if (keys.length === 0) return '{}';
        if (level === 0 && first.length > 0) {
          const lead = first.filter((k) => keys.includes(k));
          const rest = keys.filter((k) => !lead.includes(k)).sort(compareKeys);
          keys = [...lead, ...rest];
        } else {
          keys = keys.sort(compareKeys);
        }
        const colon = indent ? ': ' : ':';
        const parts = keys.map((k) => JSON.stringify(k) + colon + write(rec[k], level + 1));
        return '{' + nl(level + 1) + parts.join(',' + nl(level + 1)) + nl(level) + '}';
      }
      default:
        throw new TypeError(`canonicalJson: cannot serialise a ${typeof v}`);
    }
  };
  return write(value, 0);
}
