/**
 * The instruments area: form definitions, defaults and the kernel calls. Pure functions, no React.
 * Every number the user types stays text until it is built, so a half-typed value never reaches the kernel.
 */
import { emptyIR, type DrawingIR } from '@adlucem/drawing';
import { instruments } from '@adlucem/gnomonics';

export const INSTRUMENT_KINDS = ['analemmatic', 'shepherd', 'bifilar', 'equatorialRing'] as const;
export type InstrumentKind = (typeof INSTRUMENT_KINDS)[number];

export type FormValues = Record<string, string | boolean>;

export interface FieldDef {
  key: string;
  /** Catalogue key of the label. */
  label: string;
  type: 'number' | 'check' | 'select';
  unit?: string;
  help?: string;
  options?: { value: string; label: string }[];
}

export const FIELDS: Record<InstrumentKind, FieldDef[]> = {
  analemmatic: [
    { key: 'semiMajorMm', label: 'inst.f.semiMajorMm', type: 'number', unit: 'mm', help: 'inst.h.semiMajorMm' },
    { key: 'gnomonHeightMm', label: 'inst.f.gnomonHeightMm', type: 'number', unit: 'mm', help: 'inst.h.gnomonHeightMm' },
    { key: 'firstHour', label: 'inst.f.firstHour', type: 'number' },
    { key: 'lastHour', label: 'inst.f.lastHour', type: 'number' },
    { key: 'hourStepMinutes', label: 'inst.f.hourStepMinutes', type: 'number', unit: 'min' },
    { key: 'construction', label: 'inst.f.construction', type: 'check' },
    { key: 'monthMarks', label: 'inst.f.monthMarks', type: 'check' },
  ],
  shepherd: [
    { key: 'radiusMm', label: 'inst.f.radiusMm', type: 'number', unit: 'mm', help: 'inst.h.shepherdRadius' },
    { key: 'heightMm', label: 'inst.f.cylinderHeightMm', type: 'number', unit: 'mm' },
    { key: 'pegHeightMm', label: 'inst.f.pegHeightMm', type: 'number', unit: 'mm', help: 'inst.h.pegHeight' },
    { key: 'pegLengthMm', label: 'inst.f.pegLengthMm', type: 'number', unit: 'mm' },
    { key: 'firstHour', label: 'inst.f.firstHour', type: 'number' },
  ],
  bifilar: [
    { key: 'heightMm', label: 'inst.f.bifilarHeightMm', type: 'number', unit: 'mm', help: 'inst.h.bifilarHeight' },
    { key: 'sizeMm', label: 'inst.f.sizeMm', type: 'number', unit: 'mm' },
    { key: 'equalSpacing', label: 'inst.f.equalSpacing', type: 'check', help: 'inst.h.equalSpacing' },
  ],
  equatorialRing: [
    { key: 'radiusMm', label: 'inst.f.ringRadiusMm', type: 'number', unit: 'mm' },
    { key: 'widthMm', label: 'inst.f.bandWidthMm', type: 'number', unit: 'mm' },
    {
      key: 'reading',
      label: 'inst.f.reading',
      type: 'select',
      options: [
        { value: 'rod', label: 'inst.reading.rod' },
        { value: 'pinhole', label: 'inst.reading.pinhole' },
      ],
      help: 'inst.h.reading',
    },
    { key: 'firstHour', label: 'inst.f.firstHour', type: 'number' },
    { key: 'lastHour', label: 'inst.f.lastHour', type: 'number' },
  ],
};

export const DEFAULTS: Record<InstrumentKind, FormValues> = {
  analemmatic: { semiMajorMm: '300', gnomonHeightMm: '150', firstHour: '6', lastHour: '18', hourStepMinutes: '60', construction: true, monthMarks: true },
  shepherd: { radiusMm: '40', heightMm: '200', pegHeightMm: '120', pegLengthMm: '25', firstHour: '6' },
  bifilar: { heightMm: '60', sizeMm: '300', equalSpacing: true },
  equatorialRing: { radiusMm: '80', widthMm: '60', reading: 'rod', firstHour: '5', lastHour: '19' },
};

export interface Place {
  latitudeDeg: number;
  longitudeDeg: number;
}

export interface Built {
  ir: DrawingIR;
  /** Kernel validation messages, already prefixed with the field name. Empty when the drawing is usable. */
  errors: string[];
  /** Short English file-name stem. */
  stem: string;
  stake: ReturnType<typeof instruments.analemmatic.stakeOutTable> | null;
  /** True for patterns that are drawn flat and wrapped round a cylinder or ring. */
  unrolled: boolean;
}

