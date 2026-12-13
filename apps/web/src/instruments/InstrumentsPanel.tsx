import { useMemo, useState } from 'react';
import { ExportsPanel } from '../panels/ExportsPanel.tsx';
import { downloadFile } from '../panels/download.ts';
import { Button } from '../components/Button.tsx';
import { Callout } from '../components/Callout.tsx';
import { ChoiceCard } from '../components/ChoiceCard.tsx';
import { Checkbox, Field, NumberInput, SelectInput, describedBy } from '../components/controls.tsx';
import { Icon, type IconName } from '../components/icons.tsx';
import { useLocale, useT } from '../i18n/index.ts';
import { useDoc } from '../state/hooks.tsx';
import { fmtNum } from '../state/format.ts';
import { fmtCoord } from './coords.ts';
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

const KIND_ICON = { analemmatic: 'floor', shepherd: 'gnomon', bifilar: 'lines', equatorialRing: 'clock' } as const satisfies Record<InstrumentKind, IconName>;

/** One field of the instrument form, from its definition: a number with its unit, a list, or a check. Numbers stay text until built (model.ts). */
function FormField({ kind, def, invalid }: { kind: InstrumentKind; def: FieldDef; invalid: boolean }) {
  const t = useT();
  const { values } = useInstState();
  const id = `inst-${kind}-${def.key}`;
  const v = values[kind][def.key];
  const hint = def.help ? t(def.help) : undefined;
  if (def.type === 'check') {
    return <Checkbox id={id} label={t(def.label)} hint={hint} checked={v === true} onChange={(e) => setValue(kind, def.key, e.target.checked)} />;
  }
  const unitId = def.unit ? `${id}-unit` : undefined;
  const common = { id, 'aria-describedby': describedBy(id, { hint, unit: def.unit }) };
  return (
    <Field id={id} label={t(def.label)} hint={hint}>
      {def.type === 'select' ? (
        <SelectInput {...common} value={String(v)} onChange={(e) => setValue(kind, def.key, e.target.value)}>
          {(def.options ?? []).map((o) => (
            <option key={o.value} value={o.value}>{t(o.label)}</option>
          ))}
        </SelectInput>
      ) : (
        <NumberInput {...common} unit={def.unit} unitId={unitId} invalid={invalid} value={String(v)} onChange={(e) => setValue(kind, def.key, e.target.value)} />
      )}
    </Field>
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
    <section className="inst-group" data-testid="stakeout" aria-labelledby="inst-stake-h">
      <h3 className="gn-over" id="inst-stake-h">{t('inst.stake.title')}</h3>
      <p className="gn-hint">{t('inst.stake.help')}</p>
      <dl className="inst-kv">
        <div><dt>{t('inst.stake.semiMinor')}</dt><dd className="gn-mono">{`${f(table.semiMinorMm)} ${MM}`}</dd></div>
        <div><dt>{t('inst.stake.foci')}</dt><dd className="gn-mono">{`${f(table.fociHalfDistanceMm)} ${MM}`}</dd></div>
        <div><dt>{t('inst.stake.string')}</dt><dd className="gn-mono">{`${f(table.stringLoopLengthMm)} ${MM}`}</dd></div>
      </dl>
      <div className="inst-tablewrap" tabIndex={0} role="region" aria-label={t('inst.stake.hoursTable')}>
        <table className="inst-table">
          <caption>{t('inst.stake.hoursTable')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('inst.stake.hour')}</th>
              <th scope="col" className="num">{t('inst.stake.east')}</th>
              <th scope="col" className="num">{t('inst.stake.north')}</th>
            </tr>
          </thead>
          <tbody>
            {table.hours.map((h) => (
              <tr key={h.label}>
                <th scope="row" className="gn-mono">{h.label}</th>
                <td className="gn-mono num">{f(h.xMm)}</td>
                <td className="gn-mono num">{f(h.yMm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="inst-tablewrap" tabIndex={0} role="region" aria-label={t('inst.stake.datesTable')}>
        <table className="inst-table">
          <caption>{t('inst.stake.datesTable')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('inst.stake.date')}</th>
              <th scope="col" className="num">{t('inst.stake.declination')}</th>
              <th scope="col" className="num">{t('inst.stake.north')}</th>
            </tr>
          </thead>
          <tbody>
            {table.dates.map((d) => (
              <tr key={d.dateIso + d.label}>
                <th scope="row">{d.label}</th>
                <td className="gn-mono num">{fmtNum(locale, d.declinationDeg, 2)}</td>
                <td className="gn-mono num">{f(d.yMm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <Button
          sm
          variant="secondary"
          icon="export"
          data-testid="stakeout-csv"
          onClick={() => {
            downloadFile('analemmatic-stake-out.csv', stakeOutCsv(table), 'text/csv');
            setStatus(t('inst.stake.downloaded', { name: 'analemmatic-stake-out.csv' }));
          }}
        >
          {t('inst.stake.csv')}
        </Button>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{status}</p>
    </section>
  );
}

/** Field rows: the first and the last hour share a line (two short linked values), every other field has its own. */
function rowsOf(defs: FieldDef[]): FieldDef[][] {
  const rows: FieldDef[][] = [];
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i]!;
    const next = defs[i + 1];
    if (d.key === 'firstHour' && next?.key === 'lastHour') {
      rows.push([d, next]);
      i++;
    } else rows.push([d]);
  }
  return rows;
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
    <div className="inst-panel" data-testid="instruments-panel">
      <p className="gn-hint">{t('inst.intro')}</p>
      <section className="inst-group" aria-labelledby="inst-kind-h">
        <h3 className="gn-over" id="inst-kind-h">{t('inst.choose')}</h3>
        <div className="gn-choice-grid" role="group" aria-labelledby="inst-kind-h" data-testid="instrument-select">
          {INSTRUMENT_KINDS.map((k) => (
            <ChoiceCard key={k} pressed={k === kind} icon={KIND_ICON[k]} data-testid={`instrument-${k}`} onClick={() => setKind(k)}>
              {t(`dial.inst.short.${k}`)}
            </ChoiceCard>
          ))}
        </div>
        <p className="gn-hint">{t(`dial.inst.what.${kind}`)}</p>
        <details className="inst-more">
          <summary>{t('dial.learnMore')}<Icon name="chev" size={16} /></summary>
          <p className="gn-hint">{t(`inst.about.${kind}`)}</p>
        </details>
      </section>
      <div className="inst-place" data-testid="instrument-place">
        <span className="gn-chip"><Icon name="pin" size={14} />{doc.place.name || t('inst.placeUnnamed')}</span>
        <span className="gn-mono inst-coords">{fmtCoord(locale, doc.place.latitudeDeg, 'lat')} · {fmtCoord(locale, doc.place.longitudeDeg, 'lon')}</span>
        <span className="gn-hint">{t('dial.place.change')}</span>
      </div>
      <section className="inst-group" aria-labelledby="inst-params-h">
        <h3 className="gn-over" id="inst-params-h">{t(`inst.kind.${kind}`)}</h3>
        <div className="inst-fields">
          {rowsOf(FIELDS[kind]).map((row) =>
            row.length === 2 ? (
              <div className="gn-grid2" key={row.map((d) => d.key).join('+')}>
                {row.map((d) => <FormField key={`${kind}-${d.key}`} kind={kind} def={d} invalid={failing(d.key) !== null} />)}
              </div>
            ) : (
              <FormField key={`${kind}-${row[0]!.key}`} kind={kind} def={row[0]!} invalid={failing(row[0]!.key) !== null} />
            ),
          )}
        </div>
        <div>
          <Button sm icon="undo" disabled={!dirty} onClick={() => resetKind(kind)}>{t('inst.reset')}</Button>
        </div>
      </section>
      {built.errors.length > 0 ? (
        <div data-testid="instrument-errors">
          <Callout kind="error">
            <p>{t('inst.errors')}</p>
            <ul className="inst-errors">
              {built.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Callout>
        </div>
      ) : null}
      {built.unrolled && built.errors.length === 0 ? (
        <div data-testid="unrolled-note">
          <Callout kind="info" role="status">{t(kind === 'shepherd' ? 'inst.unrolled.shepherd' : 'inst.unrolled.ring')}</Callout>
        </div>
      ) : null}
      <StakeOut />
      {built.errors.length === 0 ? <ExportsPanel source={{ ir: built.ir, title: t(`inst.kind.${kind}`), baseName: built.stem }} /> : <p className="gn-hint">{t('inst.fixToExport')}</p>}
    </div>
  );
}
