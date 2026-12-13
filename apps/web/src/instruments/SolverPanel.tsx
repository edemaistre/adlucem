import { batch, hemisphereOf, setPath } from '@adlucem/document';
import { useId } from 'react';
import { useLocale, useT } from '../i18n/index.ts';
import { fmtNum } from '../state/format.ts';
import { useDoc, useStore } from '../state/hooks.tsx';
import { addRow, markApplied, removeRow, setHeight, setOutcome, setRow, setZone, useSolverState } from './solverState.ts';
import { checkRows, runSolver, type RowIssue } from './solverModel.ts';

/** What the measurement means: the wall, the stick, the two lines through its foot and the shadow tip. */
export function SolverDiagram() {
  const t = useT();
  const id = useId();
  return (
    <svg className="solver-diagram" viewBox="0 0 260 190" role="img" aria-labelledby={`${id}-t`} data-testid="solver-diagram">
      <title id={`${id}-t`}>{t('inst.solver.diagramTitle')}</title>
      <rect x="10" y="10" width="240" height="170" fill="#f7f7f7" stroke="#767676" />
      <line x1="30" y1="130" x2="230" y2="130" stroke="#0b4a9e" strokeWidth="1.5" />
      <polygon points="230,130 222,126 222,134" fill="#0b4a9e" />
      <line x1="90" y1="170" x2="90" y2="25" stroke="#0b4a9e" strokeWidth="1.5" />
      <polygon points="90,25 86,33 94,33" fill="#0b4a9e" />
      <circle cx="90" cy="130" r="4" fill="#141414" />
      <circle cx="170" cy="72" r="4.5" fill="#a31515" />
      <line x1="90" y1="130" x2="170" y2="72" stroke="#a31515" strokeDasharray="4 3" />
      <line x1="170" y1="130" x2="170" y2="72" stroke="#6b6b6b" strokeDasharray="2 3" />
      <line x1="90" y1="72" x2="170" y2="72" stroke="#6b6b6b" strokeDasharray="2 3" />
      <text x="226" y="122" textAnchor="end" fontSize="10" fill="#0b4a9e">{t('inst.solver.diagram.u')}</text>
      <text x="96" y="32" fontSize="10" fill="#0b4a9e">{t('inst.solver.diagram.v')}</text>
      <text x="96" y="145" fontSize="10" fill="#141414">{t('inst.solver.diagram.foot')}</text>
      <text x="176" y="66" fontSize="10" fill="#a31515">{t('inst.solver.diagram.tip')}</text>
      <text x="172" y="146" fontSize="9" fill="#444">x</text>
      <text x="80" y="76" fontSize="9" fill="#444" textAnchor="end">y</text>
    </svg>
  );
}

