/** Storage adapter and autosave. The adapter keeps tests and blocked-storage browsers working. */
import { deserializeDocument, serializeDocument, type DialDocument, type ValidationError } from '@adlucem/document';

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorage implements StorageAdapter {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

/** localStorage when it works (it throws in some private modes), otherwise memory. Writes that fail are dropped silently. */
export function createLocalStorageAdapter(): StorageAdapter {
  try {
    const ls = globalThis.localStorage;
    const probe = '__adlucem_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return {
      getItem: (k) => {
        try {
          return ls.getItem(k);
        } catch {
          return null;
        }
      },
      setItem: (k, v) => {
        try {
          ls.setItem(k, v);
        } catch {
          // quota exceeded or blocked: autosave is best effort
        }
      },
      removeItem: (k) => {
        try {
          ls.removeItem(k);
        } catch {
          // ignore
        }
      },
    };
  } catch {
    return new MemoryStorage();
  }
}

export const DOC_KEY = 'adlucem.doc.v1';
export const DOC_BACKUP_KEY = 'adlucem.doc.v1.rejected';
export const UI_KEY = 'adlucem.ui.v1';
/** Screen theme choice: light, dark or system. Names written by the retired looks are ignored when read (any value other than those three is). */
export const THEME_KEY = 'adlucem.theme';
/** Set once the introduction has been seen (or skipped): it is not offered again on its own. */
export const WELCOME_KEY = 'adlucem.welcome.v1';

/** Keys used before the rename of the software from Gnomon to AdLucem. They are read when the new key is missing, and never written. */
export const LEGACY_DOC_KEY = 'gnomon.doc.v1';
export const LEGACY_UI_KEY = 'gnomon.ui.v1';

/** Value under `key`, else the value under `legacyKey` (copied to `key` once, the old entry stays). */
export function readWithLegacy(storage: StorageAdapter, key: string, legacyKey: string): string | null {
  let value = storage.getItem(key);
  if (value !== null) return value;
  value = storage.getItem(legacyKey);
  if (value === null) return null;
  try {
    storage.setItem(key, value);
  } catch {
    // best effort: the value is still returned
  }
  return value;
}

export type RestoreResult = { ok: true; document: DialDocument } | { ok: false; reason: 'empty' } | { ok: false; reason: 'invalid'; errors: ValidationError[] };

/** Read the autosaved document. Garbage is validated away: it is kept under a backup key (never deleted) and reported. */
export function restoreDocument(storage: StorageAdapter): RestoreResult {
  let text: string | null;
  try {
    text = readWithLegacy(storage, DOC_KEY, LEGACY_DOC_KEY);
  } catch {
    text = null;
  }
  if (text === null) return { ok: false, reason: 'empty' };
  const res = deserializeDocument(text);
  if (res.ok) return { ok: true, document: res.document };
  try {
    storage.setItem(DOC_BACKUP_KEY, text.slice(0, 200_000));
    storage.removeItem(DOC_KEY);
    storage.removeItem(LEGACY_DOC_KEY);
  } catch {
    // ignore
  }
  return { ok: false, reason: 'invalid', errors: res.errors };
}

export interface Autosave {
  /** Write now (cancels a pending write). */
  flush(): void;
  dispose(): void;
}

/** Debounced autosave of the document held by `source`. */
export function attachAutosave(
  source: { subscribe(l: () => void): () => void; getDocument(): DialDocument },
  storage: StorageAdapter,
  delayMs = 400,
): Autosave {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const write = (): void => {
    timer = null;
    try {
      storage.setItem(DOC_KEY, serializeDocument(source.getDocument()));
    } catch {
      // non-finite numbers cannot occur in a validated document; ignore otherwise
    }
  };
  const unsub = source.subscribe(() => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(write, delayMs);
  });
  return {
    flush() {
      if (timer !== null) {
        clearTimeout(timer);
        write();
      }
    },
    dispose() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      unsub();
    },
  };
}

export interface UiPrefs {
  mode: 'guided' | 'expert';
  hiddenLayers: string[];
  presetId: string | null;
}

export function loadUiPrefs(storage: StorageAdapter): Partial<UiPrefs> {
  try {
    const raw = readWithLegacy(storage, UI_KEY, LEGACY_UI_KEY);
    if (!raw) return {};
    const o = JSON.parse(raw) as Record<string, unknown>;
    const out: Partial<UiPrefs> = {};
    if (o['mode'] === 'guided' || o['mode'] === 'expert') out.mode = o['mode'];
    if (Array.isArray(o['hiddenLayers']) && o['hiddenLayers'].every((x) => typeof x === 'string')) out.hiddenLayers = o['hiddenLayers'] as string[];
    if (typeof o['presetId'] === 'string' || o['presetId'] === null) out.presetId = o['presetId'] as string | null;
    return out;
  } catch {
    return {};
  }
}

export function saveUiPrefs(storage: StorageAdapter, prefs: UiPrefs): void {
  try {
    storage.setItem(UI_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

/** Prefixes of every key the application writes (current name and the name before the rename). */
const OWN_PREFIXES = ['adlucem.', 'gnomon.'];

/** Keys of this application in localStorage: the dial, its backup, the kept dials, the screen and language choices. */
export function ownStorageKeys(ls: Pick<Storage, 'length' | 'key'> | undefined = globalThis.localStorage): string[] {
  const keys: string[] = [];
  try {
    if (!ls) return keys;
    for (let i = 0; i < ls.length; i += 1) {
      const k = ls.key(i);
      if (k && OWN_PREFIXES.some((p) => k.startsWith(p))) keys.push(k);
    }
  } catch {
    // storage blocked: nothing to list
  }
  return keys;
}

/** Removes every key of this application from the browser. Returns the number removed. Nothing else on the site is touched. */
export function eraseOwnStorage(ls: Storage | undefined = globalThis.localStorage): number {
  const keys = ownStorageKeys(ls);
  let n = 0;
  for (const k of keys) {
    try {
      ls?.removeItem(k);
      n += 1;
    } catch {
      // ignore
    }
  }
  return n;
}
