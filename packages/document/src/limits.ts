/**
 * Numeric limits and enumerations of Dial Document v1. One source for the validator and for the
 * generated JSON Schema, so the two cannot drift apart.
 */
export const LIMITS = {
  latitudeDeg: { min: -90, max: 90 },
  longitudeDeg: { min: -180, max: 180 },
  elevationM: { min: -1000, max: 9000 },
  /** Azimuths and in-plane rotation: any value in one full turn either side of zero. */
  azimuthDeg: { min: -360, max: 360 },
  tiltDeg: { min: 0, max: 180 },
  rotationDeg: { min: -360, max: 360 },
  angleDeg: { min: -360, max: 360 },
  altitudeDeg: { min: -90, max: 90 },
  /** Any millimetre length or coordinate magnitude: 1 km. */
  maxMm: 1_000_000,
  epochYear: { min: 1600, max: 2600 },
  hour: { min: 0, max: 24 },
  stepMinutes: [1, 5, 10, 15, 20, 30, 60] as readonly number[],
  maxTitleLength: 200,
  maxNotesLength: 20_000,
  maxNameLength: 200,
  maxTextLength: 500,
  maxIdLength: 64,
  maxTimeZoneLength: 64,
  maxFrames: 1000,
  minPolygonPoints: 3,
  maxPolygonPoints: 10_000,
  maxListLength: 1000,
} as const;

/** Syntactic form of an IANA zone identifier (not a lookup in the tz database, which a pure kernel does not have). */
export const TIME_ZONE_PATTERN = '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+)*$';

export const OUTLINE_KINDS = ['rect', 'circle', 'ellipse', 'polygon'] as const;
export const CASTER_KINDS = ['polarStyle', 'perpendicular', 'nodus'] as const;
export const TIME_BASES = ['apparent', 'mean', 'civil'] as const;
export const DECLINATION_SET_NAMES = ['solstices', 'equinoxes', 'zodiac', 'months'] as const;
export const ANALEMMA_BRANCHES = ['full', 'halfYear'] as const;
export const LANGUAGES = ['en', 'fr', 'es', 'de', 'it'] as const;
export const NUMERAL_STYLES = ['arabic', 'roman'] as const;
export const TEXT_ANCHORS = ['start', 'middle', 'end'] as const;
