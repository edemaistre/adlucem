import type { Locale } from './index.ts';

/** Language of the printed text of a dial (layout.language) that matches an interface locale; the pseudo-locale prints English. */
export type DocLang = 'en' | 'fr' | 'es';

export function docLang(locale: Locale): DocLang {
  return locale === 'fr' ? 'fr' : locale === 'es' ? 'es' : 'en';
}
