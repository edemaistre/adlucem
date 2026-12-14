import { DOCUMENT_SCHEMA, DOCUMENT_VERSION } from './types.ts';
import type { DialDocument, LinesSpec, OutlineSpec, Place, CasterSpec, PlaneSpec } from './types.ts';
import { cloneJson } from './json.ts';
import { validateDocument } from './validate.ts';

/**
 * Presets and defaults (conventions.md sections 5 and 6).
 *
 * Plate size rule. `sizeMm` is the largest dimension of the plate (default 300 mm). Every preset
 * derives its lengths from it:
 *   - nodus distance along the style (polar style) or gnomon height (perpendicular):
 *     NODUS_FRACTION x sizeMm = 0.3 x sizeMm, rounded to 0.1 mm. At mid latitudes this keeps the
 *     winter noon shadow of the nodus on a plate of that size, and keeps the summer declination arcs
 *     readable.
 *   - style stand-off (height of the style line above the plane at the foot): 0 when the style
 *     meets the plane at the dial centre; 0.15 x sizeMm when the style is nearly parallel to the plane
 *     (|a'z| < sin 5 deg), where the centre would otherwise sit out of reach; 0.25 x sizeMm for the polar
 *     dial, whose style is parallel to the plane by construction.
 *   - numeral height: 0.05 x sizeMm, at least 4 mm.
 * The style foot is the dial centre, at plane coordinates (0, 0).
 */
export const NODUS_FRACTION = 0.3;
export const STANDOFF_NEAR_PARALLEL_FRACTION = 0.15;
export const STANDOFF_POLAR_FRACTION = 0.25;
/** Equatorial dial: nodus height along the perpendicular style, as a fraction of the plate size (see the plate size rule). */
export const EQUATORIAL_NODUS_FRACTION = 0.15;
export const DEFAULT_SIZE_MM = 300;

export type PresetId = 'horizontal' | 'verticalDirect' | 'verticalDeclining' | 'inclinedDeclining' | 'polar' | 'equatorial' | 'meridian';

export const PRESET_IDS: readonly PresetId[] = ['horizontal', 'verticalDirect', 'verticalDeclining', 'inclinedDeclining', 'polar', 'equatorial', 'meridian'];

export const PRESET_LABELS: Readonly<Record<PresetId, { en: string; fr: string; es: string; de: string; it: string }>> = {
  horizontal: { en: 'Horizontal dial', fr: 'Cadran horizontal', es: 'Cuadrante horizontal', de: 'Horizontale Sonnenuhr', it: 'Meridiana orizzontale' },
  verticalDirect: { en: 'Vertical dial, direct wall', fr: 'Cadran vertical, mur non déclinant', es: 'Cuadrante vertical, muro no declinante', de: 'Vertikale Sonnenuhr, nicht deklinierende Wand', it: 'Meridiana verticale, muro non declinante' },
  verticalDeclining: { en: 'Vertical dial, declining wall', fr: 'Cadran vertical, mur déclinant', es: 'Cuadrante vertical declinante', de: 'Vertikale Sonnenuhr, deklinierende Wand', it: 'Meridiana verticale declinante' },
  inclinedDeclining: { en: 'Inclined declining dial', fr: 'Cadran incliné et déclinant', es: 'Cuadrante inclinado declinante', de: 'Geneigte deklinierende Sonnenuhr', it: 'Meridiana inclinata declinante' },
  polar: { en: 'Polar dial', fr: 'Cadran polaire', es: 'Cuadrante polar', de: 'Polare Sonnenuhr', it: 'Meridiana polare' },
  equatorial: { en: 'Equatorial dial', fr: 'Cadran équatorial', es: 'Cuadrante ecuatorial', de: 'Äquatorialsonnenuhr', it: 'Meridiana equatoriale' },
  meridian: { en: 'Meridian dial', fr: 'Cadran méridien', es: 'Cuadrante meridiano', de: 'Meridianuhr', it: 'Meridiana del mezzogiorno' },
};

/** Default wall declination of the declining presets, degrees (south-west wall in the north, west positive). */
export const DEFAULT_DECLINATION_DEG = 30;
/** Default reclination of the inclined preset, degrees (plane leaning back, facing up). */
export const DEFAULT_RECLINATION_DEG = 20;

