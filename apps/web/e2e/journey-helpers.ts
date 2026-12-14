import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page, TestInfo } from '@playwright/test';
import type { DrawingIR } from '@adlucem/drawing';
import { en } from '../src/i18n/en.ts';
import { fr } from '../src/i18n/fr.ts';
import { enFoundation } from '../src/i18n/en.foundation.ts';
import { frFoundation } from '../src/i18n/fr.foundation.ts';
import { enShell } from '../src/i18n/en.shell.ts';
import { frShell } from '../src/i18n/fr.shell.ts';
import { enGuided } from '../src/i18n/en.guided.ts';
import { frGuided } from '../src/i18n/fr.guided.ts';
import { enDial } from '../src/i18n/en.dial.ts';
import { frDial } from '../src/i18n/fr.dial.ts';
import { es } from '../src/i18n/es.ts';
import { esFoundation } from '../src/i18n/es.foundation.ts';
import { esShell } from '../src/i18n/es.shell.ts';
import { esGuided } from '../src/i18n/es.guided.ts';
import { esDial } from '../src/i18n/es.dial.ts';
import { de } from '../src/i18n/de.ts';
import { deFoundation } from '../src/i18n/de.foundation.ts';
import { deShell } from '../src/i18n/de.shell.ts';
import { deGuided } from '../src/i18n/de.guided.ts';
import { deDial } from '../src/i18n/de.dial.ts';
import { it as itCore } from '../src/i18n/it.ts';
import { itFoundation } from '../src/i18n/it.foundation.ts';
import { itShell } from '../src/i18n/it.shell.ts';
import { itGuided } from '../src/i18n/it.guided.ts';
import { itDial } from '../src/i18n/it.dial.ts';
import { installCatalog } from '../src/modules/install/catalog.ts';
import { view3dCatalog } from '../src/modules/view3d/catalog.ts';
import { watchCatalog } from '../src/modules/watch/catalog.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const SCREENSHOTS = join(REPO, 'docs', 'screenshots');
export const ARTIFACTS = join(REPO, 'docs', 'gates', 'gate3-artifacts');

export const engineOf = (info: TestInfo): string => info.project.name;

export function artifactPath(engine: string, name: string): string {
  const dir = join(ARTIFACTS, engine);
  mkdirSync(dir, { recursive: true });
  return join(dir, name);
}

export function saveArtifact(engine: string, name: string, bytes: Uint8Array | string): string {
  const p = artifactPath(engine, name);
  writeFileSync(p, bytes);
  return p;
}

export async function endScreenshot(page: Page, journey: number, engine: string): Promise<void> {
  mkdirSync(SCREENSHOTS, { recursive: true });
  await page.screenshot({ path: join(SCREENSHOTS, `journey-${journey}-${engine}.png`) });
}

/** Click a download button and return the file the browser received. */
export async function download(page: Page, testId: string): Promise<{ name: string; bytes: Buffer }> {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()]);
  const path = await dl.path();
  return { name: dl.suggestedFilename(), bytes: readFileSync(path) };
}

/** Chromium prints GPU driver performance notes (software GL in headless runs) as console warnings; they are not application output. */
export const GL_DRIVER_NOTE = /GL Driver Message/;

/**
 * Console errors and uncaught exceptions, minus entries the caller lists as expected. Warnings do not fail a journey; they are
 * kept on the `warnings` property of the returned function so that a spec can report them.
 */
export function watchConsole(page: Page, ignore: RegExp[] = []): (() => string[]) & { warnings: string[] } {
  const errs: string[] = [];
  const warnings: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(`error: ${m.text()}`);
    else if (m.type() === 'warning' && !GL_DRIVER_NOTE.test(m.text())) warnings.push(m.text());
  });
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  return Object.assign(() => errs.filter((e) => !ignore.some((r) => r.test(e))), { warnings });
}

/** Parse "45.764 N" style entries typed by a person into the guided place step. */
export async function typePlace(page: Page, lat: string, lon: string, latLabel = 'Latitude', lonLabel = 'Longitude'): Promise<void> {
  await page.getByLabel(latLabel, { exact: true }).fill(lat);
  await page.getByLabel(lonLabel, { exact: true }).fill(lon);
}

type AdLucemWindow = { __adlucem: { store: { getRender(): { ir: DrawingIR }; getDocument(): unknown } } };

/** The Drawing IR the page draws and exports from. Needs the page to be opened with ?test=1 (read-only hook). */
export async function irOfPage(page: Page): Promise<DrawingIR> {
  return page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as AdLucemWindow).__adlucem.store.getRender().ir)));
}

export async function documentOfPage(page: Page): Promise<unknown> {
  return page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as AdLucemWindow).__adlucem.store.getDocument())));
}

export const PAPER_SELECT = '#paper';

// ----------------------------------------------------------------------------------------------------- language checks

