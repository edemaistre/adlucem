/** Drawing IR of the horizontal analemmatic dial. Millimetres, y up (north), origin at the centre of the ellipse. */
import type { DrawingIR, Entity, Layer, Provenance, Style } from '@adlucem/drawing';
import { D2R, R2D, dateMarks, hourAngleOfHour, hourMinutes, hourPoint, type P2 } from './geometry.ts';
import { resolveParams, validateAnalemmatic, type AnalemmaticParams, type ParamError } from './params.ts';

export type RenderResult = { ok: true; ir: DrawingIR } | { ok: false; errors: ParamError[] };

const ELLIPSE_SEGMENTS = 360;
const ink: Style = { strokeMm: 0.4, tone: 'ink' };
const thin: Style = { strokeMm: 0.2, tone: 'muted' };
const accent: Style = { strokeMm: 0.5, tone: 'accent' };

/** Never throws: returns the IR or the list of parameter errors. */
export function tryRenderAnalemmatic(params: AnalemmaticParams): RenderResult {
  const errors = validateAnalemmatic(params);
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, ir: build(params) };
}

/** The IR, or an empty IR (no entities, zero bounds) for invalid parameters. Use tryRenderAnalemmatic to get the errors. */
export function renderAnalemmatic(params: AnalemmaticParams): DrawingIR {
  const r = tryRenderAnalemmatic(params);
  return r.ok ? r.ir : { version: 1, bounds: [0, 0, 0, 0], entities: [] };
}

