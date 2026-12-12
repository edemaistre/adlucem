import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { MIGRATIONS, MAX_DOCUMENT_TEXT_LENGTH, deserializeDocument, migrateDocument, migrateRaw, serializeDocument } from './serialize.ts';
import type { MigrationStep } from './serialize.ts';
import { gallery } from './gallery.ts';
import { cloneJson } from './json.ts';
import { arbDocument } from '../test/arbitraries.ts';
import type { DialDocument } from './types.ts';

const doc = (): DialDocument => cloneJson(gallery[0]!.document);

/** Rebuild a value with its object keys in reverse order, at every depth. */
const reverseKeys = (x: unknown): unknown =>
  Array.isArray(x) ? x.map(reverseKeys) : typeof x === 'object' && x !== null ? Object.fromEntries(Object.entries(x).reverse().map(([k, v]) => [k, reverseKeys(v)])) : x;

describe('D.5 serialisation', () => {
  it('writes schema and version first, then keys in code unit order, minified', () => {
    const text = serializeDocument(doc());
    expect(text.startsWith('{"schema":"gnomon.dial","version":1,"caster":')).toBe(true);
    expect(text).not.toMatch(/\n| {2}/);
    const keys = Object.keys(JSON.parse(text) as object);
    expect(keys).toEqual(['schema', 'version', 'caster', 'layout', 'lines', 'meta', 'outline', 'place', 'plane', 'time']);
  });

  it('is independent of property order and of formatting: equal documents give identical text', () => {
    fc.assert(fc.property(arbDocument, (d) => {
      const a = serializeDocument(d);
      expect(serializeDocument(reverseKeys(d) as DialDocument)).toBe(a);
      expect(serializeDocument(JSON.parse(a) as DialDocument)).toBe(a);
    }), { numRuns: 200 });
  });

  it('round trips through deserializeDocument, minified and pretty (property)', () => {
    fc.assert(fc.property(arbDocument, fc.boolean(), (d, pretty) => {
      const text = serializeDocument(d, { pretty });
      const res = deserializeDocument(text);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.document).toEqual(d);
        expect(res.migrated).toBe(false);
        expect(res.fromVersion).toBe(1);
        expect(serializeDocument(res.document, { pretty })).toBe(text);
      }
    }), { numRuns: 300 });
  });

  it('pretty form is indented by two spaces and ends without trailing newline', () => {
    const text = serializeDocument(doc(), { pretty: true });
    expect(text.split('\n')[1]).toBe('  "schema": "gnomon.dial",');
    expect(text.endsWith('}')).toBe(true);
  });

  it('deserialize rejects bad text without throwing', () => {
    expect(deserializeDocument('{')).toMatchObject({ ok: false, errors: [{ path: '' }] });
    expect(deserializeDocument('')).toMatchObject({ ok: false });
    expect(deserializeDocument(5)).toMatchObject({ ok: false });
    expect(deserializeDocument(null)).toMatchObject({ ok: false });
    expect(deserializeDocument('[]')).toMatchObject({ ok: false });
    expect(deserializeDocument('x'.repeat(MAX_DOCUMENT_TEXT_LENGTH + 1))).toMatchObject({ ok: false });
    const invalid = doc();
    invalid.plane.tiltDeg = 999;
    const res = deserializeDocument(JSON.stringify(invalid));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors[0]).toMatchObject({ path: 'plane.tiltDeg' });
  });

  it('deserialize never throws on arbitrary text (property)', () => {
    fc.assert(fc.property(fc.oneof(fc.string(), fc.json(), fc.jsonValue().map((v) => JSON.stringify(v))), (t) => {
      const res = deserializeDocument(t);
      expect(typeof res.ok).toBe('boolean');
    }), { numRuns: 500 });
  });

  it('a deeply nested JSON text is rejected, not crashed on', () => {
    expect(deserializeDocument('['.repeat(100000) + ']'.repeat(100000)).ok).toBe(false);
    const deep = '{"schema":"gnomon.dial","version":1,"x":' + '['.repeat(500) + ']'.repeat(500) + '}';
    expect(deserializeDocument(deep).ok).toBe(false);
  });

  it('keeps unknown extra properties through a round trip', () => {
    const d = { ...doc(), future: { a: [1, 2] } };
    const res = deserializeDocument(serializeDocument(d as unknown as DialDocument));
    expect(res.ok && (res.document as unknown as Record<string, unknown>)['future']).toEqual({ a: [1, 2] });
  });
});

