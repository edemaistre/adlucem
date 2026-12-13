/**
 * Shepherd's dial (column dial with a fixed horizontal peg). Conventions: ./README.md and docs/conventions.md.
 *
 * Geometry [derived]. A vertical cylinder (axis Up, radius R) carries a horizontal peg that sticks out radially by l from the
 * surface at height z0 (tip at radius R + l). The cylinder is turned until the peg points at the Sun. The peg then lies in the
 * vertical plane of the Sun, its shadow is the vertical line below it, and the shadow of the tip falls at
 *   z = z0 - l tan(h),   sin h = sin(phi) sin(delta) + cos(phi) cos(delta) cos(H).
 * The reading depends on the altitude only, so H and -H give the same mark (morning and afternoon hours share a line).
 * Pure functions, radians internally, millimetres on the drawing, y up, no clock, no randomness, no DOM.
 */
import type { DrawingIR, Entity, Layer, Provenance, Style } from '@adlucem/drawing';
import { declinationAndEotForDate } from '@adlucem/astro';

const D2R = Math.PI / 180;
const TWO_PI = 2 * Math.PI;
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** One position of the peg. `declinationDeg` is the Sun declination the column is drawn for. */
export interface ShepherdDatePosition {
  label: string;
  declinationDeg: number;
  /** Peg hole height below the common peg height, mm (>= 0 moves the hole down). Default 0. */
  offsetMm?: number;
}

export interface ShepherdParams {
  /** Geographic latitude, degrees, north positive (conventions.md section 3). */
  latitudeDeg: number;
  /** Cylinder radius R, mm. */
  radiusMm: number;
  /** Height of the flat pattern (cylinder height), mm. The pattern is 2 pi R wide. */
  heightMm: number;
  /** Common height z0 of the peg above the base, mm. */
  pegHeightMm: number;
  /** Peg length l beyond the cylinder surface, mm. */
  pegLengthMm: number;
  /** Peg hole diameter, mm. Default 3. */
  pegDiameterMm?: number;
  /** Peg positions (columns), left to right. Default: one per month, see defaultDatePositions. */
  datePositions?: ShepherdDatePosition[];
  /** Year used by the default date positions only. Default 2027. */
  year?: number;
  /** Earliest morning hour drawn (apparent solar time, whole or fractional hours, 0..12). Default 6. */
  firstHour?: number;
  /** Hour step, hours (> 0). Default 1. */
  hourStep?: number;
}

export interface ResolvedShepherd {
  latitudeRad: number;
  radiusMm: number;
  heightMm: number;
  pegHeightMm: number;
  pegLengthMm: number;
  pegDiameterMm: number;
  widthMm: number;
  firstHour: number;
  hourStep: number;
  columns: { label: string; declinationRad: number; xMm: number; pegZMm: number }[];
}

export interface ShepherdValidation {
  ok: boolean;
  errors: string[];
  resolved: ResolvedShepherd | null;
}

/** Mid-month (15th, 12:00 UTC, leap-cycle mean) apparent declinations from the astronomy kernel, one column per month. */
export function defaultDatePositions(year = 2027): ShepherdDatePosition[] {
  return MONTH_LABELS.map((label, i) => ({
    label,
    declinationDeg: declinationAndEotForDate(year, i + 1, 15, 'leapCycleMean').declinationRad / D2R,
  }));
}

