/** Documents and share links made before the software was renamed from Gnomon to AdLucem must still open. The format identifier stays "gnomon.dial". */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deserializeDocument, serializeDocument } from './serialize.ts';
import { decodeShare } from './share.ts';

const fixture = (name: string): string => readFileSync(new URL(`../test/fixtures/${name}`, import.meta.url), 'utf8');

describe('files and links written under the former name Gnomon', () => {
  it('a .gnomon.json document from before the rename opens and keeps schema gnomon.dial version 1', () => {
    const text = fixture('pre-rename.gnomon.json');
    expect(text).toContain('"schema": "gnomon.dial"');
    const res = deserializeDocument(text);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.document.schema).toBe('gnomon.dial');
      expect(res.document.version).toBe(1);
    }
  });
  it('a share link from before the rename decodes to the same document as the file', () => {
    const link = fixture('pre-rename.share.txt').trim();
    const shared = decodeShare(link);
    const file = deserializeDocument(fixture('pre-rename.gnomon.json'));
    expect(shared.ok).toBe(true);
    expect(file.ok).toBe(true);
    if (shared.ok && file.ok) expect(serializeDocument(shared.document)).toBe(serializeDocument(file.document));
  });
});
