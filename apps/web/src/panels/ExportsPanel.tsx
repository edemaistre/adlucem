import { useId, useMemo, useState } from 'react';
import {
  PAPER_SIZES,
  exportCsv,
  exportDxf,
  exportPdfDetailed,
  exportSvg,
  buildInstallSheetPdf,
  gnomonTemplateIr,
  planTiles,
  type Paper,
  type PdfLabels,
} from '@adlucem/exporters';
import type { DrawingIR } from '@adlucem/drawing';
import { Button } from '../components/Button.tsx';
import { Callout } from '../components/Callout.tsx';
import { Field, SelectInput } from '../components/controls.tsx';
import { translatePlural, useLocale, useT, type TFunction } from '../i18n/index.ts';
import { buildInstallInfo } from '../state/modules.ts';
import { useDoc, useRenderNow, useStore, useTime } from '../state/hooks.tsx';
import { fmtNum } from '../state/format.ts';
import { slugify } from '../state/parsers.ts';
import { byteSize, downloadFile } from './download.ts';

type PaperChoice = 'A4' | 'A3' | 'Letter' | 'custom';

export function pdfLabels(t: TFunction): Partial<PdfLabels> {
  return {
    tile: (i) => t('pdf.tile', { index: i.index, count: i.count, column: i.column, row: i.row }),
    scale: t('pdf.scale'),
    ruler: t('pdf.ruler'),
    fitScale: (s) => t('pdf.fitScale', { scale: s }),
    fitBar: t('pdf.fitBar'),
  };
}

interface Status {
  kind: 'ok' | 'error';
  text: string;
}

interface ExportFile {
  name: string;
  data: BlobPart;
  mime: string;
  size: number;
  extra?: string;
}

/** Export something other than the document's dial (the instruments area): the same buttons, the same export functions. */
export interface ExportSource {
  ir: DrawingIR;
  title: string;
  baseName: string;
}

