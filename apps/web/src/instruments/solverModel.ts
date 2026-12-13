/** Find my wall orientation: rows typed by the user become solver parameters. Pure functions, no React. */
import { instruments } from '@adlucem/gnomonics';
import { isValidTimeZone, parseIsoDate, zonedToInstant } from '../state/time.ts';

export interface Row {
  date: string;
  time: string;
  x: string;
  y: string;
}

export const emptyRow = (): Row => ({ date: '', time: '', x: '', y: '' });

export interface RowIssue {
  row: number;
  field: 'date' | 'time' | 'x' | 'y';
  /** Catalogue key. */
  key: string;
}

export interface SolverInput {
  heightMm: string;
  zone: string | null;
  rows: Row[];
}

const num = (s: string): number => (s.trim() === '' ? NaN : Number(s.trim().replace(',', '.')));

/** Local clock time with date and zone to a UTC instant. Null when a field is not understood. */
export function rowInstant(row: Row, zone: string): number | null {
  const d = parseIsoDate(row.date);
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(row.time.trim());
  if (!d || !m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  const s = m[3] ? Number(m[3]) : 0;
  if (h > 23 || mi > 59 || s > 59) return null;
  return zonedToInstant(d.year, d.month, d.day, h, mi, s, zone);
}

export function checkRows(input: SolverInput, zone: string): { issues: RowIssue[]; heightIssue: boolean; zoneIssue: boolean } {
  const issues: RowIssue[] = [];
  input.rows.forEach((r, i) => {
    if (!parseIsoDate(r.date)) issues.push({ row: i, field: 'date', key: 'inst.solver.err.date' });
    if (rowInstant({ ...r, date: parseIsoDate(r.date) ? r.date : '2000-01-01' }, zone) === null) issues.push({ row: i, field: 'time', key: 'inst.solver.err.time' });
    if (!Number.isFinite(num(r.x))) issues.push({ row: i, field: 'x', key: 'inst.solver.err.number' });
    if (!Number.isFinite(num(r.y))) issues.push({ row: i, field: 'y', key: 'inst.solver.err.number' });
  });
  const h = input.heightMm.trim();
  return { issues, heightIssue: h !== '' && !(num(h) > 0), zoneIssue: !isValidTimeZone(zone) };
}

export type RunOutcome =
  | { kind: 'input'; issues: RowIssue[]; heightIssue: boolean; zoneIssue: boolean; tooFew: boolean }
  | { kind: 'kernel'; errors: string[]; params: instruments.solver.SolverParams }
  | { kind: 'done'; params: instruments.solver.SolverParams; result: instruments.solver.SolverSuccess };

export function runSolver(input: SolverInput, place: { latitudeDeg: number; longitudeDeg: number }, defaultZone: string): RunOutcome {
  const zone = input.zone ?? defaultZone;
  const c = checkRows(input, zone);
  const tooFew = input.rows.length < 2;
  if (c.issues.length > 0 || c.heightIssue || c.zoneIssue || tooFew) return { kind: 'input', ...c, tooFew };
  const params: instruments.solver.SolverParams = {
    place: { latitudeDeg: place.latitudeDeg, longitudeDeg: place.longitudeDeg, timeZone: zone },
    gnomonHeightMm: input.heightMm.trim() === '' ? null : num(input.heightMm),
    observations: input.rows.map((r) => ({ instantMs: rowInstant(r, zone)!, xMm: num(r.x), yMm: num(r.y) })),
  };
  const result = instruments.solver.solveOrientation(params);
  if (!result.ok) return { kind: 'kernel', errors: result.errors.map((e) => `${e.field}: ${e.message}`), params };
  return { kind: 'done', params, result };
}
