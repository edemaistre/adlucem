import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { canonicalJson, cloneJson, deepEqual, isPlainObject, MAX_JSON_DEPTH, setOwn } from './json.ts';

describe('json helpers', () => {
  it('isPlainObject', () => {
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject(Object.create(null))).toBe(true);
    expect(isPlainObject([])).toBe(false);
    expect(isPlainObject(null)).toBe(false);
    expect(isPlainObject(new Date(0))).toBe(false);
    expect(isPlainObject('x')).toBe(false);
  });

  it('deepEqual agrees with canonical JSON equality on JSON values (property)', () => {
    fc.assert(fc.property(fc.jsonValue(), fc.jsonValue(), (a, b) => {
      expect(deepEqual(a, a)).toBe(true);
      expect(deepEqual(a, cloneJson(a))).toBe(true);
      expect(deepEqual(a, b)).toBe(canonicalJson(a) === canonicalJson(b));
    }), { numRuns: 500 });
    expect(deepEqual(0, -0)).toBe(true);
    expect(deepEqual(NaN, NaN)).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(deepEqual({ a: 1, b: 2 }, { a: 1, c: 2 })).toBe(false);
    expect(deepEqual([1], { 0: 1 })).toBe(false);
    expect(deepEqual(1, '1')).toBe(false);
  });

  it('cloneJson copies deeply and keeps __proto__ as a plain key', () => {
    const src = JSON.parse('{"__proto__":{"x":1},"a":[1,{"b":2}]}') as Record<string, unknown>;
    const copy = cloneJson(src);
    expect(Object.getPrototypeOf(copy)).toBe(Object.prototype);
    expect(Object.keys(copy)).toEqual(['__proto__', 'a']);
    expect(copy).not.toBe(src);
    expect((copy['a'] as unknown[])[1]).not.toBe((src['a'] as unknown[])[1]);
    expect(({} as Record<string, unknown>)['x']).toBeUndefined();
    const t: Record<string, unknown> = {};
    setOwn(t, '__proto__', 5);
    expect(Object.getPrototypeOf(t)).toBe(Object.prototype);
  });

  it('rejects absurd nesting', () => {
    let deep: unknown = 1;
    for (let i = 0; i < MAX_JSON_DEPTH + 5; i++) deep = [deep];
    expect(() => cloneJson(deep)).toThrow(RangeError);
    expect(() => canonicalJson(deep)).toThrow(RangeError);
    expect(() => deepEqual(deep, cloneJson([deep]))).toThrow(RangeError);
  });
});

describe('canonicalJson', () => {
  it('sorts keys, minifies, drops undefined properties', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: null }, u: undefined })).toBe('{"a":{"c":null,"d":[3,{"y":2,"z":1}]},"b":1}');
    expect(canonicalJson([undefined, 'x'])).toBe('[null,"x"]');
    expect(canonicalJson({})).toBe('{}');
    expect(canonicalJson([])).toBe('[]');
    expect(canonicalJson(-0)).toBe('0');
    expect(canonicalJson(true)).toBe('true');
    expect(canonicalJson('é"\n')).toBe('"é\\"\\n"');
  });

  it('puts the requested top-level keys first and indents on request', () => {
    expect(canonicalJson({ b: 1, version: 1, a: 2, schema: 's' }, { topLevelFirst: ['schema', 'version'] })).toBe('{"schema":"s","version":1,"a":2,"b":1}');
    expect(canonicalJson({ b: { c: 1 }, a: [1, 2], e: [], f: {} }, { indent: 2 })).toBe('{\n  "a": [\n    1,\n    2\n  ],\n  "b": {\n    "c": 1\n  },\n  "e": [],\n  "f": {}\n}');
  });

  it('throws on values JSON cannot carry', () => {
    expect(() => canonicalJson(NaN)).toThrow(TypeError);
    expect(() => canonicalJson({ a: Infinity })).toThrow(TypeError);
    expect(() => canonicalJson(() => 1)).toThrow(TypeError);
    expect(() => canonicalJson(10n)).toThrow(TypeError);
    expect(() => canonicalJson(undefined)).toThrow(TypeError);
  });

  it('is independent of key insertion order and parses back to the same value (property)', () => {
    fc.assert(fc.property(fc.jsonValue(), (v) => {
      const text = canonicalJson(v);
      expect(canonicalJson(JSON.parse(text))).toBe(text);
      const reversed = (x: unknown): unknown => (Array.isArray(x) ? x.map(reversed) : isPlainObject(x) ? Object.fromEntries(Object.entries(x).reverse().map(([k, val]) => [k, reversed(val)])) : x);
      expect(canonicalJson(reversed(v))).toBe(text);
    }), { numRuns: 300 });
  });

  it('matches JSON.stringify of the sorted value for numbers (round trips doubles exactly)', () => {
    fc.assert(fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (x) => {
      expect(JSON.parse(canonicalJson([x]))[0]).toBe(x === 0 ? 0 : x);
    }), { numRuns: 500 });
  });
});
