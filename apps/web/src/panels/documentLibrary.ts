/**
 * Dials the person chose to keep in this browser (Documents dialog). One localStorage entry holds a list of copies, each the serialised
 * document. The autosave of the current dial is separate (state/storage.ts) and is not touched here. Nothing leaves the browser.
 */
import { deserializeDocument, serializeDocument, type DialDocument } from '@adlucem/document';
import type { StorageAdapter } from '../state/storage.ts';

export const LIBRARY_KEY = 'adlucem.library.v1';

export interface KeptDoc {
  id: string;
  name: string;
  savedAt: number;
  json: string;
}

export function readLibrary(storage: StorageAdapter): KeptDoc[] {
  try {
    const raw = storage.getItem(LIBRARY_KEY);
    if (!raw) return [];
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter((x): x is KeptDoc => !!x && typeof x === 'object' && typeof (x as KeptDoc).id === 'string' && typeof (x as KeptDoc).name === 'string' && typeof (x as KeptDoc).json === 'string' && typeof (x as KeptDoc).savedAt === 'number');
  } catch {
    return [];
  }
}

/** Writes the list and reads it back: false when the browser refused (quota, private mode). */
export function writeLibrary(storage: StorageAdapter, list: KeptDoc[]): boolean {
  const text = JSON.stringify(list);
  try {
    storage.setItem(LIBRARY_KEY, text);
  } catch {
    return false;
  }
  return storage.getItem(LIBRARY_KEY) === text;
}

let counter = 0;
export function newId(now: number): string {
  counter += 1;
  return `k${now.toString(36)}${counter.toString(36)}`;
}

/** The document with another title (rename and duplicate go through the document so the title printed on the sheet matches). */
export function withTitle(json: string, title: string): string | null {
  const r = deserializeDocument(json);
  if (!r.ok) return null;
  const doc: DialDocument = { ...r.document, meta: { ...r.document.meta, title } };
  return serializeDocument(doc, { pretty: false });
}

export function keep(list: KeptDoc[], doc: DialDocument, name: string, now: number): KeptDoc[] {
  const entry: KeptDoc = { id: newId(now), name, savedAt: now, json: serializeDocument({ ...doc, meta: { ...doc.meta, title: name } }, { pretty: false }) };
  return [entry, ...list];
}

export function rename(list: KeptDoc[], id: string, name: string): KeptDoc[] {
  return list.map((d) => {
    if (d.id !== id) return d;
    const json = withTitle(d.json, name);
    return json ? { ...d, name, json } : d;
  });
}

export function duplicate(list: KeptDoc[], id: string, copyName: string, now: number): KeptDoc[] {
  const src = list.find((d) => d.id === id);
  if (!src) return list;
  const json = withTitle(src.json, copyName);
  if (!json) return list;
  const idx = list.indexOf(src);
  return [...list.slice(0, idx + 1), { id: newId(now), name: copyName, savedAt: now, json }, ...list.slice(idx + 1)];
}

export function remove(list: KeptDoc[], id: string): KeptDoc[] {
  return list.filter((d) => d.id !== id);
}
