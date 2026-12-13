import type { Locale } from '../i18n/index.ts';
import { fmtNum } from '../state/format.ts';

/** "45,7600° N" for a signed latitude or longitude, in the interface language. */
export function fmtCoord(locale: Locale, deg: number, axis: 'lat' | 'lon'): string {
  const hemi = axis === 'lat' ? (deg < 0 ? 'S' : 'N') : deg < 0 ? 'W' : 'E';
  return `${fmtNum(locale, Math.abs(deg), 4)}°\u00a0${hemi}`;
}

