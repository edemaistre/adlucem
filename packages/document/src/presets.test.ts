import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  PRESET_IDS,
  PRESET_LABELS,
  axisAlongNormal,
  createDocument,
  hemisphereOf,
  normalizeAzimuthDeg,
  planeToWall,
  referenceAzimuthDeg,
  wallToPlane,
  wrapSignedDeg,
} from './presets.ts';
import type { PresetId } from './presets.ts';
import { validateDocument } from './validate.ts';
import { finite } from '../test/arbitraries.ts';

const rad = Math.PI / 180;
const place = (latitudeDeg: number) => ({ name: 'Test', latitudeDeg, longitudeDeg: 5, timeZone: 'UTC' });
const normal = (an: number, tau: number): [number, number, number] => [Math.sin(tau * rad) * Math.sin(an * rad), Math.sin(tau * rad) * Math.cos(an * rad), Math.cos(tau * rad)];

describe('D.2 wallToPlane and planeToWall: exact values from conventions.md section 6', () => {
  it('northern hemisphere: A_n = 180 + D, tilt = 90 - r', () => {
    expect(wallToPlane(0, 0)).toEqual({ normalAzimuthDeg: 180, tiltDeg: 90 });
    expect(wallToPlane(45, 0)).toEqual({ normalAzimuthDeg: 225, tiltDeg: 90 }); // south-west wall, as in the convention text
    expect(wallToPlane(-45, 0)).toEqual({ normalAzimuthDeg: 135, tiltDeg: 90 });
    expect(wallToPlane(90, 0)).toEqual({ normalAzimuthDeg: 270, tiltDeg: 90 });
    expect(wallToPlane(-90, 0)).toEqual({ normalAzimuthDeg: 90, tiltDeg: 90 });
    expect(wallToPlane(180, 0)).toEqual({ normalAzimuthDeg: 0, tiltDeg: 90 });
    expect(wallToPlane(-180, 0)).toEqual({ normalAzimuthDeg: 0, tiltDeg: 90 });
    expect(wallToPlane(200, 0)).toEqual({ normalAzimuthDeg: 20, tiltDeg: 90 });
    expect(wallToPlane(0, 20)).toEqual({ normalAzimuthDeg: 180, tiltDeg: 70 });
    expect(wallToPlane(0, 90)).toEqual({ normalAzimuthDeg: 180, tiltDeg: 0 });
    expect(wallToPlane(0, -90)).toEqual({ normalAzimuthDeg: 180, tiltDeg: 180 });
    expect(wallToPlane(30, -15)).toEqual({ normalAzimuthDeg: 210, tiltDeg: 105 });
  });

  it('southern hemisphere: A_n = 0 + D', () => {
    expect(wallToPlane(0, 0, 'south')).toEqual({ normalAzimuthDeg: 0, tiltDeg: 90 });
    expect(wallToPlane(30, 0, 'south')).toEqual({ normalAzimuthDeg: 30, tiltDeg: 90 });
    expect(wallToPlane(-30, 0, 'south')).toEqual({ normalAzimuthDeg: 330, tiltDeg: 90 });
    expect(wallToPlane(180, 10, 'south')).toEqual({ normalAzimuthDeg: 180, tiltDeg: 80 });
  });

  it('planeToWall inverts the table', () => {
    expect(planeToWall(180, 90)).toEqual({ declinationDeg: 0, reclinationDeg: 0 });
    expect(planeToWall(225, 90)).toEqual({ declinationDeg: 45, reclinationDeg: 0 });
    expect(planeToWall(135, 90)).toEqual({ declinationDeg: -45, reclinationDeg: 0 });
    expect(planeToWall(270, 70)).toEqual({ declinationDeg: 90, reclinationDeg: 20 });
    expect(planeToWall(0, 90)).toEqual({ declinationDeg: 180, reclinationDeg: 0 });
    expect(planeToWall(0, 90, 'south')).toEqual({ declinationDeg: 0, reclinationDeg: 0 });
    expect(planeToWall(330, 90, 'south')).toEqual({ declinationDeg: -30, reclinationDeg: 0 });
    expect(planeToWall(180, 0)).toEqual({ declinationDeg: 0, reclinationDeg: 90 });
    expect(planeToWall(180, 180)).toEqual({ declinationDeg: 0, reclinationDeg: -90 });
  });

  it('a wall with positive declination faces west of south, from the normal vector (independent check)', () => {
    for (const d of [1, 10, 45, 80]) {
      const { normalAzimuthDeg, tiltDeg } = wallToPlane(d, 0);
      const [x, y] = normal(normalAzimuthDeg, tiltDeg);
      expect(x).toBeLessThan(0); // east component negative: the wall looks west of south
      expect(y).toBeLessThan(0); // still looks to the south
    }
    const [x45, y45] = normal(225, 90);
    expect(x45).toBeCloseTo(-Math.SQRT1_2, 12);
    expect(y45).toBeCloseTo(-Math.SQRT1_2, 12);
  });

  it('reclination r > 0 leans the plane back and up: the normal gains a positive up component', () => {
    for (const r of [5, 30, 89]) {
      const { normalAzimuthDeg, tiltDeg } = wallToPlane(0, r);
      expect(normal(normalAzimuthDeg, tiltDeg)[2]).toBeGreaterThan(0);
    }
    for (const r of [-5, -30, -89]) {
      const { normalAzimuthDeg, tiltDeg } = wallToPlane(0, r);
      expect(normal(normalAzimuthDeg, tiltDeg)[2]).toBeLessThan(0);
    }
  });

  it('round trip wall -> plane -> wall is exact (===) for angles that are multiples of 1/1024 degree, both hemispheres', () => {
    fc.assert(
      fc.property(fc.integer({ min: -180 * 1024 + 1, max: 180 * 1024 }), fc.integer({ min: -90 * 1024, max: 90 * 1024 }), fc.constantFrom('north' as const, 'south' as const), (dk, rk, hemi) => {
        const d = dk / 1024;
        const r = rk / 1024;
        const plane = wallToPlane(d, r, hemi);
        expect(plane.normalAzimuthDeg).toBeGreaterThanOrEqual(0);
        expect(plane.normalAzimuthDeg).toBeLessThan(360);
        const back = planeToWall(plane.normalAzimuthDeg, plane.tiltDeg, hemi);
        expect(back.declinationDeg).toBe(d);
        expect(back.reclinationDeg).toBe(r);
      }),
      { numRuns: 2000 },
    );
  });

  it('round trip plane -> wall -> plane is exact for azimuths and tilts that are multiples of 1/1024 degree', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 360 * 1024 - 1 }), fc.integer({ min: 0, max: 180 * 1024 }), fc.constantFrom('north' as const, 'south' as const), (ak, tk, hemi) => {
        const an = ak / 1024;
        const tau = tk / 1024;
        const wall = planeToWall(an, tau, hemi);
        expect(wall.declinationDeg).toBeGreaterThan(-180);
        expect(wall.declinationDeg).toBeLessThanOrEqual(180);
        const back = wallToPlane(wall.declinationDeg, wall.reclinationDeg, hemi);
        expect(back.normalAzimuthDeg).toBe(an);
        expect(back.tiltDeg).toBe(tau);
      }),
      { numRuns: 2000 },
    );
  });

  it('round trip holds to 1e-12 degree for arbitrary doubles (the last bits are lost in 180 + D)', () => {
    fc.assert(
      fc.property(finite(-179.999, 180), finite(-90, 90), fc.constantFrom('north' as const, 'south' as const), (d, r, hemi) => {
        const back = planeToWall(...(Object.values(wallToPlane(d, r, hemi)) as [number, number]), hemi);
        expect(Math.abs(back.declinationDeg - d)).toBeLessThan(1e-12);
        expect(Math.abs(back.reclinationDeg - r)).toBeLessThan(1e-12);
      }),
      { numRuns: 1000 },
    );
  });

  it('rejects non-finite input and out-of-range reclination or tilt', () => {
    expect(() => wallToPlane(NaN)).toThrow(RangeError);
    expect(() => wallToPlane(Infinity)).toThrow(RangeError);
    expect(() => wallToPlane(0, 91)).toThrow(RangeError);
    expect(() => wallToPlane(0, -91)).toThrow(RangeError);
    expect(() => wallToPlane(0, NaN)).toThrow(RangeError);
    expect(() => planeToWall(NaN, 90)).toThrow(RangeError);
    expect(() => planeToWall(180, 181)).toThrow(RangeError);
    expect(() => planeToWall(180, -1)).toThrow(RangeError);
    expect(() => planeToWall(180, NaN)).toThrow(RangeError);
  });

  it('angle helpers', () => {
    expect(normalizeAzimuthDeg(-1e-20)).toBe(0);
    expect(normalizeAzimuthDeg(-90)).toBe(270);
    expect(normalizeAzimuthDeg(720)).toBe(0);
    expect(normalizeAzimuthDeg(359.5)).toBe(359.5);
    expect(wrapSignedDeg(180)).toBe(180);
    expect(wrapSignedDeg(-180)).toBe(180);
    expect(wrapSignedDeg(190)).toBe(-170);
    expect(wrapSignedDeg(-190)).toBe(170);
    expect(hemisphereOf(0)).toBe('north');
    expect(hemisphereOf(-0.01)).toBe('south');
    expect(referenceAzimuthDeg('north')).toBe(180);
    expect(referenceAzimuthDeg('south')).toBe(0);
  });
});