export type Hemisphere = 'north' | 'south';

export const hemisphereOf = (latitudeDeg: number): Hemisphere => (latitudeDeg >= 0 ? 'north' : 'south');

/** Azimuth reduced to [0, 360). */
export function normalizeAzimuthDeg(deg: number): number {
  if (deg >= 0 && deg < 360) return deg;
  const r = ((deg % 360) + 360) % 360;
  return r === 360 ? 0 : r;
}

/** Signed angle reduced to (-180, 180]. Values already inside the interval are returned unchanged. */
export function wrapSignedDeg(deg: number): number {
  if (deg > -180 && deg <= 180) return deg;
  const r = normalizeAzimuthDeg(deg);
  return r > 180 ? r - 360 : r;
}

export interface PlaneAngles {
  /** Azimuth of the outward normal in [0, 360), from North clockwise. */
  normalAzimuthDeg: number;
  /** Tilt from the horizontal in [0, 180]. */
  tiltDeg: number;
}

export interface WallAngles {
  /** Wall declination in (-180, 180]: zero for a wall facing the equator, positive towards the west (north) or east (south). */
  declinationDeg: number;
  /** Reclination from the vertical in [-90, 90]: positive for a plane leaning back and facing up. */
  reclinationDeg: number;
}

/** Azimuth of the outward normal of a wall that faces the equator: 180 in the north, 0 in the south. */
export const referenceAzimuthDeg = (hemisphere: Hemisphere): number => (hemisphere === 'north' ? 180 : 0);

/**
 * Wall declination and reclination to plane orientation (conventions.md section 6).
 * North: `A_n = 180 + D` (D from the South, west positive). South: `A_n = 0 + D` (D from the North,
 * east positive; this southern convention is marked [to verify] in conventions.md, and the document
 * itself always stores A_n). `tau = 90 - r`. Throws RangeError for non-finite input or a
 * reclination outside [-90, 90].
 */
export function wallToPlane(declinationDeg: number, reclinationDeg = 0, hemisphere: Hemisphere = 'north'): PlaneAngles {
  if (!Number.isFinite(declinationDeg)) throw new RangeError('wall declination must be a finite number');
  if (!Number.isFinite(reclinationDeg) || reclinationDeg < -90 || reclinationDeg > 90) throw new RangeError('reclination must be a finite number in [-90, 90]');
  return {
    normalAzimuthDeg: normalizeAzimuthDeg(referenceAzimuthDeg(hemisphere) + declinationDeg),
    tiltDeg: 90 - reclinationDeg,
  };
}

/** Inverse of {@link wallToPlane}. Throws RangeError for non-finite input or a tilt outside [0, 180]. */
export function planeToWall(normalAzimuthDeg: number, tiltDeg: number, hemisphere: Hemisphere = 'north'): WallAngles {
  if (!Number.isFinite(normalAzimuthDeg)) throw new RangeError('normal azimuth must be a finite number');
  if (!Number.isFinite(tiltDeg) || tiltDeg < 0 || tiltDeg > 180) throw new RangeError('tilt must be a finite number in [0, 180]');
  return {
    declinationDeg: wrapSignedDeg(normalAzimuthDeg - referenceAzimuthDeg(hemisphere)),
    reclinationDeg: 90 - tiltDeg,
  };
}

/** Component of the polar axis along the plane normal, `a . n` (conventions.md sections 4 and 5). Zero when the style is parallel to the plane. */
export function axisAlongNormal(latitudeDeg: number, normalAzimuthDeg: number, tiltDeg: number): number {
  const rad = Math.PI / 180;
  const phi = latitudeDeg * rad;
  const tau = tiltDeg * rad;
  const an = normalAzimuthDeg * rad;
  return Math.cos(phi) * Math.sin(tau) * Math.cos(an) + Math.sin(phi) * Math.cos(tau);
}

export interface CreateDocumentOptions {
  preset: PresetId;
  place: Place;
  /** Largest dimension of the plate in millimetres. Default 300. */
  sizeMm?: number;
  language?: 'en' | 'fr' | 'es' | 'de' | 'it';
  /** Calendar year the declination and equation of time are taken from. */
  epochYear: number;
  /** Declining presets only: wall declination in degrees (default 30). */
  wallDeclinationDeg?: number;
  /** Inclined preset only: reclination in degrees (default 20). */
  reclinationDeg?: number;
  /** Replaces the generated title. */
  title?: string;
}

