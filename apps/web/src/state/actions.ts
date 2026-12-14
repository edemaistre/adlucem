/** Document edits that touch several fields at once. Every one is a single undo step. */
import {
  batch,
  createDocument,
  hemisphereOf,
  insertItem,
  PRESET_LABELS,
  planeToWall,
  removePath,
  setPath,
  wallToPlane,
  type CasterSpec,
  type Command,
  type DialDocument,
  type JsonValue,
  type OutlineSpec,
  type PresetId,
} from '@adlucem/document';
import type { AppStore, EditResult } from './store.ts';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const json = (x: unknown): JsonValue => x as JsonValue;

/** Largest dimension of the outline, mm. */
export function outlineSize(o: OutlineSpec): number {
  switch (o.kind) {
    case 'rect':
    case 'ellipse':
      return Math.max(o.widthMm, o.heightMm);
    case 'circle':
      return o.diameterMm;
    case 'polygon': {
      const xs = o.pointsMm.map((p) => p[0]);
      const ys = o.pointsMm.map((p) => p[1]);
      return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    }
  }
}

/** Plane and caster a preset gives for a place, keeping the user's wall angles. Null when the kernel refuses the inputs. */
function presetGeometry(doc: DialDocument, preset: PresetId, place: DialDocument['place']): { plane: DialDocument['plane']; caster: CasterSpec } | null {
  try {
    const wall = planeToWall(doc.plane.normalAzimuthDeg, doc.plane.tiltDeg, hemisphereOf(doc.place.latitudeDeg));
    const fresh = createDocument({
      preset,
      place,
      sizeMm: Math.max(1, outlineSize(doc.outline)),
      epochYear: doc.time.epochYear,
      wallDeclinationDeg: wall.declinationDeg,
      reclinationDeg: Math.max(-90, Math.min(90, wall.reclinationDeg)),
    });
    return { plane: fresh.plane, caster: fresh.caster };
  } catch {
    return null;
  }
}

/**
 * Set latitude or longitude. When a preset is in force and the plane still is the preset's plane for the old
 * place (guided flow), the plane and the style stand-off follow the new latitude, for example XII stays at the top
 * after crossing the equator. Expert edits pass `adapt: false` and change only the field.
 */
export function setPlaceCoordinate(store: AppStore, field: 'latitudeDeg' | 'longitudeDeg', value: number, opts: { coalesceKey?: string; adapt?: boolean } = {}): EditResult {
  const doc = store.getDocument();
  const co = opts.coalesceKey ? { coalesceKey: opts.coalesceKey } : {};
  const preset = store.getUi().presetId;
  if (field === 'latitudeDeg' && opts.adapt && preset) {
    const before = presetGeometry(doc, preset, doc.place);
    const nextPlace = { ...doc.place, latitudeDeg: value };
    const after = before && JSON.stringify(before.plane) === JSON.stringify(doc.plane) ? presetGeometry(doc, preset, nextPlace) : null;
    if (after) {
      const caster = doc.caster.kind === after.caster.kind ? mergeCaster(doc.caster, after.caster) : after.caster;
      return store.apply(batch([setPath('place.latitudeDeg', value), setPath('plane', json(after.plane)), setPath('caster', json(caster))], co));
    }
  }
  return store.apply(setPath(`place.${field}`, value, co));
}

function mergeCaster(user: CasterSpec, fresh: CasterSpec): CasterSpec {
  if (user.kind === 'polarStyle' && fresh.kind === 'polarStyle') return { ...user, standOffMm: fresh.standOffMm };
  return user;
}

/** New document for a preset, keeping place, title, language and time settings of the current one. */
export function applyPreset(store: AppStore, preset: PresetId, opts: { declinationDeg?: number; reclinationDeg?: number } = {}): EditResult {
  const doc = store.getDocument();
  let fresh: DialDocument;
  // The generated title follows the type until the person has written their own; a rectangular sheet keeps its width and height.
  const oldPreset = store.getUi().presetId;
  const oldLang = doc.layout.language === 'fr' ? 'fr' : 'en';
  const autoTitle = oldPreset !== null && doc.meta.title.startsWith(PRESET_LABELS[oldPreset][oldLang]);
  try {
    fresh = createDocument({
      preset,
      place: clone(doc.place),
      sizeMm: Math.max(1, outlineSize(doc.outline)),
      language: doc.layout.language,
      epochYear: doc.time.epochYear,
      ...(autoTitle ? {} : { title: doc.meta.title }),
      ...(opts.declinationDeg !== undefined ? { wallDeclinationDeg: opts.declinationDeg } : {}),
      ...(opts.reclinationDeg !== undefined ? { reclinationDeg: opts.reclinationDeg } : {}),
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), path: '' };
  }
  if (doc.outline.kind === 'rect' && fresh.outline.kind === 'rect' && preset !== 'meridian' && oldPreset !== 'meridian') {
    fresh = { ...fresh, outline: { ...fresh.outline, widthMm: doc.outline.widthMm, heightMm: doc.outline.heightMm } };
  }
  const r = store.apply(setPath('', json(fresh), { label: `preset:${preset}` }));
  if (r.ok) store.setUi({ presetId: preset });
  return r;
}

