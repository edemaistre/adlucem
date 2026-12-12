import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { CommandError, formatPath, getPath, insertAt, parsePath, removeAt, setAt } from './paths.ts';
import { deepFreeze } from '../test/arbitraries.ts';

const sample = () => deepFreeze({ a: { b: [10, { c: 'x' }, [1, 2]], d: 1 }, list: [1, 2, 3], e: {} });

describe('paths', () => {
  it('parses and formats', () => {
    expect(parsePath('')).toEqual([]);
    expect(parsePath('a')).toEqual(['a']);
    expect(parsePath('a.b[2].c')).toEqual(['a', 'b', 2, 'c']);
    expect(parsePath('a[0][1]')).toEqual(['a', 0, 1]);
    expect(parsePath('[0].x')).toEqual([0, 'x']);
    expect(parsePath('lines.hours.firstHour')).toEqual(['lines', 'hours', 'firstHour']);
    for (const p of ['a', 'a.b[2].c', '[3]', 'x[0][1].y-z']) expect(formatPath(parsePath(p))).toBe(p);
    expect(formatPath([])).toBe('');
  });

  it('rejects malformed paths and forbidden keys', () => {
    for (const bad of ['.a', 'a.', 'a..b', 'a[', 'a[x]', 'a[-1]', 'a[01]', 'a[1', 'a[1]b', 'a b', '1a', '__proto__', 'a.__proto__.x', 'constructor', 'a.prototype', 'a[9999999999]', 'a.[0]']) {
      expect(() => parsePath(bad), bad).toThrow(CommandError);
    }
    expect(() => parsePath(5 as unknown as string)).toThrow(CommandError);
  });

  it('getPath reads values and returns undefined for missing steps', () => {
    const s = sample();
    expect(getPath(s, 'a.b[1].c')).toBe('x');
    expect(getPath(s, ['list', 2])).toBe(3);
    expect(getPath(s, '')).toBe(s);
    expect(getPath(s, 'a.zzz')).toBeUndefined();
    expect(getPath(s, 'list[9]')).toBeUndefined();
    expect(getPath(s, 'a.d.x')).toBeUndefined();
    expect(getPath(s, 'list.x')).toBeUndefined();
    expect(getPath(s, 'a[0]')).toBeUndefined();
    expect(getPath(null, 'a')).toBeUndefined();
  });

  it('setAt copies the path and shares the rest', () => {
    const s = sample();
    const t = setAt(s, 'a.b[1].c', 'y');
    expect(t).toEqual({ a: { b: [10, { c: 'y' }, [1, 2]], d: 1 }, list: [1, 2, 3], e: {} });
    expect(t.list).toBe(s.list);
    expect(t.a.b[2]).toBe(s.a.b[2]);
    expect(t.a).not.toBe(s.a);
    expect(s.a.b[1]).toEqual({ c: 'x' });
  });

  it('setAt creates a missing object key but never extends an array, and replaces the root on an empty path', () => {
    const s = sample();
    expect(setAt(s, 'a.new', 5)).toMatchObject({ a: { new: 5 } });
    expect(() => setAt(s, 'list[3]', 1)).toThrow(/out of range/);
    expect(() => setAt(s, 'a.missing.deep', 1)).toThrow(CommandError);
    expect(() => setAt(s, 'a.d.x', 1)).toThrow(/expects an object|not an object/);
    expect(() => setAt(s, 'a[0]', 1)).toThrow(/expects an array|not an array/);
    expect(() => setAt(s, 'a.d[0]', 1)).toThrow(CommandError);
    expect(setAt(s, '', { z: 1 })).toEqual({ z: 1 });
    expect(setAt(s, '', cloneOf(s))).toBe(s);
  });

  it('setAt returns the same reference when the value is deep-equal', () => {
    const s = sample();
    expect(setAt(s, 'a.d', 1)).toBe(s);
    expect(setAt(s, 'a.b[1]', { c: 'x' })).toBe(s);
    expect(setAt(s, 'list[0]', 1)).toBe(s);
  });

  it('setAt copies the value so later mutation of the argument is harmless', () => {
    const v = { k: [1] };
    const t = setAt({ a: 1 } as Record<string, unknown>, 'a', v);
    v.k.push(2);
    expect(t['a']).toEqual({ k: [1] });
  });

  it('setAt does not pollute prototypes', () => {
    expect(() => setAt({}, '__proto__.x', 1)).toThrow(CommandError);
    setAt({} as Record<string, unknown>, 'a', JSON.parse('{"__proto__":{"polluted":true}}'));
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('removeAt deletes keys (no-op when absent) and splices array items', () => {
    const s = sample();
    expect(removeAt(s, 'a.d')).toEqual({ a: { b: [10, { c: 'x' }, [1, 2]] }, list: [1, 2, 3], e: {} });
    expect(removeAt(s, 'a.zzz')).toBe(s);
    expect(removeAt(s, 'list[1]').list).toEqual([1, 3]);
    expect(() => removeAt(s, 'list[5]')).toThrow(/out of range/);
    expect(() => removeAt(s, '')).toThrow(/root/);
    expect(() => removeAt(s, 'a.d.x')).toThrow(CommandError);
    expect(() => removeAt(s, 'a[0]')).toThrow(CommandError);
  });

  it('insertAt inserts at 0..length and rejects other indexes', () => {
    const s = sample();
    expect(insertAt(s, 'list', 0, 0).list).toEqual([0, 1, 2, 3]);
    expect(insertAt(s, 'list', 3, 4).list).toEqual([1, 2, 3, 4]);
    expect(insertAt(s, 'a.b[2]', 1, 9).a.b[2]).toEqual([1, 9, 2]);
    expect(() => insertAt(s, 'list', 4, 1)).toThrow(/out of range/);
    expect(() => insertAt(s, 'list', -1, 1)).toThrow(CommandError);
    expect(() => insertAt(s, 'list', 1.5, 1)).toThrow(CommandError);
    expect(() => insertAt(s, 'a', 0, 1)).toThrow(/not an array/);
  });

  it('setAt then getPath returns the value, on random structures and paths (property)', () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: 0, max: 4 }), { minLength: 1, maxLength: 4 }), fc.integer(), (idxs, v) => {
      // nested arrays of length 5 down to the path depth
      const build = (depth: number): unknown => (depth === 0 ? 0 : Array.from({ length: 5 }, () => build(depth - 1)));
      const root = build(idxs.length);
      const path = idxs.map((i) => `[${i}]`).join('');
      const next = setAt(root, path, v);
      expect(getPath(next, path)).toBe(v);
      expect(getPath(root, path)).toBe(0);
    }));
  });
});

function cloneOf<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}
