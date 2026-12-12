import { intlTag, type Locale } from '../i18n/index.ts';

const cache = new Map<string, Intl.NumberFormat>();

/**
 * Number for display in the interface language: decimal comma in French, no digit grouping.
 * `maxDigits` is the most decimals shown, `minDigits` the fewest (default: the same, so 1.50 stays 1.50).
 */
export function fmtNum(locale: Locale, value: number, maxDigits: number, minDigits = maxDigits): string {
  const key = `${intlTag(locale)}:${minDigits}:${maxDigits}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(intlTag(locale), { minimumFractionDigits: minDigits, maximumFractionDigits: maxDigits, useGrouping: false });
    cache.set(key, f);
  }
  const s = f.format(Object.is(value, -0) ? 0 : value);
  return s.replace(/^-0([.,]0+)?$/, (m) => m.slice(1));
}

/** Variables of a message with every non-integer number formatted for the interface language. */
export function localiseVars(locale: Locale, vars: Record<string, string | number> | undefined): Record<string, string | number> | undefined {
  if (!vars || locale === 'en') return vars;
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(vars)) out[k] = typeof v === 'number' && !Number.isInteger(v) ? fmtNum(locale, v, 2, 0) : v;
  return out;
}