const num = (v: string | boolean | undefined): number => (typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : NaN);
const fail = (stem: string, errors: string[]): Built => ({ ir: emptyIR(), errors, stem, stake: null, unrolled: false });

/** Names of the numeric fields that are not a finite number, as messages for the form. */
function notNumbers(kind: InstrumentKind, v: FormValues): string[] {
  return FIELDS[kind].filter((f) => f.type === 'number' && !Number.isFinite(num(v[f.key]))).map((f) => f.key);
}

export function buildInstrument(kind: InstrumentKind, place: Place, values: FormValues): Built {
  const stem = { analemmatic: 'analemmatic-dial', shepherd: 'shepherd-dial', bifilar: 'bifilar-dial', equatorialRing: 'equatorial-ring' }[kind];
  const bad = notNumbers(kind, values);
  if (bad.length > 0) return fail(stem, bad.map((k) => `${k}: not a number`));
  const n = (k: string): number => num(values[k]);
  try {
    if (kind === 'analemmatic') {
      const p = {
        latitudeDeg: place.latitudeDeg,
        semiMajorMm: n('semiMajorMm'),
        gnomonHeightMm: n('gnomonHeightMm'),
        firstHour: n('firstHour'),
        lastHour: n('lastHour'),
        hourStepMinutes: n('hourStepMinutes'),
        construction: values['construction'] === true,
        monthMarks: values['monthMarks'] === true,
      };
      const r = instruments.analemmatic.tryRenderAnalemmatic(p);
      if (!r.ok) return fail(stem, r.errors.map((e) => `${e.field}: ${e.message}`));
      return { ir: r.ir, errors: [], stem, stake: instruments.analemmatic.stakeOutTable(p), unrolled: false };
    }
    if (kind === 'shepherd') {
      const p = { latitudeDeg: place.latitudeDeg, radiusMm: n('radiusMm'), heightMm: n('heightMm'), pegHeightMm: n('pegHeightMm'), pegLengthMm: n('pegLengthMm'), firstHour: n('firstHour') };
      const v = instruments.shepherd.validateShepherd(p);
      if (!v.ok) return fail(stem, v.errors);
      return { ir: instruments.shepherd.renderShepherd(p), errors: [], stem, stake: null, unrolled: true };
    }
    if (kind === 'bifilar') {
      const p = instruments.bifilar.classicalBifilar({ latitudeDeg: place.latitudeDeg, longitudeDeg: place.longitudeDeg, heightMm: n('heightMm'), sizeMm: n('sizeMm'), equalSpacing: values['equalSpacing'] === true });
      const errs = instruments.bifilar.validateBifilar(p);
      if (errs.length > 0) return fail(stem, errs.map((e) => `${e.field}: ${e.message}`));
      return { ir: instruments.bifilar.renderBifilar(p), errors: [], stem, stake: null, unrolled: false };
    }
    const reading = values['reading'] === 'pinhole' ? ('pinhole' as const) : ('rod' as const);
    const p = { latitudeDeg: place.latitudeDeg, radiusMm: n('radiusMm'), widthMm: n('widthMm'), reading, firstHour: n('firstHour'), lastHour: n('lastHour') };
    const errs = instruments.equatorialRing.validateEquatorialRingParams(p);
    if (errs.length > 0) return fail(stem, errs.map((e) => `${e.field}: ${e.message}`));
    return { ir: instruments.equatorialRing.renderEquatorialRing(p), errors: [], stem, stake: null, unrolled: true };
  } catch (e) {
    return fail(stem, [e instanceof Error ? e.message : String(e)]);
  }
}

/** The stake-out table as CSV (comma separated, dot decimals, millimetres from the centre of the ellipse). */
export function stakeOutCsv(table: Extract<ReturnType<typeof instruments.analemmatic.stakeOutTable>, { ok: true }>['table']): string {
  const rows: string[] = ['kind,label,x_mm_east,y_mm_north,distance_from_centre_mm,declination_deg,date'];
  for (const h of table.hours) rows.push(['hour', h.label, h.xMm, h.yMm, h.distanceFromCentreMm, '', ''].join(','));
  for (const d of table.dates) rows.push([d.kind, `"${d.label}"`, 0, d.yMm, Math.abs(d.yMm), d.declinationDeg, d.dateIso].join(','));
  rows.push(['semiMinor', '', '', table.semiMinorMm, '', '', ''].join(','));
  rows.push(['fociHalfDistance', '', table.fociHalfDistanceMm, '', '', '', ''].join(','));
  rows.push(['stringLoopLength', '', '', '', table.stringLoopLengthMm, '', ''].join(','));
  return rows.join('\n') + '\n';
}