const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Validates and resolves the parameters. Never throws; every problem is returned as a message. */
export function validateShepherd(p: ShepherdParams): ShepherdValidation {
  const errors: string[] = [];
  const need = (name: string, v: unknown, test: (x: number) => boolean, msg: string): v is number => {
    if (!fin(v) || !test(v)) {
      errors.push(`${name}: ${msg}`);
      return false;
    }
    return true;
  };
  if (p === null || typeof p !== 'object') return { ok: false, errors: ['parameters: not an object'], resolved: null };
  const latOk = need('latitudeDeg', p.latitudeDeg, (x) => Math.abs(x) <= 90, 'must be a finite number in [-90, 90]');
  const rOk = need('radiusMm', p.radiusMm, (x) => x > 0, 'must be a finite number > 0');
  const hOk = need('heightMm', p.heightMm, (x) => x > 0, 'must be a finite number > 0');
  const zOk = need('pegHeightMm', p.pegHeightMm, (x) => x > 0, 'must be a finite number > 0');
  const lOk = need('pegLengthMm', p.pegLengthMm, (x) => x > 0, 'must be a finite number > 0');
  const dia = p.pegDiameterMm ?? 3;
  const dOk = need('pegDiameterMm', dia, (x) => x > 0, 'must be a finite number > 0');
  const first = p.firstHour ?? 6;
  const fOk = need('firstHour', first, (x) => x >= 0 && x <= 12, 'must be a finite number in [0, 12]');
  const step = p.hourStep ?? 1;
  const sOk = need('hourStep', step, (x) => x > 0 && x <= 12, 'must be a finite number in (0, 12]');
  const yearOk = need('year', p.year ?? 2027, (x) => Number.isInteger(x) && x >= 1900 && x <= 2100, 'must be an integer in [1900, 2100]');
  if (hOk && zOk && (p.pegHeightMm as number) >= (p.heightMm as number)) errors.push('pegHeightMm: must be below heightMm');
  const dps = p.datePositions ?? (yearOk ? defaultDatePositions(p.year ?? 2027) : []);
  if (!Array.isArray(dps) || dps.length < 1) errors.push('datePositions: need at least one position');
  else {
    const spacing = rOk ? (TWO_PI * (p.radiusMm as number)) / dps.length : Infinity;
    if (dOk && rOk && dia >= spacing) errors.push('pegDiameterMm: must be smaller than the column spacing');
    dps.forEach((d, i) => {
      if (d === null || typeof d !== 'object') return void errors.push(`datePositions[${i}]: not an object`);
      if (typeof d.label !== 'string' || d.label.length === 0) errors.push(`datePositions[${i}].label: must be a non-empty string`);
      need(`datePositions[${i}].declinationDeg`, d.declinationDeg, (x) => Math.abs(x) <= 30, 'must be a finite number in [-30, 30]');
      const off = d.offsetMm ?? 0;
      if (need(`datePositions[${i}].offsetMm`, off, () => true, 'must be a finite number') && zOk && hOk) {
        const z = (p.pegHeightMm as number) - off;
        if (z - dia / 2 <= 0 || z + dia / 2 >= (p.heightMm as number)) errors.push(`datePositions[${i}].offsetMm: peg hole falls outside the pattern`);
      }
    });
  }
  if (errors.length > 0 || !(latOk && rOk && hOk && zOk && lOk && dOk && fOk && sOk)) return { ok: false, errors, resolved: null };
  const width = TWO_PI * p.radiusMm;
  const n = dps.length;
  return {
    ok: true,
    errors: [],
    resolved: {
      latitudeRad: p.latitudeDeg * D2R,
      radiusMm: p.radiusMm,
      heightMm: p.heightMm,
      pegHeightMm: p.pegHeightMm,
      pegLengthMm: p.pegLengthMm,
      pegDiameterMm: dia,
      widthMm: width,
      firstHour: first,
      hourStep: step,
      columns: dps.map((d, k) => ({
        label: d.label,
        declinationRad: d.declinationDeg * D2R,
        xMm: ((k + 0.5) * width) / n,
        pegZMm: p.pegHeightMm - (d.offsetMm ?? 0),
      })),
    },
  };
}

/** Sine of the solar altitude (conventions.md section 4). */
export function sinAltitude(latitudeRad: number, declinationRad: number, hourAngleRad: number): number {
  return Math.sin(latitudeRad) * Math.sin(declinationRad) + Math.cos(latitudeRad) * Math.cos(declinationRad) * Math.cos(hourAngleRad);
}

/**
 * Unrolled position of the shadow tip on column k when the peg faces the Sun, for the given declination and hour angle.
 * Returns null when the Sun is not above the horizon or the mark falls outside the pattern (y outside [0, height]).
 * x is the column position, y = z0_k - l tan(h).
 */
