import type { DrawingIR } from '@adlucem/drawing';
import { type CommonOptions, type ExportResult, fmtNum, selectEntities } from './common.ts';

export interface CsvOptions extends CommonOptions {
  /** Decimal places for x_mm and y_mm. Default 6. */
  precision?: number;
  /** Append the columns entity_type, radius_mm and text. Default true. */
  extended?: boolean;
}

export const CSV_CORE_COLUMNS = ['entity_id', 'layer', 'kind', 'label', 'index', 'x_mm', 'y_mm'] as const;

/** RFC 4180 field quoting: quote when the field holds a comma, a quote, CR or LF, and double the quotes. */
export function csvField(s: string): string {
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/**
 * Coordinate table, one row per vertex.
 * Polyline: one row per point, index counts from 0. Circle: one row, the centre, with radius_mm. Text: one row, its anchor
 * position, with the string in the text column. Lines end with CRLF. Numbers use '.' as decimal separator.
 */
export function exportCsvDetailed(ir: DrawingIR, opts: CsvOptions = {}): ExportResult<string> {
  const warnings: string[] = [];
  const dec = Math.max(0, Math.min(10, Math.floor(opts.precision ?? 6)));
  const extended = opts.extended !== false;
  const entities = selectEntities(ir, opts, warnings);
  const rows: string[] = [];
  const header: string[] = [...CSV_CORE_COLUMNS];
  if (extended) header.push('entity_type', 'radius_mm', 'text');
  rows.push(header.join(','));
  const strip = (s: string) => Array.from(s).filter((ch) => { const c = ch.charCodeAt(0); return c >= 32 || c === 9 || c === 10 || c === 13; }).join('');
  for (const e of entities) {
    const base = [csvField(strip(String(e.id))), csvField(String(e.layer)), csvField(strip(String(e.provenance?.kind ?? ''))), csvField(strip(String(e.provenance?.label ?? '')))];
    const row = (index: number, x: number, y: number, radius: string, text: string): string => {
      const cells = [...base, String(index), fmtNum(x, dec), fmtNum(y, dec)];
      if (extended) cells.push(e.type, radius, csvField(strip(text)));
      return cells.join(',');
    };
    if (e.type === 'polyline') e.points.forEach(([x, y], i) => rows.push(row(i, x, y, '', '')));
    else if (e.type === 'circle') rows.push(row(0, e.center[0], e.center[1], fmtNum(e.radiusMm, dec), ''));
    else rows.push(row(0, e.position[0], e.position[1], '', e.text));
  }
  if (opts.warnings) opts.warnings.push(...warnings);
  return { data: rows.join('\r\n') + '\r\n', warnings };
}

export function exportCsv(ir: DrawingIR, opts: CsvOptions = {}): string {
  return exportCsvDetailed(ir, opts).data;
}

export interface HourLineAngle {
  id: string;
  label: string;
  /** Hour angle from the provenance, degrees, when present. */
  hourAngleDeg?: number;
  /** Direction of the ray from the centre, counter-clockwise from +x, degrees in (-180, 180]. */
  angleFromXDeg: number;
  /** Direction of the ray, clockwise from +y (up, the XII line on the usual preset), degrees in [0, 360). */
  angleFromUpClockwiseDeg: number;
  /** Length of the ray from the centre to its far end, mm. */
  lengthMm: number;
}

export interface HourLineAngleOptions {
  /** Dial centre, mm. Default [0, 0]. */
  centre?: [number, number];
  /** An hour entity counts as a ray when all its points lie within this distance of the line through the centre, mm. Default 0.01. */
  toleranceMm?: number;
}

/**
 * Angles of the hour lines that are rays from the dial centre. Entities of kind or family "hour" whose points are collinear with the
 * centre (within the tolerance) give a row, in IR order. Others (arcs, hyperbolas, lines that miss the centre) are skipped and listed.
 */
export function hourLineAngles(ir: DrawingIR, opts: HourLineAngleOptions = {}): { rows: HourLineAngle[]; skipped: string[] } {
  const [cx, cy] = opts.centre ?? [0, 0];
  const tol = opts.toleranceMm ?? 0.01;
  const rows: HourLineAngle[] = [];
  const skipped: string[] = [];
  for (const e of ir.entities ?? []) {
    if (!e || e.type !== 'polyline' || !(e.provenance?.kind === 'hour' || e.provenance?.family === 'hour')) continue;
    const pts = e.points;
    if (!Array.isArray(pts) || pts.length < 2) {
      skipped.push(e.id);
      continue;
    }
    let far = pts[0]!;
    let farD = -1;
    for (const p of pts) {
      const d = Math.hypot(p[0] - cx, p[1] - cy);
      if (d > farD) {
        farD = d;
        far = p;
      }
    }
    if (!(farD > 0)) {
      skipped.push(e.id);
      continue;
    }
    const ux = (far[0] - cx) / farD, uy = (far[1] - cy) / farD;
    const onRay = pts.every((p) => {
      const dx = p[0] - cx, dy = p[1] - cy;
      const along = dx * ux + dy * uy;
      return Math.abs(dx * uy - dy * ux) <= tol && along >= -tol;
    });
    if (!onRay) {
      skipped.push(e.id);
      continue;
    }
    let cw = (Math.atan2(ux, uy) * 180) / Math.PI;
    if (cw < 0) cw += 360;
    const row: HourLineAngle = {
      id: e.id,
      label: e.provenance.label,
      angleFromXDeg: (Math.atan2(uy, ux) * 180) / Math.PI,
      angleFromUpClockwiseDeg: cw,
      lengthMm: farD,
    };
    if (typeof e.provenance.hourAngleDeg === 'number') row.hourAngleDeg = e.provenance.hourAngleDeg;
    rows.push(row);
  }
  return { rows, skipped };
}

/** The hour-line angle table as CSV. */
export function hourLineAnglesCsv(ir: DrawingIR, opts: HourLineAngleOptions & { precision?: number } = {}): string {
  const dec = opts.precision ?? 6;
  const { rows } = hourLineAngles(ir, opts);
  const out = ['entity_id,label,hour_angle_deg,angle_from_x_ccw_deg,angle_from_up_cw_deg,length_mm'];
  for (const r of rows) {
    out.push([csvField(r.id), csvField(r.label), r.hourAngleDeg === undefined ? '' : fmtNum(r.hourAngleDeg, dec), fmtNum(r.angleFromXDeg, dec), fmtNum(r.angleFromUpClockwiseDeg, dec), fmtNum(r.lengthMm, dec)].join(','));
  }
  return out.join('\r\n') + '\r\n';
}
