import { describe, expect, it } from 'vitest';
import { createDocument, planeToWall, validateDocument } from '@adlucem/document';
import { applyPreset, setCasterKind, setOutlineKind, setPlaceCoordinate, setReclination, setWallDeclination, wallAnglesOf, addFrame, outlineSize } from './actions.ts';
import { AppStore } from './store.ts';

const lyon = { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' };
const make = (preset: Parameters<typeof createDocument>[0]['preset'] = 'horizontal') => {
  const s = new AppStore(createDocument({ preset, place: lyon, epochYear: 2026 }));
  s.setUi({ presetId: preset });
  return s;
};

describe('place changes follow the preset in the guided flow', () => {
  it('crossing the equator keeps XII at the top: the plane equals the preset plane of the new place', () => {
    const s = make('horizontal');
    const r = setPlaceCoordinate(s, 'latitudeDeg', -33.87, { adapt: true });
    expect(r.ok).toBe(true);
    const fresh = createDocument({ preset: 'horizontal', place: { ...lyon, latitudeDeg: -33.87 }, epochYear: 2026 });
    expect(s.getDocument().plane).toEqual(fresh.plane);
    expect(s.getDocument().plane.normalAzimuthDeg).toBe(0);
  });
  it('a tilt that depends on latitude (equatorial, polar) is recomputed', () => {
    for (const preset of ['equatorial', 'polar'] as const) {
      const s = make(preset);
      setPlaceCoordinate(s, 'latitudeDeg', 30, { adapt: true });
      const fresh = createDocument({ preset, place: { ...lyon, latitudeDeg: 30 }, epochYear: 2026 });
      expect(s.getDocument().plane, preset).toEqual(fresh.plane);
      expect(s.canUndo).toBe(true);
    }
  });
  it('keeps the user gnomon length while the stand-off follows the latitude', () => {
    const s = make('horizontal');
    s.set('caster.nodusAlongStyleMm', 77);
    setPlaceCoordinate(s, 'latitudeDeg', 0.1, { adapt: true });
    const c = s.getDocument().caster;
    expect(c.kind === 'polarStyle' && c.nodusAlongStyleMm).toBe(77);
    expect(c.kind === 'polarStyle' && c.standOffMm).toBeGreaterThan(0);
  });
  it('does not touch a plane the user changed by hand', () => {
    const s = make('horizontal');
    s.set('plane.normalAzimuthDeg', 100);
    setPlaceCoordinate(s, 'latitudeDeg', -20, { adapt: true });
    expect(s.getDocument().plane.normalAzimuthDeg).toBe(100);
  });
  it('without adapt (expert panel) only the field changes', () => {
    const s = make('horizontal');
    const plane = s.getDocument().plane;
    setPlaceCoordinate(s, 'latitudeDeg', -33.87);
    expect(s.getDocument().plane).toBe(plane);
  });
  it('an invalid latitude is rejected and leaves everything', () => {
    const s = make('horizontal');
    const d = s.getDocument();
    expect(setPlaceCoordinate(s, 'latitudeDeg', 200, { adapt: true }).ok).toBe(false);
    expect(s.getDocument()).toBe(d);
  });
});

describe('wall helpers', () => {
  it('declination and reclination map to the stored azimuth and tilt through the document helpers', () => {
    const s = make('verticalDeclining');
    setWallDeclination(s, 30);
    expect(s.getDocument().plane.normalAzimuthDeg).toBe(210);
    expect(wallAnglesOf(s.getDocument()).declinationDeg).toBe(30);
    setReclination(s, 20);
    expect(s.getDocument().plane.tiltDeg).toBe(70);
    expect(wallAnglesOf(s.getDocument()).reclinationDeg).toBe(20);
    expect(setReclination(s, 95).ok).toBe(false);
  });
  it('southern hemisphere rule: declination from the north', () => {
    const s = new AppStore(createDocument({ preset: 'verticalDirect', place: { ...lyon, latitudeDeg: -34 }, epochYear: 2026 }));
    setWallDeclination(s, 25);
    expect(s.getDocument().plane.normalAzimuthDeg).toBe(25);
    expect(planeToWall(25, 90, 'south').declinationDeg).toBe(25);
  });
  it('declination field round-trips through any bearing', () => {
    const s = make('verticalDirect');
    for (const d of [-179, -90, -1, 0, 45, 90, 180]) {
      setWallDeclination(s, d);
      const back = wallAnglesOf(s.getDocument()).declinationDeg;
      expect(((back - d + 540) % 360) - 180).toBeCloseTo(0, 9);
    }
  });
});

describe('preset, outline and caster switching', () => {
  it('applyPreset keeps place, title, language and size and is undoable', () => {
    const s = make('horizontal');
    s.set('meta.title', 'Mon cadran');
    s.set('outline', { kind: 'rect', widthMm: 250, heightMm: 250, centerMm: [0, 50] });
    const before = s.getDocument();
    expect(applyPreset(s, 'verticalDeclining', { declinationDeg: 40 }).ok).toBe(true);
    const d = s.getDocument();
    expect(d.meta.title).toBe('Mon cadran');
    expect(d.place).toEqual(before.place);
    expect(outlineSize(d.outline)).toBe(250);
    expect(wallAnglesOf(d).declinationDeg).toBe(40);
    expect(s.getUi().presetId).toBe('verticalDeclining');
    s.undo();
    expect(s.getDocument()).toBe(before);
  });
  it('every outline kind and caster kind switch yields a valid, drawable document', () => {
    const s = make('horizontal');
    for (const k of ['circle', 'ellipse', 'polygon', 'rect'] as const) {
      expect(setOutlineKind(s, k).ok).toBe(true);
      expect(validateDocument(s.getDocument()).ok).toBe(true);
      expect(s.getRender().error).toBeNull();
    }
    for (const k of ['perpendicular', 'nodus', 'polarStyle'] as const) {
      expect(setCasterKind(s, k).ok).toBe(true);
      expect(validateDocument(s.getDocument()).ok).toBe(true);
      expect(s.getRender().error).toBeNull();
    }
  });
  it('addFrame creates unique ids', () => {
    const s = make();
    addFrame(s);
    addFrame(s);
    const ids = s.getDocument().layout.frames.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(2);
  });
});
