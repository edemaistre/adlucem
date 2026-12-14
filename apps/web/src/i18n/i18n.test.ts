// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { beforeEach, describe, expect, it } from 'vitest';
import { en } from './en.ts';
import { fr } from './fr.ts';
import { AREA_CATALOGS, allKeys, getLocale, initI18n, isRtl, makeT, registerCatalog, setLocale, setRtl, translate, translatePlural } from './index.ts';
import { pseudoize } from './pseudo.ts';
import { installCatalog } from '../modules/install/catalog.ts';
import { view3dCatalog } from '../modules/view3d/catalog.ts';
import { watchCatalog } from '../modules/watch/catalog.ts';
import { IDENTICAL_KEY_ALLOWLIST, englishLookingFrench, frIdenticalToEnglish, looksEnglish } from '../../e2e/language-check.ts';

const SRC = join(process.cwd(), 'apps/web/src');
/** Core table plus the per-area files (foundation, shell, guided, dial): every key a component may use statically. */
const AREA_EN = Object.assign({}, ...Object.values(AREA_CATALOGS).map((c) => c.en)) as Record<string, string>;
const AREA_FR = Object.assign({}, ...Object.values(AREA_CATALOGS).map((c) => c.fr)) as Record<string, string>;
const known = { ...en, ...AREA_EN } as Record<string, string>;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === 'modules' || name === 'testing') continue;
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}
const files = walk(SRC);
const placeholders = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

describe('catalogue', () => {
  it('English and French have exactly the same keys', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
  });
  it('no empty strings, no em dashes', () => {
    for (const [lang, dict] of [['en', en], ['fr', fr]] as const) {
      for (const [k, v] of Object.entries(dict)) {
        expect(v.trim().length, `${lang}.${k}`).toBeGreaterThan(0);
        expect(v.includes('—'), `${lang}.${k} has an em dash`).toBe(false);
      }
    }
  });
  it('French keeps the same placeholders as English', () => {
    for (const k of Object.keys(en) as (keyof typeof en)[]) expect(placeholders(fr[k]), k).toEqual(placeholders(en[k]));
  });
  it('every static t("key") used in the source exists', () => {
    const missing: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/\bt\(\s*'([^']+)'/g)) if (!(m[1]! in known)) missing.push(`${relative(SRC, f)}: ${m[1]}`);
      for (const m of text.matchAll(/(?:label|help|titleKey)=\{?\s*t\(\s*'([^']+)'/g)) if (!(m[1]! in known)) missing.push(`${relative(SRC, f)}: ${m[1]}`);
    }
    expect(missing).toEqual([]);
  });
  it('dynamic key families exist', () => {
    const families: [string, string[]][] = [
      ['layer.', ['hours', 'declination', 'analemma', 'furniture', 'construction', 'text', 'cut', 'engrave']],
      ['basis.', ['apparent', 'mean', 'civil']],
      ['help.basis.', ['apparent', 'mean', 'civil']],
      ['outline.', ['rect', 'circle', 'ellipse', 'polygon']],
      ['caster.', ['polarStyle', 'perpendicular', 'nodus']],
      ['help.caster.', ['polarStyle', 'perpendicular', 'nodus']],
      ['declset.', ['solstices', 'equinoxes', 'zodiac', 'months']],
      ['branches.', ['full', 'halfYear']],
      ['numerals.', ['arabic', 'roman']],
      ['anchor.', ['start', 'middle', 'end']],
      ['lang.', ['en', 'fr', 'es', 'de', 'it']],
      ['theme.', ['label', 'light', 'dark', 'system']],
      ['expert.tab.', ['place', 'plane', 'outline', 'caster', 'time', 'lines', 'layout', 'exports']],
      ['guided.step.', ['place', 'wall', 'size', 'lines', 'gnomon', 'preview', 'export']],
      ['guided.intro.', ['place', 'wall', 'size', 'lines', 'gnomon', 'preview', 'export']],
      ['preset.help.', ['horizontal', 'verticalDirect', 'verticalDeclining', 'inclinedDeclining', 'polar', 'equatorial', 'meridian']],
      ['view.tab.', ['2d', '3d', 'watch']],
      ['export.', ['portrait', 'landscape']],
      ['prov.reads.', ['styleEdge', 'nodus']],
      ['compass.', ['N', 'E', 'S', 'W']],
    ];
    const missing: string[] = [];
    for (const [prefix, names] of families) for (const n of names) if (!((prefix + n) in known)) missing.push(prefix + n);
    for (const reason of ['empty', 'format', 'range', 'axis']) for (const ax of ['lat', 'lon']) if (!(`error.coord.${reason}.${ax}` in en)) missing.push(`error.coord.${reason}.${ax}`);
    expect(missing).toEqual([]);
  });
  it('every document field path used as a label has a catalogue entry', () => {
    const paths = [...new Set(files.filter((f) => f.endsWith('ExpertPanel.tsx') || f.endsWith('GuidedFlow.tsx')).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/path="([a-zA-Z.[\]0-9]+)"/g)].map((m) => m[1]!)))];
    const missing = paths.map((p) => `f.${p.replace(/\[\d+\](?=\.|\[)/g, '')}`).filter((k) => !(k in known));
    expect(missing).toEqual([]);
  });
  it('the retired looks have no key left', () => {
    expect(Object.keys(known).filter((k) => /^theme\.(default|draft\w+|sto\w+|stu\w+)$/.test(k))).toEqual([]);
  });
});

