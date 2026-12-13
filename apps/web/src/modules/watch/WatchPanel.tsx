import { useId, useMemo, type ReactElement } from 'react';
import type { DialDocument } from '@adlucem/document';
import type { TFunction } from '../types.ts';
import { explainWatchDifference, formatSignedDuration, type WatchExplanation, type WatchPart, type WatchPartKind } from './explain.ts';

export interface WatchPanelProps {
  doc: DialDocument;
  instantMs: number;
  t: TFunction;
}

const titleKey = (kind: WatchPartKind): string => `watch.part.${kind}.title`;

/** formatSignedDuration with the typographic minus sign. */
const signed = (seconds: number): string => formatSignedDuration(seconds, { plus: true }).replace('-', '\u2212');

function durationText(seconds: number, t: TFunction): string {
  const a = Math.round(Math.abs(seconds));
  const hours = Math.floor(a / 3600);
  const minutes = Math.floor((a % 3600) / 60);
  const secs = a % 60;
  return hours > 0 ? t('watch.duration.hms', { hours, minutes, seconds: secs }) : t('watch.duration.ms', { minutes: Math.floor(a / 60), seconds: secs });
}

/**
 * The bar of the "Dial and watch gap" component: 10 px high, segments proportional to the contributions. A contribution that makes the watch
 * read earlier sits before the centre tick, a later one after it (in the reading direction). Colours are tokens, set by the data-part of each
 * segment in dial.css: longitude --sun and equation of time --sky as in the design system, the two other contributions in ink tones.
 */
function Bar({ parts, label }: { parts: WatchPart[]; label: string }): ReactElement {
  const neg = parts.filter((p) => p.seconds < 0);
  const pos = parts.filter((p) => p.seconds > 0);
  const negTotal = neg.reduce((s, p) => s - p.seconds, 0);
  const posTotal = pos.reduce((s, p) => s + p.seconds, 0);
  const total = negTotal + posTotal;
  const pct = (v: number): string => `${(total > 0 ? (v / total) * 100 : 0).toFixed(3)}%`;
  const segment = (p: WatchPart): ReactElement => <span key={p.kind} data-part={p.kind} className="watch-seg" style={{ flex: `0 0 ${pct(Math.abs(p.seconds))}` }} />;
  return (
    <div role="img" aria-label={label} data-testid="watch-bar" className="watch-bar">
      <span aria-hidden="true" className="watch-half watch-half--before" style={{ flex: `0 0 ${pct(negTotal)}` }}>{neg.map(segment)}</span>
      <span aria-hidden="true" className="watch-centre" />
      <span aria-hidden="true" className="watch-half" style={{ flex: `0 0 ${pct(posTotal)}` }}>{pos.map(segment)}</span>
    </div>
  );
}

export function WatchPanel({ doc, instantMs, t }: WatchPanelProps): ReactElement {
  const id = useId();
  const e: WatchExplanation = useMemo(() => explainWatchDifference(doc, instantMs), [doc, instantMs]);
  const date = new Date(instantMs + e.details.offsetSeconds * 1000).toISOString().slice(0, 10);
  const rounded = Math.round(e.differenceSeconds);
  const summary =
    rounded === 0
      ? t('watch.summary.zero', { date, apparent: e.apparentTime.text, civil: e.civilClockTime.text, zone: e.timeZone })
      : t(rounded > 0 ? 'watch.summary.later' : 'watch.summary.earlier', {
          date, apparent: e.apparentTime.text, civil: e.civilClockTime.text, zone: e.timeZone, duration: durationText(e.differenceSeconds, t),
        });
  const barLabel =
    t('watch.bar.label') + ': ' + e.parts.map((p) => `${t(titleKey(p.kind))} ${signed(p.seconds)}`).join(', ');
  const direction = rounded === 0 ? null : t(rounded > 0 ? 'watch.direction.later' : 'watch.direction.earlier');
  return (
    <section aria-labelledby={`${id}-h`} data-testid="watch-panel" className="watch">
      <h2 id={`${id}-h`} className="gn-title watch-title">{t('watch.title')}</h2>
      <p className="gn-body watch-summary" data-testid="watch-summary">{summary}</p>
      <div className="gn-card watch-gap">
        <div className="watch-total">
          <span className="gn-over">{t('watch.total.label')}</span>
          <span className="gn-mono watch-total-value" data-testid="watch-total">{signed(e.differenceSeconds)}</span>
          {direction ? <span className="gn-hint">{direction}</span> : null}
        </div>
        <Bar parts={e.parts} label={barLabel} />
        <p className="gn-hint watch-note">{t('watch.bar.legendNote')}</p>
        <ul className="watch-rows">
          {e.parts.map((p) => (
            <li key={p.kind} className="watch-row" data-part={p.kind}>
              <span aria-hidden="true" className="watch-swatch" data-part={p.kind} />
              <div className="watch-rowbody">
                <div className="watch-rowhead">
                  <span className="watch-rowtitle">{t(titleKey(p.kind))}</span>
                  <span className="gn-mono watch-rowvalue">{signed(p.seconds)}</span>
                </div>
                {Math.round(p.seconds) !== 0 ? <span className="gn-hint">{t(p.seconds > 0 ? 'watch.direction.later' : 'watch.direction.earlier')}</span> : null}
                <p className="watch-sentence">{t(p.explanationKey, p.vars)}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <p className="gn-hint watch-formula">{t('watch.formula')}</p>
    </section>
  );
}
