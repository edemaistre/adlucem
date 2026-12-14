import { describe, expect, it } from 'vitest';
import { gallery, galleryDocument, GALLERY_EPOCH_YEAR } from './gallery.ts';
import { validateDocument } from './validate.ts';
import { planeToWall, hemisphereOf } from './presets.ts';
import { decodeShare, encodeShare } from './share.ts';
import { deserializeDocument, serializeDocument } from './serialize.ts';

describe('D.3 gallery', () => {
  it('has at least 12 entries with unique ids and bilingual, plain text', () => {
    expect(gallery.length).toBeGreaterThanOrEqual(12);
    expect(new Set(gallery.map((g) => g.id)).size).toBe(gallery.length);
    for (const g of gallery) {
      for (const lang of ['en', 'fr', 'es', 'de', 'it'] as const) {
        expect(g.title[lang].length, `${g.id} title ${lang}`).toBeGreaterThan(3);
        expect(g.description[lang].length, `${g.id} description ${lang}`).toBeGreaterThan(20);
        expect(g.title[lang] + g.description[lang], g.id).not.toMatch(/[—–]/); // no em or en dashes
      }
      expect(g.id).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('every document validates, uses the fixed epoch year and survives serialisation and sharing', () => {
    for (const g of gallery) {
      expect(validateDocument(g.document).errors, g.id).toEqual([]);
      expect(g.document.time.epochYear).toBe(GALLERY_EPOCH_YEAR);
      const again = deserializeDocument(serializeDocument(g.document));
      expect(again.ok && again.document, g.id).toEqual(g.document);
      const shared = decodeShare(encodeShare(g.document));
      expect(shared.ok && shared.document, g.id).toEqual(g.document);
    }
  });

  const get = (id: string) => gallery.find((g) => g.id === id)!.document;

  it('covers the horizontal dial at Lyon, near the equator and in the southern hemisphere', () => {
    const lyon = get('horizontal-lyon');
    expect(lyon.plane).toMatchObject({ normalAzimuthDeg: 180, tiltDeg: 0 });
    expect(lyon.place.latitudeDeg).toBeCloseTo(45.76, 2);
    const quito = get('horizontal-quito');
    expect(Math.abs(quito.place.latitudeDeg)).toBeLessThan(1);
    expect(quito.caster.kind === 'polarStyle' && quito.caster.standOffMm).toBeGreaterThan(0);
    const sydney = get('horizontal-sydney');
    expect(hemisphereOf(sydney.place.latitudeDeg)).toBe('south');
    expect(sydney.plane).toMatchObject({ normalAzimuthDeg: 0, tiltDeg: 0 });
  });

  it('covers vertical walls, declining walls with analemmas, inclined and the other families', () => {
    expect(get('vertical-south-lyon').plane).toMatchObject({ normalAzimuthDeg: 180, tiltDeg: 90 });
    expect(get('vertical-north-facing-melbourne').plane).toMatchObject({ normalAzimuthDeg: 0, tiltDeg: 90 });
    const dec = get('declining-wall-analemmas-lyon');
    expect(planeToWall(dec.plane.normalAzimuthDeg, dec.plane.tiltDeg).declinationDeg).toBe(-20);
    expect(dec.lines.analemmas.enabled).toBe(true);
    expect(dec.lines.analemmas.hours.length).toBeGreaterThan(3);
    const inc = get('inclined-declining-paris');
    expect(planeToWall(inc.plane.normalAzimuthDeg, inc.plane.tiltDeg)).toEqual({ declinationDeg: 25, reclinationDeg: 15 });
    expect(get('polar-lisbon').caster.kind).toBe('polarStyle');
    const rome = get('equatorial-rome');
    expect(rome.caster.kind).toBe('polarStyle');
    // The summer solstice circle of a style perpendicular to the plate has radius z cot(23.44 deg), about 2.3 z: it has to fit on the plate (radius 150 mm).
    if (rome.caster.kind === 'polarStyle' && rome.outline.kind === 'circle') expect(2.35 * rome.caster.nodusAlongStyleMm).toBeLessThan(rome.outline.diameterMm / 2);
    const mer = get('meridian-munich');
    expect(mer.lines.hours.enabled).toBe(false);
    expect(mer.lines.noonMark.enabled).toBe(true);
  });

  it('covers a circular plate, a polygon plate and civil time with daylight saving numerals', () => {
    expect(get('circular-plate-geneva').outline.kind).toBe('circle');
    const poly = get('polygon-plate-edinburgh').outline;
    expect(poly.kind === 'polygon' && poly.pointsMm.length).toBeGreaterThanOrEqual(3);
    const civil = get('civil-time-dst-wall-lyon');
    expect(civil.time).toMatchObject({ basis: 'civil', daylightSaving: true, zoneMeridianDeg: 15 });
    expect(civil.lines.analemmas.enabled).toBe(true);
    expect(civil.layout.numerals.enabled).toBe(true);
    expect(get('horizontal-longitude-corrected-lyon-fr').layout.language).toBe('fr');
  });

  it('spans every plane family, caster kind and outline kind the presets offer', () => {
    const tilts = new Set(gallery.map((g) => g.document.plane.tiltDeg > 0 && g.document.plane.tiltDeg < 90 ? 'inclined' : g.document.plane.tiltDeg === 0 ? 'flat' : 'upright'));
    expect(tilts.size).toBeGreaterThanOrEqual(3);
    expect(new Set(gallery.map((g) => g.document.caster.kind)).size).toBeGreaterThanOrEqual(2);
    expect(new Set(gallery.map((g) => g.document.outline.kind))).toEqual(new Set(['rect', 'circle', 'polygon']));
    expect(new Set(gallery.map((g) => g.document.time.basis))).toEqual(new Set(['apparent', 'mean', 'civil']));
  });

  it('galleryDocument returns an independent copy, or undefined', () => {
    const a = galleryDocument('horizontal-lyon')!;
    a.place.latitudeDeg = 0;
    expect(gallery[0]!.document.place.latitudeDeg).toBeCloseTo(45.76, 2);
    expect(galleryDocument('horizontal-lyon')).toEqual(gallery[0]!.document);
    expect(galleryDocument('nope')).toBeUndefined();
  });
});
