import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { validateDocument, isDialDocument } from './validate.ts';
import { createDocument, PRESET_IDS } from './presets.ts';
import { gallery } from './gallery.ts';
import { cloneJson } from './json.ts';
import { arbDocument } from '../test/arbitraries.ts';
import type { DialDocument } from './types.ts';

const base = (): DialDocument => createDocument({ preset: 'horizontal', place: { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' }, epochYear: 2026 });

/** Set a value at a dot path on a copy of the base document. */
function mutate(path: string, value: unknown, doc: DialDocument = base()): unknown {
  const copy = cloneJson(doc) as unknown as Record<string, unknown>;
  const parts = path.split('.');
  let node: Record<string, unknown> = copy;
  for (const p of parts.slice(0, -1)) node = node[p] as Record<string, unknown>;
  const last = parts[parts.length - 1]!;
  if (value === undefined) delete node[last];
  else node[last] = value;
  return copy;
}

describe('D.1 validateDocument: accepts', () => {
  it('accepts every preset at a spread of latitudes', () => {
    for (const preset of PRESET_IDS) {
      for (const lat of [-89.9, -45, -0.18, 0, 0.5, 23.4, 45.76, 66.5, 89.9]) {
        const doc = createDocument({ preset, place: { latitudeDeg: lat, longitudeDeg: 10, timeZone: 'UTC' }, epochYear: 2026 });
        const res = validateDocument(doc);
        expect(res, `${preset} at ${lat}`).toEqual({ ok: true, errors: [] });
      }
    }
  });
  it('accepts every gallery document', () => {
    for (const g of gallery) expect(validateDocument(g.document).errors, g.id).toEqual([]);
  });
  it('accepts arbitrary valid documents (property)', () => {
    fc.assert(fc.property(arbDocument, (doc) => {
      expect(validateDocument(doc).errors).toEqual([]);
    }), { numRuns: 300 });
  });
  it('accepts extra unknown properties and is a type guard', () => {
    const doc = { ...base(), futureField: { a: 1 } };
    expect(isDialDocument(doc)).toBe(true);
    expect(isDialDocument({})).toBe(false);
  });
  it('accepts the boundary values of every range', () => {
    const d = base();
    d.place.latitudeDeg = 90;
    d.place.longitudeDeg = -180;
    d.plane.tiltDeg = 180;
    d.plane.normalAzimuthDeg = 360;
    d.plane.rotationDeg = -360;
    d.lines.hours.firstHour = 0;
    d.lines.hours.lastHour = 24;
    expect(validateDocument(d).errors).toEqual([]);
    d.place.latitudeDeg = -90;
    d.place.longitudeDeg = 180;
    d.plane.tiltDeg = 0;
    expect(validateDocument(d).errors).toEqual([]);
  });
});

describe('D.1 validateDocument: rejects, with the path of the fault', () => {
  const cases: [string, string, unknown, string?][] = [
    ['latitude above 90', 'place.latitudeDeg', 90.0001],
    ['latitude below -90', 'place.latitudeDeg', -91],
    ['latitude NaN', 'place.latitudeDeg', NaN],
    ['latitude infinite', 'place.latitudeDeg', Infinity],
    ['latitude as string', 'place.latitudeDeg', '45'],
    ['longitude above 180', 'place.longitudeDeg', 180.5],
    ['longitude below -180', 'place.longitudeDeg', -181],
    ['elevation absurd', 'place.elevationM', 1e6],
    ['empty time zone', 'place.timeZone', ''],
    ['time zone with a space', 'place.timeZone', 'Europe/ Paris'],
    ['time zone not a string', 'place.timeZone', 3],
    ['tilt below 0', 'plane.tiltDeg', -0.1],
    ['tilt above 180', 'plane.tiltDeg', 180.1],
    ['azimuth out of turn', 'plane.normalAzimuthDeg', 400],
    ['rotation infinite', 'plane.rotationDeg', -Infinity],
    ['rect width zero', 'outline.widthMm', 0],
    ['rect height negative', 'outline.heightMm', -3],
    ['rect centre wrong length', 'outline.centerMm', [1]],
    ['rect centre not finite', 'outline.centerMm', [NaN, 0]],
    ['outline unknown kind', 'outline.kind', 'star'],
    ['polarStyle nodus distance zero', 'caster.nodusAlongStyleMm', 0],
    ['polarStyle negative stand-off', 'caster.standOffMm', -1],
    ['polarStyle foot not a pair', 'caster.footMm', 'origin'],
    ['polarStyle length zero', 'caster.lengthMm', 0],
    ['polarStyle thickness negative', 'caster.thicknessMm', -2],
    ['caster unknown kind', 'caster.kind', 'laser'],
    ['epoch year not integer', 'time.epochYear', 2026.5],
    ['epoch year out of range', 'time.epochYear', 99],
    ['basis unknown', 'time.basis', 'sidereal'],
    ['daylight saving not boolean', 'time.daylightSaving', 'yes'],
    ['zone meridian out of range', 'time.zoneMeridianDeg', 200],
    ['first hour negative', 'lines.hours.firstHour', -1],
    ['last hour above 24', 'lines.hours.lastHour', 25],
    ['first hour not before last', 'lines.hours.firstHour', 19, 'lines.hours.lastHour'],
    ['step minutes not allowed', 'lines.hours.stepMinutes', 7],
    ['step minutes zero', 'lines.hours.stepMinutes', 0],
    ['analemma hours out of range', 'lines.analemmas.hours', [12, 30]],
    ['analemma branches unknown', 'lines.analemmas.branches', 'quarter'],
    ['declination set unknown name', 'lines.declination.sets', ['solstices', 'weekly']],
    ['declination date month 13', 'lines.declination.sets', [{ kind: 'date', month: 13, day: 1 }]],
    ['declination date 30 February', 'lines.declination.sets', [{ kind: 'date', month: 2, day: 30 }]],
    ['declination date bad kind', 'lines.declination.sets', [{ kind: 'when' }]],
    ['azimuth values out of range', 'lines.azimuth.valuesDeg', [400]],
    ['altitude values out of range', 'lines.altitude.valuesDeg', [95]],
    ['noon other place longitude', 'lines.noonOtherPlace.longitudeDeg', 181],
    ['numeral height zero', 'layout.numerals.heightMm', 0],
    ['numeral style unknown', 'layout.numerals.style', 'greek'],
    ['language unsupported', 'layout.language', 'de'],
    ['border offset negative', 'layout.border.offsetMm', -1],
    ['frames not an array', 'layout.frames', {}],
    ['title not a string', 'meta.title', 5],
    ['notes not a string', 'meta.notes', 5],
    ['place missing', 'place', undefined],
    ['plane missing', 'plane', undefined],
  ];
  for (const [name, path, value, expected] of cases) {
    it(name, () => {
      const res = validateDocument(mutate(path, value));
      expect(res.ok).toBe(false);
      const want = expected ?? path;
      expect(res.errors.some((e) => e.path === want || e.path.startsWith(want + '.') || e.path.startsWith(want + '[')), JSON.stringify(res.errors)).toBe(true);
    });
  }

  it('reports the exact path of a nested fault', () => {
    expect(validateDocument(mutate('lines.hours.stepMinutes', 7)).errors.map((e) => e.path)).toEqual(['lines.hours.stepMinutes']);
    expect(validateDocument(mutate('lines.hours.firstHour', 19)).errors.map((e) => e.path)).toEqual(['lines.hours.lastHour']);
    expect(validateDocument(mutate('plane.tiltDeg', 181)).errors).toEqual([{ path: 'plane.tiltDeg', message: 'must be at most 180, got 181' }]);
  });

  it('rejects a polygon with fewer than 3 points, collinear points, or a bad point', () => {
    const poly = (pointsMm: unknown): unknown => mutate('outline', { kind: 'polygon', pointsMm });
    expect(validateDocument(poly([[0, 0], [1, 1]])).errors[0]?.path).toBe('outline.pointsMm');
    expect(validateDocument(poly([[0, 0], [1, 1], [2, 2]])).errors[0]?.message).toMatch(/zero area/);
    expect(validateDocument(poly([[0, 0], [1, 1], [NaN, 2]])).errors[0]?.path).toBe('outline.pointsMm[2][0]');
    expect(validateDocument(poly('nope')).errors[0]?.path).toBe('outline.pointsMm');
    expect(validateDocument(poly([[0, 0], [10, 0], [0, 10]])).ok).toBe(true);
  });

  it('rejects ellipse, circle, perpendicular and nodus faults', () => {
    expect(validateDocument(mutate('outline', { kind: 'circle', diameterMm: -1, centerMm: [0, 0] })).errors[0]?.path).toBe('outline.diameterMm');
    expect(validateDocument(mutate('outline', { kind: 'ellipse', widthMm: 10, heightMm: 0, centerMm: [0, 0] })).errors[0]?.path).toBe('outline.heightMm');
    expect(validateDocument(mutate('caster', { kind: 'perpendicular', footMm: [0, 0], heightMm: 0 })).errors[0]?.path).toBe('caster.heightMm');
    expect(validateDocument(mutate('caster', { kind: 'nodus', positionMm: [0, 0, 0] })).errors[0]?.path).toBe('caster.positionMm[2]');
    expect(validateDocument(mutate('caster', { kind: 'nodus', positionMm: [0, 0] })).errors[0]?.path).toBe('caster.positionMm');
    expect(validateDocument(mutate('caster', { kind: 'nodus', positionMm: [0, 0, 12] })).ok).toBe(true);
  });

  it('rejects duplicate and malformed text frames', () => {
    const f = { id: 'a', text: 't', positionMm: [0, 0], heightMm: 5, angleDeg: 0, anchor: 'start' };
    expect(validateDocument(mutate('layout.frames', [f, { ...f }])).errors[0]?.path).toBe('layout.frames[1].id');
    expect(validateDocument(mutate('layout.frames', [{ ...f, id: '' }])).errors[0]?.path).toBe('layout.frames[0].id');
    expect(validateDocument(mutate('layout.frames', [{ ...f, anchor: 'left' }])).errors[0]?.path).toBe('layout.frames[0].anchor');
    expect(validateDocument(mutate('layout.frames', [{ ...f, heightMm: 0 }])).errors[0]?.path).toBe('layout.frames[0].heightMm');
    expect(validateDocument(mutate('layout.frames', [7])).errors[0]?.path).toBe('layout.frames[0]');
    expect(validateDocument(mutate('layout.frames', [f])).ok).toBe(true);
  });

  it('rejects unknown schema and version with a clear message', () => {
    const d = base() as unknown as Record<string, unknown>;
    expect(validateDocument({ ...d, schema: 'other.dial' }).errors[0]).toMatchObject({ path: 'schema' });
    expect(validateDocument({ ...d, version: 2 }).errors[0]?.message).toMatch(/unsupported version 2/);
    expect(validateDocument({ ...d, version: 0 }).errors[0]).toMatchObject({ path: 'version' });
    expect(validateDocument({ ...d, version: '1' }).errors[0]).toMatchObject({ path: 'version' });
    const noSchema = { ...d };
    delete noSchema['schema'];
    expect(validateDocument(noSchema).errors[0]?.path).toBe('schema');
  });

  it('rejects non-objects at the root and in sections', () => {
    for (const v of [null, undefined, 0, 'x', [], true]) expect(validateDocument(v).ok).toBe(false);
    for (const key of ['meta', 'place', 'plane', 'outline', 'caster', 'time', 'lines', 'layout']) {
      expect(validateDocument(mutate(key, 5)).errors[0]?.path, key).toBe(key);
    }
    expect(validateDocument(mutate('lines.hours', 'x')).errors[0]?.path).toBe('lines.hours');
    expect(validateDocument(mutate('lines.furniture', 3)).errors[0]?.path).toBe('lines.furniture');
  });

  it('caps the number of reported errors', () => {
    const d = cloneJson(base()) as unknown as Record<string, unknown>;
    (d['layout'] as Record<string, unknown>)['frames'] = Array.from({ length: 500 }, () => 1);
    expect(validateDocument(d).errors.length).toBeLessThanOrEqual(100);
  });

  it('refuses oversized arrays without walking them', () => {
    const big = Array.from({ length: 1001 }, (_, i) => i % 24);
    expect(validateDocument(mutate('lines.analemmas.hours', big)).errors[0]?.path).toBe('lines.analemmas.hours');
  });

  it('never throws on arbitrary input', () => {
    fc.assert(fc.property(fc.anything({ withNullPrototype: true, withBigInt: true, withDate: true, withMap: true, withSet: true }), (x) => {
      const res = validateDocument(x);
      expect(res.ok).toBe(false);
    }), { numRuns: 500 });
  });

  it('never throws when a getter throws', () => {
    const evil = new Proxy({}, { get() { throw new Error('boom'); }, getPrototypeOf() { return Object.prototype; } });
    const res = validateDocument(evil);
    expect(res.ok).toBe(false);
  });

  it('is deterministic and ok matches errors', () => {
    fc.assert(fc.property(arbDocument, fc.boolean(), fc.anything(), (doc, corrupt, junk) => {
      const candidate = cloneJson(doc) as unknown as Record<string, unknown>;
      if (corrupt) candidate['place'] = junk;
      const a = validateDocument(candidate);
      expect(validateDocument(candidate)).toEqual(a);
      expect(a.ok).toBe(a.errors.length === 0);
    }), { numRuns: 100 });
  });
});
