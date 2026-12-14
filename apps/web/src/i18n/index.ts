/** Tiny typed catalogue: English, French, Spanish, German and Italian, interpolation, plural helper, pseudo-locale, RTL flag. */
import { useSyncExternalStore } from 'react';
import { en } from './en.ts';
import { fr } from './fr.ts';
import { es } from './es.ts';
import { de } from './de.ts';
import { it as itTable } from './it.ts';
import { enFoundation } from './en.foundation.ts';
import { frFoundation } from './fr.foundation.ts';
import { esFoundation } from './es.foundation.ts';
import { deFoundation } from './de.foundation.ts';
import { itFoundation } from './it.foundation.ts';
import { enShell } from './en.shell.ts';
import { frShell } from './fr.shell.ts';
import { esShell } from './es.shell.ts';
import { deShell } from './de.shell.ts';
import { itShell } from './it.shell.ts';
import { enGuided } from './en.guided.ts';
import { frGuided } from './fr.guided.ts';
import { esGuided } from './es.guided.ts';
import { deGuided } from './de.guided.ts';
import { itGuided } from './it.guided.ts';
import { enDial } from './en.dial.ts';
import { frDial } from './fr.dial.ts';
import { esDial } from './es.dial.ts';
import { deDial } from './de.dial.ts';
import { itDial } from './it.dial.ts';
import { pseudoize } from './pseudo.ts';

export type Locale = 'en' | 'fr' | 'es' | 'de' | 'it' | 'en-XA';
/** Languages with a catalogue (the pseudo-locale is derived from English). */
export type CatalogLang = 'en' | 'fr' | 'es' | 'de' | 'it';
export type TKey = keyof typeof en;
export type TVars = Record<string, string | number>;
/** Translate a key. Unknown keys return the key itself so a gap is visible and never throws. */
export type TFunction = (key: string, vars?: TVars) => string;
export interface CatalogFragment {
  en: Record<string, string>;
  fr: Record<string, string>;
  es: Record<string, string>;
  de: Record<string, string>;
  it: Record<string, string>;
}

export const LOCALES: readonly Locale[] = ['en', 'fr', 'es', 'de', 'it', 'en-XA'];
/** Locales offered in the language switch; the pseudo-locale is reachable only by URL or test hook. */
export const PUBLIC_LOCALES: readonly Locale[] = ['en', 'fr', 'es', 'de', 'it'];
export const LOCALE_STORAGE_KEY = 'adlucem.locale';
/** Key used before the rename to AdLucem; read when the new key is missing. */
const LEGACY_LOCALE_STORAGE_KEY = 'gnomon.locale';

/**
 * Keys added by area live in their own files so that agents never edit the same file: foundation (base components, theme), shell, guided, dial.
 * Each pair must carry the same keys and none may collide with the core table (i18n.test.ts checks both).
 */
export const AREA_CATALOGS = {
  foundation: { en: enFoundation, fr: frFoundation, es: esFoundation, de: deFoundation, it: itFoundation },
  shell: { en: enShell, fr: frShell, es: esShell, de: deShell, it: itShell },
  guided: { en: enGuided, fr: frGuided, es: esGuided, de: deGuided, it: itGuided },
  dial: { en: enDial, fr: frDial, es: esDial, de: deDial, it: itDial },
} as const;

const dictionaries: Record<CatalogLang, Record<string, string>> = {
  en: { ...en, ...enFoundation, ...enShell, ...enGuided, ...enDial },
  fr: { ...fr, ...frFoundation, ...frShell, ...frGuided, ...frDial },
  es: { ...es, ...esFoundation, ...esShell, ...esGuided, ...esDial },
  de: { ...de, ...deFoundation, ...deShell, ...deGuided, ...deDial },
  it: { ...itTable, ...itFoundation, ...itShell, ...itGuided, ...itDial },
};
const pseudoCache = new Map<string, string>();

/** Merge a catalogue fragment exported by a module. Existing keys are kept (modules cannot override the core). */
export function registerCatalog(fragment: Partial<CatalogFragment> | undefined | null): void {
  if (!fragment) return;
  for (const lang of ['en', 'fr', 'es', 'de', 'it'] as const) {
    const src = fragment[lang];
    if (!src) continue;
    for (const [k, v] of Object.entries(src)) if (!(k in dictionaries[lang])) dictionaries[lang][k] = v;
  }
  pseudoCache.clear();
  emit();
}

