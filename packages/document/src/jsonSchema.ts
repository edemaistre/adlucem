import { DOCUMENT_SCHEMA, DOCUMENT_VERSION } from './types.ts';
import {
  ANALEMMA_BRANCHES,
  DECLINATION_SET_NAMES,
  LANGUAGES,
  LIMITS,
  NUMERAL_STYLES,
  TEXT_ANCHORS,
  TIME_BASES,
  TIME_ZONE_PATTERN,
} from './limits.ts';

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Schema = { [k: string]: Json };

const num = (min: number, max: number): Schema => ({ type: 'number', minimum: min, maximum: max });
const positive = (): Schema => ({ type: 'number', exclusiveMinimum: 0, maximum: LIMITS.maxMm });
const bool = (): Schema => ({ type: 'boolean' });
const str = (max: number, min = 0): Schema => (min > 0 ? { type: 'string', minLength: min, maxLength: max } : { type: 'string', maxLength: max });
const en = (values: readonly string[]): Schema => ({ enum: [...values] });
const ref = (name: string): Schema => ({ $ref: `#/$defs/${name}` });

function obj(properties: Record<string, Schema>, optionalKeys: string[] = []): Schema {
  return {
    type: 'object',
    properties,
    required: Object.keys(properties).filter((k) => !optionalKeys.includes(k)),
  };
}

function enabledObj(properties: Record<string, Schema> = {}): Schema {
  return obj({ enabled: bool(), ...properties });
}

/**
 * The published JSON Schema (draft 2020-12) of Dial Document v1, built from the same limits as the
 * validator. `packages/document/schema/dial.schema.json` is this object serialised, and a test fails
 * when the file and this function disagree. The schema covers types, ranges, enumerations and
 * array sizes. The checks that compare two fields are not expressible in it and are done by
 * `validateDocument` only: firstHour < lastHour, unique frame ids, non-zero polygon area, and
 * days per month of a date declination set.
 */