describe('D.2 createDocument presets', () => {
  it('horizontal: A_n 180 in the north, 0 in the south, tilt 0 (conventions.md section 5)', () => {
    const n = createDocument({ preset: 'horizontal', place: place(45.76), epochYear: 2026 });
    expect(n.plane).toEqual({ normalAzimuthDeg: 180, tiltDeg: 0, rotationDeg: 0 });
    const s = createDocument({ preset: 'horizontal', place: place(-33.87), epochYear: 2026 });
    expect(s.plane).toEqual({ normalAzimuthDeg: 0, tiltDeg: 0, rotationDeg: 0 });
    const eq = createDocument({ preset: 'horizontal', place: place(0), epochYear: 2026 });
    expect(eq.plane.normalAzimuthDeg).toBe(180);
  });

  it('vertical presets: wall facing the equator, D west positive', () => {
    expect(createDocument({ preset: 'verticalDirect', place: place(45), epochYear: 2026 }).plane).toEqual({ normalAzimuthDeg: 180, tiltDeg: 90, rotationDeg: 0 });
    expect(createDocument({ preset: 'verticalDirect', place: place(-45), epochYear: 2026 }).plane).toEqual({ normalAzimuthDeg: 0, tiltDeg: 90, rotationDeg: 0 });
    expect(createDocument({ preset: 'verticalDeclining', place: place(45), epochYear: 2026 }).plane.normalAzimuthDeg).toBe(210);
    expect(createDocument({ preset: 'verticalDeclining', place: place(45), epochYear: 2026, wallDeclinationDeg: 45 }).plane.normalAzimuthDeg).toBe(225);
    expect(createDocument({ preset: 'verticalDeclining', place: place(45), epochYear: 2026, wallDeclinationDeg: -45 }).plane.normalAzimuthDeg).toBe(135);
    expect(createDocument({ preset: 'inclinedDeclining', place: place(45), epochYear: 2026 }).plane).toEqual({ normalAzimuthDeg: 210, tiltDeg: 70, rotationDeg: 0 });
    expect(createDocument({ preset: 'inclinedDeclining', place: place(45), epochYear: 2026, wallDeclinationDeg: 10, reclinationDeg: -10 }).plane).toEqual({ normalAzimuthDeg: 190, tiltDeg: 100, rotationDeg: 0 });
  });

  it('polar: the plane is parallel to the polar axis (a . n = 0) and the style stands off', () => {
    for (const lat of [-80, -45, -10, 0, 12, 45.76, 70, 89]) {
      const doc = createDocument({ preset: 'polar', place: place(lat), epochYear: 2026 });
      expect(axisAlongNormal(lat, doc.plane.normalAzimuthDeg, doc.plane.tiltDeg), `latitude ${lat}`).toBeCloseTo(0, 12);
      expect(doc.caster.kind).toBe('polarStyle');
      if (doc.caster.kind === 'polarStyle') expect(doc.caster.standOffMm).toBeGreaterThan(0);
      expect(doc.plane.normalAzimuthDeg).toBe(lat >= 0 ? 180 : 0);
    }
  });

  it('equatorial: the plane normal is along the polar axis (|a . n| = 1) and the style stands perpendicular to the plate', () => {
    for (const lat of [-80, -45, -10, 0, 12, 45.76, 70, 89]) {
      const doc = createDocument({ preset: 'equatorial', place: place(lat), epochYear: 2026 });
      expect(Math.abs(axisAlongNormal(lat, doc.plane.normalAzimuthDeg, doc.plane.tiltDeg)), `latitude ${lat}`).toBeCloseTo(1, 12);
      // A polar style whose line is along the plane normal: it is perpendicular to the plate and its foot is the dial centre.
      expect(doc.caster).toMatchObject({ kind: 'polarStyle', footMm: [0, 0], standOffMm: 0 });
      expect(doc.outline.kind).toBe('circle');
    }
  });

  it('style stands off only when the style is nearly parallel to the plane', () => {
    const standOff = (preset: PresetId, lat: number): number => {
      const c = createDocument({ preset, place: place(lat), epochYear: 2026 }).caster;
      return c.kind === 'polarStyle' ? c.standOffMm : -1;
    };
    expect(standOff('horizontal', 45.76)).toBe(0);
    expect(standOff('horizontal', 0)).toBeGreaterThan(0);
    expect(standOff('horizontal', -3)).toBeGreaterThan(0);
    expect(standOff('horizontal', 10)).toBe(0);
    expect(standOff('verticalDirect', 45)).toBe(0);
    expect(standOff('verticalDirect', 88)).toBeGreaterThan(0);
    expect(standOff('verticalDeclining', 45)).toBe(0);
  });

  it('nodus length follows the documented rule: 0.3 x size, rounded to 0.1 mm', () => {
    for (const size of [100, 300, 417.3, 1000]) {
      const doc = createDocument({ preset: 'horizontal', place: place(45), sizeMm: size, epochYear: 2026 });
      expect(doc.caster).toMatchObject({ kind: 'polarStyle', footMm: [0, 0], nodusAlongStyleMm: Math.round(0.3 * size * 10) / 10 });
    }
    const eq = createDocument({ preset: 'equatorial', place: place(45), sizeMm: 200, epochYear: 2026 });
    // Equatorial: 0.15 x size, so that the summer solstice circle (radius z cot 23.44 deg, about 2.3 z) lies inside the plate radius 0.5 x size.
    expect(eq.caster).toEqual({ kind: 'polarStyle', footMm: [0, 0], standOffMm: 0, nodusAlongStyleMm: 30 });
    for (const size of [100, 300, 417.3, 1000]) {
      const e = createDocument({ preset: 'equatorial', place: place(45), sizeMm: size, epochYear: 2026 });
      if (e.caster.kind !== 'polarStyle') throw new Error('equatorial caster must be a polar style');
      expect(e.caster.nodusAlongStyleMm).toBe(Math.round(0.15 * size * 10) / 10);
      expect(e.caster.nodusAlongStyleMm / Math.tan((23.44 * Math.PI) / 180)).toBeLessThan(size / 2);
    }
  });

  it('outline, hours, numerals and layout defaults', () => {
    const h = createDocument({ preset: 'horizontal', place: place(45), epochYear: 2026, language: 'fr' });
    expect(h.outline).toEqual({ kind: 'rect', widthMm: 300, heightMm: 300, centerMm: [0, 60] });
    expect(h.lines.hours).toEqual({ enabled: true, firstHour: 5, lastHour: 19, stepMinutes: 30, longitudeCorrected: false });
    expect(h.layout).toMatchObject({ language: 'fr', numerals: { enabled: true, style: 'roman', heightMm: 15 }, frames: [], border: { enabled: true, offsetMm: 6 } });
    expect(h.time).toEqual({ basis: 'apparent', daylightSaving: false, epochYear: 2026, leapCycleMean: false });
    expect(h.meta.title).toBe('Cadran horizontal, Test');
    const v = createDocument({ preset: 'verticalDirect', place: place(45), epochYear: 2026, title: 'Mine' });
    expect(v.outline).toMatchObject({ kind: 'rect', centerMm: [0, -90] });
    expect(v.meta.title).toBe('Mine');
    const m = createDocument({ preset: 'meridian', place: place(45), epochYear: 2026 });
    expect(m.lines.hours.enabled).toBe(false);
    expect(m.lines.analemmas).toEqual({ enabled: true, hours: [12], branches: 'full' });
    expect(m.lines.noonMark.enabled).toBe(true);
    expect(m.layout.numerals.enabled).toBe(false);
    expect(m.caster).toEqual({ kind: 'perpendicular', footMm: [0, 0], heightMm: 60 });
    expect(createDocument({ preset: 'horizontal', place: { latitudeDeg: 45, longitudeDeg: 5, timeZone: 'UTC' }, epochYear: 2026 }).meta.title).toBe('Horizontal dial');
    expect(createDocument({ preset: 'horizontal', place: place(45), sizeMm: 20, epochYear: 2026 }).layout.numerals.heightMm).toBe(4);
  });

  it('the produced documents are fresh copies that do not share the input place', () => {
    const p = place(45);
    const doc = createDocument({ preset: 'horizontal', place: p, epochYear: 2026 });
    doc.place.latitudeDeg = 1;
    expect(p.latitudeDeg).toBe(45);
    const a = createDocument({ preset: 'horizontal', place: p, epochYear: 2026 });
    const b = createDocument({ preset: 'horizontal', place: p, epochYear: 2026 });
    expect(a).toEqual(b);
    expect(a.lines).not.toBe(b.lines);
  });

  it('every preset gives a valid document for any latitude, size and hemisphere (property)', () => {
    fc.assert(
      fc.property(fc.constantFrom(...PRESET_IDS), finite(-90, 90), finite(10, 5000), fc.constantFrom('en' as const, 'fr' as const, 'es' as const, 'de' as const, 'it' as const), finite(-180, 180), finite(-120, 120), (preset, lat, size, language, lon, decl) => {
        const doc = createDocument({ preset, place: { latitudeDeg: lat, longitudeDeg: lon, timeZone: 'Europe/Paris' }, sizeMm: size, language, epochYear: 2026, wallDeclinationDeg: decl, reclinationDeg: decl / 2 });
        expect(validateDocument(doc).errors).toEqual([]);
        if (preset === 'horizontal') expect(doc.plane.normalAzimuthDeg).toBe(lat >= 0 ? 180 : 0);
      }),
      { numRuns: 500 },
    );
  });

  it('throws RangeError for inputs that cannot give a valid document', () => {
    expect(() => createDocument({ preset: 'horizontal', place: place(91), epochYear: 2026 })).toThrow(RangeError);
    expect(() => createDocument({ preset: 'horizontal', place: place(NaN), epochYear: 2026 })).toThrow(RangeError);
    expect(() => createDocument({ preset: 'horizontal', place: place(45), sizeMm: 0, epochYear: 2026 })).toThrow(RangeError);
    expect(() => createDocument({ preset: 'horizontal', place: place(45), sizeMm: NaN, epochYear: 2026 })).toThrow(RangeError);
    expect(() => createDocument({ preset: 'horizontal', place: place(45), epochYear: 12 })).toThrow(/epochYear/);
    expect(() => createDocument({ preset: 'horizontal', place: { ...place(45), timeZone: '' }, epochYear: 2026 })).toThrow(RangeError);
    expect(() => createDocument({ preset: 'bogus' as PresetId, place: place(45), epochYear: 2026 })).toThrow(/unknown preset/);
    expect(() => createDocument({ preset: 'inclinedDeclining', place: place(45), reclinationDeg: 120, epochYear: 2026 })).toThrow(RangeError);
  });

  it('has an English and a French label for every preset', () => {
    for (const id of PRESET_IDS) {
      expect(PRESET_LABELS[id].en.length).toBeGreaterThan(0);
      expect(PRESET_LABELS[id].fr.length).toBeGreaterThan(0);
      expect(PRESET_LABELS[id].es.length).toBeGreaterThan(0);
      expect(PRESET_LABELS[id].de.length).toBeGreaterThan(0);
      expect(PRESET_LABELS[id].it.length).toBeGreaterThan(0);
    }
  });
});
