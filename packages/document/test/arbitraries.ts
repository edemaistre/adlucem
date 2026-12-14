import fc from 'fast-check';
import type { DialDocument, OutlineSpec, CasterSpec, DeclinationSet, TextFrame } from '../src/types.ts';
import { LIMITS } from '../src/limits.ts';

const norm = (x: number): number => (x === 0 ? 0 : x);
export const finite = (min: number, max: number): fc.Arbitrary<number> => fc.double({ min, max, noNaN: true, noDefaultInfinity: true }).map(norm);
const positive = (max = 2000): fc.Arbitrary<number> => finite(0.001, max);
const coord = (): fc.Arbitrary<number> => finite(-1500, 1500);
const vec2 = (): fc.Arbitrary<[number, number]> => fc.tuple(coord(), coord());
const bool = fc.boolean();

const polygonArea2 = (p: [number, number][]): number => p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * a[1], 0);

const outline: fc.Arbitrary<OutlineSpec> = fc.oneof(
  fc.record({ kind: fc.constant('rect' as const), widthMm: positive(), heightMm: positive(), centerMm: vec2() }),
  fc.record({ kind: fc.constant('circle' as const), diameterMm: positive(), centerMm: vec2() }),
  fc.record({ kind: fc.constant('ellipse' as const), widthMm: positive(), heightMm: positive(), centerMm: vec2() }),
  fc
    .record({ kind: fc.constant('polygon' as const), pointsMm: fc.array(vec2(), { minLength: 3, maxLength: 8 }) })
    .filter((o) => Math.abs(polygonArea2(o.pointsMm)) > 1e-3),
);

const caster: fc.Arbitrary<CasterSpec> = fc.oneof(
  fc.record({ kind: fc.constant('polarStyle' as const), footMm: vec2(), standOffMm: finite(0, 500), nodusAlongStyleMm: positive(500) }),
  fc.record(
    { kind: fc.constant('polarStyle' as const), footMm: vec2(), standOffMm: finite(0, 500), nodusAlongStyleMm: positive(500), lengthMm: positive(500), thicknessMm: positive(20) },
    { requiredKeys: ['kind', 'footMm', 'standOffMm', 'nodusAlongStyleMm', 'lengthMm', 'thicknessMm'] },
  ),
  fc.record({ kind: fc.constant('perpendicular' as const), footMm: vec2(), heightMm: positive(500) }),
  fc.record({ kind: fc.constant('nodus' as const), positionMm: fc.tuple(coord(), coord(), positive(500)) }),
);

const declinationSet: fc.Arbitrary<DeclinationSet> = fc.oneof(
  fc.constantFrom('solstices', 'equinoxes', 'zodiac', 'months') as fc.Arbitrary<DeclinationSet>,
  fc.record({ kind: fc.constant('date' as const), month: fc.integer({ min: 1, max: 12 }), day: fc.integer({ min: 1, max: 28 }) }),
);

const frame = (i: number): fc.Arbitrary<TextFrame> =>
  fc.record({
    id: fc.constant(`f${i}`),
    text: fc.string({ maxLength: 40 }),
    positionMm: vec2(),
    heightMm: positive(50),
    angleDeg: finite(-360, 360),
    anchor: fc.constantFrom('start' as const, 'middle' as const, 'end' as const),
  });

const hourPair = fc.tuple(finite(0, 24), finite(0, 24)).filter(([a, b]) => a < b);

