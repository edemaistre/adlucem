import { useId, useMemo, type CSSProperties, type ReactElement } from 'react';
import type { DialDocument } from '@adlucem/document';
import type { TFunction } from '../types.ts';
import { explainWatchDifference, formatSignedDuration, type WatchExplanation, type WatchPart, type WatchPartKind } from './explain.ts';

export interface WatchPanelProps {
  doc: DialDocument;
  instantMs: number;
  t: TFunction;
}

/** Colours with at least 3:1 contrast against white (graphical objects) and 4.5:1 for the text colour used beside them. */
const PART_COLOUR: Record<WatchPartKind, string> = {
  equationOfTime: '#1b5e9b',
  longitude: '#8a4b00',
  daylightSaving: '#1d6b3a',
  zoneOffsetRounding: '#6b3f8c',
};
const TEXT = '#1a1a1a';
const MUTED = '#4a4a4a';
const RULE = '#767676';

const titleKey = (kind: WatchPartKind): string => `watch.part.${kind}.title`;

function durationText(seconds: number, t: TFunction): string {
  const a = Math.round(Math.abs(seconds));
  const hours = Math.floor(a / 3600);
  const minutes = Math.floor((a % 3600) / 60);
  const secs = a % 60;
  return hours > 0 ? t('watch.duration.hms', { hours, minutes, seconds: secs }) : t('watch.duration.ms', { minutes: Math.floor(a / 60), seconds: secs });
}

const styles = {
  section: { color: TEXT, background: '#ffffff', fontSize: '15px', lineHeight: 1.5, maxInlineSize: '46rem', padding: '12px', margin: 0 } satisfies CSSProperties,
  h: { fontSize: '18px', margin: '0 0 8px 0', fontWeight: 650 } satisfies CSSProperties,
  p: { margin: '0 0 12px 0', fontSize: '15px' } satisfies CSSProperties,
  bar: { display: 'flex', alignItems: 'stretch', inlineSize: '100%', blockSize: '22px', border: `1px solid ${RULE}`, borderRadius: '4px', overflow: 'hidden', background: '#f4f4f4', margin: '4px 0 8px 0' } satisfies CSSProperties,
  half: { display: 'flex', minInlineSize: 0, blockSize: '100%' } satisfies CSSProperties,
  centre: { inlineSize: '2px', background: TEXT, flex: '0 0 2px' } satisfies CSSProperties,
  note: { margin: '0 0 12px 0', fontSize: '15px', color: MUTED } satisfies CSSProperties,
  list: { listStyle: 'none', margin: 0, padding: 0 } satisfies CSSProperties,
  item: { display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: '10px', alignItems: 'start', padding: '8px 0', borderBlockStart: `1px solid #d0d0d0` } satisfies CSSProperties,
  chip: { inlineSize: '14px', blockSize: '14px', borderRadius: '3px', marginBlockStart: '4px' } satisfies CSSProperties,
  itemTitle: { fontWeight: 650, fontSize: '15px' } satisfies CSSProperties,
  value: { fontVariantNumeric: 'tabular-nums', fontWeight: 650 } satisfies CSSProperties,
  sentence: { margin: '2px 0 0 0', fontSize: '15px' } satisfies CSSProperties,
  formula: { margin: '12px 0 0 0', fontSize: '15px', color: MUTED } satisfies CSSProperties,
};

function Bar({ parts, label }: { parts: WatchPart[]; label: string }): ReactElement {
  const neg = parts.filter((p) => p.seconds < 0);
  const pos = parts.filter((p) => p.seconds > 0);
  const negTotal = neg.reduce((s, p) => s - p.seconds, 0);
  const posTotal = pos.reduce((s, p) => s + p.seconds, 0);
  const total = negTotal + posTotal;
  const pct = (v: number): string => `${(total > 0 ? (v / total) * 100 : 0).toFixed(3)}%`;
  const segment = (p: WatchPart): ReactElement => (
    <span key={p.kind} data-part={p.kind} style={{ flex: `0 0 ${pct(Math.abs(p.seconds))}`, background: PART_COLOUR[p.kind], blockSize: '100%' }} />
  );
  return (
    <div role="img" aria-label={label} data-testid="watch-bar" style={styles.bar}>
      {/* Contributions that make the watch read earlier sit before the centre line, later ones after it (in the reading direction). */}
      <span aria-hidden="true" style={{ ...styles.half, flex: `0 0 ${pct(negTotal)}`, justifyContent: 'flex-end' }}>{neg.map(segment)}</span>
      <span aria-hidden="true" style={styles.centre} />
      <span aria-hidden="true" style={{ ...styles.half, flex: `0 0 ${pct(posTotal)}` }}>{pos.map(segment)}</span>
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
    t('watch.bar.label') + ': ' + e.parts.map((p) => `${t(titleKey(p.kind))} ${formatSignedDuration(p.seconds, { plus: true })}`).join(', ');
  return (
    <section aria-labelledby={`${id}-h`} data-testid="watch-panel" style={styles.section}>
      <h2 id={`${id}-h`} style={styles.h}>{t('watch.title')}</h2>
      <p style={styles.p} data-testid="watch-summary">{summary}</p>
      <Bar parts={e.parts} label={barLabel} />
      <p style={styles.note}>{t('watch.bar.legendNote')}</p>
      <ul style={styles.list}>
        {e.parts.map((p) => (
          <li key={p.kind} style={styles.item} data-part={p.kind}>
            <span aria-hidden="true" style={{ ...styles.chip, background: PART_COLOUR[p.kind] }} />
            <div>
              <div>
                <span style={styles.itemTitle}>{t(titleKey(p.kind))}</span>
                {' '}
                <span style={styles.value}>{formatSignedDuration(p.seconds, { plus: true })}</span>
                {Math.round(p.seconds) !== 0 ? <span style={{ color: MUTED }}>{' '}({t(p.seconds > 0 ? 'watch.direction.later' : 'watch.direction.earlier')})</span> : null}
              </div>
              <p style={styles.sentence}>{t(p.explanationKey, p.vars)}</p>
            </div>
          </li>
        ))}
      </ul>
      <p style={styles.formula}>{t('watch.formula')}</p>
    </section>
  );
}
