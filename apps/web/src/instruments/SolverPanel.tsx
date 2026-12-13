import { batch, hemisphereOf, setPath } from '@adlucem/document';
import { useId } from 'react';
import { Button } from '../components/Button.tsx';
import { Callout } from '../components/Callout.tsx';
import { Field, NumberInput, TextInput, describedBy } from '../components/controls.tsx';
import { Icon } from '../components/icons.tsx';
import { useLocale, useT } from '../i18n/index.ts';
import { fmtNum } from '../state/format.ts';
import { useDoc, useStore } from '../state/hooks.tsx';
import { fmtCoord } from './coords.ts';
import { addRow, markApplied, removeRow, setHeight, setOutcome, setRow, setZone, useSolverState } from './solverState.ts';
import { checkRows, runSolver, type RowIssue } from './solverModel.ts';

/** What the measurement means: the wall, the stick, the two lines through its foot and the shadow tip. Every colour is a token (see instruments.css). */
export function SolverDiagram() {
  const t = useT();
  const id = useId();
  return (
    <svg className="solver-diagram" viewBox="0 0 260 190" role="img" aria-labelledby={`${id}-t`} data-testid="solver-diagram">
      <title id={`${id}-t`}>{t('inst.solver.diagramTitle')}</title>
      <rect className="sd-frame" x="10" y="10" width="240" height="170" rx="2" />
      <line className="sd-axis" x1="30" y1="130" x2="230" y2="130" />
      <polygon className="sd-head" points="230,130 222,126 222,134" />
      <line className="sd-axis" x1="90" y1="170" x2="90" y2="25" />
      <polygon className="sd-head" points="90,25 86,33 94,33" />
      <circle className="sd-foot" cx="90" cy="130" r="4" />
      <circle className="sd-tip" cx="170" cy="72" r="4.5" />
      <line className="sd-ray" x1="90" y1="130" x2="170" y2="72" />
      <line className="sd-guide" x1="170" y1="130" x2="170" y2="72" />
      <line className="sd-guide" x1="90" y1="72" x2="170" y2="72" />
      <text className="sd-t" x="226" y="122" textAnchor="end">{t('inst.solver.diagram.u')}</text>
      <text className="sd-t" x="96" y="32">{t('inst.solver.diagram.v')}</text>
      <text className="sd-t sd-t--foot" x="96" y="160">{t('inst.solver.diagram.foot')}</text>
      <text className="sd-t sd-t--tip" x="176" y="66">{t('inst.solver.diagram.tip')}</text>
      <text className="sd-t sd-t--mono" x="172" y="146">x</text>
      <text className="sd-t sd-t--mono" x="80" y="76" textAnchor="end">y</text>
    </svg>
  );
}

const hasIssue = (issues: RowIssue[], row: number, field: RowIssue['field']): RowIssue | undefined => issues.find((i) => i.row === row && i.field === field);