export function buildJsonSchema(): Schema {
  const vec2: Schema = { type: 'array', items: { type: 'number', minimum: -LIMITS.maxMm, maximum: LIMITS.maxMm }, minItems: 2, maxItems: 2 };
  const vec3: Schema = {
    type: 'array',
    prefixItems: [
      { type: 'number', minimum: -LIMITS.maxMm, maximum: LIMITS.maxMm },
      { type: 'number', minimum: -LIMITS.maxMm, maximum: LIMITS.maxMm },
      positive(),
    ],
    items: false,
    minItems: 3,
    maxItems: 3,
  };
  const hourList: Schema = { type: 'array', items: num(LIMITS.hour.min, LIMITS.hour.max), maxItems: LIMITS.maxListLength };

  const rectLike = (kind: string): Schema => obj({ kind: { const: kind }, widthMm: positive(), heightMm: positive(), centerMm: ref('vec2') });

  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://adlucem.invalid/schema/dial.schema.json',
    title: 'AdLucem Dial Document',
    description:
      'Dial Document version 1. Degrees and millimetres. Frames and signs follow docs/conventions.md. Constraints that compare two fields (firstHour < lastHour, unique text frame ids, non-zero polygon area, days per month of a date declination set) are checked by validateDocument and are not part of this schema. Unknown extra properties are allowed.',
    ...obj({
      schema: { const: DOCUMENT_SCHEMA },
      version: { const: DOCUMENT_VERSION },
      meta: obj({ title: str(LIMITS.maxTitleLength), notes: str(LIMITS.maxNotesLength) }, ['notes']),
      place: ref('place'),
      plane: ref('plane'),
      outline: ref('outline'),
      caster: ref('caster'),
      time: ref('time'),
      lines: ref('lines'),
      layout: ref('layout'),
    }),
    $defs: {
      vec2,
      place: obj(
        {
          name: str(LIMITS.maxNameLength),
          latitudeDeg: num(LIMITS.latitudeDeg.min, LIMITS.latitudeDeg.max),
          longitudeDeg: num(LIMITS.longitudeDeg.min, LIMITS.longitudeDeg.max),
          elevationM: num(LIMITS.elevationM.min, LIMITS.elevationM.max),
          timeZone: { type: 'string', minLength: 1, maxLength: LIMITS.maxTimeZoneLength, pattern: TIME_ZONE_PATTERN },
        },
        ['name', 'elevationM'],
      ),
      plane: obj({
        normalAzimuthDeg: num(LIMITS.azimuthDeg.min, LIMITS.azimuthDeg.max),
        tiltDeg: num(LIMITS.tiltDeg.min, LIMITS.tiltDeg.max),
        rotationDeg: num(LIMITS.rotationDeg.min, LIMITS.rotationDeg.max),
      }),
      outline: {
        oneOf: [
          rectLike('rect'),
          obj({ kind: { const: 'circle' }, diameterMm: positive(), centerMm: ref('vec2') }),
          rectLike('ellipse'),
          obj({
            kind: { const: 'polygon' },
            pointsMm: { type: 'array', items: ref('vec2'), minItems: LIMITS.minPolygonPoints, maxItems: LIMITS.maxPolygonPoints },
          }),
        ],
      },
      caster: {
        oneOf: [
          obj(
            {
              kind: { const: 'polarStyle' },
              footMm: ref('vec2'),
              standOffMm: num(0, LIMITS.maxMm),
              nodusAlongStyleMm: positive(),
              lengthMm: positive(),
              thicknessMm: positive(),
            },
            ['lengthMm', 'thicknessMm'],
          ),
          obj({ kind: { const: 'perpendicular' }, footMm: ref('vec2'), heightMm: positive() }),
          obj({ kind: { const: 'nodus' }, positionMm: vec3 }),
        ],
      },
      time: obj(
        {
          basis: en(TIME_BASES),
          daylightSaving: bool(),
          zoneMeridianDeg: num(LIMITS.longitudeDeg.min, LIMITS.longitudeDeg.max),
          epochYear: { type: 'integer', minimum: LIMITS.epochYear.min, maximum: LIMITS.epochYear.max },
          leapCycleMean: bool(),
        },
        ['zoneMeridianDeg'],
      ),
      declinationSet: {
        oneOf: [
          en(DECLINATION_SET_NAMES),
          obj({
            kind: { const: 'date' },
            month: { type: 'integer', minimum: 1, maximum: 12 },
            day: { type: 'integer', minimum: 1, maximum: 31 },
          }),
        ],
      },
      lines: obj({
        hours: obj(
          {
            enabled: bool(),
            firstHour: num(LIMITS.hour.min, LIMITS.hour.max),
            lastHour: num(LIMITS.hour.min, LIMITS.hour.max),
            stepMinutes: { enum: [...LIMITS.stepMinutes] },
            longitudeCorrected: bool(),
            hideOutsideSolstices: bool(),
          },
          ['hideOutsideSolstices'],
        ),
        declination: enabledObj({ sets: { type: 'array', items: ref('declinationSet'), maxItems: LIMITS.maxListLength } }),
        analemmas: enabledObj({ hours: hourList, branches: en(ANALEMMA_BRANCHES) }),
        babylonian: enabledObj(),
        italian: enabledObj(),
        unequal: enabledObj(),
        sidereal: enabledObj(),
        azimuth: enabledObj({ valuesDeg: { type: 'array', items: num(0, 360), maxItems: LIMITS.maxListLength } }),
        altitude: enabledObj({ valuesDeg: { type: 'array', items: num(LIMITS.altitudeDeg.min, LIMITS.altitudeDeg.max), maxItems: LIMITS.maxListLength } }),
        horizon: enabledObj(),
        noonMark: enabledObj(),
        noonOtherPlace: enabledObj({ longitudeDeg: num(LIMITS.longitudeDeg.min, LIMITS.longitudeDeg.max) }),
        furniture: obj({ centreMark: bool(), substyleLine: bool(), nodusFoot: bool(), styleOutline: bool() }),
      }),
      layout: obj({
        language: en(LANGUAGES),
        numerals: obj({ enabled: bool(), style: en(NUMERAL_STYLES), heightMm: positive(), fold12: bool() }, ['fold12']),
        frames: { type: 'array', items: ref('textFrame'), maxItems: LIMITS.maxFrames },
        border: enabledObj({ offsetMm: num(0, LIMITS.maxMm) }),
      }),
      textFrame: obj({
        id: str(LIMITS.maxIdLength, 1),
        text: str(LIMITS.maxTextLength),
        positionMm: ref('vec2'),
        heightMm: positive(),
        angleDeg: num(LIMITS.angleDeg.min, LIMITS.angleDeg.max),
        anchor: en(TEXT_ANCHORS),
      }),
    },
  };
}