const catalogue = {
  en: { ...en, ...enFoundation, ...enShell, ...enGuided, ...enDial, ...installCatalog.en, ...view3dCatalog.en, ...watchCatalog.en } as Record<string, string>,
  fr: { ...fr, ...frFoundation, ...frShell, ...frGuided, ...frDial, ...installCatalog.fr, ...view3dCatalog.fr, ...watchCatalog.fr } as Record<string, string>,
  es: { ...es, ...esFoundation, ...esShell, ...esGuided, ...esDial, ...installCatalog.es, ...view3dCatalog.es, ...watchCatalog.es } as Record<string, string>,
  de: { ...de, ...deFoundation, ...deShell, ...deGuided, ...deDial, ...installCatalog.de, ...view3dCatalog.de, ...watchCatalog.de } as Record<string, string>,
  it: { ...itCore, ...itFoundation, ...itShell, ...itGuided, ...itDial, ...installCatalog.it, ...view3dCatalog.it, ...watchCatalog.it } as Record<string, string>,
};

export const T = (lang: 'en' | 'fr' | 'es' | 'de' | 'it', key: string, vars: Record<string, string | number> = {}): string =>
  (catalogue[lang][key] ?? key).replace(/\{(\w+)\}/g, (m, n: string) => (n in vars ? String(vars[n]) : m));

/** Text the user can read or hear: text nodes, aria-label, title, placeholder, alt. The dial drawing itself (its numerals) is left out. */
export async function visibleUiStrings(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out = new Set<string>();
    const dial = document.querySelector('[data-testid="dial"]');
    const shown = (el: Element): boolean => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        if ((e as HTMLElement).hidden) return false;
      }
      return true;
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || (dial && dial.contains(el)) || ['SCRIPT', 'STYLE', 'OPTION'].includes(el.tagName) || !shown(el)) continue;
      const t = (n.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (t) out.add(t);
    }
    // option elements are visible when their select is
    for (const o of document.querySelectorAll('option')) {
      if (o.parentElement && shown(o.parentElement)) {
        const t = (o.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (t) out.add(t);
      }
    }
    for (const el of document.querySelectorAll('[aria-label], [title], [placeholder], [alt]')) {
      if ((dial && dial.contains(el)) || !shown(el)) continue;
      for (const a of ['aria-label', 'title', 'placeholder', 'alt']) {
        const v = el.getAttribute(a);
        if (v && v.trim()) out.add(v.replace(/\s+/g, ' ').trim());
      }
    }
    return [...out];
  });
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Visible strings are read with runs of white space (no-break and narrow no-break spaces included) collapsed to one space, so catalogue values are compared the same way. */
const flat = (s: string): string => s.replace(/\s+/g, ' ');

/**
 * English catalogue values (with their {placeholders} as wildcards) that differ from the French value of the same key.
 * A string of 10 characters or more is looked for anywhere in a text, a shorter one only as a whole text.
 */
export function englishPatterns(lang: 'fr' | 'es' | 'de' | 'it' = 'fr'): { key: string; en: string; whole: RegExp; part: RegExp | null }[] {
  const out: { key: string; en: string; whole: RegExp; part: RegExp | null }[] = [];
  for (const [key, raw] of Object.entries(catalogue.en)) {
    const value = flat(raw);
    if (flat(catalogue[lang][key] ?? '') === value) continue;
    const pat = value.split(/\{\w+\}/).map(escapeRe).join('.+?');
    out.push({ key, en: value, whole: new RegExp(`^${pat}$`), part: value.replace(/\{\w+\}/g, '').trim().length >= 10 ? new RegExp(pat) : null });
  }
  return out;
}

const PATTERNS = englishPatterns();
const PATTERNS_BY = { fr: PATTERNS, es: englishPatterns('es'), de: englishPatterns('de'), it: englishPatterns('it') } as const;
const wholeOf = (lang: 'fr' | 'es' | 'de' | 'it'): RegExp[] => Object.values(catalogue[lang]).map((v) => new RegExp(`^${flat(v).split(/\{\w+\}/).map(escapeRe).join('.+?')}$`));
const FRENCH_WHOLE = wholeOf('fr');
const WHOLE_BY = { fr: FRENCH_WHOLE, es: wholeOf('es'), de: wholeOf('de'), it: wholeOf('it') } as const;

/** Visible strings that are an English catalogue string where the French catalogue has a different one. A text that is a French catalogue value is French. */
export function englishLeaks(strings: string[], lang: 'fr' | 'es' | 'de' | 'it' = 'fr'): string[] {
  const leaks: string[] = [];
  const whole = WHOLE_BY[lang];
  const patterns = PATTERNS_BY[lang];
  for (const s of strings) {
    if (whole.some((r) => r.test(s))) continue;
    for (const p of patterns) {
      if (p.whole.test(s) || (p.part && p.part.test(s))) {
        leaks.push(`${JSON.stringify(s)} is the English text of ${p.key}`);
        break;
      }
    }
  }
  return leaks;
}
