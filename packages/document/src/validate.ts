import { DOCUMENT_SCHEMA, DOCUMENT_VERSION } from './types.ts';
import type { DialDocument } from './types.ts';
import { isPlainObject } from './json.ts';
import {
  ANALEMMA_BRANCHES,
  CASTER_KINDS,
  DECLINATION_SET_NAMES,
  LANGUAGES,
  LIMITS,
  NUMERAL_STYLES,
  OUTLINE_KINDS,
  TEXT_ANCHORS,
  TIME_BASES,
  TIME_ZONE_PATTERN,
} from './limits.ts';

export interface ValidationError {
  /** Location in the document, e.g. `plane.tiltDeg` or `outline.pointsMm[2]`; empty for the root. */
  path: string;
  message: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: ValidationError[];
}

const MAX_ERRORS = 100;
const TIME_ZONE_RE = new RegExp(TIME_ZONE_PATTERN);

interface Range {
  min?: number;
  max?: number;
  /** Strictly greater than this value. */
  gt?: number;
  integer?: boolean;
}

class Collector {
  readonly errors: ValidationError[] = [];
  add(path: string, message: string): void {
    if (this.errors.length < MAX_ERRORS) this.errors.push({ path, message });
  }
}

const join = (base: string, key: string): string => (base ? `${base}.${key}` : key);
const idx = (base: string, i: number): string => `${base}[${i}]`;

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function describe(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isNaN(v) ? 'NaN' : Number.isFinite(v) ? 'number' : 'infinite number';
  return typeof v;
}

function checkNumber(c: Collector, v: unknown, path: string, r: Range): number | undefined {
  if (!isFiniteNumber(v)) {
    c.add(path, `must be a finite number, got ${describe(v)}`);
    return undefined;
  }
  if (r.integer && !Number.isInteger(v)) c.add(path, `must be an integer, got ${v}`);
  if (r.gt !== undefined && !(v > r.gt)) c.add(path, `must be greater than ${r.gt}, got ${v}`);
  if (r.min !== undefined && v < r.min) c.add(path, `must be at least ${r.min}, got ${v}`);
  if (r.max !== undefined && v > r.max) c.add(path, `must be at most ${r.max}, got ${v}`);
  return v;
}

const positiveMm: Range = { gt: 0, max: LIMITS.maxMm };
const coordMm: Range = { min: -LIMITS.maxMm, max: LIMITS.maxMm };

function checkBoolean(c: Collector, v: unknown, path: string): boolean | undefined {
  if (typeof v !== 'boolean') {
    c.add(path, `must be a boolean, got ${describe(v)}`);
    return undefined;
  }
  return v;
}

function checkString(c: Collector, v: unknown, path: string, maxLength: number, nonEmpty = false): string | undefined {
  if (typeof v !== 'string') {
    c.add(path, `must be a string, got ${describe(v)}`);
    return undefined;
  }
  if (nonEmpty && v.length === 0) c.add(path, 'must not be empty');
  if (v.length > maxLength) c.add(path, `must be at most ${maxLength} characters`);
  return v;
}

function checkEnum<T extends string>(c: Collector, v: unknown, path: string, allowed: readonly T[]): T | undefined {
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) {
    c.add(path, `must be one of ${allowed.map((a) => `"${a}"`).join(', ')}`);
    return undefined;
  }
  return v as T;
}

function checkObject(c: Collector, v: unknown, path: string): Record<string, unknown> | undefined {
  if (!isPlainObject(v)) {
    c.add(path, `must be an object, got ${describe(v)}`);
    return undefined;
  }
  return v;
}

function checkArray(c: Collector, v: unknown, path: string, min: number, max: number): unknown[] | undefined {
  if (!Array.isArray(v)) {
    c.add(path, `must be an array, got ${describe(v)}`);
    return undefined;
  }
  if (v.length < min) c.add(path, `must have at least ${min} item${min === 1 ? '' : 's'}, has ${v.length}`);
  if (v.length > max) {
    c.add(path, `must have at most ${max} items, has ${v.length}`);
    return undefined;
  }
  return v;
}

function checkVec2(c: Collector, v: unknown, path: string): [number, number] | undefined {
  if (!Array.isArray(v) || v.length !== 2) {
    c.add(path, 'must be an array of exactly 2 numbers [x, y]');
    return undefined;
  }
  const x = checkNumber(c, v[0], idx(path, 0), coordMm);
  const y = checkNumber(c, v[1], idx(path, 1), coordMm);
  return x === undefined || y === undefined ? undefined : [x, y];
}

function optional(o: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(o, key) && o[key] !== undefined;
}