/** All keys of the English dictionary, core plus modules. */
export function allKeys(lang: CatalogLang = 'en'): string[] {
  return Object.keys(dictionaries[lang]);
}

function interpolate(text: string, vars?: TVars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

function lookup(locale: Locale, key: string): string | undefined {
  if (locale === 'en-XA') {
    const hit = pseudoCache.get(key);
    if (hit !== undefined) return hit;
    const base = dictionaries.en[key];
    if (base === undefined) return undefined;
    const p = pseudoize(base);
    pseudoCache.set(key, p);
    return p;
  }
  return dictionaries[locale][key] ?? dictionaries.en[key];
}

export function translate(locale: Locale, key: string, vars?: TVars): string {
  const raw = lookup(locale, key);
  return raw === undefined ? key : interpolate(raw, vars);
}

/** Plural helper: picks `${key}.one`, `${key}.other` (and `.zero`, `.two`, `.few`, `.many` when present) by the plural rule of the locale. */
export function translatePlural(locale: Locale, key: string, count: number, vars?: TVars): string {
  const rule = new Intl.PluralRules(locale === 'en-XA' ? 'en' : locale).select(count);
  const candidates = [`${key}.${rule}`, `${key}.other`, key];
  for (const k of candidates) if (lookup(locale, k) !== undefined) return translate(locale, k, { count, ...vars });
  return key;
}

// ---- locale store

interface I18nState {
  locale: Locale;
  rtl: boolean;
}

const RTL_LOCALES = new Set<string>(['ar', 'he', 'fa', 'ur']);

function detectInitial(): Locale {
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? '').get('locale');
    if (q && (LOCALES as readonly string[]).includes(q)) return q as Locale;
    const saved = globalThis.localStorage?.getItem(LOCALE_STORAGE_KEY) ?? globalThis.localStorage?.getItem(LEGACY_LOCALE_STORAGE_KEY);
    if (saved && (LOCALES as readonly string[]).includes(saved)) return saved as Locale;
    const nav = (globalThis.navigator?.language ?? 'en').toLowerCase();
    if (nav.startsWith('fr')) return 'fr';
    if (nav.startsWith('es')) return 'es';
    if (nav.startsWith('de')) return 'de';
    if (nav.startsWith('it')) return 'it';
  } catch {
    // storage blocked: fall through to the default
  }
  return 'en';
}

let state: I18nState = { locale: 'en', rtl: false };
const listeners = new Set<() => void>();

function applyDocumentAttributes(): void {
  const el = globalThis.document?.documentElement;
  if (!el) return;
  el.lang = state.locale === 'en-XA' ? 'en' : state.locale;
  el.dir = state.rtl || RTL_LOCALES.has(state.locale) ? 'rtl' : 'ltr';
}

function emit(): void {
  applyDocumentAttributes();
  for (const l of [...listeners]) l();
}

export function initI18n(): void {
  state = { locale: detectInitial(), rtl: false };
  applyDocumentAttributes();
}

export function getLocale(): Locale {
  return state.locale;
}

export function setLocale(locale: Locale, persist = true): void {
  if (locale === state.locale) return;
  state = { ...state, locale };
  if (persist && locale !== 'en-XA') {
    try {
      globalThis.localStorage?.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // not persisted: the choice still applies for this session
    }
  }
  emit();
}

/** Test flag: mirror the layout (dir="rtl") whatever the locale. */
export function setRtl(rtl: boolean): void {
  if (rtl === state.rtl) return;
  state = { ...state, rtl };
  emit();
}

export function isRtl(): boolean {
  return state.rtl || RTL_LOCALES.has(state.locale);
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useI18nState(): I18nState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

const tCache = new Map<Locale, TFunction>();
export function makeT(locale: Locale): TFunction {
  let f = tCache.get(locale);
  if (!f) {
    f = (key, vars) => translate(locale, key, vars);
    tCache.set(locale, f);
  }
  return f;
}

/** The translate function for the current locale; changes identity when the locale changes. */
export function useT(): TFunction {
  const { locale } = useI18nState();
  return makeT(locale);
}

export function useLocale(): Locale {
  return useI18nState().locale;
}

/** Cached per catalogue size so module fragments merged later invalidate memoised callers. */
export function catalogueVersion(): number {
  return Object.keys(dictionaries.en).length;
}

/** Locale tag for Intl formatting. */
export function intlTag(locale: Locale): string {
  return locale === 'en-XA' ? 'en' : locale;
}