const round1 = (x: number): number => Math.round(x * 10) / 10;

function defaultLines(hours: { first: number; last: number; enabled: boolean }, extra: Partial<LinesSpec> = {}): LinesSpec {
  return {
    hours: { enabled: hours.enabled, firstHour: hours.first, lastHour: hours.last, stepMinutes: 30, longitudeCorrected: false },
    declination: { enabled: true, sets: ['solstices', 'equinoxes'] },
    analemmas: { enabled: false, hours: [12], branches: 'full' },
    babylonian: { enabled: false },
    italian: { enabled: false },
    unequal: { enabled: false },
    sidereal: { enabled: false },
    azimuth: { enabled: false, valuesDeg: [] },
    altitude: { enabled: false, valuesDeg: [] },
    horizon: { enabled: false },
    noonMark: { enabled: false },
    noonOtherPlace: { enabled: false, longitudeDeg: 0 },
    furniture: { centreMark: true, substyleLine: true, nodusFoot: true, styleOutline: false },
    ...extra,
  };
}

/**
 * Build a complete, valid Dial Document from a preset and a place (conventions.md sections 5 to 8).
 *
 * | preset | plane (north) | caster | outline | hours |
 * |---|---|---|---|---|
 * | horizontal | A_n 180 (south hemisphere 0), tilt 0 | polar style at the centre | square, centre (0, 0.2 size) | 5 to 19 |
 * | verticalDirect | A_n 180 (south 0), tilt 90 | polar style at the centre | square, centre (0, -0.3 size) | 7 to 17 |
 * | verticalDeclining | A_n 180 + D, tilt 90, D = 30 by default | polar style | square, centre (0, -0.3 size) | 7 to 17 |
 * | inclinedDeclining | A_n 180 + D, tilt 90 - r (D = 30, r = 20) | polar style | square, centre (0, -0.3 size) | 7 to 17 |
 * | polar | A_n 180 (south 0), tilt = abs(latitude): plane parallel to the axis | polar style, stand-off 0.25 size | square | 8 to 16 |
 * | equatorial | A_n 0 (south 180), tilt 90 - abs(latitude): normal along the axis | perpendicular gnomon | circle | 5 to 19 |
 * | meridian | as verticalDirect | perpendicular gnomon, height 0.2 size | rectangle 0.4 size by size | none; noon analemma and noon mark |
 *
 * Throws RangeError with the validation messages when the inputs cannot give a valid document (for
 * example a latitude outside [-90, 90]).
 */
