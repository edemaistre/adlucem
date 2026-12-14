import { describe, expect, it } from 'vitest';
import { en } from './en.ts';
import { enFoundation } from './en.foundation.ts';
import { enShell } from './en.shell.ts';
import { enGuided } from './en.guided.ts';
import { enDial } from './en.dial.ts';
import { installCatalog } from '../modules/install/catalog.ts';
import { view3dCatalog } from '../modules/view3d/catalog.ts';
import { watchCatalog } from '../modules/watch/catalog.ts';

/**
 * Catalogues of the languages added after French (Spanish, German, Italian): same keys and same placeholders as English, no empty value,
 * no em dash. Each file is checked on its own so a missing file fails alone.
 */
const placeholders = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

function check(name: string, enTable: Record<string, string>, other: Record<string, string> | undefined): void {
  expect(other, `${name} is missing`).toBeDefined();
  const tr = other!;
  const missing = Object.keys(enTable).filter((k) => !(k in tr));
  const extra = Object.keys(tr).filter((k) => !(k in enTable));
  expect({ missing, extra }, name).toEqual({ missing: [], extra: [] });
  for (const [k, v] of Object.entries(enTable)) {
    expect(tr[k]!.trim().length, `${name}.${k} is empty`).toBeGreaterThan(0);
    expect(placeholders(tr[k]!), `${name}.${k} placeholders`).toEqual(placeholders(v));
    expect(tr[k]!.includes('—'), `${name}.${k} has an em dash`).toBe(false);
  }
}

const files = import.meta.glob<Record<string, Record<string, string>>>(['./es*.ts', './de*.ts', './it*.ts', '!./*.test.ts'], { eager: true });
const load = (file: string, name: string): Record<string, string> | undefined => files[`./${file}.ts`]?.[name];
const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

describe.each(['es', 'de', 'it'] as const)('%s catalogues', (lang) => {
  const C = cap(lang);
  it(`${lang}.ts (core)`, () => check(lang, en, load(lang, lang)));
  it(`${lang}.foundation.ts`, () => check(`${lang}Foundation`, enFoundation, load(`${lang}.foundation`, `${lang}Foundation`)));
  it(`${lang}.shell.ts`, () => check(`${lang}Shell`, enShell, load(`${lang}.shell`, `${lang}Shell`)));
  it(`${lang}.guided.ts`, () => check(`${lang}Guided`, enGuided, load(`${lang}.guided`, `${lang}Guided`)));
  it(`${lang}.dial.ts`, () => check(`${lang}Dial`, enDial, load(`${lang}.dial`, `${lang}Dial`)));
  it.each([['install', installCatalog], ['view3d', view3dCatalog], ['watch', watchCatalog]] as const)(`module catalogue %s has a ${lang} table`, (n, frag) => {
    check(`${n}.${lang}`, frag.en as Record<string, string>, (frag as unknown as Record<string, Record<string, string> | undefined>)[lang]);
  });
  void C;
});