function validatePlace(c: Collector, v: unknown, path: string): void {
  const o = checkObject(c, v, path);
  if (!o) return;
  if (optional(o, 'name')) checkString(c, o['name'], join(path, 'name'), LIMITS.maxNameLength);
  checkNumber(c, o['latitudeDeg'], join(path, 'latitudeDeg'), LIMITS.latitudeDeg);
  checkNumber(c, o['longitudeDeg'], join(path, 'longitudeDeg'), LIMITS.longitudeDeg);
  if (optional(o, 'elevationM')) checkNumber(c, o['elevationM'], join(path, 'elevationM'), LIMITS.elevationM);
  const tz = checkString(c, o['timeZone'], join(path, 'timeZone'), LIMITS.maxTimeZoneLength, true);
  if (tz !== undefined && tz.length > 0 && tz.length <= LIMITS.maxTimeZoneLength && !TIME_ZONE_RE.test(tz)) {
    c.add(join(path, 'timeZone'), 'must look like an IANA zone identifier such as "Europe/Paris"');
  }
}

function validatePlane(c: Collector, v: unknown, path: string): void {
  const o = checkObject(c, v, path);
  if (!o) return;
  checkNumber(c, o['normalAzimuthDeg'], join(path, 'normalAzimuthDeg'), LIMITS.azimuthDeg);
  checkNumber(c, o['tiltDeg'], join(path, 'tiltDeg'), LIMITS.tiltDeg);
  checkNumber(c, o['rotationDeg'], join(path, 'rotationDeg'), LIMITS.rotationDeg);
}

/** Twice the signed area of a polygon (shoelace). */
function polygonArea2(points: [number, number][]): number {
  let s = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s;
}

function validateOutline(c: Collector, v: unknown, path: string): void {
  const o = checkObject(c, v, path);
  if (!o) return;
  const kind = checkEnum(c, o['kind'], join(path, 'kind'), OUTLINE_KINDS);
  switch (kind) {
    case 'rect':
    case 'ellipse':
      checkNumber(c, o['widthMm'], join(path, 'widthMm'), positiveMm);
      checkNumber(c, o['heightMm'], join(path, 'heightMm'), positiveMm);
      checkVec2(c, o['centerMm'], join(path, 'centerMm'));
      break;
    case 'circle':
      checkNumber(c, o['diameterMm'], join(path, 'diameterMm'), positiveMm);
      checkVec2(c, o['centerMm'], join(path, 'centerMm'));
      break;
    case 'polygon': {
      const pp = join(path, 'pointsMm');
      const arr = checkArray(c, o['pointsMm'], pp, LIMITS.minPolygonPoints, LIMITS.maxPolygonPoints);
      if (!arr) break;
      const pts: [number, number][] = [];
      arr.forEach((p, i) => {
        const pt = checkVec2(c, p, idx(pp, i));
        if (pt) pts.push(pt);
      });
      if (pts.length === arr.length && pts.length >= LIMITS.minPolygonPoints && Math.abs(polygonArea2(pts)) < 2e-9) {
        c.add(pp, 'polygon has zero area (points are collinear or coincident)');
      }
      break;
    }
    default:
      break;
  }
}

function validateCaster(c: Collector, v: unknown, path: string): void {
  const o = checkObject(c, v, path);
  if (!o) return;
  const kind = checkEnum(c, o['kind'], join(path, 'kind'), CASTER_KINDS);
  switch (kind) {
    case 'polarStyle':
      checkVec2(c, o['footMm'], join(path, 'footMm'));
      checkNumber(c, o['standOffMm'], join(path, 'standOffMm'), { min: 0, max: LIMITS.maxMm });
      checkNumber(c, o['nodusAlongStyleMm'], join(path, 'nodusAlongStyleMm'), positiveMm);
      if (optional(o, 'lengthMm')) checkNumber(c, o['lengthMm'], join(path, 'lengthMm'), positiveMm);
      if (optional(o, 'thicknessMm')) checkNumber(c, o['thicknessMm'], join(path, 'thicknessMm'), positiveMm);
      break;
    case 'perpendicular':
      checkVec2(c, o['footMm'], join(path, 'footMm'));
      checkNumber(c, o['heightMm'], join(path, 'heightMm'), positiveMm);
      break;
    case 'nodus': {
      const pp = join(path, 'positionMm');
      if (!Array.isArray(o['positionMm']) || o['positionMm'].length !== 3) {
        c.add(pp, 'must be an array of exactly 3 numbers [x, y, z]');
        break;
      }
      const p = o['positionMm'] as unknown[];
      checkNumber(c, p[0], idx(pp, 0), coordMm);
      checkNumber(c, p[1], idx(pp, 1), coordMm);
      checkNumber(c, p[2], idx(pp, 2), positiveMm);
      break;
    }
    default:
      break;
  }
}