describe('D.5 migration', () => {
  it('version 1 is current: the registry is empty and a valid document comes back as an equal copy', () => {
    expect(Object.keys(MIGRATIONS)).toEqual([]);
    const d = doc();
    const res = migrateDocument(d);
    expect(res).toMatchObject({ ok: true, fromVersion: 1, migrated: false });
    if (res.ok) {
      expect(res.document).toEqual(d);
      expect(res.document).not.toBe(d);
    }
  });

  it('rejects future versions with a clear message', () => {
    const res = migrateDocument({ ...doc(), version: 2 });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors).toHaveLength(1);
      expect(res.errors[0]!.path).toBe('version');
      expect(res.errors[0]!.message).toMatch(/version 2 is newer than the version 1 this build supports/);
    }
    expect(migrateDocument({ ...doc(), version: 99 }).ok).toBe(false);
    expect(deserializeDocument(JSON.stringify({ ...doc(), version: 7 })).ok).toBe(false);
  });

  it('rejects unknown schema, bad versions and non-objects', () => {
    expect(migrateDocument({ ...doc(), schema: 'x' })).toMatchObject({ ok: false, errors: [{ path: 'schema' }] });
    for (const version of [0, -1, 1.5, '1', null, undefined, NaN]) expect(migrateDocument({ ...doc(), version })).toMatchObject({ ok: false, errors: [{ path: 'version' }] });
    for (const v of [null, 3, 'x', [], undefined]) expect(migrateDocument(v)).toMatchObject({ ok: false, errors: [{ path: '' }] });
  });

  it('rejects a version-1 document that fails validation', () => {
    const bad = doc();
    bad.place.latitudeDeg = 100;
    expect(migrateDocument(bad)).toMatchObject({ ok: false, errors: [{ path: 'place.latitudeDeg' }] });
  });

  it('runs a registry step by step up to the current version (synthetic registry)', () => {
    const registry: Record<number, MigrationStep> = {
      1: (d) => ({ ...d, version: 2, meta: { ...(d['meta'] as object), migratedFrom1: true } }),
      2: (d) => ({ ...d, version: 3, extra: 'v3' }),
    };
    const input = doc();
    const res = migrateRaw(input, registry, 3);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res).toMatchObject({ fromVersion: 1, migrated: true });
      expect(res.document['version']).toBe(3);
      expect(res.document['extra']).toBe('v3');
      expect((res.document['meta'] as Record<string, unknown>)['migratedFrom1']).toBe(true);
    }
    expect(input.version).toBe(1); // the input is not mutated
    const from2 = migrateRaw({ ...doc(), version: 2 }, registry, 3);
    expect(from2.ok && from2.fromVersion).toBe(2);
    expect(migrateRaw({ ...doc(), version: 4 }, registry, 3).ok).toBe(false);
  });

  it('reports a missing step, a failing step and a step that does not advance the version', () => {
    const missing = migrateRaw(doc(), { 2: (d) => d }, 3);
    expect(missing).toMatchObject({ ok: false, errors: [{ path: 'version', message: expect.stringMatching(/no migration from version 1 to 2/) }] });
    const failing = migrateRaw(doc(), { 1: () => { throw new Error('boom'); } }, 2);
    expect(failing).toMatchObject({ ok: false, errors: [{ message: expect.stringMatching(/migration from version 1 failed: boom/) }] });
    const stuck = migrateRaw(doc(), { 1: (d) => d }, 2);
    expect(stuck).toMatchObject({ ok: false, errors: [{ message: expect.stringMatching(/did not produce version 2/) }] });
    const notObject = migrateRaw(doc(), { 1: () => 5 as unknown as Record<string, unknown> }, 2);
    expect(notObject.ok).toBe(false);
  });

  it('a document too deeply nested to copy is rejected', () => {
    let deep: unknown = 1;
    for (let i = 0; i < 100; i++) deep = [deep];
    expect(migrateDocument({ ...doc(), deep })).toMatchObject({ ok: false, errors: [{ message: expect.stringMatching(/cannot be read/) }] });
  });
});