export function hourMark(r: ResolvedShepherd, k: number, hourAngleRad: number, declinationRad?: number): [number, number] | null {
  const col = r.columns[k];
  if (!col) return null;
  const sh = sinAltitude(r.latitudeRad, declinationRad ?? col.declinationRad, hourAngleRad);
  if (!(sh > 1e-9)) return null;
  const ch = Math.sqrt(Math.max(0, 1 - sh * sh));
  if (!(ch > 1e-9)) return null;
  const y = col.pegZMm - (r.pegLengthMm * sh) / ch;
  if (!(y >= 0 && y <= r.heightMm)) return null;
  return [col.xMm, y];
}

/**
 * Orientation of the cylinder: `cylinderAzimuthRad` is the compass azimuth (north 0, clockwise, radians) of the outward normal
 * at the pattern's left edge (x = 0). The outward azimuth at arc position x is cylinderAzimuthRad - x / R.
 * Seen from outside, x increases to the right.
 */
export function pegAzimuth(r: ResolvedShepherd, k: number, cylinderAzimuthRad: number): number {
  return cylinderAzimuthRad - (r.columns[k]?.xMm ?? 0) / r.radiusMm;
}

/** Cylinder azimuth that makes the peg of column k face the given solar azimuth (the way the dial is read). */
export function cylinderAzimuthFacingSun(r: ResolvedShepherd, k: number, sunAzimuthRad: number): number {
  return sunAzimuthRad + (r.columns[k]?.xMm ?? 0) / r.radiusMm;
}

/** 3D point (ENU, mm, origin on the axis at the base) of the cylinder surface for a flat-pattern point (x, y). */
export function unrollToCylinder(r: ResolvedShepherd, point: [number, number], cylinderAzimuthRad = 0): [number, number, number] {
  const a = Math.PI / 2 - cylinderAzimuthRad + point[0] / r.radiusMm; // mathematical angle from East, counter-clockwise from above
  return [r.radiusMm * Math.cos(a), r.radiusMm * Math.sin(a), point[1]];
}

/** Inverse of unrollToCylinder for a point on the surface; x is returned in [0, 2 pi R). */
export function cylinderToUnroll(r: ResolvedShepherd, p: [number, number, number], cylinderAzimuthRad = 0): [number, number] {
  const a = Math.atan2(p[1], p[0]);
  let x = r.radiusMm * (a - Math.PI / 2 + cylinderAzimuthRad);
  x = x - r.widthMm * Math.floor(x / r.widthMm);
  return [x, p[2]];
}

export interface ShepherdShadowState {
  sunUp: boolean;
  /** True when the shadow of the peg tip reaches the cylinder. */
  hit: boolean;
  /** Compass azimuth of the peg, radians. */
  pegAzimuthRad: number;
  /** Unrolled position of the tip shadow, mm (x in [0, 2 pi R)), when hit. */
  xMm?: number;
  yMm?: number;
  /** Signed offset in mm along the arc between the shadow and the column axis (0 when the peg faces the Sun), when hit. */
  offAxisMm?: number;
}

/**
 * Shadow state of the peg tip at one instant, for any orientation of the cylinder (closed form).
 * `sunEnu` is the unit Sun direction in ENU. `cylinderAzimuthRad` defaults to the reading position: the peg of column k faces the Sun.
 */
export function simulateShepherd(
  r: ResolvedShepherd,
  sunEnu: [number, number, number],
  k: number,
  cylinderAzimuthRad?: number,
): ShepherdShadowState {
  const col = r.columns[k];
  const sunAz = Math.atan2(sunEnu[0], sunEnu[1]);
  const psi = cylinderAzimuthRad ?? cylinderAzimuthFacingSun(r, k, sunAz);
  const pegAz = pegAzimuth(r, k, psi);
  const state: ShepherdShadowState = { sunUp: sunEnu[2] > 0, hit: false, pegAzimuthRad: pegAz };
  if (!col || !(sunEnu[2] > 0)) return state;
  const rho = r.radiusMm + r.pegLengthMm;
  const px = rho * Math.sin(pegAz);
  const py = rho * Math.cos(pegAz);
  const sx = sunEnu[0];
  const sy = sunEnu[1];
  const a = sx * sx + sy * sy;
  if (!(a > 1e-24)) return state;
  const b = px * sx + py * sy;
  const disc = b * b - a * (rho * rho - r.radiusMm * r.radiusMm);
  if (!(b > 0) || disc < 0) return state;
  const t = (b - Math.sqrt(disc)) / a;
  const qx = px - t * sx;
  const qy = py - t * sy;
  const z = col.pegZMm - t * sunEnu[2];
  const [x, y] = cylinderToUnroll(r, [qx, qy, z], psi);
  let off = x - col.xMm;
  off = off - r.widthMm * Math.round(off / r.widthMm);
  return { ...state, hit: true, xMm: x, yMm: y, offAxisMm: off };
}

