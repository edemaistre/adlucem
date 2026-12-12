import { DOCUMENT_SCHEMA, DOCUMENT_VERSION } from './types.ts';
import type { DialDocument } from './types.ts';
import { canonicalJson, cloneJson, isPlainObject } from './json.ts';
import { validateDocument } from './validate.ts';
import type { ValidationError } from './validate.ts';

/** Top-level keys written first in every serialised document. */
const TOP_FIRST = ['schema', 'version'] as const;

/** Largest document text accepted by {@link deserializeDocument}: 4 MiB of UTF-16 code units. */
export const MAX_DOCUMENT_TEXT_LENGTH = 4 * 1024 * 1024;

/**
 * Canonical JSON text of a document: `schema` and `version` first, every other key in code unit
 * order, so equal documents give identical text whatever their property order. `pretty` indents with
 * two spaces (files); the default is the minified form (links). Does not validate: use
 * {@link validateDocument} first when the input is untrusted. Throws TypeError on non-finite numbers.
 */
export function serializeDocument(doc: DialDocument, options: { pretty?: boolean } = {}): string {
  return canonicalJson(doc, { topLevelFirst: TOP_FIRST, ...(options.pretty ? { indent: 2 } : {}) });
}

export type MigrationResult = { ok: true; document: DialDocument; fromVersion: number; migrated: boolean } | { ok: false; errors: ValidationError[] };
export type DeserializeResult = { ok: true; document: DialDocument; fromVersion: number; migrated: boolean } | { ok: false; errors: ValidationError[] };

/** One migration step: takes a document of version `v` and returns the document of version `v + 1`. */
export type MigrationStep = (doc: Record<string, unknown>) => Record<string, unknown>;

/**
 * Registry of migration steps keyed by the version they start from. Empty today: version 1 is the
 * only version. To add version 2, add `1: (doc) => ({ ...doc, version: 2, ... })` here, raise
 * DOCUMENT_VERSION, and extend the validator.
 */
export const MIGRATIONS: Readonly<Record<number, MigrationStep>> = {};

export type RawMigrationResult = { ok: true; document: Record<string, unknown>; fromVersion: number; migrated: boolean } | { ok: false; errors: ValidationError[] };

const fail = (path: string, message: string): { ok: false; errors: ValidationError[] } => ({ ok: false, errors: [{ path, message }] });

/**
 * Bring a raw document up to `currentVersion` by running the registered steps in order. Does not
 * validate the result. Exposed with its registry and target so the mechanism can be tested with
 * a synthetic registry; applications call {@link migrateDocument}.
 */
export function migrateRaw(
  input: unknown,
  registry: Readonly<Record<number, MigrationStep>> = MIGRATIONS,
  currentVersion: number = DOCUMENT_VERSION,
): RawMigrationResult {
  if (!isPlainObject(input)) return fail('', 'a document must be a JSON object');
  if (input['schema'] !== DOCUMENT_SCHEMA) return fail('schema', `must be "${DOCUMENT_SCHEMA}", got ${JSON.stringify(input['schema'] ?? null)}`);
  const version = input['version'];
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return fail('version', `must be a positive integer, got ${JSON.stringify(version ?? null)}`);
  }
  if (version > currentVersion) {
    return fail('version', `document version ${version} is newer than the version ${currentVersion} this build supports; open it with a newer release`);
  }
  let doc: Record<string, unknown>;
  try {
    doc = cloneJson(input);
  } catch (e) {
    return fail('', `document cannot be read: ${e instanceof Error ? e.message : String(e)}`);
  }
  let v = version;
  while (v < currentVersion) {
    const step = registry[v];
    if (!step) return fail('version', `no migration from version ${v} to ${v + 1}`);
    try {
      doc = step(doc);
    } catch (e) {
      return fail('', `migration from version ${v} failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    v++;
    if (!isPlainObject(doc) || doc['version'] !== v) return fail('version', `migration from version ${v - 1} did not produce version ${v}`);
  }
  return { ok: true, document: doc, fromVersion: version, migrated: version !== currentVersion };
}

/**
 * Migrate an unknown value to the current Dial Document version and validate it. Version 1 is the
 * only version today, so a valid version 1 document comes back unchanged (as a copy). Future
 * versions and unknown schemas are rejected with an explanatory error.
 */
export function migrateDocument(input: unknown): MigrationResult {
  const raw = migrateRaw(input);
  if (!raw.ok) return raw;
  const v = validateDocument(raw.document);
  if (!v.ok) return { ok: false, errors: v.errors };
  return { ok: true, document: raw.document as unknown as DialDocument, fromVersion: raw.fromVersion, migrated: raw.migrated };
}

/** Parse, migrate and validate a document text. Never throws. */
export function deserializeDocument(text: unknown): DeserializeResult {
  if (typeof text !== 'string') return fail('', 'document text must be a string');
  if (text.length > MAX_DOCUMENT_TEXT_LENGTH) return fail('', `document text is larger than ${MAX_DOCUMENT_TEXT_LENGTH} characters`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return fail('', `not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  return migrateDocument(parsed);
}
