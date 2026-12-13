import type { Entity } from '@adlucem/drawing';
import { intlTag, type Locale, type TFunction } from '../i18n/index.ts';

const ENGLISH_SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** 10.5 becomes "10:30". */
function hhmm(hours: number): string {
  const total = Math.round(hours * 60);
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

function dateLabel(iso: string, locale: Locale): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  try {
    return new Intl.DateTimeFormat(intlTag(locale), { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))));
  } catch {
    return iso;
  }
}

/**
 * Human label of a drawing entity in the interface language. The kernel writes its labels in English; for every other
 * language the label is rebuilt here from the machine fields of the provenance. English keeps the kernel's own text.
 */
export function entityLabel(e: Entity, t: TFunction, locale: Locale): string {
  const p = e.provenance;
  if (locale === 'en') return p.label || e.id;
  const basis = p.timeBasis ? t(`basis.${p.timeBasis}`).toLowerCase() : '';
  switch (p.kind) {
    case 'hour': {
      const base = t(p.label.includes('longitude-corrected') ? 'prov.label.hourLong' : 'prov.label.hour', { time: hhmm(p.hours ?? 0), basis });
      return p.readingEdge ? `${base} (${t(`prov.edge.${p.readingEdge}`)})` : base;
    }
    case 'numeral':
      return t('prov.label.numeral', { text: p.label.replace(/^Numeral\s+/, '') });
    case 'text':
      return t('prov.label.textFrame');
    case 'declination': {
      if (e.id === 'decl-solstice-jun') return t('prov.label.solsticeJun');
      if (e.id === 'decl-solstice-dec') return t('prov.label.solsticeDec');
      if (e.id === 'decl-equinox') return t('prov.label.equinox');
      if (e.id.startsWith('decl-zodiac')) {
        const i = ENGLISH_SIGNS.findIndex((s) => p.label.includes(`Sun enters ${s}`));
        if (i >= 0) return t('prov.label.zodiac', { sign: t(`prov.sign.${i}`) });
      }
      if (p.dateIso) return t('prov.label.dateLine', { date: dateLabel(p.dateIso, locale) });
      return t('prov.kind.declination');
    }
    case 'analemma':
      return t('prov.label.analemma', { time: hhmm(p.hours ?? 0), basis });
    case 'noon':
      return t('prov.label.noonMark');
    case 'noonOtherPlace': {
      const m = /longitude (-?[\d.]+)/.exec(p.label);
      return t('prov.label.noonOther', { lon: m ? m[1]! : '' });
    }
    case 'babylonian':
    case 'italian':
    case 'unequal':
    case 'sidereal':
      return t(`prov.label.${p.kind}`, { k: p.hours ?? '' });
    case 'azimuth':
      return t('prov.label.azimuth', { v: p.azimuthDeg ?? '' });
    case 'altitude':
      return t('prov.label.altitude', { v: p.altitudeDeg ?? '' });
    case 'horizon':
    case 'outline':
    case 'border':
    case 'centre':
    case 'substyle':
    case 'nodusFoot':
    case 'style':
      return t(`prov.label.${p.kind}`);
    default:
      return p.label || e.id;
  }
}

/** Name of the kind of entity, or the machine name when this build has no translation for it. */
export function kindLabel(kind: string, t: TFunction): string {
  const key = `prov.kind.${kind}`;
  const s = t(key);
  return s === key ? kind : s;
}