describe('area catalogues (foundation, shell, guided, dial)', () => {
  it.each(Object.entries(AREA_CATALOGS))('%s has the same keys in English and French, the same placeholders, and no collision with the core', (_n, pair) => {
    expect(Object.keys(pair.fr).sort()).toEqual(Object.keys(pair.en).sort());
    for (const [k, v] of Object.entries(pair.en)) {
      expect(k in en, `${k} collides with a core key`).toBe(false);
      expect(placeholders(pair.fr[k]!), k).toEqual(placeholders(v));
      expect(v.trim().length, `en.${k}`).toBeGreaterThan(0);
      expect(pair.fr[k]!.trim().length, `fr.${k}`).toBeGreaterThan(0);
      expect(v.includes('—') || pair.fr[k]!.includes('—'), `${k} has an em dash`).toBe(false);
    }
  });
  it('no key is defined in two area files', () => {
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const [name, pair] of Object.entries(AREA_CATALOGS)) for (const k of Object.keys(pair.en)) {
        if (seen.has(k)) dupes.push(`${k} in ${seen.get(k)} and ${name}`);
        else seen.set(k, name);
      }
    expect(dupes).toEqual([]);
  });
  it('every area key reaches the merged dictionaries and the pseudo-locale', () => {
    const t = makeT('en-XA');
    for (const k of Object.keys(AREA_EN)) {
      expect(allKeys('en')).toContain(k);
      expect(allKeys('fr')).toContain(k);
      expect(t(k), k).toBe(pseudoize(AREA_EN[k]!));
    }
    expect(translate('fr', 'theme.dark')).toBe(AREA_FR['theme.dark']);
    expect(translate('en', 'theme.system')).toBe('System');
  });
  it('the merged French table has exactly the keys of the merged English table', () => {
    expect(allKeys('fr').sort()).toEqual(allKeys('en').sort());
  });
});