function build(input: AnalemmaticParams): DrawingIR {
  const p = resolveParams(input);
  const a = p.semiMajorMm;
  const lat = p.latitudeDeg * D2R;
  const b = a * Math.sin(lat); // signed: south of the centre in the southern hemisphere
  const th = p.textHeightMm;
  const ents: Entity[] = [];
  const ids = new Set<string>();
  const uid = (base: string): string => {
    let id = base;
    let k = 1;
    while (ids.has(id)) id = `${base}~${k++}`;
    ids.add(id);
    return id;
  };
  const line = (layer: Layer, base: string, provenance: Provenance, points: P2[], style: Style, closed = false): void => {
    ents.push({ id: uid(base), type: 'polyline', layer, provenance, points, style, ...(closed ? { closed: true } : {}) });
  };
  const text = (base: string, provenance: Provenance, position: P2, t: string, height: number, anchor: 'start' | 'middle' | 'end', angleDeg?: number): void => {
    ents.push({ id: uid(base), type: 'text', layer: 'text', provenance, position, text: t, heightMm: height, anchor, ...(angleDeg !== undefined ? { angleDeg } : {}) });
  };

  // Ellipse of the hour points, sampled uniformly in the parameter H.
  const ell: P2[] = [];
  for (let i = 0; i < ELLIPSE_SEGMENTS; i++) {
    const t = (2 * Math.PI * i) / ELLIPSE_SEGMENTS;
    ell.push([a * Math.sin(t), b * Math.cos(t)]);
  }
  line('hours', 'ellipse', { kind: 'hourEllipse', family: 'hour', label: 'Hour ellipse (semi-axes a east-west, a |sin latitude| north-south)', reads: 'styleEdge', timeBasis: 'apparent' }, ell, ink, true);

  // Hour points, numerals, projection construction.
  const pr = p.hourPointRadiusMm;
  for (const min of hourMinutes(p)) {
    const hours = min / 60;
    const hRad = hourAngleOfHour(hours);
    const hDeg = (hours - 12) * 15;
    const whole = min % 60 === 0;
    const pt = hourPoint(p, hRad);
    const key = String(min);
    const prov: Provenance = { kind: 'hourPoint', family: 'hour', label: `${fmtHours(hours)} apparent solar time`, hours, hourAngleDeg: hDeg, timeBasis: 'apparent', reads: 'styleEdge' };
    ents.push({ id: uid(`hp-${key}`), type: 'circle', layer: 'hours', provenance: prov, center: pt, radiusMm: whole ? pr : pr * 0.6, style: accent });
    if (p.hourLabels && whole) {
      // Outward normal of the ellipse at the point: gradient (x / a^2, y / b^2).
      const gx = pt[0] / (a * a);
      const gy = b !== 0 ? pt[1] / (b * b) : 0;
      const gl = Math.hypot(gx, gy) || 1;
      const off = 2 * pr + 0.9 * th;
      text(`hl-${key}`, { ...prov, kind: 'hourLabel', label: `Numeral ${hours}` }, [pt[0] + (gx / gl) * off, pt[1] + (gy / gl) * off - 0.35 * th], String(hours), th, 'middle');
    }
    if (p.construction) {
      const cp: P2 = [a * Math.sin(hRad), a * Math.cos(hRad)];
      line('construction', `proj-${key}`, { kind: 'projection', family: 'construction', label: `Projection of ${fmtHours(hours)} from the auxiliary circle`, hours, hourAngleDeg: hDeg, timeBasis: 'apparent' }, [cp, pt], thin);
    }
  }
  if (p.construction) {
    const circ: P2[] = [];
    for (let i = 0; i < ELLIPSE_SEGMENTS; i++) {
      const t = (2 * Math.PI * i) / ELLIPSE_SEGMENTS;
      circ.push([a * Math.sin(t), a * Math.cos(t)]);
    }
    line('construction', 'aux-circle', { kind: 'auxCircle', family: 'construction', label: 'Auxiliary circle of radius a' }, circ, thin, true);
  }

  // Date scale on the meridian.
  const marks = dateMarks(p, p.monthMarks);
  const tick = 0.6 * th;
  let lastLabelY = -Infinity;
  const minGap = 1.15 * th;
  const monthSide: 1 | -1 = -1; // month labels west of the meridian, solstice and equinox labels east
  for (const m of marks) {
    const major = m.kind !== 'month';
    const prov: Provenance = { kind: major ? m.kind : 'dateTick', family: 'declination', label: `${m.label} (${m.dateIso}), declination ${(m.declinationRad * R2D).toFixed(3)} deg`, declinationDeg: m.declinationRad * R2D, dateIso: m.dateIso, reads: 'nodus' };
    const half = major ? tick * 1.4 : tick;
    line('declination', `date-${m.kind}-${m.dateIso}`, prov, [[-half, m.yMm], [half, m.yMm]], major ? accent : ink);
    if (major) text(`datel-${m.kind}-${m.dateIso}`, { ...prov, kind: 'dateLabel' }, [half + 0.4 * th, m.yMm - 0.35 * th], `${m.label} ${m.dateIso.slice(5)}`, th * 0.8, 'start');
    else if (m.yMm - lastLabelY >= minGap) {
      text(`datel-month-${m.dateIso}`, { ...prov, kind: 'dateLabel' }, [monthSide * (half + 0.4 * th), m.yMm - 0.35 * th], m.label, th * 0.8, 'end');
      lastLabelY = m.yMm;
    }
  }
  const ys = marks.map((m) => m.yMm);
  const yLo = Math.min(...ys);
  const yHi = Math.max(...ys);
  line('declination', 'date-scale', { kind: 'dateScale', family: 'declination', label: 'Date scale: gnomon foot y = a cos(latitude) tan(declination)', reads: 'nodus' }, [[0, yLo], [0, yHi]], ink);

  // Meridian (north-south) and east-west axes, centre mark.
  const yAxisHi = Math.max(Math.abs(b), yHi, 0) + 0.5 * th;
  const yAxisLo = Math.min(-Math.abs(b), yLo, 0) - 0.5 * th;
  line('furniture', 'meridian', { kind: 'meridian', family: 'noon', label: 'Meridian line (north-south, 12 h)', hourAngleDeg: 0, hours: 12, timeBasis: 'apparent' }, [[0, yAxisLo], [0, yAxisHi]], thin);
  line('furniture', 'east-west', { kind: 'eastWest', family: 'furniture', label: 'East-west axis (6 h and 18 h points)' }, [[-a - 0.5 * th, 0], [a + 0.5 * th, 0]], thin);
  ents.push({ id: uid('centre'), type: 'circle', layer: 'furniture', provenance: { kind: 'centre', family: 'furniture', label: 'Centre of the ellipse, equinox position of the gnomon' }, center: [0, 0], radiusMm: pr * 0.5, style: ink });
  text('note-gnomon', { kind: 'text', label: 'Gnomon height note' }, [0, yAxisLo - 1.6 * th], `Vertical gnomon, height ${fmtMm(p.gnomonHeightMm)} mm; apparent solar time`, th * 0.8, 'middle');

  // Outline: bounding box of everything drawn plus the margin (cut), and an engraved border inside it.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x: number, y: number): void => { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; };
  for (const e of ents) {
    if (e.type === 'polyline') for (const [x, y] of e.points) grow(x, y);
    else if (e.type === 'circle') { grow(e.center[0] - e.radiusMm, e.center[1] - e.radiusMm); grow(e.center[0] + e.radiusMm, e.center[1] + e.radiusMm); }
    else {
      const w = e.text.length * 0.62 * e.heightMm;
      const [x, y] = e.position;
      const x0 = e.anchor === 'end' ? x - w : e.anchor === 'middle' ? x - w / 2 : x;
      grow(x0, y - 0.2 * e.heightMm);
      grow(x0 + w, y + 1.1 * e.heightMm);
    }
  }
  const m = p.marginMm;
  const box: [number, number, number, number] = [minX - m, minY - m, maxX + m, maxY + m];
  line('cut', 'outline', { kind: 'outline', label: 'Dial plate outline' }, [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]], { strokeMm: 0.5, tone: 'ink' }, true);
  const bi = Math.min(m / 2, 0.5 * th);
  line('engrave', 'border', { kind: 'border', label: 'Border line' }, [[box[0] + bi, box[1] + bi], [box[2] - bi, box[1] + bi], [box[2] - bi, box[3] - bi], [box[0] + bi, box[3] - bi]], thin, true);
  return { version: 1, bounds: box, entities: ents };
}

function fmtHours(h: number): string {
  const total = Math.round(h * 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
function fmtMm(x: number): string {
  return String(Math.round(x * 100) / 100);
}
