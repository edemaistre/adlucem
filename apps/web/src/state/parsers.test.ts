import { describe, expect, it } from 'vitest';
import { formatClock, formatCoordinate, formatFieldNumber, formatSignedMinutes, parseCoordinate, parseNumber, slugify } from './parsers.ts';

describe('parseNumber', () => {
  it('accepts a decimal point or comma', () => {
    expect(parseNumber('45.76')).toEqual({ ok: true, value: 45.76 });
    expect(parseNumber(' 45,76 ')).toEqual({ ok: true, value: 45.76 });
    expect(parseNumber('-0.5')).toEqual({ ok: true, value: -0.5 });
    expect(parseNumber('−2')).toEqual({ ok: true, value: -2 });
    expect(parseNumber('1e3')).toEqual({ ok: true, value: 1000 });
  });
  it('rejects empty and non numeric text', () => {
    expect(parseNumber('')).toEqual({ ok: false, reason: 'empty' });
    for (const bad of ['abc', '1.2.3', '--1', 'Infinity', 'NaN', '1,2,3', '4 5']) expect(parseNumber(bad).ok, bad).toBe(false);
  });
});

describe('parseCoordinate in German (O is east)', () => {
  it('reads O as east and W as west', () => {
    expect(parseCoordinate('4,84 O', 'lon', true)).toEqual({ ok: true, value: 4.84 });
    expect(parseCoordinate('O 4,84', 'lon', true)).toEqual({ ok: true, value: 4.84 });
    expect(parseCoordinate('74 W', 'lon', true)).toEqual({ ok: true, value: -74 });
    expect(parseCoordinate('4.84 O', 'lon')).toEqual({ ok: true, value: -4.84 });
  });
  it('prints Ost as O and West as W', () => {
    expect(formatCoordinate(4.84, 'lon', 2, 'de')).toBe('4,84° O');
    expect(formatCoordinate(-4.84, 'lon', 2, 'de')).toBe('4,84° W');
    expect(formatCoordinate(-4.84, 'lon', 2, 'it')).toBe('4,84° O');
  });
});

describe('parseCoordinate', () => {
  const v = (s: string, axis: 'lat' | 'lon') => {
    const r = parseCoordinate(s, axis);
    return r.ok ? r.value : r.reason;
  };
  it('reads plain decimals, with comma too', () => {
    expect(v('45.76', 'lat')).toBe(45.76);
    expect(v('45,76', 'lat')).toBe(45.76);
    expect(v('-33.9', 'lat')).toBe(-33.9);
    expect(v('0', 'lon')).toBe(0);
  });
  it('reads hemisphere letters, before or after, in either case', () => {
    expect(v('45.76 N', 'lat')).toBe(45.76);
    expect(v('N 45.76', 'lat')).toBe(45.76);
    expect(v('33.9 S', 'lat')).toBe(-33.9);
    expect(v('s33.9', 'lat')).toBe(-33.9);
    expect(v('4.84 E', 'lon')).toBe(4.84);
    expect(v('74 W', 'lon')).toBe(-74);
    expect(v('74 O', 'lon')).toBe(-74);
    expect(v('W 74.006', 'lon')).toBe(-74.006);
  });
  it('reads degrees, minutes and seconds', () => {
    const r = parseCoordinate(`45°45'36" N`, 'lat');
    expect(r.ok && Math.abs(r.value - (45 + 45 / 60 + 36 / 3600))).toBeLessThan(1e-12);
    const s = parseCoordinate('45 45 36 S', 'lat');
    expect(s.ok && Math.abs(s.value + (45 + 45 / 60 + 36 / 3600))).toBeLessThan(1e-12);
    const m = parseCoordinate("4°50.4' E", 'lon');
    expect(m.ok && Math.abs(m.value - 4.84)).toBeLessThan(1e-12);
  });
  it('rejects a letter of the wrong axis, out of range values and junk', () => {
    expect(v('45 E', 'lat')).toBe('axis');
    expect(v('4 N', 'lon')).toBe('axis');
    expect(v('91', 'lat')).toBe('range');
    expect(v('90.0001 N', 'lat')).toBe('range');
    expect(v('180.5', 'lon')).toBe('range');
    expect(v('', 'lat')).toBe('empty');
    expect(v('N', 'lat')).toBe('format');
    expect(v('abc', 'lat')).toBe('format');
    expect(v('45 75 10', 'lat')).toBe('format');
    expect(v('45.5 30 10', 'lat')).toBe('format');
    expect(v('1 2 3 4', 'lat')).toBe('format');
  });
  it('accepts the exact limits and never returns negative zero', () => {
    expect(v('90 N', 'lat')).toBe(90);
    expect(v('90 S', 'lat')).toBe(-90);
    expect(v('180 W', 'lon')).toBe(-180);
    expect(Object.is(v('0 S', 'lat'), 0)).toBe(true);
  });
  it('round trips through formatCoordinate', () => {
    expect(formatCoordinate(45.76, 'lat')).toBe('45.76° N');
    expect(formatCoordinate(-74.006, 'lon')).toBe('74.006° W');
    for (const x of [45.7601, -33.8688, 0.1234, 179.9999]) {
      const axis = Math.abs(x) <= 90 ? 'lat' : 'lon';
      const back = parseCoordinate(formatCoordinate(x, axis), axis);
      expect(back.ok && Math.abs(back.value - x)).toBeLessThan(1e-9);
    }
  });
});

describe('formatting helpers', () => {
  it('formatFieldNumber trims to six decimals and never uses an exponent', () => {
    expect(formatFieldNumber(45.76)).toBe('45.76');
    expect(formatFieldNumber(1 / 3)).toBe('0.333333');
    expect(formatFieldNumber(100)).toBe('100');
    expect(formatFieldNumber(NaN)).toBe('');
  });
  it('formatClock wraps and rounds', () => {
    expect(formatClock(12)).toBe('12:00');
    expect(formatClock(12.5, true)).toBe('12:30:00');
    expect(formatClock(23.999999)).toBe('00:00');
    expect(formatClock(-1)).toBe('23:00');
  });
  it('formatSignedMinutes', () => {
    expect(formatSignedMinutes(16.5)).toBe('+16 min 30 s');
    expect(formatSignedMinutes(-14.25)).toBe('-14 min 15 s');
  });
  it('slugify strips accents and symbols', () => {
    expect(slugify('Cadran horizontal, Lyon')).toBe('Cadran-horizontal-Lyon');
    expect(slugify('Été à Genève!')).toBe('Ete-a-Geneve');
    expect(slugify('***')).toBe('dial');
    expect(slugify('')).toBe('dial');
  });
});
