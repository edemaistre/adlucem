/**
 * lines.hours.hideOutsideSolstices (optional boolean, absent means false): type, validation, JSON schema, serialisation, share link,
 * undo/redo path commands, and that documents and share links written before the field existed still open unchanged.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateDocument } from './validate.ts';
import { createDocument, PRESET_IDS } from './presets.ts';
import { gallery } from './gallery.ts';
import { cloneJson } from './json.ts';
import { buildJsonSchema } from './jsonSchema.ts';
import { deserializeDocument, serializeDocument } from './serialize.ts';
import { decodeShare, encodeShare } from './share.ts';
import { History } from './history.ts';
import { setPath } from './history.ts';
import type { DialDocument } from './types.ts';

const base = (): DialDocument => createDocument({ preset: 'horizontal', place: { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' }, epochYear: 2026 });
const fixture = (name: string): string => readFileSync(new URL(`../test/fixtures/${name}`, import.meta.url), 'utf8');

describe('hideOutsideSolstices: default and absence', () => {
  it('no preset and no gallery document carries the field: absent means false, so every file and export stays as it was', () => {
    for (const preset of PRESET_IDS) {
      const d = createDocument({ preset, place: { latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' }, epochYear: 2026 });
      expect('hideOutsideSolstices' in d.lines.hours, preset).toBe(false);
    }
    for (const g of gallery) expect('hideOutsideSolstices' in g.document.lines.hours, g.id).toBe(false);
  });
});

describe('hideOutsideSolstices: validation', () => {
  it('accepts true, false and absent', () => {
    for (const v of [true, false, undefined]) {
      const d = base();
      if (v !== undefined) d.lines.hours.hideOutsideSolstices = v;
      expect(validateDocument(d).errors, String(v)).toEqual([]);
    }
  });
  it('rejects anything that is not a boolean, at the path of the field', () => {
    for (const v of ['yes', 1, 0, null, {}, []]) {
      const d = cloneJson(base()) as unknown as { lines: { hours: Record<string, unknown> } };
      d.lines.hours['hideOutsideSolstices'] = v;
      const res = validateDocument(d);
      expect(res.ok, JSON.stringify(v)).toBe(false);
      expect(res.errors.some((e) => e.path === 'lines.hours.hideOutsideSolstices'), JSON.stringify(v)).toBe(true);
    }
  });
});

describe('hideOutsideSolstices: JSON schema', () => {
  it('is an optional boolean of lines.hours', () => {
    const lines = (buildJsonSchema()['$defs'] as Record<string, { properties: Record<string, { properties: Record<string, unknown>; required: string[] }> }>)['lines']!;
    const hours = lines.properties.hours;
    expect(hours.properties.hideOutsideSolstices).toEqual({ type: 'boolean' });
    expect(hours.required).not.toContain('hideOutsideSolstices');
    expect(hours.required).toEqual(['enabled', 'firstHour', 'lastHour', 'stepMinutes', 'longitudeCorrected']);
  });
});

describe('hideOutsideSolstices: file, link, commands', () => {
  it('survives a serialise and deserialise round trip, true and false', () => {
    for (const v of [true, false]) {
      const d = base();
      d.lines.hours.hideOutsideSolstices = v;
      const res = deserializeDocument(serializeDocument(d));
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.document.lines.hours.hideOutsideSolstices).toBe(v);
    }
  });
  it('survives a share link round trip, and an absent field stays absent', () => {
    const d = base();
    d.lines.hours.hideOutsideSolstices = true;
    const back = decodeShare(encodeShare(d));
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.document).toEqual(d);
    const plain = decodeShare(encodeShare(base()));
    expect(plain.ok).toBe(true);
    if (plain.ok) expect('hideOutsideSolstices' in plain.document.lines.hours).toBe(false);
  });
  it('is set, undone and redone through the command history', () => {
    const h = new History<DialDocument>(base(), { validate: validateDocument });
    expect(h.apply(setPath('lines.hours.hideOutsideSolstices', true))).toBe(true);
    expect(h.state.lines.hours.hideOutsideSolstices).toBe(true);
    h.undo();
    expect(h.state.lines.hours.hideOutsideSolstices).toBeUndefined();
    h.redo();
    expect(h.state.lines.hours.hideOutsideSolstices).toBe(true);
  });
  it('a document and a share link written before the field existed open as before, with the option off', () => {
    const file = deserializeDocument(fixture('pre-rename.gnomon.json'));
    const link = decodeShare(fixture('pre-rename.share.txt').trim());
    expect(file.ok && link.ok).toBe(true);
    if (file.ok && link.ok) {
      expect('hideOutsideSolstices' in file.document.lines.hours).toBe(false);
      expect(serializeDocument(link.document)).toBe(serializeDocument(file.document));
    }
  });
});