export default function SolverPanel() {
  const t = useT();
  const locale = useLocale();
  const store = useStore();
  const doc = useDoc();
  const { input, outcome, applied } = useSolverState();
  const zone = input.zone ?? doc.place.timeZone;
  const issues = outcome?.kind === 'input' ? outcome.issues : [];
  const southern = hemisphereOf(doc.place.latitudeDeg) === 'south';
  const live = checkRows(input, zone);

  const run = (): void => setOutcome(runSolver(input, doc.place, doc.place.timeZone));

  const apply = (): void => {
    if (outcome?.kind !== 'done') return;
    const e = outcome.result.estimate;
    const r = store.apply(batch([setPath('plane.normalAzimuthDeg', Math.round(e.normalAzimuthDeg * 1e4) / 1e4), setPath('plane.tiltDeg', Math.round(e.tiltDeg * 1e4) / 1e4)], { label: 'solver-orientation' }));
    if (r.ok) markApplied();
  };

  return (
    <div className="inst-panel solver" data-testid="solver-panel">
      <p className="gn-hint">{t('inst.solver.intro')}</p>
      <SolverDiagram />
      <details className="inst-more inst-more--steps">
        <summary>{t('inst.solver.howTitle')}<Icon name="chev" size={16} /></summary>
        <ol className="inst-steps">
          <li>{t('inst.solver.how1')}</li>
          <li>{t('inst.solver.how2')}</li>
          <li>{t('inst.solver.how3')}</li>
          <li>{t('inst.solver.how4')}</li>
        </ol>
        <p className="gn-hint">{t('inst.solver.horizontalNote')}</p>
      </details>

      <section className="inst-group" aria-labelledby="solver-setup-h">
        <h3 className="gn-over" id="solver-setup-h">{t('inst.solver.setup')}</h3>
        <div className="inst-place" data-testid="solver-place">
          <span className="gn-chip"><Icon name="pin" size={14} />{doc.place.name || t('inst.placeUnnamed')}</span>
          <span className="gn-mono inst-coords">{fmtCoord(locale, doc.place.latitudeDeg, 'lat')} · {fmtCoord(locale, doc.place.longitudeDeg, 'lon')}</span>
          <span className="gn-hint">{t('dial.place.change')}</span>
        </div>
        <Field id="solver-height" label={t('inst.solver.height')} hint={t('inst.solver.heightHelp')} error={live.heightIssue ? t('inst.solver.err.height') : null}>
          <NumberInput id="solver-height" unit="mm" unitId="solver-height-unit" invalid={Boolean(live.heightIssue)} value={input.heightMm} aria-describedby={describedBy('solver-height', { hint: true, error: live.heightIssue, unit: true })} onChange={(e) => setHeight(e.target.value)} />
        </Field>
        <Field id="solver-zone" label={t('inst.solver.zone')} hint={t('inst.solver.zoneHelp')} error={live.zoneIssue ? t('inst.solver.err.zone') : null}>
          <TextInput id="solver-zone" invalid={Boolean(live.zoneIssue)} value={zone} autoComplete="off" spellCheck={false} aria-describedby={describedBy('solver-zone', { hint: true, error: live.zoneIssue })} onChange={(e) => setZone(e.target.value)} />
        </Field>
      </section>

      <section className="inst-group" aria-labelledby="solver-obs-h">
        <div className="inst-grouphead">
          <h3 className="gn-over" id="solver-obs-h">{t('inst.solver.observations')}</h3>
          <span className="gn-mono inst-count">{fmtNum(locale, input.rows.length, 0)}</span>
        </div>
        <ol className="inst-obs-list">
          {input.rows.map((r, i) => {
            const date = hasIssue(issues, i, 'date');
            const time = hasIssue(issues, i, 'time');
            const x = hasIssue(issues, i, 'x');
            const y = hasIssue(issues, i, 'y');
            return (
              <li className="inst-obs gn-card" key={i} data-testid={`obs-${i}`}>
                <div className="inst-obs-head">
                  <span className="inst-obs-title">{t('inst.solver.obsN', { n: i + 1 })}</span>
                  {input.rows.length > 2 ? <Button sm iconOnly icon="close" aria-label={t('common.removeItem', { n: i + 1 })} title={t('common.removeItem', { n: i + 1 })} onClick={() => removeRow(i)} /> : null}
                </div>
                <div className="gn-grid2">
                  <Field id={`obs-${i}-date`} label={t('inst.solver.date')} error={date ? t('inst.solver.err.date') : null}>
                    <input id={`obs-${i}-date`} type="date" className="gn-input gn-mono" value={r.date} aria-invalid={date ? true : undefined} aria-describedby={describedBy(`obs-${i}-date`, { error: date })} onChange={(e) => setRow(i, { date: e.target.value })} />
                  </Field>
                  <Field id={`obs-${i}-time`} label={t('inst.solver.time')} error={time ? t('inst.solver.err.time') : null}>
                    <input id={`obs-${i}-time`} type="time" step={1} className="gn-input gn-mono" value={r.time} aria-invalid={time ? true : undefined} aria-describedby={describedBy(`obs-${i}-time`, { error: time })} onChange={(e) => setRow(i, { time: e.target.value })} />
                  </Field>
                </div>
                <div className="gn-grid2">
                  <Field id={`obs-${i}-x`} label={t('inst.solver.tipX')} error={x ? t('inst.solver.err.number') : null}>
                    <NumberInput id={`obs-${i}-x`} unit="mm" unitId={`obs-${i}-x-unit`} invalid={Boolean(x)} value={r.x} aria-describedby={describedBy(`obs-${i}-x`, { error: x, unit: true })} onChange={(e) => setRow(i, { x: e.target.value })} />
                  </Field>
                  <Field id={`obs-${i}-y`} label={t('inst.solver.tipY')} error={y ? t('inst.solver.err.number') : null}>
                    <NumberInput id={`obs-${i}-y`} unit="mm" unitId={`obs-${i}-y-unit`} invalid={Boolean(y)} value={r.y} aria-describedby={describedBy(`obs-${i}-y`, { error: y, unit: true })} onChange={(e) => setRow(i, { y: e.target.value })} />
                  </Field>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="inst-actions">
          <Button sm icon="plus" data-testid="obs-add" onClick={addRow}>{t('inst.solver.addObs')}</Button>
          <Button variant="secondary" icon="play" data-testid="solver-run" onClick={run}>{t('inst.solver.run')}</Button>
        </div>
      </section>

      {outcome?.kind === 'input' ? (
        <div data-testid="solver-input-error">
          <Callout kind="error">{outcome.tooFew ? t('inst.solver.err.tooFew') : t('inst.solver.err.fix')}</Callout>
        </div>
      ) : null}
      {outcome?.kind === 'kernel' ? (
        <div data-testid="solver-kernel-error">
          <Callout kind="error">
            <p>{t('inst.solver.err.kernel')}</p>
            <ul className="inst-errors">
              {outcome.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Callout>
        </div>
      ) : null}
      {outcome?.kind === 'done' ? <Results southern={southern} /> : null}
      {outcome?.kind === 'done' ? (
        <div className="inst-actions">
          <Button variant="secondary" icon="check" data-testid="solver-apply" onClick={apply}>{t('inst.solver.apply')}</Button>
        </div>
      ) : null}
      <p className="sr-only" role="status" aria-live="polite" data-testid="solver-status">
        {applied ? t('inst.solver.applied') : ''}
      </p>
      {applied ? <Callout kind="ok">{t('inst.solver.applied')}</Callout> : null}
    </div>
  );
}

function Results({ southern }: { southern: boolean }) {
  const t = useT();
  const locale = useLocale();
  const { outcome } = useSolverState();
  if (outcome?.kind !== 'done') return null;
  const r = outcome.result;
  const f = (x: number, d = 2): string => fmtNum(locale, x, d);
  const e = r.estimate;
  const MM = 'mm';
  return (
    <section className="inst-group solver-results" data-testid="solver-results" aria-labelledby="solver-res-h">
      <h3 className="gn-over" id="solver-res-h">{t('inst.solver.results')}</h3>
      <dl className="inst-kv">
        <div>
          <dt>{t('inst.solver.azimuth')}</dt>
          <dd className="gn-mono" data-testid="res-azimuth">{f(e.normalAzimuthDeg)}°{r.standardErrors ? ` ± ${f(r.standardErrors.normalAzimuthDeg)}°` : ''}</dd>
        </div>
        <div>
          <dt>{t('inst.solver.tilt')}</dt>
          <dd className="gn-mono" data-testid="res-tilt">{f(e.tiltDeg)}°{r.standardErrors ? ` ± ${f(r.standardErrors.tiltDeg)}°` : ''}</dd>
        </div>
        <div>
          <dt>{t(southern ? 'orient.declinationSouth' : 'orient.declinationNorth')}</dt>
          <dd className="gn-mono" data-testid="res-declination">{r.wall ? `${f(r.wall.declinationDeg)}°` : '-'}</dd>
        </div>
        <div>
          <dt>{t('orient.reclination')}</dt>
          <dd className="gn-mono" data-testid="res-reclination">{r.wall ? `${f(r.wall.reclinationDeg)}°` : '-'}</dd>
        </div>
        <div>
          <dt>{t('inst.solver.height')}</dt>
          <dd className="gn-mono">{`${f(e.heightMm, 1)} ${MM}${r.heightEstimated ? ` (${t('inst.solver.estimated')})` : ''}`}</dd>
        </div>
        {r.confidence95 ? (
          <div>
            <dt>{t('inst.solver.ellipse')}</dt>
            <dd className="gn-mono">{t('inst.solver.ellipseValue', { major: f(r.confidence95.semiMajorDeg), minor: f(r.confidence95.semiMinorDeg) })}</dd>
          </div>
        ) : null}
        <div>
          <dt>{t('inst.solver.rms')}</dt>
          <dd className="gn-mono">{`${f(r.rmsResidualMm)} ${MM}`}</dd>
        </div>
      </dl>
      <p className="gn-hint">{t('inst.solver.uncertaintyHelp')}</p>
      {r.warnings.length > 0 ? (
        <div role="note" data-testid="solver-warnings">
          <Callout kind="info">
            <p className="inst-callout-title">{t('inst.solver.warnings')}</p>
            <ul className="inst-errors">
              {r.warnings.map((w) => (
                <li key={w.code}>{t(`inst.solver.warn.${w.code}`)}</li>
              ))}
            </ul>
          </Callout>
        </div>
      ) : null}
      {r.alternatives.length > 0 ? (
        <div role="note" data-testid="solver-alternatives">
          <h4 className="inst-subtitle">{t('inst.solver.alternatives')}</h4>
          <ul className="inst-plain">
            {r.alternatives.map((a, i) => (
              <li key={i}>{t('inst.solver.alternativeItem', { az: f(a.normalAzimuthDeg), tilt: f(a.tiltDeg) })}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="inst-tablewrap" tabIndex={0} role="region" aria-label={t('inst.solver.residuals')}>
        <table className="inst-table" data-testid="residuals">
          <caption>{t('inst.solver.residuals')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('inst.solver.obsShort')}</th>
              <th scope="col" className="num">{t('inst.solver.resX')}</th>
              <th scope="col" className="num">{t('inst.solver.resY')}</th>
              <th scope="col" className="num">{t('inst.solver.length')}</th>
              <th scope="col">{t('inst.solver.outlier')}</th>
            </tr>
          </thead>
          <tbody>
            {r.residuals.map((x) => (
              <tr key={x.index}>
                <th scope="row" className="gn-mono">{x.index + 1}</th>
                <td className="gn-mono num">{f(x.dxMm)}</td>
                <td className="gn-mono num">{f(x.dyMm)}</td>
                <td className="gn-mono num">{f(x.normMm)}</td>
                <td>{x.outlier ? t('inst.solver.flagged') : t('inst.solver.ok')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
