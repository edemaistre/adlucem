/** Visual themes. A theme is the attribute data-theme="<name>" on <html>; it only changes CSS custom properties and extra rules, never the drawing data or the exports. */
import { useSyncExternalStore } from 'react';

export const THEMES = ['default', 'drafting', 'stone', 'studio'] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_STORAGE_KEY = 'adlucem.theme';
/** Key used before the rename to AdLucem; read when the new key is missing. */
const LEGACY_THEME_STORAGE_KEY = 'gnomon.theme';

const isTheme = (v: string | null | undefined): v is Theme => !!v && (THEMES as readonly string[]).includes(v);

/** The query parameter ?theme=<name> wins over the stored choice; anything unknown falls back to the default look. */
export function detectTheme(): Theme {
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? '').get('theme');
    if (isTheme(q)) return q;
    const saved = globalThis.localStorage?.getItem(THEME_STORAGE_KEY) ?? globalThis.localStorage?.getItem(LEGACY_THEME_STORAGE_KEY);
    if (isTheme(saved)) return saved;
  } catch {
    // storage blocked: use the default look
  }
  return 'default';
}

let current: Theme = 'default';
const listeners = new Set<() => void>();

function apply(): void {
  globalThis.document?.documentElement.setAttribute('data-theme', current);
}

export function initTheme(): void {
  current = detectTheme();
  apply();
}

export function getTheme(): Theme {
  return current;
}

export function setTheme(theme: Theme, persist = true): void {
  if (theme === current) return;
  current = theme;
  if (persist) {
    try {
      globalThis.localStorage?.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // not persisted: the choice still applies for this session
    }
  }
  apply();
  for (const l of [...listeners]) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, () => current, () => current);
}

// Applied at import so the attribute is set before the first render, whichever module imports this first.
initTheme();