/**
 * Reading: |hour angle| from the height of the shadow tip on column k (sun altitude from tan h = (z0 - y) / l, then
 * cos H = (sin h - sin phi sin delta) / (cos phi cos delta)). Returns null when no hour angle fits. Morning and afternoon are
 * not distinguished by the instrument (they give the same height).
 */
export function hourAngleFromShadowHeight(r: ResolvedShepherd, k: number, yMm: number): number | null {
  const col = r.columns[k];
  if (!col || !fin(yMm)) return null;
  const h = Math.atan2(col.pegZMm - yMm, r.pegLengthMm);
  if (!(h > 0)) return null;
  const den = Math.cos(r.latitudeRad) * Math.cos(col.declinationRad);
  if (Math.abs(den) < 1e-12) return null;
  const c = (Math.sin(h) - Math.sin(r.latitudeRad) * Math.sin(col.declinationRad)) / den;
  if (c < -1 - 1e-12 || c > 1 + 1e-12) return null;
  return Math.acos(Math.min(1, Math.max(-1, c)));
}

const fmtHour = (h: number): string => (Number.isInteger(h) ? String(h) : h.toFixed(2).replace(/0+$/, '').replace(/\.$/, ''));

/** Morning hours drawn: 12, 12 - step, ... while >= firstHour. */
export function shepherdHours(r: ResolvedShepherd): number[] {
  const out: number[] = [];
  for (let i = 0; ; i++) {
    const h = 12 - i * r.hourStep;
    if (h < r.firstHour - 1e-9) break;
    out.push(Math.round(h * 1e9) / 1e9);
  }
  return out;
}

