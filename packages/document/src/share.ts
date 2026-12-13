import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import type { DialDocument } from './types.ts';
import { migrateDocument, serializeDocument } from './serialize.ts';
import type { ValidationError } from './validate.ts';

/** Prefix of every share string: format "g" (AdLucem share), codec version 1. */
export const SHARE_PREFIX = 'g1.';
/** Longest share string {@link decodeShare} reads, in characters. */
export const MAX_SHARE_CHARS = 32_768;
/** Largest decompressed JSON {@link decodeShare} accepts, in bytes (guards against decompression bombs). */
export const MAX_SHARE_JSON_BYTES = 262_144;

export interface ShareSize {
  /** Minified canonical JSON, UTF-8 bytes. */
  jsonBytes: number;
  /** Deflated payload plus the 4 byte checksum. */
  compressedBytes: number;
  /** Length of the share string, prefix included: what goes in the URL fragment. */
  chars: number;
}

export interface EncodedShare extends ShareSize {
  /** The share string. */
  data: string;
  /** True when `chars` exceeds MAX_SHARE_CHARS, so {@link decodeShare} would refuse it. */
  tooLong: boolean;
}

export type ShareErrorCode = 'not-a-string' | 'too-long' | 'bad-prefix' | 'bad-base64' | 'too-short' | 'bad-checksum' | 'inflate-failed' | 'too-large' | 'bad-json' | 'invalid-document';

export interface ShareError {
  code: ShareErrorCode;
  message: string;
  /** Validation errors when `code` is `invalid-document`. */
  errors?: ValidationError[];
}

export type ShareDecodeResult = { ok: true; document: DialDocument; size: ShareSize } | { ok: false; error: ShareError };

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_INDEX: Int16Array = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
  return t;
})();

/** Base64url without padding (RFC 4648 section 5). */
export function base64urlEncode(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + B64[n & 63]!;
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i]! << 16;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
  } else if (rest === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]!;
  }
  return out;
}

/** Strict inverse of {@link base64urlEncode}: returns null on any character outside the alphabet, bad length or non-zero trailing bits. */
export function base64urlDecode(text: string): Uint8Array | null {
  const n = text.length;
  if (n % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((n * 3) / 4));
  let o = 0;
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < n; i++) {
    const code = text.charCodeAt(i);
    const v = code < 128 ? B64_INDEX[code]! : -1;
    if (v < 0) return null;
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xff;
      acc &= (1 << bits) - 1;
    }
  }
  if (acc !== 0) return null;
  return out;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]!) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/**
 * Encode a document for a URL fragment: minified canonical JSON, raw deflate (level 9), a 4 byte
 * Adler-32 of the JSON, base64url, prefix "g1.". Deterministic. The document is not validated here.
 */
export function encodeShareDetailed(doc: DialDocument): EncodedShare {
  const json = strToU8(serializeDocument(doc));
  const deflated = deflateSync(json, { level: 9 });
  const payload = new Uint8Array(deflated.length + 4);
  payload.set(deflated, 0);
  new DataView(payload.buffer).setUint32(deflated.length, adler32(json), false);
  const data = SHARE_PREFIX + base64urlEncode(payload);
  return { data, jsonBytes: json.length, compressedBytes: payload.length, chars: data.length, tooLong: data.length > MAX_SHARE_CHARS };
}

/** The share string for a document (see {@link encodeShareDetailed} for the sizes). */
export function encodeShare(doc: DialDocument): string {
  return encodeShareDetailed(doc).data;
}

const err = (code: ShareErrorCode, message: string, errors?: ValidationError[]): { ok: false; error: ShareError } => ({
  ok: false,
  error: errors ? { code, message, errors } : { code, message },
});

/**
 * Decode a share string (a leading "#" is ignored). Never throws: anything malformed, oversized or
 * invalid comes back as `{ ok: false, error }`. A successful result carries a validated document.
 */
export function decodeShare(input: unknown): ShareDecodeResult {
  try {
    if (typeof input !== 'string') return err('not-a-string', 'share data must be a string');
    const text = input.startsWith('#') ? input.slice(1) : input;
    if (text.length > MAX_SHARE_CHARS) return err('too-long', `share data is longer than ${MAX_SHARE_CHARS} characters`);
    if (!text.startsWith(SHARE_PREFIX)) return err('bad-prefix', `share data must start with "${SHARE_PREFIX}"`);
    const payload = base64urlDecode(text.slice(SHARE_PREFIX.length));
    if (!payload) return err('bad-base64', 'share data is not valid base64url');
    if (payload.length < 5) return err('too-short', 'share data is too short');
    const body = payload.subarray(0, payload.length - 4);
    const expected = new DataView(payload.buffer, payload.byteOffset + payload.length - 4, 4).getUint32(0, false);

    let json: Uint8Array;
    try {
      json = inflateSync(body, { out: new Uint8Array(MAX_SHARE_JSON_BYTES + 1) });
    } catch (e) {
      return err('inflate-failed', `share data cannot be decompressed: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (json.length > MAX_SHARE_JSON_BYTES) return err('too-large', `decompressed document is larger than ${MAX_SHARE_JSON_BYTES} bytes`);
    if (adler32(json) !== expected) return err('bad-checksum', 'share data is corrupted (checksum mismatch)');

    let parsed: unknown;
    try {
      parsed = JSON.parse(strFromU8(json));
    } catch (e) {
      return err('bad-json', `share data does not contain valid JSON: ${e instanceof Error ? e.message : String(e)}`);
    }
    const res = migrateDocument(parsed);
    if (!res.ok) return err('invalid-document', `the shared document is not valid: ${res.errors[0]?.path ?? ''} ${res.errors[0]?.message ?? ''}`.trim(), res.errors);
    return { ok: true, document: res.document, size: { jsonBytes: json.length, compressedBytes: payload.length, chars: text.length } };
  } catch (e) {
    return err('inflate-failed', `share data could not be read: ${e instanceof Error ? e.message : String(e)}`);
  }
}
