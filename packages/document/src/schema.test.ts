import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { buildJsonSchema } from './jsonSchema.ts';
import { validateDocument } from './validate.ts';
import { gallery } from './gallery.ts';
import { createDocument, PRESET_IDS } from './presets.ts';
import { cloneJson } from './json.ts';
import { validateAgainst } from '../test/miniSchema.ts';
import { arbDocument, leafPaths } from '../test/arbitraries.ts';
import { setAt } from './paths.ts';

const file = JSON.parse(readFileSync(new URL('../schema/dial.schema.json', import.meta.url), 'utf8')) as Record<string, unknown>;

describe('D.1 JSON Schema file', () => {
  it('is exactly what buildJsonSchema() generates (run `pnpm --filter @adlucem/document schema` after a change)', () => {
    expect(file).toEqual(buildJsonSchema());
  });

  it('uses only keywords the mini validator implements', () => {
    expect(() => validateAgainst(file, createDocument({ preset: 'horizontal', place: { latitudeDeg: 1, longitudeDeg: 1, timeZone: 'UTC' }, epochYear: 2026 }))).not.toThrow();
  });

  it('accepts every gallery document and every preset', () => {
    for (const g of gallery) expect(validateAgainst(file, g.document), g.id).toEqual([]);
    for (const preset of PRESET_IDS) {
      const doc = createDocument({ preset, place: { latitudeDeg: -33.9, longitudeDeg: 18.4, timeZone: 'Africa/Johannesburg' }, epochYear: 2030 });
      expect(validateAgainst(file, doc), preset).toEqual([]);
    }
  });

  it('accepts whatever validateDocument accepts (property)', () => {
    fc.assert(fc.property(arbDocument, (doc) => {
      expect(validateDocument(doc).ok).toBe(true);
      expect(validateAgainst(file, doc)).toEqual([]);
    }), { numRuns: 300 });
  });

  it('rejects the single-field faults it can express', () => {
    const base = cloneJson(gallery[0]!.document) as unknown as Record<string, unknown>;
    const bad: [string, unknown][] = [
      ['place.latitudeDeg', 91],
      ['place.longitudeDeg', -181],
      ['place.timeZone', ''],
      ['place.timeZone', 'not a zone'],
      ['plane.tiltDeg', 181],
      ['plane.tiltDeg', -1],
      ['plane.normalAzimuthDeg', 361],
      ['outline.widthMm', 0],
      ['outline.centerMm', [1, 2, 3]],
      ['outline.kind', 'star'],
      ['caster.nodusAlongStyleMm', 0],
      ['caster.standOffMm', -1],
      ['caster.kind', 'laser'],
      ['time.epochYear', 2026.5],
      ['time.basis', 'solar'],
      ['lines.hours.stepMinutes', 7],
      ['lines.hours.firstHour', -1],
      ['lines.hours.lastHour', 25],
      ['lines.analemmas.hours', [25]],
      ['lines.declination.sets', ['weekly']],
      ['lines.declination.sets', [{ kind: 'date', month: 13, day: 1 }]],
      ['layout.language', 'pt'],
      ['layout.numerals.heightMm', -1],
      ['layout.border.offsetMm', -1],
      ['schema', 'other'],
      ['version', 2],
      ['meta.title', 4],
    ];
    for (const [path, value] of bad) {
      const doc = setAt(base, path, value);
      expect(validateAgainst(file, doc).length, path).toBeGreaterThan(0);
      expect(validateDocument(doc).ok, `validateDocument agrees on ${path}`).toBe(false);
    }
  });

  it('rejects a missing required property at every top-level section', () => {
    for (const key of ['schema', 'version', 'meta', 'place', 'plane', 'outline', 'caster', 'time', 'lines', 'layout']) {
      const doc = cloneJson(gallery[0]!.document) as unknown as Record<string, unknown>;
      delete doc[key];
      expect(validateAgainst(file, doc).length, key).toBeGreaterThan(0);
    }
  });

  it('for random single-leaf replacements, validateDocument accepting implies the schema accepting', () => {
    const doc = gallery[5]!.document;
    const paths = leafPaths(doc);
    fc.assert(fc.property(fc.constantFrom(...paths), fc.anything(), (path, value) => {
      let mutated: unknown;
      try {
        // the schema describes JSON text, so compare both after a JSON round trip (undefined properties vanish, NaN becomes null)
        mutated = JSON.parse(JSON.stringify(setAt(doc, path, value)));
      } catch {
        return;
      }
      if (validateDocument(mutated).ok) expect(validateAgainst(file, mutated)).toEqual([]);
    }), { numRuns: 300 });
  });
});
