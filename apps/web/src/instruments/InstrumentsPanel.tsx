import { useMemo, useState } from 'react';
import { ExportsPanel } from '../panels/ExportsPanel.tsx';
import { downloadFile } from '../panels/download.ts';
import { useLocale, useT } from '../i18n/index.ts';
import { useDoc } from '../state/hooks.tsx';
import { fmtNum } from '../state/format.ts';
import { DEFAULTS, FIELDS, INSTRUMENT_KINDS, buildInstrument, stakeOutCsv, type FieldDef, type InstrumentKind } from './model.ts';
import { resetKind, setKind, setValue, useInstState } from './state.ts';

/** Build the current instrument from the form and the document's place. Shared by the panel and the preview. */
export function useBuilt() {
  const doc = useDoc();
  const { kind, values } = useInstState();
  const lat = doc.place.latitudeDeg;
  const lon = doc.place.longitudeDeg;
  return useMemo(() => ({ kind, built: buildInstrument(kind, { latitudeDeg: lat, longitudeDeg: lon }, values[kind]) }), [kind, values, lat, lon]);
}

function Field({ kind, def, error }: { kind: InstrumentKind; def: FieldDef; error: string | null }) {
  const t = useT();
  const { values } = useInstState();
  const id = `inst-${kind}-${def.key}`;
  const v = values[kind][def.key];
  const help = def.help ? t(def.help) : undefined;
  if (def.type === 'check') {
    return (
      <div className="field">
        <label className="inline" htmlFor={id}>
          <input id={id} type="checkbox" checked={v === true} onChange={(e) => setValue(kind, def.key, e.target.checked)} aria-describedby={help ? `${id}-help` : undefined} />
          {t(def.label)}
        </label>
        {help ? <p className="field-help" id={`${id}-help`}>{help}</p> : null}
      </div>
    );
  }
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={id} className="field-label">
        {t(def.label)}
        {def.unit ? <span className="unit"> ({def.unit})</span> : null}
      </label>
      <div className="field-control">
        {def.type === 'select' ? (
          <select id={id} value={String(v)} onChange={(e) => setValue(kind, def.key, e.target.value)} aria-describedby={help ? `${id}-help` : undefined}>
            {(def.options ?? []).map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.label)}
              </option>
            ))}
          </select>
        ) : (
          <input id={id} type="text" inputMode="decimal" value={String(v)} aria-invalid={error ? true : undefined} aria-describedby={help ? `${id}-help` : undefined} onChange={(e) => setValue(kind, def.key, e.target.value)} />
        )}
      </div>
      {help ? <p className="field-help" id={`${id}-help`}>{help}</p> : null}
    </div>
  );
}

const MM = 'mm';

function StakeOut() {
  const t = useT();
  const locale = useLocale();
  const { built } = useBuilt();
  const [status, setStatus] = useState('');
  if (!built.stake || !built.stake.ok) return null;
  const table = built.stake.table;
  const f = (x: number): string => fmtNum(locale, x, 1);
  return (
    <fieldset className="group" data-testid="stakeout">
      <legend>{t('inst.stake.title')}</legend>
      <p className="field-help">{t('inst.stake.help')}</p>
      <dl className="stake-summary">
        <dt>{t('inst.stake.semiMinor')}</dt>
        <dd>{`${f(table.semiMinorMm)} ${MM}`}</dd>
        <dt>{t('inst.stake.foci')}</dt>
        <dd>{`${f(table.fociHalfDistanceMm)} ${MM}`}</dd>
        <dt>{t('inst.stake.string')}</dt>
        <dd>{`${f(table.stringLoopLengthMm)} ${MM}`}</dd>
      </dl>
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('inst.stake.hoursTable')}>
        <table className="data-table">
          <caption>{t('inst.stake.hoursTable')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('inst.stake.hour')}</th>
              <th scope="col">{t('inst.stake.east')}</th>
              <th scope="col">{t('inst.stake.north')}</th>
            </tr>
          </thead>
          <tbody>
            {table.hours.map((h) => (
              <tr key={h.label}>
                <th scope="row">{h.label}</th>
                <td>{f(h.xMm)}</td>
                <td>{f(h.yMm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('inst.stake.datesTable')}>
        <table className="data-table">
          <caption>{t('inst.stake.datesTable')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('inst.stake.date')}</th>
              <th scope="col">{t('inst.stake.declination')}</th>
              <th scope="col">{t('inst.stake.north')}</th>
            </tr>
          </thead>
          <tbody>
            {table.dates.map((d) => (
              <tr key={d.dateIso + d.label}>
                <th scope="row">{d.label}</th>
                <td>{fmtNum(locale, d.declinationDeg, 2)}</td>
                <td>{f(d.yMm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="buttons">
        <button
          type="button"
          data-testid="stakeout-csv"
          onClick={() => {
            downloadFile('analemmatic-stake-out.csv', stakeOutCsv(table), 'text/csv');
            setStatus(t('inst.stake.downloaded', { name: 'analemmatic-stake-out.csv' }));
          }}
        >
          {t('inst.stake.csv')}
        </button>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{status}</p>
    </fieldset>
  );
}

export default function InstrumentsPanel() {
  const t = useT();
  const doc = useDoc();
  const { kind, built } = useBuilt();
  const { values } = useInstState();
  const locale = useLocale();
  const failing = (key: string): string | null => built.errors.find((e) => e.startsWith(`${key}:`)) ?? null;
  const dirty = JSON.stringify(values[kind]) !== JSON.stringify(DEFAULTS[kind]);
  return (
    <div className="panel-section instruments" data-testid="instruments-panel">
      <p className="field-help">{t('inst.intro')}</p>
      <div className="field">
        <label htmlFor="inst-kind" className="field-label">{t('inst.choose')}</label>
        <select id="inst-kind" value={kind} data-testid="instrument-select" onChange={(e) => setKind(e.target.value as InstrumentKind)}>
          {INSTRUMENT_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`inst.kind.${k}`)}
            </option>
          ))}
        </select>
        <p className="field-help">{t(`inst.about.${kind}`)}</p>
      </div>
      <p className="field-help" data-testid="instrument-place">
        {t('inst.place', { name: doc.place.name || t('inst.placeUnnamed'), lat: fmtNum(locale, doc.place.latitudeDeg, 4), lon: fmtNum(locale, doc.place.longitudeDeg, 4) })}
      </p>
      <fieldset className="group">
        <legend>{t(`inst.kind.${kind}`)}</legend>
        {FIELDS[kind].map((d) => (
          <Field key={`${kind}-${d.key}`} kind={kind} def={d} error={failing(d.key)} />
        ))}
        <button type="button" disabled={!dirty} onClick={() => resetKind(kind)}>
          {t('inst.reset')}
        </button>
      </fieldset>
      {built.errors.length > 0 ? (
        <div className="status-error" role="alert" data-testid="instrument-errors">
          <p>{t('inst.errors')}</p>
          <ul>
            {built.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {built.unrolled && built.errors.length === 0 ? (
        <p className="field-help" role="note" data-testid="unrolled-note">
          {t(kind === 'shepherd' ? 'inst.unrolled.shepherd' : 'inst.unrolled.ring')}
        </p>
      ) : null}
      <StakeOut />
      {built.errors.length === 0 ? <ExportsPanel source={{ ir: built.ir, title: t(`inst.kind.${kind}`), baseName: built.stem }} /> : <p className="field-help">{t('inst.fixToExport')}</p>}
    </div>
  );
}