/** Arbitrary valid Dial Documents covering every optional branch of the schema. */
export const arbDocument: fc.Arbitrary<DialDocument> = fc
  .record({
    meta: fc.record({ title: fc.string({ maxLength: 60 }), notes: fc.string({ maxLength: 100 }) }, { requiredKeys: ['title'] }),
    place: fc.record(
      {
        name: fc.string({ maxLength: 30 }),
        latitudeDeg: finite(-90, 90),
        longitudeDeg: finite(-180, 180),
        elevationM: finite(-500, 5000),
        timeZone: fc.constantFrom('Europe/Paris', 'UTC', 'America/Argentina/Buenos_Aires', 'Etc/GMT+5', 'Asia/Kolkata', 'Australia/Sydney'),
      },
      { requiredKeys: ['latitudeDeg', 'longitudeDeg', 'timeZone'] },
    ),
    plane: fc.record({ normalAzimuthDeg: finite(-360, 360), tiltDeg: finite(0, 180), rotationDeg: finite(-360, 360) }),
    outline,
    caster,
    time: fc.record(
      {
        basis: fc.constantFrom('apparent' as const, 'mean' as const, 'civil' as const),
        daylightSaving: bool,
        zoneMeridianDeg: finite(-180, 180),
        epochYear: fc.integer({ min: LIMITS.epochYear.min, max: LIMITS.epochYear.max }),
        leapCycleMean: bool,
      },
      { requiredKeys: ['basis', 'daylightSaving', 'epochYear', 'leapCycleMean'] },
    ),
    hours: fc.record({ enabled: bool, range: hourPair, stepMinutes: fc.constantFrom(...LIMITS.stepMinutes), longitudeCorrected: bool, hide: fc.option(bool, { nil: undefined }) }),
    declination: fc.record({ enabled: bool, sets: fc.array(declinationSet, { maxLength: 5 }) }),
    analemmas: fc.record({ enabled: bool, hours: fc.array(finite(0, 24), { maxLength: 8 }), branches: fc.constantFrom('full' as const, 'halfYear' as const) }),
    flags: fc.record({ babylonian: bool, italian: bool, unequal: bool, sidereal: bool, horizon: bool, noonMark: bool }),
    azimuth: fc.record({ enabled: bool, valuesDeg: fc.array(finite(0, 360), { maxLength: 6 }) }),
    altitude: fc.record({ enabled: bool, valuesDeg: fc.array(finite(-90, 90), { maxLength: 6 }) }),
    noonOther: fc.record({ enabled: bool, longitudeDeg: finite(-180, 180) }),
    furniture: fc.record({ centreMark: bool, substyleLine: bool, nodusFoot: bool, styleOutline: bool }),
    layout: fc.record({
      language: fc.constantFrom('en' as const, 'fr' as const, 'es' as const, 'de' as const, 'it' as const),
      numerals: fc.record({ enabled: bool, style: fc.constantFrom('arabic' as const, 'roman' as const), heightMm: positive(50) }),
      frameCount: fc.integer({ min: 0, max: 4 }),
      border: fc.record({ enabled: bool, offsetMm: finite(0, 50) }),
    }),
  })
  .chain((r) =>
    fc.tuple(...Array.from({ length: r.layout.frameCount }, (_, i) => frame(i))).map((frames): DialDocument => ({
      schema: 'gnomon.dial',
      version: 1,
      meta: r.meta,
      place: r.place,
      plane: r.plane,
      outline: r.outline,
      caster: r.caster,
      time: r.time,
      lines: {
        hours: { enabled: r.hours.enabled, firstHour: r.hours.range[0], lastHour: r.hours.range[1], stepMinutes: r.hours.stepMinutes, longitudeCorrected: r.hours.longitudeCorrected, ...(r.hours.hide === undefined ? {} : { hideOutsideSolstices: r.hours.hide }) },
        declination: r.declination,
        analemmas: r.analemmas,
        babylonian: { enabled: r.flags.babylonian },
        italian: { enabled: r.flags.italian },
        unequal: { enabled: r.flags.unequal },
        sidereal: { enabled: r.flags.sidereal },
        azimuth: r.azimuth,
        altitude: r.altitude,
        horizon: { enabled: r.flags.horizon },
        noonMark: { enabled: r.flags.noonMark },
        noonOtherPlace: r.noonOther,
        furniture: r.furniture,
      },
      layout: { language: r.layout.language, numerals: r.layout.numerals, frames, border: r.layout.border },
    })),
  );

/** Recursive freeze, to catch accidental mutation. */
export function deepFreeze<T>(x: T): T {
  if (typeof x === 'object' && x !== null && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x as Record<string, unknown>)) deepFreeze(v);
  }
  return x;
}

/** All paths (dot and bracket form) of scalar leaves of a JSON value. */
export function leafPaths(x: unknown, base = ''): string[] {
  if (Array.isArray(x)) return x.flatMap((v, i) => leafPaths(v, `${base}[${i}]`));
  if (typeof x === 'object' && x !== null) return Object.entries(x).flatMap(([k, v]) => leafPaths(v, base ? `${base}.${k}` : k));
  return [base];
}
