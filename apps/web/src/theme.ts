/**
 * Screen theme: Light, Dark or System (default).
 *
 * The user's choice is kept in localStorage under adlucem.theme. The attribute data-theme on <html> always carries the RESOLVED theme
 * (light or dark), which is what tokens.css reads; System follows prefers-color-scheme live. The URL parameter ?theme=light|dark|system wins over
 * the stored choice and is not stored. The names of the retired looks (docs/DECISIONS.md, 2026-12-13) are ignored without error, like any other unknown value.
 * A theme only changes CSS custom properties: the drawing data and the exports (PDF, SVG, DXF) never read it.
 *
 * index.html carries a small inline script that sets data-theme before the first paint; keep it in step with detectChoice() and resolve().
 */
import { useSyncExternalStore } from 'react';
import { THEME_KEY } from './state/storage.ts';

export const THEME_CHOICES = ['light', 'dark', 'system'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export type ResolvedTheme = 'light' | 'dark';
export const THEME_STORAGE_KEY = THEME_KEY;
export const DEFAULT_THEME_CHOICE: ThemeChoice = 'system';

export interface ThemeState {
  choice: ThemeChoice;
  resolved: ResolvedTheme;
}
export interface UseTheme extends ThemeState {
  setChoice: (choice: ThemeChoice) => void;
}

export const isThemeChoice = (v: unknown): v is ThemeChoice => typeof v === 'string' && (THEME_CHOICES as readonly string[]).includes(v);

/** The ?theme= parameter wins over the stored choice; anything else (unknown names included) falls back to System. */
export function detectChoice(): ThemeChoice {
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? '').get('theme');
    if (isThemeChoice(q)) return q;
    const saved = globalThis.localStorage?.getItem(THEME_STORAGE_KEY);
    if (isThemeChoice(saved)) return saved;
  } catch {
    // storage blocked: use the default
  }
  return DEFAULT_THEME_CHOICE;
}

const MEDIA = '(prefers-color-scheme: dark)';
const systemQuery = (): MediaQueryList | null => (typeof globalThis.matchMedia === 'function' ? globalThis.matchMedia(MEDIA) : null);

export function resolve(choice: ThemeChoice, systemDark: boolean = systemQuery()?.matches ?? false): ResolvedTheme {
  return choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;
}

let state: ThemeState = { choice: DEFAULT_THEME_CHOICE, resolved: 'light' };
const listeners = new Set<() => void>();
let watching: MediaQueryList | null = null;

function applyToDocument(): void {
  const doc = globalThis.document;
  if (!doc) return;
  const root = doc.documentElement;
  root.setAttribute('data-theme', state.resolved);
  root.style.colorScheme = state.resolved;
  let meta = doc.querySelector('meta[name="color-scheme"]');
  if (!meta) {
    meta = doc.createElement('meta');
    meta.setAttribute('name', 'color-scheme');
    doc.head?.appendChild(meta);
  }
  meta.setAttribute('content', state.resolved);
}

function commit(next: ThemeState): void {
  const changed = next.choice !== state.choice || next.resolved !== state.resolved;
  if (changed) state = next;
  applyToDocument();
  if (changed) for (const l of [...listeners]) l();
}

function onSystemChange(e: MediaQueryListEvent): void {
  if (state.choice !== 'system') return;
  commit({ choice: 'system', resolved: resolve('system', e.matches) });
}

/** Reads the choice, applies it and starts following the system setting. Safe to call again (tests do). */
export function initTheme(): void {
  const choice = detectChoice();
  const q = systemQuery();
  if (watching && watching !== q) watching.removeEventListener?.('change', onSystemChange);
  if (q && watching !== q) q.addEventListener?.('change', onSystemChange);
  watching = q;
  commit({ choice, resolved: resolve(choice, q?.matches ?? false) });
}

export function getThemeState(): ThemeState {
  return state;
}

/** Sets and stores the choice. `persist = false` keeps it for this session only. */
export function setThemeChoice(choice: ThemeChoice, persist = true): void {
  if (!isThemeChoice(choice)) return;
  if (persist) {
    try {
      globalThis.localStorage?.setItem(THEME_STORAGE_KEY, choice);
    } catch {
      // not persisted: the choice still applies for this session
    }
  }
  commit({ choice, resolved: resolve(choice, systemQuery()?.matches ?? false) });
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** {choice, resolved, setChoice}. `resolved` is what is on screen; `choice` is what the user picked (System included). */
export function useTheme(): UseTheme {
  const s = useSyncExternalStore(subscribe, getThemeState, getThemeState);
  return { choice: s.choice, resolved: s.resolved, setChoice: setThemeChoice };
}

// Applied at import so the attribute is set before the first render, whichever module imports this first.
initTheme();
