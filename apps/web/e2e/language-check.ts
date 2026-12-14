/**
 * Pure checks that a French catalogue is French (no DOM, no Node API), used by the i18n unit tests and by the journeys.
 *  1. frIdenticalToEnglish: a key whose French value equals the English value, unless the key is on IDENTICAL_ALLOWLIST.
 *  2. looksEnglish: a language heuristic on a French value.
 * Both are proven on leaked input in apps/web/src/i18n/i18n.test.ts.
 */

/** Words that are legitimately the same in both languages when they are the whole value. Compared case-insensitively. */
export const IDENTICAL_WORDS: readonly string[] = ['PDF', 'DXF', 'CSV', 'SVG', 'JSON', 'AdLucem', 'Gnomon', 'A3', 'A4', 'Letter', 'mm', 'cm', 'm', 'km', 'UTC', 'GPS', 'N', 'E', 'S', 'W', 'Est', 'Nord'];

/** Keys, besides IDENTICAL_WORDS values, where an identical value is accepted. Keep it short; every entry needs a reason. */
export const IDENTICAL_KEY_ALLOWLIST: Readonly<Record<string, string>> = {
  'mode.expert': 'French word spelled the same as the English one (cognate)',
  'f.place.latitudeDeg': 'French word spelled the same as the English one (cognate)',
  'f.place.longitudeDeg': 'French word spelled the same as the English one (cognate)',
  'f.outline.centerMm[0]': 'French word spelled the same as the English one (cognate)',
  'f.outline.centerMm[1]': 'French word spelled the same as the English one (cognate)',
  'f.outline.pointsMm[0]': 'French word spelled the same as the English one (cognate)',
  'f.outline.pointsMm[1]': 'French word spelled the same as the English one (cognate)',
  'outline.rect': 'French word spelled the same as the English one (cognate)',
  'outline.ellipse': 'French word spelled the same as the English one (cognate)',
  'f.caster.positionMm[0]': 'French word spelled the same as the English one (cognate)',
  'f.caster.positionMm[1]': 'French word spelled the same as the English one (cognate)',
  'f.lines.hours.stepMinutes': 'French word spelled the same as the English one (cognate)',
  'declset.solstices': 'French word spelled the same as the English one (cognate)',
  'f.lines.analemmas.branches': 'French word spelled the same as the English one (cognate)',
  'prov.sign.3': 'French word spelled the same as the English one (cognate)',
  'f.meta.notes': 'French word spelled the same as the English one (cognate)',
  'expert.tab.exports': 'French word spelled the same as the English one (cognate)',
  'layer.construction': 'French word spelled the same as the English one (cognate)',
  'prov.date': 'French word spelled the same as the English one (cognate)',
  'time.date': 'French word spelled the same as the English one (cognate)',
  'time.pause': 'French word spelled the same as the English one (cognate)',
  'time.shadowOn': 'French word spelled the same as the English one (cognate)',
  'export.portrait': 'French word spelled the same as the English one (cognate)',
  'docs.button': 'French word spelled the same as the English one (cognate)',
  'docs.title': 'French word spelled the same as the English one (cognate)',
  'guided.step.export': 'French word spelled the same as the English one (cognate)',
  'about.colVersion': 'French word spelled the same as the English one (cognate)',
  'about.colLicence': 'French word spelled the same as the English one (cognate)',
  'about.role.ui': 'French word spelled the same as the English one (cognate)',
  'install.orientation': 'French word spelled the same as the English one (cognate)',
  'install.dim.heading': 'French word spelled the same as the English one (cognate)',
  'install.dim.plate.rect': 'French word spelled the same as the English one (cognate)',
  'install.dim.plate.ellipse': 'French word spelled the same as the English one (cognate)',
  'install.eot.col.date': 'French word spelled the same as the English one (cognate)',
  'watch.part.longitude.title': 'French word spelled the same as the English one (cognate)',
  'rail.instruments': 'French word spelled the same as the English one (cognate)',
  'rail.solver': 'French word spelled the same as the English one (cognate)',
  'summary.caster.polarStyle': 'French word spelled the same as the English one (cognate)',
  'summary.outline.circle': 'symbol or abbreviation, the same in both languages',
  'summary.outline.polygon.one': 'French word spelled the same as the English one (cognate)',
  'summary.outline.polygon.other': 'French word spelled the same as the English one (cognate)',
  'lang.en': 'language names are shown in their own language',
  'lang.fr': 'language names are shown in their own language',
  'lang.es': 'language names are shown in their own language',
  'lang.de': 'language names are shown in their own language',
  'lang.it': 'language names are shown in their own language',
  'view.tab.3d': 'symbol or abbreviation, the same in both languages',
  'install.compass.NE': 'symbol or abbreviation, the same in both languages',
  'install.compass.SE': 'symbol or abbreviation, the same in both languages',
  'watch.duration.hms': 'symbol or abbreviation, the same in both languages',
  'watch.duration.ms': 'symbol or abbreviation, the same in both languages',
};

