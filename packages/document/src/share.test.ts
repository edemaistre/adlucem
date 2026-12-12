import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { deflateSync } from 'fflate';
import {
  MAX_SHARE_CHARS,
  MAX_SHARE_JSON_BYTES,
  SHARE_PREFIX,
  base64urlDecode,
  base64urlEncode,
  decodeShare,
  encodeShare,
  encodeShareDetailed,
} from './share.ts';
import { gallery } from './gallery.ts';
import { cloneJson } from './json.ts';
import { serializeDocument } from './serialize.ts';
import { arbDocument } from '../test/arbitraries.ts';
import type { DialDocument } from './types.ts';

const doc = (): DialDocument => cloneJson(gallery[5]!.document);

/** Share string for arbitrary JSON text, built the same way encodeShare builds it, with a correct checksum. */
function shareOf(jsonText: string): string {
  const bytes = new TextEncoder().encode(jsonText);
  const deflated = deflateSync(bytes, { level: 9 });
  let a = 1;
  let b = 0;
  for (const x of bytes) {
    a = (a + x) % 65521;
    b = (b + a) % 65521;
  }
  const payload = new Uint8Array(deflated.length + 4);
  payload.set(deflated);
  new DataView(payload.buffer).setUint32(deflated.length, ((b << 16) | a) >>> 0, false);
  return SHARE_PREFIX + base64urlEncode(payload);
}

describe('base64url', () => {
  it('round trips every byte string and uses only URL-safe characters (property)', () => {
    fc.assert(fc.property(fc.uint8Array({ maxLength: 300 }), (bytes) => {
      const text = base64urlEncode(bytes);
      expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
      expect(base64urlDecode(text)).toEqual(bytes);
    }), { numRuns: 500 });
  });
  it('matches known vectors (RFC 4648 section 10, unpadded)', () => {
    const enc = (s: string): string => base64urlEncode(new TextEncoder().encode(s));
    expect([enc(''), enc('f'), enc('fo'), enc('foo'), enc('foob'), enc('fooba'), enc('foobar')]).toEqual(['', 'Zg', 'Zm8', 'Zm9v', 'Zm9vYg', 'Zm9vYmE', 'Zm9vYmFy']);
    expect(base64urlEncode(new Uint8Array([0xfb, 0xff, 0xbf]))).toBe('-_-_');
  });
  it('rejects padding, other alphabets, bad length and non-canonical trailing bits', () => {
    expect(base64urlDecode('Zg==')).toBeNull();
    expect(base64urlDecode('Zm9v+')).toBeNull();
    expect(base64urlDecode('Zm/v')).toBeNull();
    expect(base64urlDecode('Z')).toBeNull();
    expect(base64urlDecode('Zh')).toBeNull(); // trailing bits not zero
    expect(base64urlDecode('Zm9vé')).toBeNull();
    expect(base64urlDecode('')).toEqual(new Uint8Array(0));
  });
});

describe('D.6 share codec: round trip', () => {
  it('encodes to a prefixed base64url string that decodes to an equal, validated document', () => {
    const d = doc();
    const s = encodeShare(d);
    expect(s.startsWith(SHARE_PREFIX)).toBe(true);
    expect(s).toMatch(/^g1\.[A-Za-z0-9_-]+$/);
    const res = decodeShare(s);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.document).toEqual(d);
  });

  it('round trips arbitrary valid documents exactly (property)', () => {
    fc.assert(fc.property(arbDocument, (d) => {
      const res = decodeShare(encodeShare(d));
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.document).toEqual(d);
        expect(serializeDocument(res.document)).toBe(serializeDocument(d));
      }
    }), { numRuns: 400 });
  });

  it('is deterministic and independent of property order', () => {
    fc.assert(fc.property(arbDocument, (d) => {
      const reversed = Object.fromEntries(Object.entries(d).reverse()) as unknown as DialDocument;
      expect(encodeShare(d)).toBe(encodeShare(d));
      expect(encodeShare(reversed)).toBe(encodeShare(d));
    }), { numRuns: 100 });
  });

  it('reports the sizes, and compresses a typical document well below its JSON size', () => {
    const d = doc();
    const e = encodeShareDetailed(d);
    expect(e.data).toBe(encodeShare(d));
    expect(e.chars).toBe(e.data.length);
    expect(e.jsonBytes).toBe(new TextEncoder().encode(serializeDocument(d)).length);
    expect(e.compressedBytes).toBeLessThan(e.jsonBytes);
    expect(e.chars).toBeLessThan(e.jsonBytes);
    expect(e.tooLong).toBe(false);
    const res = decodeShare(e.data);
    expect(res.ok && res.size).toEqual({ jsonBytes: e.jsonBytes, compressedBytes: e.compressedBytes, chars: e.chars });
    for (const g of gallery) expect(encodeShareDetailed(g.document).chars, g.id).toBeLessThan(2000);
  });

  it('accepts a leading # as found in a URL fragment', () => {
    const d = doc();
    expect(decodeShare('#' + encodeShare(d)).ok).toBe(true);
  });

  it('flags a document whose share string would be refused', () => {
    const d = doc();
    // incompressible text frames push the string past the limit
    let x = 123456789; // seeded xorshift32, deterministic
    d.layout.frames = Array.from({ length: 500 }, (_, i) => ({
      id: `f${i}`,
      text: Array.from({ length: 100 }, () => ((x ^= x << 13), (x ^= x >>> 17), (x ^= x << 5), String.fromCharCode(33 + ((x >>> 0) % 90)))).join(''),
      positionMm: [0, 0],
      heightMm: 5,
      angleDeg: 0,
      anchor: 'start' as const,
    }));
    const e = encodeShareDetailed(d);
    expect(e.tooLong).toBe(true);
    expect(e.chars).toBeGreaterThan(MAX_SHARE_CHARS);
    const res = decodeShare(e.data);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('too-long');
  });
});