export function setWallBearing(store: AppStore, bearingDeg: number, coalesceKey?: string): EditResult {
  store.setUi({ presetId: store.getUi().presetId });
  return store.apply(setPath('plane.normalAzimuthDeg', bearingDeg, coalesceKey ? { coalesceKey } : {}));
}

/** Wall declination (from the equator-facing direction, west positive in the north) to the stored normal azimuth. */
export function setWallDeclination(store: AppStore, declinationDeg: number, coalesceKey?: string): EditResult {
  const doc = store.getDocument();
  try {
    const p = wallToPlane(declinationDeg, 0, hemisphereOf(doc.place.latitudeDeg));
    return store.apply(setPath('plane.normalAzimuthDeg', p.normalAzimuthDeg, coalesceKey ? { coalesceKey } : {}));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), path: 'plane.normalAzimuthDeg' };
  }
}

/** Reclination from the vertical to the stored tilt (tilt = 90 - reclination). */
export function setReclination(store: AppStore, reclinationDeg: number, coalesceKey?: string): EditResult {
  try {
    const p = wallToPlane(0, reclinationDeg);
    return store.apply(setPath('plane.tiltDeg', p.tiltDeg, coalesceKey ? { coalesceKey } : {}));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), path: 'plane.tiltDeg' };
  }
}

export function wallAnglesOf(doc: DialDocument): { declinationDeg: number; reclinationDeg: number } {
  return planeToWall(doc.plane.normalAzimuthDeg, doc.plane.tiltDeg, hemisphereOf(doc.place.latitudeDeg));
}

export function defaultOutline(kind: OutlineSpec['kind'], size: number, centre: [number, number]): OutlineSpec {
  switch (kind) {
    case 'rect':
      return { kind, widthMm: size, heightMm: size, centerMm: centre };
    case 'circle':
      return { kind, diameterMm: size, centerMm: centre };
    case 'ellipse':
      return { kind, widthMm: size, heightMm: Math.round(size * 0.7), centerMm: centre };
    case 'polygon': {
      const r = size / 2;
      const pts = [0, 1, 2, 3, 4, 5].map((i): [number, number] => [Math.round((centre[0] + r * Math.cos((i * Math.PI) / 3)) * 10) / 10, Math.round((centre[1] + r * Math.sin((i * Math.PI) / 3)) * 10) / 10]);
      return { kind, pointsMm: pts };
    }
  }
}

function outlineCentre(o: OutlineSpec): [number, number] {
  if (o.kind === 'polygon') {
    const n = o.pointsMm.length || 1;
    return [o.pointsMm.reduce((s, p) => s + p[0], 0) / n, o.pointsMm.reduce((s, p) => s + p[1], 0) / n];
  }
  return [...o.centerMm];
}

export function setOutlineKind(store: AppStore, kind: OutlineSpec['kind']): EditResult {
  const o = store.getDocument().outline;
  if (o.kind === kind) return { ok: true, changed: false };
  return store.apply(setPath('outline', json(defaultOutline(kind, outlineSize(o), outlineCentre(o))), { label: 'outline-kind' }));
}

export function setCasterKind(store: AppStore, kind: CasterSpec['kind']): EditResult {
  const doc = store.getDocument();
  const c = doc.caster;
  if (c.kind === kind) return { ok: true, changed: false };
  const size = Math.max(1, outlineSize(doc.outline));
  const foot: [number, number] = c.kind === 'nodus' ? [c.positionMm[0], c.positionMm[1]] : [...c.footMm];
  const len = c.kind === 'polarStyle' ? c.nodusAlongStyleMm : c.kind === 'perpendicular' ? c.heightMm : c.positionMm[2];
  let next: CasterSpec;
  if (kind === 'polarStyle') next = { kind, footMm: foot, standOffMm: 0, nodusAlongStyleMm: len };
  else if (kind === 'perpendicular') next = { kind, footMm: foot, heightMm: len > 0 ? len : 0.2 * size };
  else next = { kind, positionMm: [foot[0], foot[1], len > 0 ? len : 0.2 * size] };
  return store.apply(setPath('caster', json(next), { label: 'caster-kind' }));
}

export function addFrame(store: AppStore): EditResult {
  const frames = store.getDocument().layout.frames;
  let n = frames.length + 1;
  const ids = new Set(frames.map((f) => f.id));
  while (ids.has(`frame-${n}`)) n++;
  const size = Math.max(1, outlineSize(store.getDocument().outline));
  return store.apply(insertItem('layout.frames', frames.length, json({ id: `frame-${n}`, text: '', positionMm: [0, -size * 0.45], heightMm: Math.max(4, size * 0.03), angleDeg: 0, anchor: 'middle' })));
}

export function removeAtPath(store: AppStore, path: string): EditResult {
  return store.apply(removePath(path));
}

export type { Command };