export function ExportsPanel({ primary, source }: { primary?: boolean; source?: ExportSource }) {
  const t = useT();
  const locale = useLocale();
  const store = useStore();
  const doc = useDoc();
  const time = useTime();
  const rendered = useRenderNow();
  const ir = source ? source.ir : rendered.ir;
  const info = source ? null : rendered.info;
  const error = source ? null : rendered.error;
  const title = source ? source.title : doc.meta.title;
  const [paper, setPaper] = useState<PaperChoice>(() => (typeof navigator !== 'undefined' && /^en-(US|CA)/i.test(navigator.language) ? 'Letter' : 'A4'));
  const [customW, setCustomW] = useState(210);
  const [customH, setCustomH] = useState(297);
  const [overlap, setOverlap] = useState(10);
  const [status, setStatus] = useState<Status | null>(null);
  const base = source ? source.baseName : slugify(doc.meta.title);

  const paperValue: Paper = paper === 'custom' ? { name: 'custom', widthMm: customW, heightMm: customH } : paper;

  const plan = useMemo(() => {
    try {
      const b = ir.bounds;
      const pad = 2;
      return planTiles([b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad], paperValue, overlap);
    } catch {
      return null;
    }
  }, [ir, paper, customW, customH, overlap]);

  const run = (label: string, fn: () => ExportFile): void => {
    try {
      const r = fn();
      downloadFile(r.name, r.data, r.mime);
      setStatus({ kind: 'ok', text: t('export.done', { name: r.name, size: byteSize(r.size) }) + (r.extra ? ` ${r.extra}` : '') });
    } catch (e) {
      setStatus({ kind: 'error', text: t('export.failed', { what: label, message: e instanceof Error ? e.message : String(e) }) });
    }
  };

  const pdfCreation = new Date(time.instantMs).toISOString().slice(0, 19) + 'Z';

  const exportPdf = (): void =>
    run('PDF', () => {
      const res = exportPdfDetailed(ir, { mode: 'tiled', paper: paperValue, overlapMm: overlap, title, labels: pdfLabels(t), creationDate: pdfCreation });
      return { name: `${base}.pdf`, data: res.data as BlobPart, mime: 'application/pdf', size: res.data.length, extra: res.plan ? translatePlural(locale, 'export.sheets', res.plan.count) : undefined };
    });

  const tpl = useMemo(() => {
    if (!info || doc.caster.kind !== 'polarStyle') return null;
    const alpha = info.styleHeightDeg;
    const L = info.styleLengthMm;
    if (!(alpha > 0.5 && alpha < 89.5 && L > 1)) return null;
    const baseMm = L * Math.cos((alpha * Math.PI) / 180);
    if (!(baseMm > 4)) return null;
    const tabW = Math.min(baseMm * 0.5, Math.max(8, Math.min(25, baseMm * 0.4)));
    return { baseMm, styleAngleDeg: alpha, tab: { widthMm: tabW, lengthMm: 10 }, holeDiameterMm: 3, label: `${Math.round(Math.abs(doc.place.latitudeDeg) * 10) / 10}°` };
  }, [info, doc.caster.kind, doc.place.latitudeDeg]);

  const install = buildInstallInfo;

  return (
    <div className="gn-exports" data-testid="exports">
      <div data-testid="scale-statement" role="note">
        <Callout>
          {t('export.scaleStatement')}
          {plan ? ` ${translatePlural(locale, 'export.planStatement', plan.count, { sheets: plan.count, columns: plan.columns, rows: plan.rows, paper: plan.paper.name === 'custom' ? t('export.customPaperName') : plan.paper.name, orientation: t(`export.${plan.orientation}`) })}` : ` ${t('export.planFailed')}`}
        </Callout>
      </div>
      <div className="gn-set" role="group" aria-labelledby="export-paper-h">
        <h3 className="gn-over" id="export-paper-h">{t('export.paperGroup')}</h3>
        <Field id="paper" label={t('export.paper')}>
          <SelectInput id="paper" value={paper} onChange={(e) => setPaper(e.target.value as PaperChoice)}>
            {(['A4', 'A3', 'Letter'] as const).map((p) => (
              <option key={p} value={p}>
                {`${p} (${PAPER_SIZES[p].widthMm.toFixed(0)} x ${PAPER_SIZES[p].heightMm.toFixed(0)} mm)`}
              </option>
            ))}
            <option value="custom">{t('export.customPaper')}</option>
          </SelectInput>
        </Field>
        {paper === 'custom' ? (
          <div className="gn-pair">
            <PlainNumber label={t('export.customWidth')} unit="mm" value={customW} onChange={setCustomW} min={50} max={5000} />
            <PlainNumber label={t('export.customHeight')} unit="mm" value={customH} onChange={setCustomH} min={50} max={5000} />
          </div>
        ) : null}
        <PlainNumber label={t('export.overlap')} unit="mm" value={overlap} onChange={setOverlap} min={0} max={100} />
      </div>
      <div className="gn-cluster gn-exports__formats">
        <Button variant={primary ? 'primary' : 'secondary'} icon="export" data-testid="export-pdf" onClick={exportPdf} disabled={!!error || !plan}>
          {t('export.pdf')}
        </Button>
        <Button variant="secondary" data-testid="export-svg" disabled={!!error} onClick={() => run('SVG', () => { const s = exportSvg(ir, { title }); return { name: `${base}.svg`, data: s, mime: 'image/svg+xml', size: s.length }; })}>
          {t('export.svg')}
        </Button>
        <Button variant="secondary" data-testid="export-dxf" disabled={!!error} onClick={() => run('DXF', () => { const s = exportDxf(ir); return { name: `${base}.dxf`, data: s, mime: 'application/dxf', size: s.length }; })}>
          {t('export.dxf')}
        </Button>
        <Button variant="secondary" data-testid="export-csv" disabled={!!error} onClick={() => run('CSV', () => { const s = exportCsv(ir); return { name: `${base}.csv`, data: s, mime: 'text/csv', size: s.length }; })}>
          {t('export.csv')}
        </Button>
      </div>
      {source ? null : (
      <div className="gn-set" role="group" aria-labelledby="export-extras-h">
        <h3 className="gn-over" id="export-extras-h">{t('export.extras')}</h3>
        <p className="gn-hint">{tpl ? t('export.templateHelp', { base: fmtNum(locale, tpl.baseMm, 1), angle: fmtNum(locale, tpl.styleAngleDeg, 1) }) : t('export.templateNa')}</p>
        <div className="gn-cluster">
          <Button
            variant="secondary"
            data-testid="export-template"
            disabled={!tpl}
            onClick={() =>
              run('template', () => {
                const tir = gnomonTemplateIr(tpl!);
                const s = exportSvg(tir, { title: `${doc.meta.title} gnomon` });
                return { name: `${base}-gnomon-template.svg`, data: s, mime: 'image/svg+xml', size: s.length };
              })
            }
          >
            {t('export.templateSvg')}
          </Button>
          <Button
            variant="secondary"
            data-testid="export-template-pdf"
            disabled={!tpl}
            onClick={() =>
              run('template', () => {
                const tir = gnomonTemplateIr(tpl!);
                const res = exportPdfDetailed(tir, { mode: 'tiled', paper: paperValue, title: `${doc.meta.title} gnomon`, labels: pdfLabels(t), creationDate: pdfCreation });
                return { name: `${base}-gnomon-template.pdf`, data: res.data as BlobPart, mime: 'application/pdf', size: res.data.length };
              })
            }
          >
            {t('export.templatePdf')}
          </Button>
        </div>
        <p className="gn-hint">{install ? t('export.installHelp') : t('export.installNa')}</p>
        <div className="gn-cluster">
          <Button
            variant="secondary"
            data-testid="export-install"
            disabled={!install}
            onClick={() =>
              run('install sheet', () => {
                const sheetInfo = install!(doc, { language: doc.layout.language, instantMs: time.instantMs });
                const res = buildInstallSheetPdf(sheetInfo, { paper: paper === 'Letter' ? 'Letter' : 'A4', creationDate: pdfCreation });
                return { name: `${base}-install-sheet.pdf`, data: res as BlobPart, mime: 'application/pdf', size: res.length };
              })
            }
          >
            {t('export.installPdf')}
          </Button>
        </div>
      </div>
      )}
      <p className="sr-only" role="status" aria-live="polite" data-testid="export-status">
        {status?.text ?? ''}
      </p>
      {status ? <Callout kind={status.kind === 'error' ? 'error' : 'ok'}>{status.text}</Callout> : null}
      {source ? null : (
        <div>
          <Button sm onClick={() => store.setUi({ dialog: 'about' })}>
            {t('about.open')}
          </Button>
        </div>
      )}
    </div>
  );
}

/** A number input that is not tied to the document (export settings). */
function PlainNumber({ label, unit, value, onChange, min, max }: { label: string; unit?: string; value: number; onChange: (n: number) => void; min: number; max: number }) {
  const t = useT();
  const id = useId();
  const bad = !(value >= min && value <= max);
  return (
    <Field id={id} label={label} error={bad ? t('error.range', { min, max }) : undefined}>
      <span className="gn-inwrap">
        <input
          id={id}
          type="number"
          className={`gn-input gn-mono${unit ? ' gn-has-unit' : ''}`}
          inputMode="decimal"
          value={Number.isFinite(value) ? value : ''}
          min={min}
          max={max}
          step={1}
          aria-invalid={bad ? true : undefined}
          aria-describedby={bad ? `${id}-err` : undefined}
          onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
        />
        {unit ? <span className="gn-unit" aria-hidden="true">{unit}</span> : null}
      </span>
    </Field>
  );
}