describe('D.6 share codec: garbage safety', () => {
  const code = (input: unknown): string => {
    const r = decodeShare(input);
    return r.ok ? 'ok' : r.error.code;
  };

  it('returns an error result, never throws, for non-strings and empty input', () => {
    for (const v of [undefined, null, 5, {}, [], true, Symbol('x'), () => 1]) expect(code(v)).toBe('not-a-string');
    expect(code('')).toBe('bad-prefix');
    expect(code('#')).toBe('bad-prefix');
    expect(code('g1.')).toBe('too-short');
    expect(code('g2.abcd')).toBe('bad-prefix');
  });

  it('rejects bad base64, short, corrupted and non-deflate payloads', () => {
    expect(code('g1.!!!!')).toBe('bad-base64');
    expect(code('g1.Zg==')).toBe('bad-base64');
    expect(code('g1.Zm9v')).toBe('too-short');
    expect(code('g1.' + base64urlEncode(new Uint8Array(40).fill(0xff)))).toMatch(/inflate-failed|bad-checksum/);
  });

  it('a flipped bit anywhere in a valid share string is rejected, or changes nothing (checksum, inflate or validation)', () => {
    const s = encodeShare(doc());
    const body = s.slice(SHARE_PREFIX.length);
    const bytes = base64urlDecode(body)!;
    const original = doc();
    let accepted = 0;
    for (let i = 0; i < bytes.length; i++) {
      const copy = bytes.slice();
      copy[i] = copy[i]! ^ 0x04;
      const res = decodeShare(SHARE_PREFIX + base64urlEncode(copy));
      if (res.ok) {
        // only a flip in the unused padding bits of the deflate stream can pass, and the document is then unchanged
        accepted++;
        expect(res.document).toEqual(original);
      }
    }
    expect(accepted).toBeLessThanOrEqual(2);
  });

  it('rejects any truncation of a valid share string', () => {
    const s = encodeShare(doc());
    for (let cut = SHARE_PREFIX.length; cut < s.length; cut += 7) expect(decodeShare(s.slice(0, cut)).ok, `cut at ${cut}`).toBe(false);
  });

  it('rejects text that is not JSON, JSON that is not a document, and invalid documents', () => {
    expect(code(shareOf('not json'))).toBe('bad-json');
    expect(code(shareOf('[]'))).toBe('invalid-document');
    expect(code(shareOf('{"schema":"gnomon.dial","version":2}'))).toBe('invalid-document');
    const bad = doc();
    bad.place.latitudeDeg = 123;
    const res = decodeShare(shareOf(JSON.stringify(bad)));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('invalid-document');
      expect(res.error.errors?.[0]).toMatchObject({ path: 'place.latitudeDeg' });
      expect(res.error.message).toMatch(/place\.latitudeDeg/);
    }
    expect(code(shareOf(JSON.stringify(doc())))).toBe('ok');
  });

  it('refuses a decompression bomb without allocating its output', () => {
    const bomb = shareOf('{"schema":"gnomon.dial","version":1,"pad":"' + 'a'.repeat(3_000_000) + '"}');
    expect(bomb.length).toBeLessThan(MAX_SHARE_CHARS);
    expect(code(bomb)).toBe('too-large');
    const justOver = shareOf(' '.repeat(MAX_SHARE_JSON_BYTES + 1));
    expect(code(justOver)).toBe('too-large');
    const justUnder = shareOf(' '.repeat(MAX_SHARE_JSON_BYTES));
    expect(code(justUnder)).toBe('bad-json');
  });

  it('refuses input longer than the limit before decoding it', () => {
    expect(code('g1.' + 'A'.repeat(MAX_SHARE_CHARS))).toBe('too-long');
    expect(code('#g1.' + 'A'.repeat(MAX_SHARE_CHARS))).toBe('too-long');
  });

  it('never throws on random strings, random bytes behind a valid prefix, or mutated valid strings (fuzz)', () => {
    const valid = encodeShare(doc());
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string({ maxLength: 400 }),
          fc.string({ unit: 'binary', maxLength: 200 }),
          fc.uint8Array({ maxLength: 300 }).map((b) => SHARE_PREFIX + base64urlEncode(b)),
          fc.tuple(fc.nat(valid.length - 1), fc.constantFrom('A', 'z', '_', '-', '.', '=', '!', '0')).map(([i, c]) => valid.slice(0, i) + c + valid.slice(i + 1)),
          fc.tuple(fc.nat(valid.length), fc.nat(40)).map(([i, n]) => valid.slice(0, i) + valid.slice(i + n)),
          fc.nat(valid.length).map((i) => valid.slice(0, i)),
        ),
        (input) => {
          const res = decodeShare(input);
          if (res.ok) expect(res.document.schema).toBe('gnomon.dial');
          else expect(res.error.message.length).toBeGreaterThan(0);
        },
      ),
      { numRuns: 2000 },
    );
  });

  it('every successful decode is a validated document', async () => {
    const { validateDocument } = await import('./validate.ts');
    fc.assert(fc.property(arbDocument, (d) => {
      const res = decodeShare(encodeShare(d));
      expect(res.ok && validateDocument(res.document).ok).toBe(true);
    }), { numRuns: 100 });
  });
});
