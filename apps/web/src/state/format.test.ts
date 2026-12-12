import { describe, expect, it } from 'vitest';
import { fmtNum, localiseVars } from './format.ts';
import { formatCoordinate } from './parsers.ts';

describe('number display in the interface language', () => {
  it('uses a decimal comma in French and a point in English, with no digit grouping', () => {
    expect(fmtNum('en', 45.76, 2)).toBe('45.76');
    expect(fmtNum('fr', 45.76, 2)).toBe('45,76');
    expect(fmtNum('fr', 12345.5, 1)).toBe('12345,5');
  });
  it('keeps the minimum digits when asked and drops trailing zeros when the minimum is 0', () => {
    expect(fmtNum('fr', 1.5, 2)).toBe('1,50');
    expect(fmtNum('fr', 1.5, 4, 0)).toBe('1,5');
    expect(fmtNum('en', 180, 1, 0)).toBe('180');
  });
  it('never prints a negative zero', () => {
    expect(fmtNum('en', -0.001, 1)).toBe('0.0');
    expect(fmtNum('fr', -0, 1)).toBe('0,0');
  });
  it('formats only the non-integer numbers of a message in French and leaves English untouched', () => {
    const vars = { degrees: 10.16, count: 3, text: '10.16' };
    expect(localiseVars('en', vars)).toBe(vars);
    expect(localiseVars('fr', vars)).toEqual({ degrees: '10,16', count: 3, text: '10.16' });
    expect(localiseVars('fr', undefined)).toBeUndefined();
  });
  it('writes coordinates with the French west letter and decimal comma', () => {
    expect(formatCoordinate(-74.006, 'lon')).toBe('74.006° W');
    expect(formatCoordinate(-74.006, 'lon', 4, 'fr')).toBe('74,006° O');
    expect(formatCoordinate(45.76, 'lat', 4, 'fr')).toBe('45,76° N');
    expect(formatCoordinate(-33.9, 'lat', 4, 'fr')).toBe('33,9° S');
  });
});
