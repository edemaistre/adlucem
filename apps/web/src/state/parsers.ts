/** Friendly parsers for typed numbers and coordinates. Pure; no locale access. */

export type NumberParse = { ok: true; value: number } | { ok: false; reason: 'empty' | 'format' };

/** Decimal number with either '.' or ',' as the decimal mark. Rejects NaN, Infinity and stray text. */
export function parseNumber(text: string): NumberParse {
  const s = text.trim().replace(/−/g, '-');
  if (s === '') return { ok: false, reason: 'empty' };
  if (!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)([eE][+-]?\d+)?$/.test(s)) return { ok: false, reason: 'format' };
  const v = Number(s.replace(',', '.'));
  return Number.isFinite(v) ? { ok: true, value: v } : { ok: false, reason: 'format' };
}

export type CoordAxis = 'lat' | 'lon';
export type CoordParse = { ok: true; value: number } | { ok: false; reason: 'empty' | 'format' | 'range' | 'axis' };

const LETTERS: Record<CoordAxis, { pos: string; neg: string }> = {
  lat: { pos: 'N', neg: 'S' },
  lon: { pos: 'E', neg: 'W' },
};
/** Letter O: ouest (west) in French, Spanish and Italian, Ost (east) in German. */
const WEST_O: Record<string, string> = { O: 'W' };
const EAST_O: Record<string, string> = { O: 'E' };

/**
 * Latitude or longitude as people type it: "45.76", "45,76", "-33.9", "45.76 N", "N 45.76", "4.84 E",
 * "W 4.84", "45°45'36\" N", "45 45 36 N", "4°50.4' E". A trailing or leading S or W makes the value
 * negative. The letters O (ouest) and W are both accepted for west (with oIsEast, as in German, O means east). Latitude must lie in [-90, 90],
 * longitude in [-180, 180].
 */
export function parseCoordinate(text: string, axis: CoordAxis, oIsEast = false): CoordParse {
  const FR_LETTER = oIsEast ? EAST_O : WEST_O;
  let s = text.trim().toUpperCase().replace(/−/g, '-');
  if (s === '') return { ok: false, reason: 'empty' };
  let letter: string | null = null;
  const lead = /^([NSEWO])\s*(.*)$/.exec(s);
  const trail = /^(.*?)\s*([NSEWO])$/.exec(s);
  if (lead && !/^[NSEWO]\s*$/.test(s)) {
    letter = FR_LETTER[lead[1]!] ?? lead[1]!;
    s = lead[2]!;
  } else if (trail) {
    letter = FR_LETTER[trail[2]!] ?? trail[2]!;
    s = trail[1]!;
  }
  if (letter !== null && letter !== LETTERS[axis].pos && letter !== LETTERS[axis].neg) return { ok: false, reason: 'axis' };
  s = s.replace(/[°º]/g, ' ').replace(/['′’]/g, ' ').replace(/["″”]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s === '') return { ok: false, reason: 'format' };
  const parts = s.split(' ');
  if (parts.length > 3) return { ok: false, reason: 'format' };
  const nums: number[] = [];
  for (const p of parts) {
    if (!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(p)) return { ok: false, reason: 'format' };
    nums.push(Number(p.replace(',', '.')));
  }
  const negativeSign = parts[0]!.startsWith('-');
  const deg = Math.abs(nums[0]!);
  const min = nums[1] ?? 0;
  const sec = nums[2] ?? 0;
  if (nums.length > 1 && (min < 0 || min >= 60 || (nums.length > 2 && (sec < 0 || sec >= 60)))) return { ok: false, reason: 'format' };
  if (nums.length > 1 && Math.abs(nums[0]!) !== Math.trunc(Math.abs(nums[0]!))) return { ok: false, reason: 'format' };
  let value = deg + min / 60 + sec / 3600;
  const negative = letter !== null ? letter === LETTERS[axis].neg : negativeSign;
  if (negative) value = -value;
  const limit = axis === 'lat' ? 90 : 180;
  if (!Number.isFinite(value) || Math.abs(value) > limit) return { ok: false, reason: 'range' };
  return { ok: true, value: value === 0 ? 0 : value };
}

/** Decimal degrees with a hemisphere letter: 45.76 -> "45.76° N". */
export function formatCoordinate(value: number, axis: CoordAxis, digits = 4, locale: 'en' | 'fr' | 'es' | 'de' | 'it' = 'en'): string {
  const l = LETTERS[axis];
  const mag = Number(Math.abs(value).toFixed(digits));
  const comma = locale !== 'en';
  const text = comma ? String(mag).replace('.', ',') : String(mag);
  const letter = locale === 'de' && axis === 'lon' ? (value < 0 ? 'W' : 'O') : value < 0 ? (comma && axis === 'lon' ? 'O' : l.neg) : l.pos;
  return `${text}° ${letter}`;
}

/** Number as shown in a field: at most 6 decimals, no exponent, no trailing zeros. */
export function formatFieldNumber(value: number): string {
  if (!Number.isFinite(value)) return '';
  const s = Number(value.toFixed(6)).toString();
  return s.includes('e') ? value.toFixed(6) : s;
}

/** Hours (0..24) as HH:MM or HH:MM:SS. */
export function formatClock(hours: number, withSeconds = false): string {
  const total = Math.round(((hours % 24) + 24) % 24 * 3600);
  const t = total % 86400;
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const p = (n: number): string => String(n).padStart(2, '0');
  return withSeconds ? `${p(h)}:${p(m)}:${p(s)}` : `${p(h)}:${p(m)}`;
}

/** Equation of time minutes as "+16 min 25 s" style: sign, minutes, seconds. */
export function formatSignedMinutes(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const total = Math.round(Math.abs(minutes) * 60);
  return `${sign}${Math.floor(total / 60)} min ${String(total % 60).padStart(2, '0')} s`;
}

/** File-name-safe form of a title: letters and digits kept (accents stripped), other runs become one hyphen. */
export function slugify(title: string, fallback = 'dial'): string {
  const s = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return s === '' ? fallback : s;
}
