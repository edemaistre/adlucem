import { describe, expect, it } from 'vitest';
import { createDocument } from '@adlucem/document';
import { renderDetailed } from '@adlucem/gnomonics';
import { makeT } from '../i18n/index.ts';
import { entityLabel, kindLabel } from './provenanceLabel.ts';

const doc = createDocument({ preset: 'horizontal', place: { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' }, epochYear: 2026 });
doc.lines.analemmas.enabled = true;
doc.lines.analemmas.hours = [12];
doc.lines.declination.sets = ['solstices', 'equinoxes', 'zodiac', 'months'];
doc.lines.babylonian.enabled = true;
doc.lines.horizon.enabled = true;
const ir = renderDetailed(doc).ir;
const tFr = makeT('fr');
const tEn = makeT('en');

/** Words of the kernel's English labels that must not survive in French. */
const ENGLISH = /\b(apparent solar time|solar time|Numeral|Dial plate|Border line|Dial centre|Foot of|Substyle|Sun enters|Summer solstice|Winter solstice|Equinoxes \(|declination|analemma|Babylonian|Horizon line|Style footprint|from sunrise|from sunset|Noon mark)\b/i;

describe('provenance labels in French', () => {
  it('every entity of a rich dial gets a French label with no English kernel wording', () => {
    expect(ir.entities.length).toBeGreaterThan(60);
    const bad: string[] = [];
    for (const e of ir.entities) {
      const label = entityLabel(e, tFr, 'fr');
      if (label === '' || ENGLISH.test(label) || label.includes('prov.')) bad.push(`${e.id}: ${label}`);
    }
    expect(bad).toEqual([]);
  });
  it('rebuilds known labels from the machine fields', () => {
    const byId = (id: string) => ir.entities.find((e) => e.id === id)!;
    expect(entityLabel(byId('hour-10:30'), tFr, 'fr')).toBe('10:30, temps solaire vrai');
    expect(entityLabel(byId('decl-solstice-jun'), tFr, 'fr')).toBe('Solstice d\'été, 21 juin');
    expect(entityLabel(byId('decl-equinox'), tFr, 'fr')).toBe('Équinoxes');
    expect(entityLabel(byId('numeral-12:00'), tFr, 'fr')).toBe('Chiffre XII');
    expect(entityLabel(byId('outline'), tFr, 'fr')).toBe('Contour de la plaque');
    expect(entityLabel(byId('decl-month-03'), tFr, 'fr')).toMatch(/^Ligne de déclinaison, 21 mars$/);
  });
  it('English keeps the kernel label word for word', () => {
    for (const e of ir.entities) expect(entityLabel(e, tEn, 'en')).toBe(e.provenance.label || e.id);
  });
  it('names the kind of entity, falling back to the machine name', () => {
    expect(kindLabel('hour', tFr)).toBe('Ligne horaire');
    expect(kindLabel('hour', tEn)).toBe('Hour line');
    expect(kindLabel('somethingNew', tFr)).toBe('somethingNew');
  });
});