/** Flat pattern as Drawing IR. Returns an empty IR (bounds zero) when the parameters are invalid; use validateShepherd for the messages. */
export function renderShepherd(params: ShepherdParams): DrawingIR {
  const v = validateShepherd(params);
  if (!v.ok || !v.resolved) return { version: 1, bounds: [0, 0, 0, 0], entities: [] };
  const r = v.resolved;
  const W = r.widthMm;
  const H = r.heightMm;
  const ents: Entity[] = [];
  const add = (e: Entity): void => void ents.push(e);
  const ink: Style = { strokeMm: 0.25, tone: 'ink' };
  const prov = (kind: string, label: string, extra: Partial<Provenance> = {}): Provenance => ({ kind, label, ...extra });
  const layerOf = (l: Layer): Layer => l;

  add({
    id: 'cut-outline',
    layer: layerOf('cut'),
    type: 'polyline',
    closed: true,
    points: [[0, 0], [W, 0], [W, H], [0, H]],
    provenance: prov('outline', `Flat pattern of the cylinder, ${W.toFixed(2)} mm (2 pi R) by ${H.toFixed(2)} mm`),
    style: { strokeMm: 0.1, tone: 'ink' },
  });

  r.columns.forEach((c, k) => {
    const dDeg = c.declinationRad / D2R;
    add({
      id: `cut-peg-hole-${k}`,
      layer: 'cut',
      type: 'circle',
      center: [c.xMm, c.pegZMm],
      radiusMm: r.pegDiameterMm / 2,
      provenance: prov('pegHole', `Peg hole, ${c.label}`, { declinationDeg: dDeg, family: 'declination' }),
      style: { strokeMm: 0.1, tone: 'ink' },
    });
    add({
      id: `engrave-peg-ring-${k}`,
      layer: 'engrave',
      type: 'circle',
      center: [c.xMm, c.pegZMm],
      radiusMm: r.pegDiameterMm / 2 + 1,
      provenance: prov('pegRing', `Peg position ring, ${c.label}`, { declinationDeg: dDeg, family: 'declination' }),
      style: { strokeMm: 0.2, tone: 'muted' },
    });
    add({
      id: `declination-column-${k}`,
      layer: 'declination',
      type: 'polyline',
      points: [[c.xMm, 0], [c.xMm, H]],
      provenance: prov('declination', `Date column ${c.label}, declination ${dDeg.toFixed(2)} deg`, { declinationDeg: dDeg, family: 'declination' }),
      style: { strokeMm: 0.15, tone: 'muted', dash: [2, 1.5] },
    });
    add({
      id: `text-month-${k}`,
      layer: 'text',
      type: 'text',
      position: [c.xMm, H - 4],
      text: c.label,
      heightMm: 2.5,
      anchor: 'middle',
      provenance: prov('monthLabel', `Month label ${c.label}`, { declinationDeg: dDeg, family: 'declination' }),
      style: ink,
    });
  });

  // Peg level (construction) and a height ruler on the left edge (furniture).
  add({
    id: 'construction-peg-level',
    layer: 'construction',
    type: 'polyline',
    points: [[0, r.pegHeightMm], [W, r.pegHeightMm]],
    provenance: prov('pegLevel', `Common peg height z0 = ${r.pegHeightMm.toFixed(2)} mm`),
    style: { strokeMm: 0.1, tone: 'muted', dash: [4, 2] },
  });
  for (let z = 10, i = 0; z < H; z += 10, i++) {
    add({
      id: `furniture-ruler-${i}`,
      layer: 'furniture',
      type: 'polyline',
      points: [[0, z], [z % 50 === 0 ? 4 : 2, z]],
      provenance: prov('ruler', `Height tick ${z} mm above the base`),
      style: { strokeMm: 0.1, tone: 'muted' },
    });
  }

  // Hour lines: the marks of one hour on every column, joined across the columns (runs of valid marks).
  shepherdHours(r).forEach((mh, i) => {
    const Hdeg = (mh - 12) * 15; // morning hour angle (negative); the afternoon hour 24 - mh gives the same marks
    const Hrad = Hdeg * D2R;
    const marks: ([number, number] | null)[] = r.columns.map((_, k) => hourMark(r, k, Hrad));
    const aft = mh === 12 ? '' : ` / ${fmtHour(24 - mh)} h`;
    const label = `${fmtHour(mh)} h${aft} apparent solar time`;
    const base = { hourAngleDeg: Hdeg, hours: mh, timeBasis: 'apparent' as const, family: 'hour', reads: 'nodus' as const };
    let run: [number, number][] = [];
    let part = 0;
    let lastPoint: [number, number] | null = null;
    const flush = (): void => {
      if (run.length >= 2) {
        add({ id: `hours-${i}-${part++}`, layer: 'hours', type: 'polyline', points: run, provenance: prov('hour', label, base), style: { strokeMm: 0.2, tone: 'ink' } });
      } else if (run.length === 1) {
        add({ id: `hours-${i}-${part++}`, layer: 'hours', type: 'circle', center: run[0]!, radiusMm: 0.6, provenance: prov('hour', label, base), style: { strokeMm: 0.2, tone: 'ink' } });
      }
      run = [];
    };
    for (const m of marks) {
      if (m) {
        run.push(m);
        lastPoint = m;
      } else flush();
    }
    flush();
    if (lastPoint) {
      add({
        id: `text-hour-${i}`,
        layer: 'text',
        type: 'text',
        position: [lastPoint[0] + 1.5, lastPoint[1]],
        text: mh === 12 ? '12' : `${fmtHour(mh)}-${fmtHour(24 - mh)}`,
        heightMm: 2,
        anchor: 'start',
        provenance: prov('hourLabel', label, base),
        style: ink,
      });
    }
  });

  return { version: 1, bounds: [0, 0, W, H], entities: ents };
}
