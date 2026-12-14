/**
 * Shared types of the feature modules.
 * TFunction is identical to the one the application shell defines in src/i18n/index.ts; it is declared here
 * so that the modules stay independent of the shell. Placeholders in catalogue strings are written {name}.
 */
export type TFunction = (key: string, vars?: Record<string, string | number>) => string;

export type Language = 'en' | 'fr' | 'es' | 'de' | 'it';

/** One language of a catalogue fragment: flat keys, plain strings. */
export type CatalogLanguage = Readonly<Record<string, string>>;

/** A catalogue fragment: the strings of one module in every shipped language. */
export interface CatalogFragment {
  readonly en: CatalogLanguage;
  readonly fr: CatalogLanguage;
  readonly es: CatalogLanguage;
  readonly de: CatalogLanguage;
  readonly it: CatalogLanguage;
}

/** Replace {name} placeholders. Unknown placeholders stay visible. */
export function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** A TFunction over a fragment, for callers that have no application translator (tests, standalone use). */
export function translatorFor(catalog: CatalogFragment, language: Language): TFunction {
  const table = catalog[language];
  return (key, vars) => interpolate(table[key] ?? catalog.en[key] ?? key, vars);
}