describe('no raw string literals in components', () => {
  const LETTERS = /[A-Za-zÀ-ɏ]{2,}/;
  const ATTRS = new Set(['aria-label', 'title', 'placeholder', 'alt', 'aria-description', 'aria-placeholder', 'aria-valuetext']);
  it('JSX text, user-facing attributes and quoted JSX expressions go through t()', () => {
    const offenders: string[] = [];
    for (const f of files.filter((x) => x.endsWith('.tsx'))) {
      const sf = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
      const report = (node: ts.Node, what: string): void => {
        const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
        offenders.push(`${relative(SRC, f)}:${line + 1} ${what}`);
      };
      const visit = (node: ts.Node): void => {
        if (ts.isJsxText(node) && LETTERS.test(node.text)) report(node, `text "${node.text.trim()}"`);
        if (ts.isJsxAttribute(node) && ATTRS.has(node.name.getText()) && node.initializer && ts.isStringLiteral(node.initializer) && LETTERS.test(node.initializer.text)) report(node, `attribute ${node.name.getText()}="${node.initializer.text}"`);
        if (ts.isJsxExpression(node) && node.parent && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent)) && node.expression) {
          const e = node.expression;
          if ((ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) && LETTERS.test(e.text)) report(node, `expression "${e.text}"`);
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
    expect(offenders).toEqual([]);
  });
});

describe('module catalogue fragments', () => {
  it.each([['watch', watchCatalog], ['install', installCatalog], ['view3d', view3dCatalog]] as const)('%s has the same keys in English and French and does not collide with the core', (_n, frag) => {
    expect(Object.keys(frag.fr).sort()).toEqual(Object.keys(frag.en).sort());
    for (const k of Object.keys(frag.en)) expect(k in en, `${k} collides with a core key`).toBe(false);
  });
});

describe('interpolation, plural, locales', () => {
  beforeEach(() => {
    setRtl(false);
    setLocale('en', false);
  });
  it('interpolates and leaves unknown placeholders and unknown keys visible', () => {
    expect(translate('en', 'tz.current', { zone: 'UTC' })).toBe('Current time zone: UTC');
    expect(translate('fr', 'tz.current', { zone: 'UTC' })).toBe('Fuseau horaire actuel : UTC');
    expect(translate('en', 'tz.current')).toBe('Current time zone: {zone}');
    expect(translate('en', 'no.such.key')).toBe('no.such.key');
  });
  it('plural helper picks the rule of the locale', () => {
    expect(translatePlural('en', 'export.sheets', 1)).toBe('1 sheet.');
    expect(translatePlural('en', 'export.sheets', 4)).toBe('4 sheets.');
    expect(translatePlural('fr', 'export.sheets', 0)).toBe('0 feuille.');
    expect(translatePlural('fr', 'export.sheets', 2)).toBe('2 feuilles.');
    expect(translatePlural('en', 'no.plural', 2)).toBe('no.plural');
  });
  it('pseudo-locale accents, expands and keeps placeholders', () => {
    const p = pseudoize('Download {name} now');
    expect(p).toContain('{name}');
    expect(p.length).toBeGreaterThan('Download {name} now'.length * 1.3);
    expect(p).not.toBe('Download {name} now');
    expect(p.startsWith('[')).toBe(true);
    const t = makeT('en-XA');
    expect(t('export.done', { name: 'a.pdf', size: '1 kB' })).toContain('a.pdf');
    expect(t('guided.back')).toMatch(/[àéïöüñ]/);
    expect(t('no.such')).toBe('no.such');
  });
  it('setLocale updates html lang and dir, setRtl mirrors any locale', () => {
    setLocale('fr', false);
    expect(document.documentElement.lang).toBe('fr');
    expect(document.documentElement.dir).toBe('ltr');
    setLocale('en-XA', false);
    expect(document.documentElement.lang).toBe('en');
    setRtl(true);
    expect(document.documentElement.dir).toBe('rtl');
    expect(isRtl()).toBe(true);
    setRtl(false);
    expect(document.documentElement.dir).toBe('ltr');
  });
  it('locale choice is persisted and read back', () => {
    setLocale('fr');
    expect(localStorage.getItem('adlucem.locale')).toBe('fr');
    setLocale('en', false);
    initI18n();
    expect(getLocale()).toBe('fr');
    localStorage.removeItem('adlucem.locale');
    setLocale('en', false);
  });
  it('a locale saved under the former key gnomon.locale is still read', () => {
    setLocale('en', false);
    localStorage.removeItem('adlucem.locale');
    localStorage.setItem('gnomon.locale', 'fr');
    initI18n();
    expect(getLocale()).toBe('fr');
    localStorage.removeItem('gnomon.locale');
    setLocale('en', false);
  });
  it('module fragments merge without overriding core keys', () => {
    registerCatalog({ en: { 'zz.mod': 'Module {x}', 'app.title': 'Hijack' }, fr: { 'zz.mod': 'Module FR {x}' } });
    expect(translate('en', 'zz.mod', { x: 1 })).toBe('Module 1');
    expect(translate('fr', 'zz.mod', { x: 1 })).toBe('Module FR 1');
    expect(translate('en', 'app.title')).toBe('AdLucem');
    expect(allKeys('en')).toContain('zz.mod');
  });
});

describe('French catalogue is French (leak detector)', () => {
  const allEn = { ...en, ...AREA_EN, ...installCatalog.en, ...view3dCatalog.en, ...watchCatalog.en } as Record<string, string>;
  const allFr = { ...fr, ...AREA_FR, ...installCatalog.fr, ...view3dCatalog.fr, ...watchCatalog.fr } as Record<string, string>;

  it('the repository catalogue has no French value identical to English outside the allowlist', () => {
    expect(frIdenticalToEnglish(allEn, allFr)).toEqual([]);
  });
  it('the repository catalogue has no French value that reads as English', () => {
    expect(englishLookingFrench(allFr)).toEqual([]);
  });
  it('every allowlist entry is a real key that is still identical (no stale entries) and has a reason', () => {
    for (const [k, reason] of Object.entries(IDENTICAL_KEY_ALLOWLIST)) {
      expect(k in allEn, `${k} is not a catalogue key`).toBe(true);
      expect(allFr[k], `${k} is on the allowlist but French differs from English`).toBe(allEn[k]);
      expect(reason.length, k).toBeGreaterThan(10);
    }
  });

  // The detector must be able to fail: feed it leaks.
  it('detector fails on an English value copied into the French catalogue', () => {
    const e = { 'a.title': 'Download the file', 'a.ok': 'PDF', 'a.n': '{count} mm' };
    const leaked = { ...e };
    const found = frIdenticalToEnglish(e, leaked);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('a.title');
    expect(frIdenticalToEnglish(e, { ...e, 'a.title': 'Télécharger le fichier' })).toEqual([]);
    expect(frIdenticalToEnglish(e, leaked, { 'a.title': 'test only' })).toEqual([]);
  });
  it('detector fails on a leaked English sentence that is not a copy of the English value', () => {
    const e = { 'a.help': 'Pick the wall and press next' };
    const f = { 'a.help': 'Choose the wall that you want to draw on and then continue' };
    expect(frIdenticalToEnglish(e, f)).toEqual([]);
    expect(englishLookingFrench(f)).toHaveLength(1);
    expect(englishLookingFrench({ ...f, 'a.help': 'Choisissez le mur sur lequel dessiner, puis continuez' })).toEqual([]);
  });
  it('heuristic separates English and French sentences', () => {
    for (const s of ['This is not the file you are looking for', 'The dial is drawn for your place', 'Export the sheets without a margin', 'Download {name} and print it at full size']) expect(looksEnglish(s), s).toBe(true);
    for (const s of ['Ce cadran est dessiné pour votre lieu', 'Télécharger le fichier', 'Choisir le mur', 'Hauteur du style au-dessus du plan', 'Latitude nord positive, longitude est positive', 'Cadran horizontal pour Lyon']) expect(looksEnglish(s), s).toBe(false);
    expect(looksEnglish('Download the file')).toBe(false);
  });
});