const NUMERIC_OR_SYMBOLS = /^[\d\s.,:;()[\]{}+\-−×·°′″/%±=<>*#|_^~'"’&@\\]*$/;

/** True when a value has no letters beyond placeholders, units, numbers and symbols, or is in the identical-word list. */
export function isNeutralValue(value: string): boolean {
  const stripped = value.replace(/\{\w+\}/g, '').trim();
  if (NUMERIC_OR_SYMBOLS.test(stripped)) return true;
  const words = stripped.split(/[\s/,;:()]+/).filter(Boolean);
  const allowed = new Set(IDENTICAL_WORDS.map((w) => w.toLowerCase()));
  return words.every((w) => allowed.has(w.toLowerCase()) || NUMERIC_OR_SYMBOLS.test(w));
}

export function frIdenticalToEnglish(en: Record<string, string>, fr: Record<string, string>, keyAllowlist: Readonly<Record<string, string>> = IDENTICAL_KEY_ALLOWLIST): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(en)) {
    if (fr[key] !== value) continue;
    if (key in keyAllowlist || isNeutralValue(value)) continue;
    out.push(`${key}: French value is identical to English ${JSON.stringify(value)}`);
  }
  return out;
}

const FRENCH_STOP = new Set(
  ('le la les un une des du de d l au aux et ou est sont pas ne que qui dans sur sous pour par avec sans en ce cet cette ces se son sa ses leur vos votre vous nous il elle ils elles on ' +
    'à où a été être plus moins très aucun aucune chaque tout toute tous mais donc car si comme entre vers chez dont nom')
    .split(' '),
);
const ENGLISH_STOP = new Set(
  ('the a an of to in on at for with without and or is are was were be been not no this that these those it its your you we our they their from by as ' +
    'can will would should could may must do does did has have had if then than when where which who what how all any each more most other some such only into out up down over under about after before')
    .split(' '),
);

const wordsOf = (s: string): string[] =>
  s
    .replace(/\{\w+\}/g, ' ')
    .toLowerCase()
    .split(/[^a-zà-ÿœæ'’]+/)
    .flatMap((w) => w.split(/['’]/))
    .filter(Boolean);

/**
 * A value of more than three words that has no French stop word and no accented letter and at least two English stop words
 * is treated as English text. A word counts as a stop word when it is in the list; "a" is skipped as English because it is also French.
 */
export function looksEnglish(value: string): boolean {
  const words = wordsOf(value);
  if (words.length <= 3) return false;
  if (/[à-ÿœæÀ-ß]/i.test(value) && /[àâçéèêëîïôùûüÿœæ]/i.test(value)) return false;
  if (words.some((w) => FRENCH_STOP.has(w) && !ENGLISH_STOP.has(w))) return false;
  const en = words.filter((w) => ENGLISH_STOP.has(w) && w !== 'a' && w !== 'on' && w !== 'as' && w !== 'but').length;
  const fr = words.filter((w) => FRENCH_STOP.has(w) && w !== 'a' && w !== 'on' && w !== 'en').length;
  return en >= 2 && fr === 0;
}

export function englishLookingFrench(fr: Record<string, string>): string[] {
  return Object.entries(fr)
    .filter(([, v]) => looksEnglish(v))
    .map(([k, v]) => `${k}: French value reads as English ${JSON.stringify(v)}`);
}