export function createDocument(options: CreateDocumentOptions): DialDocument {
  const { preset, epochYear } = options;
  const size = options.sizeMm ?? DEFAULT_SIZE_MM;
  const language = options.language ?? 'en';
  const place: Place = cloneJson(options.place);
  if (!PRESET_IDS.includes(preset)) throw new RangeError(`unknown preset "${String(preset)}"`);
  if (!Number.isFinite(size) || size <= 0) throw new RangeError('sizeMm must be a positive finite number');
  if (!Number.isFinite(place.latitudeDeg)) throw new RangeError('place.latitudeDeg must be a finite number');

  const hemisphere = hemisphereOf(place.latitudeDeg);
  const absLat = Math.abs(place.latitudeDeg);
  const nodus = round1(NODUS_FRACTION * size);
  const numeralHeight = Math.max(4, round1(0.05 * size));

  let plane: PlaneSpec;
  let caster: CasterSpec;
  let outline: OutlineSpec;
  let lines: LinesSpec;
  let numerals = true;

  const polarStyle = (standOff: number): CasterSpec => ({ kind: 'polarStyle', footMm: [0, 0], standOffMm: round1(standOff), nodusAlongStyleMm: nodus });
  const styleFor = (p: PlaneSpec): CasterSpec => {
    const az = Math.abs(axisAlongNormal(place.latitudeDeg, p.normalAzimuthDeg, p.tiltDeg));
    return polarStyle(az < Math.sin((5 * Math.PI) / 180) ? STANDOFF_NEAR_PARALLEL_FRACTION * size : 0);
  };
  const square = (cy: number): OutlineSpec => ({ kind: 'rect', widthMm: size, heightMm: size, centerMm: [0, round1(cy * size)] });

  switch (preset) {
    case 'horizontal':
      plane = { normalAzimuthDeg: referenceAzimuthDeg(hemisphere), tiltDeg: 0, rotationDeg: 0 };
      caster = styleFor(plane);
      outline = square(0.2);
      lines = defaultLines({ first: 5, last: 19, enabled: true });
      break;
    case 'verticalDirect':
      plane = { ...wallToPlane(0, 0, hemisphere), rotationDeg: 0 };
      caster = styleFor(plane);
      outline = square(-0.3);
      lines = defaultLines({ first: 7, last: 17, enabled: true });
      break;
    case 'verticalDeclining':
      plane = { ...wallToPlane(options.wallDeclinationDeg ?? DEFAULT_DECLINATION_DEG, 0, hemisphere), rotationDeg: 0 };
      caster = styleFor(plane);
      outline = square(-0.3);
      lines = defaultLines({ first: 7, last: 17, enabled: true });
      break;
    case 'inclinedDeclining':
      plane = { ...wallToPlane(options.wallDeclinationDeg ?? DEFAULT_DECLINATION_DEG, options.reclinationDeg ?? DEFAULT_RECLINATION_DEG, hemisphere), rotationDeg: 0 };
      caster = styleFor(plane);
      outline = square(-0.3);
      lines = defaultLines({ first: 7, last: 17, enabled: true });
      break;
    case 'polar':
      plane = { normalAzimuthDeg: referenceAzimuthDeg(hemisphere), tiltDeg: absLat, rotationDeg: 0 };
      caster = polarStyle(STANDOFF_POLAR_FRACTION * size);
      outline = square(0);
      lines = defaultLines({ first: 8, last: 16, enabled: true });
      break;
    case 'equatorial':
      plane = { normalAzimuthDeg: hemisphere === 'north' ? 0 : 180, tiltDeg: 90 - absLat, rotationDeg: 0 };
      // A polar style perpendicular to the plate (n . a = +-1): the centre is the foot, the hour lines are radial rays 15 degrees apart,
      // and the nodus height puts the summer solstice circle (radius z cot 23.44 deg, about 2.3 z) inside the plate (see the plate size rule).
      caster = { kind: 'polarStyle', footMm: [0, 0], standOffMm: 0, nodusAlongStyleMm: round1(EQUATORIAL_NODUS_FRACTION * size) };
      outline = { kind: 'circle', diameterMm: size, centerMm: [0, 0] };
      lines = defaultLines({ first: 5, last: 19, enabled: true });
      break;
    case 'meridian':
      plane = { ...wallToPlane(0, 0, hemisphere), rotationDeg: 0 };
      caster = { kind: 'perpendicular', footMm: [0, 0], heightMm: round1(0.2 * size) };
      outline = { kind: 'rect', widthMm: round1(0.4 * size), heightMm: size, centerMm: [0, round1(-0.4 * size)] };
      lines = defaultLines(
        { first: 11, last: 13, enabled: false },
        { analemmas: { enabled: true, hours: [12], branches: 'full' }, noonMark: { enabled: true } },
      );
      numerals = false;
      break;
  }

  const placeLabel = place.name ? `, ${place.name}` : '';
  const doc: DialDocument = {
    schema: DOCUMENT_SCHEMA,
    version: DOCUMENT_VERSION,
    meta: { title: options.title ?? `${PRESET_LABELS[preset][language]}${placeLabel}` },
    place,
    plane,
    outline,
    caster,
    time: { basis: 'apparent', daylightSaving: false, epochYear, leapCycleMean: false },
    lines,
    layout: {
      language,
      numerals: { enabled: numerals, style: 'roman', heightMm: numeralHeight },
      frames: [],
      border: { enabled: true, offsetMm: round1(0.02 * size) },
    },
  };

  const res = validateDocument(doc);
  if (!res.ok) throw new RangeError(`createDocument: ${res.errors.map((e) => `${e.path || '(root)'} ${e.message}`).join('; ')}`);
  return doc;
}
