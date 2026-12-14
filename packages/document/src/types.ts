/**
 * Dial Document v1: the plain JSON a dial is made of (conventions.md sections 5 to 8).
 * Degrees and millimetres in the file; the kernel converts at its boundary.
 * Contract owned by @adlucem/document. Additive changes only during the run, each logged in docs/DECISIONS.md.
 */
export const DOCUMENT_SCHEMA = 'gnomon.dial' as const;
export const DOCUMENT_VERSION = 1 as const;

export type Vec2 = [number, number];

export interface Place {
  name?: string;
  latitudeDeg: number;
  longitudeDeg: number;
  elevationM?: number;
  /** IANA time zone identifier, e.g. "Europe/Paris". */
  timeZone: string;
}

/** Receiver plane (conventions.md section 5). */
export interface PlaneSpec {
  /** Azimuth of the outward normal, degrees from North clockwise. */
  normalAzimuthDeg: number;
  /** Tilt from the horizontal: 0 faces up, 90 vertical wall, 180 faces down. */
  tiltDeg: number;
  /** In-plane rotation of the drawing, degrees counter-clockwise as seen by the viewer. */
  rotationDeg: number;
}

export type OutlineSpec =
  | { kind: 'rect'; widthMm: number; heightMm: number; centerMm: Vec2 }
  | { kind: 'circle'; diameterMm: number; centerMm: Vec2 }
  | { kind: 'ellipse'; widthMm: number; heightMm: number; centerMm: Vec2 }
  | { kind: 'polygon'; pointsMm: Vec2[] };

export type CasterSpec =
  /** Polar style (parallel to the Earth axis). The style line passes through the point above `footMm` at height `standOffMm`. */
  | { kind: 'polarStyle'; footMm: Vec2; standOffMm: number; nodusAlongStyleMm: number; lengthMm?: number; thicknessMm?: number }
  /** Gnomon perpendicular to the plane, nodus at `heightMm` above `footMm`. */
  | { kind: 'perpendicular'; footMm: Vec2; heightMm: number }
  /** Free nodus at plane coordinates (x, y) and height z above the surface, millimetres. */
  | { kind: 'nodus'; positionMm: [number, number, number] };

export interface TimeSpec {
  /** Time system the numerals and analemmas are labelled in. */
  basis: 'apparent' | 'mean' | 'civil';
  /** Civil basis only: number the hours with daylight saving applied. */
  daylightSaving: boolean;
  /** Civil basis only: zone meridian in degrees east; default 15 x the standard UTC offset of the time zone. */
  zoneMeridianDeg?: number;
  /** Calendar year the declination and equation of time are taken from. */
  epochYear: number;
  /** Average the four years starting at epochYear (leap-cycle mean). */
  leapCycleMean: boolean;
}

export type DeclinationSet = 'solstices' | 'equinoxes' | 'zodiac' | 'months' | { kind: 'date'; month: number; day: number };

export interface LinesSpec {
  hours: {
    enabled: boolean;
    firstHour: number;
    lastHour: number;
    /** Subdivision step in minutes: 60, 30, 20, 15, 10, 5 or 1. */
    stepMinutes: number;
    /** Shift apparent-time lines by the longitude difference to the zone meridian. */
    longitudeCorrected: boolean;
    /**
     * Draw each hour line (and its subdivision lines) only between the winter-solstice and summer-solstice declination curves,
     * as on a traditional dial. Optional, absent means false. See docs/DECISIONS.md (2026-12-13, hideOutsideSolstices).
     */
    hideOutsideSolstices?: boolean;
  };
  declination: { enabled: boolean; sets: DeclinationSet[] };
  analemmas: { enabled: boolean; hours: number[]; branches: 'full' | 'halfYear' };
  babylonian: { enabled: boolean };
  italian: { enabled: boolean };
  unequal: { enabled: boolean };
  sidereal: { enabled: boolean };
  azimuth: { enabled: boolean; valuesDeg: number[] };
  altitude: { enabled: boolean; valuesDeg: number[] };
  horizon: { enabled: boolean };
  noonMark: { enabled: boolean };
  noonOtherPlace: { enabled: boolean; longitudeDeg: number };
  furniture: { centreMark: boolean; substyleLine: boolean; nodusFoot: boolean; styleOutline: boolean };
}

export interface TextFrame {
  id: string;
  text: string;
  positionMm: Vec2;
  heightMm: number;
  angleDeg: number;
  anchor: 'start' | 'middle' | 'end';
}

export interface LayoutSpec {
  language: 'en' | 'fr' | 'es' | 'de' | 'it';
  numerals: {
    enabled: boolean;
    style: 'arabic' | 'roman';
    heightMm: number;
    /** Label the hours 13 to 24 as 1 to 12 (a 12 hour face). Default false (hours labelled 5 to 19 as they are). */
    fold12?: boolean;
  };
  frames: TextFrame[];
  border: { enabled: boolean; offsetMm: number };
}

export interface DialDocument {
  schema: typeof DOCUMENT_SCHEMA;
  version: typeof DOCUMENT_VERSION;
  meta: { title: string; notes?: string };
  place: Place;
  plane: PlaneSpec;
  outline: OutlineSpec;
  caster: CasterSpec;
  time: TimeSpec;
  lines: LinesSpec;
  layout: LayoutSpec;
}