const MM = 'mm';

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
    <div className="panel-section solver" data-testid="solver-panel">
      <p className="field-help">{t('inst.solver.intro')}</p>
      <details className="explain" open>
        <summary>{t('inst.solver.howTitle')}</summary>
        <ol>
          <li>{t('inst.solver.how1')}</li>
          <li>{t('inst.solver.how2')}</li>
          <li>{t('inst.solver.how3')}</li>
          <li>{t('inst.solver.how4')}</li>
        </ol>
        <SolverDiagram />
        <p className="field-help">{t('inst.solver.horizontalNote')}</p>
      </details>
      <fieldset className="group">
        <legend>{t('inst.solver.setup')}</legend>
        <p className="field-help" data-testid="solver-place">{t('inst.place', { name: doc.place.name || t('inst.placeUnnamed'), lat: fmtNum(locale, doc.place.latitudeDeg, 4), lon: fmtNum(locale, doc.place.longitudeDeg, 4) })}</p>
        <div className={`field${live.heightIssue ? ' has-error' : ''}`}>
          <label htmlFor="solver-height" className="field-label">
            {t('inst.solver.height')}
            <span className="unit">{` (${MM})`}</span>
          </label>
          <input id="solver-height" type="text" inputMode="decimal" value={input.heightMm} aria-invalid={live.heightIssue ? true : undefined} aria-describedby="solver-height-help" onChange={(e) => setHeight(e.target.value)} />
          <p className="field-help" id="solver-height-help">{t('inst.solver.heightHelp')}</p>
          {live.heightIssue ? <p className="field-error" role="alert">{t('inst.solver.err.height')}</p> : null}
        </div>
        <div className={`field${live.zoneIssue ? ' has-error' : ''}`}>
          <label htmlFor="solver-zone" className="field-label">{t('inst.solver.zone')}</label>
          <input id="solver-zone" type="text" value={zone} aria-invalid={live.zoneIssue ? true : undefined} aria-describedby="solver-zone-help" onChange={(e) => setZone(e.target.value)} />
          <p className="field-help" id="solver-zone-help">{t('inst.solver.zoneHelp')}</p>
          {live.zoneIssue ? <p className="field-error" role="alert">{t('inst.solver.err.zone')}</p> : null}
        </div>
      </fieldset>
      <fieldset className="group">
        <legend>{t('inst.solver.observations')}</legend>
        {input.rows.map((r, i) => (
          <fieldset className="group nested obs-row" key={i} data-testid={`obs-${i}`}>
            <legend>{t('inst.solver.obsN', { n: i + 1 })}</legend>
            <div className="grid2">
              <div className={`field${hasIssue(issues, i, 'date') ? ' has-error' : ''}`}>
                <label htmlFor={`obs-${i}-date`} className="field-label">{t('inst.solver.date')}</label>
                <input id={`obs-${i}-date`} type="date" value={r.date} aria-invalid={hasIssue(issues, i, 'date') ? true : undefined} onChange={(e) => setRow(i, { date: e.target.value })} />
                {hasIssue(issues, i, 'date') ? <p className="field-error" role="alert">{t('inst.solver.err.date')}</p> : null}
              </div>
              <div className={`field${hasIssue(issues, i, 'time') ? ' has-error' : ''}`}>
                <label htmlFor={`obs-${i}-time`} className="field-label">{t('inst.solver.time')}</label>
                <input id={`obs-${i}-time`} type="time" step={1} value={r.time} aria-invalid={hasIssue(issues, i, 'time') ? true : undefined} onChange={(e) => setRow(i, { time: e.target.value })} />
                {hasIssue(issues, i, 'time') ? <p className="field-error" role="alert">{t('inst.solver.err.time')}</p> : null}
              </div>
            </div>
            <div className="grid2">
              <div className={`field${hasIssue(issues, i, 'x') ? ' has-error' : ''}`}>
                <label htmlFor={`obs-${i}-x`} className="field-label">
                  {t('inst.solver.tipX')}
                  <span className="unit">{` (${MM})`}</span>
                </label>
                <input id={`obs-${i}-x`} type="text" inputMode="decimal" value={r.x} aria-invalid={hasIssue(issues, i, 'x') ? true : undefined} onChange={(e) => setRow(i, { x: e.target.value })} />
                {hasIssue(issues, i, 'x') ? <p className="field-error" role="alert">{t('inst.solver.err.number')}</p> : null}
              </div>
              <div className={`field${hasIssue(issues, i, 'y') ? ' has-error' : ''}`}>
                <label htmlFor={`obs-${i}-y`} className="field-label">
                  {t('inst.solver.tipY')}
                  <span className="unit">{` (${MM})`}</span>
                </label>
                <input id={`obs-${i}-y`} type="text" inputMode="decimal" value={r.y} aria-invalid={hasIssue(issues, i, 'y') ? true : undefined} onChange={(e) => setRow(i, { y: e.target.value })} />
                {hasIssue(issues, i, 'y') ? <p className="field-error" role="alert">{t('inst.solver.err.number')}</p> : null}
              </div>
            </div>
            {input.rows.length > 2 ? (
              <button type="button" onClick={() => removeRow(i)}>
                {t('common.removeItem', { n: i + 1 })}
              </button>
            ) : null}
          </fieldset>
        ))}
        <div className="buttons">
          <button type="button" data-testid="obs-add" onClick={addRow}>
            {t('inst.solver.addObs')}
          </button>
          <button type="button" className="primary" data-testid="solver-run" onClick={run}>
            {t('inst.solver.run')}
          </button>
        </div>
      </fieldset>
      {outcome?.kind === 'input' ? (
        <p className="status-error" role="alert" data-testid="solver-input-error">
          {outcome.tooFew ? t('inst.solver.err.tooFew') : t('inst.solver.err.fix')}
        </p>
      ) : null}
      {outcome?.kind === 'kernel' ? (
        <div className="status-error" role="alert" data-testid="solver-kernel-error">
          <p>{t('inst.solver.err.kernel')}</p>
          <ul>
            {outcome.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {outcome?.kind === 'done' ? <Results southern={southern} /> : null}
      {outcome?.kind === 'done' ? (
        <div className="buttons">
          <button type="button" className="primary" data-testid="solver-apply" onClick={apply}>
            {t('inst.solver.apply')}
          </button>
        </div>
      ) : null}
      <p className="sr-only" role="status" aria-live="polite" data-testid="solver-status">
        {applied ? t('inst.solver.applied') : ''}
      </p>
      {applied ? <p className="status-ok">{t('inst.solver.applied')}</p> : null}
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
  return (
    <section className="solver-results" data-testid="solver-results" aria-label={t('inst.solver.results')}>
      <h3>{t('inst.solver.results')}</h3>
      <dl className="stake-summary">
        <dt>{t('inst.solver.azimuth')}</dt>
        <dd data-testid="res-azimuth">
          {f(e.normalAzimuthDeg)}°{r.standardErrors ? ` ± ${f(r.standardErrors.normalAzimuthDeg)}°` : ''}
        </dd>
        <dt>{t('inst.solver.tilt')}</dt>
        <dd data-testid="res-tilt">
          {f(e.tiltDeg)}°{r.standardErrors ? ` ± ${f(r.standardErrors.tiltDeg)}°` : ''}
        </dd>
        <dt>{t(southern ? 'orient.declinationSouth' : 'orient.declinationNorth')}</dt>
        <dd data-testid="res-declination">{r.wall ? `${f(r.wall.declinationDeg)}°` : '-'}</dd>
        <dt>{t('orient.reclination')}</dt>
        <dd data-testid="res-reclination">{r.wall ? `${f(r.wall.reclinationDeg)}°` : '-'}</dd>
        <dt>{t('inst.solver.height')}</dt>
        <dd>{`${f(e.heightMm, 1)} ${MM}${r.heightEstimated ? ` (${t('inst.solver.estimated')})` : ''}`}</dd>
        {r.confidence95 ? (
          <>
            <dt>{t('inst.solver.ellipse')}</dt>
            <dd>{t('inst.solver.ellipseValue', { major: f(r.confidence95.semiMajorDeg), minor: f(r.confidence95.semiMinorDeg) })}</dd>
          </>
        ) : null}
        <dt>{t('inst.solver.rms')}</dt>
        <dd>{`${f(r.rmsResidualMm)} ${MM}`}</dd>
      </dl>
      <p className="field-help">{t('inst.solver.uncertaintyHelp')}</p>
      {r.warnings.length > 0 ? (
        <div role="note" data-testid="solver-warnings">
          <h4>{t('inst.solver.warnings')}</h4>
          <ul>
            {r.warnings.map((w) => (
              <li key={w.code}>{t(`inst.solver.warn.${w.code}`)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {r.alternatives.length > 0 ? (
        <div role="note" data-testid="solver-alternatives">
          <h4>{t('inst.solver.alternatives')}</h4>
          <ul>
            {r.alternatives.map((a, i) => (
              <li key={i}>{t('inst.solver.alternativeItem', { az: f(a.normalAzimuthDeg), tilt: f(a.tiltDeg) })}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('inst.solver.residuals')}>
        <table className="data-table" data-testid="residuals">
          <caption>{t('inst.solver.residuals')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('inst.solver.obsShort')}</th>
              <th scope="col">{t('inst.solver.resX')}</th>
              <th scope="col">{t('inst.solver.resY')}</th>
              <th scope="col">{t('inst.solver.length')}</th>
              <th scope="col">{t('inst.solver.outlier')}</th>
            </tr>
          </thead>
          <tbody>
            {r.residuals.map((x) => (
              <tr key={x.index}>
                <th scope="row">{x.index + 1}</th>
                <td>{f(x.dxMm)}</td>
                <td>{f(x.dyMm)}</td>
                <td>{f(x.normMm)}</td>
                <td>{x.outlier ? t('inst.solver.flagged') : t('inst.solver.ok')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