function validateTime(c: Collector, v: unknown, path: string): void {
  const o = checkObject(c, v, path);
  if (!o) return;
  checkEnum(c, o['basis'], join(path, 'basis'), TIME_BASES);
  checkBoolean(c, o['daylightSaving'], join(path, 'daylightSaving'));
  if (optional(o, 'zoneMeridianDeg')) checkNumber(c, o['zoneMeridianDeg'], join(path, 'zoneMeridianDeg'), LIMITS.longitudeDeg);
  checkNumber(c, o['epochYear'], join(path, 'epochYear'), { ...LIMITS.epochYear, integer: true });
  checkBoolean(c, o['leapCycleMean'], join(path, 'leapCycleMean'));
}

function validateEnabled(c: Collector, v: unknown, path: string): Record<string, unknown> | undefined {
  const o = checkObject(c, v, path);
  if (!o) return undefined;
  checkBoolean(c, o['enabled'], join(path, 'enabled'));
  return o;
}

function validateNumberList(c: Collector, v: unknown, path: string, range: Range): void {
  const arr = checkArray(c, v, path, 0, LIMITS.maxListLength);
  if (arr) arr.forEach((x, i) => checkNumber(c, x, idx(path, i), range));
}

function validateDeclinationSet(c: Collector, v: unknown, path: string): void {
  if (typeof v === 'string') {
    if (!(DECLINATION_SET_NAMES as readonly string[]).includes(v)) {
      c.add(path, `must be one of ${DECLINATION_SET_NAMES.map((a) => `"${a}"`).join(', ')} or {kind:"date", month, day}`);
    }
    return;
  }
  const o = checkObject(c, v, path);
  if (!o) return;
  if (o['kind'] !== 'date') {
    c.add(join(path, 'kind'), 'must be "date"');
    return;
  }
  const month = checkNumber(c, o['month'], join(path, 'month'), { min: 1, max: 12, integer: true });
  const day = checkNumber(c, o['day'], join(path, 'day'), { min: 1, max: 31, integer: true });
  if (month !== undefined && day !== undefined && Number.isInteger(month) && Number.isInteger(day)) {
    const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
    if (daysInMonth !== undefined && day > daysInMonth) c.add(join(path, 'day'), `month ${month} has at most ${daysInMonth} days`);
  }
}

function validateLines(c: Collector, v: unknown, path: string): void {
  const o = checkObject(c, v, path);
  if (!o) return;

  const hp = join(path, 'hours');
  const h = validateEnabled(c, o['hours'], hp);
  if (h) {
    const hourRange: Range = LIMITS.hour;
    const first = checkNumber(c, h['firstHour'], join(hp, 'firstHour'), hourRange);
    const last = checkNumber(c, h['lastHour'], join(hp, 'lastHour'), hourRange);
    if (first !== undefined && last !== undefined && !(first < last)) c.add(join(hp, 'lastHour'), 'must be greater than firstHour');
    const sm = h['stepMinutes'];
    if (typeof sm !== 'number' || !LIMITS.stepMinutes.includes(sm)) {
      c.add(join(hp, 'stepMinutes'), `must be one of ${LIMITS.stepMinutes.join(', ')}`);
    }
    checkBoolean(c, h['longitudeCorrected'], join(hp, 'longitudeCorrected'));
    if (optional(h, 'hideOutsideSolstices')) checkBoolean(c, h['hideOutsideSolstices'], join(hp, 'hideOutsideSolstices'));
  }

  const dp = join(path, 'declination');
  const d = validateEnabled(c, o['declination'], dp);
  if (d) {
    const sets = checkArray(c, d['sets'], join(dp, 'sets'), 0, LIMITS.maxListLength);
    if (sets) sets.forEach((s, i) => validateDeclinationSet(c, s, idx(join(dp, 'sets'), i)));
  }

  const ap = join(path, 'analemmas');
  const a = validateEnabled(c, o['analemmas'], ap);
  if (a) {
    validateNumberList(c, a['hours'], join(ap, 'hours'), LIMITS.hour);
    checkEnum(c, a['branches'], join(ap, 'branches'), ANALEMMA_BRANCHES);
  }

  for (const key of ['babylonian', 'italian', 'unequal', 'sidereal', 'horizon', 'noonMark']) validateEnabled(c, o[key], join(path, key));

  const az = validateEnabled(c, o['azimuth'], join(path, 'azimuth'));
  if (az) validateNumberList(c, az['valuesDeg'], join(path, 'azimuth.valuesDeg'), { min: 0, max: 360 });
  const al = validateEnabled(c, o['altitude'], join(path, 'altitude'));
  if (al) validateNumberList(c, al['valuesDeg'], join(path, 'altitude.valuesDeg'), LIMITS.altitudeDeg);

  const np = join(path, 'noonOtherPlace');
  const n = validateEnabled(c, o['noonOtherPlace'], np);
  if (n) checkNumber(c, n['longitudeDeg'], join(np, 'longitudeDeg'), LIMITS.longitudeDeg);

  const fp = join(path, 'furniture');
  const f = checkObject(c, o['furniture'], fp);
  if (f) for (const key of ['centreMark', 'substyleLine', 'nodusFoot', 'styleOutline']) checkBoolean(c, f[key], join(fp, key));
}

function validateLayout(c: Collector, v: unknown, path: string): void {
  const o = checkObject(c, v, path);
  if (!o) return;
  checkEnum(c, o['language'], join(path, 'language'), LANGUAGES);

  const np = join(path, 'numerals');
  const n = validateEnabled(c, o['numerals'], np);
  if (n) {
    checkEnum(c, n['style'], join(np, 'style'), NUMERAL_STYLES);
    checkNumber(c, n['heightMm'], join(np, 'heightMm'), positiveMm);
    if (optional(n, 'fold12')) checkBoolean(c, n['fold12'], join(np, 'fold12'));
  }

  const fp = join(path, 'frames');
  const frames = checkArray(c, o['frames'], fp, 0, LIMITS.maxFrames);
  if (frames) {
    const seen = new Set<string>();
    frames.forEach((fr, i) => {
      const p = idx(fp, i);
      const f = checkObject(c, fr, p);
      if (!f) return;
      const id = checkString(c, f['id'], join(p, 'id'), LIMITS.maxIdLength, true);
      if (id !== undefined) {
        if (seen.has(id)) c.add(join(p, 'id'), `duplicate frame id "${id}"`);
        seen.add(id);
      }
      checkString(c, f['text'], join(p, 'text'), LIMITS.maxTextLength);
      checkVec2(c, f['positionMm'], join(p, 'positionMm'));
      checkNumber(c, f['heightMm'], join(p, 'heightMm'), positiveMm);
      checkNumber(c, f['angleDeg'], join(p, 'angleDeg'), LIMITS.angleDeg);
      checkEnum(c, f['anchor'], join(p, 'anchor'), TEXT_ANCHORS);
    });
  }

  const bp = join(path, 'border');
  const b = validateEnabled(c, o['border'], bp);
  if (b) checkNumber(c, b['offsetMm'], join(bp, 'offsetMm'), { min: 0, max: LIMITS.maxMm });
}

/**
 * Validate an unknown value as a Dial Document v1. Never throws. Unknown extra properties are
 * accepted (forward compatibility) and ignored. Checks that need astronomy or geometry beyond the
 * document itself (for example that the nodus is lit) are out of scope here.
 */
export function validateDocument(input: unknown): ValidationResult {
  const c = new Collector();
  try {
    const doc = checkObject(c, input, '');
    if (!doc) return { ok: false, errors: c.errors };

    if (doc['schema'] !== DOCUMENT_SCHEMA) {
      c.add('schema', `must be "${DOCUMENT_SCHEMA}", got ${JSON.stringify(doc['schema'] ?? null)}`);
      return { ok: false, errors: c.errors };
    }
    if (doc['version'] !== DOCUMENT_VERSION) {
      const ver = doc['version'];
      c.add(
        'version',
        typeof ver === 'number' && Number.isInteger(ver) && ver > DOCUMENT_VERSION
          ? `unsupported version ${ver}: this build reads version ${DOCUMENT_VERSION} only`
          : `must be ${DOCUMENT_VERSION}, got ${JSON.stringify(ver ?? null)}`,
      );
      return { ok: false, errors: c.errors };
    }

    const meta = checkObject(c, doc['meta'], 'meta');
    if (meta) {
      checkString(c, meta['title'], 'meta.title', LIMITS.maxTitleLength);
      if (optional(meta, 'notes')) checkString(c, meta['notes'], 'meta.notes', LIMITS.maxNotesLength);
    }
    validatePlace(c, doc['place'], 'place');
    validatePlane(c, doc['plane'], 'plane');
    validateOutline(c, doc['outline'], 'outline');
    validateCaster(c, doc['caster'], 'caster');
    validateTime(c, doc['time'], 'time');
    validateLines(c, doc['lines'], 'lines');
    validateLayout(c, doc['layout'], 'layout');
  } catch (e) {
    c.add('', `validation aborted: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { ok: c.errors.length === 0, errors: c.errors };
}

/** Type guard form of {@link validateDocument}. */
export function isDialDocument(input: unknown): input is DialDocument {
  return validateDocument(input).ok;
}
