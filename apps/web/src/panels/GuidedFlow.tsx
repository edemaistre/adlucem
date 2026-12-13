import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { sunRiseTransitSet } from '@adlucem/astro';
import { PRESET_IDS, PRESET_LABELS, type PresetId } from '@adlucem/document';
import { Button } from '../components/Button.tsx';
import { Icon, type IconName } from '../components/icons.tsx';
import { RangeInput } from '../components/controls.tsx';
import { CheckField, NumberField, SelectField, TextField } from '../components/fields.tsx';
import { intlTag, useLocale, useT, type TFunction } from '../i18n/index.ts';
import { applyPreset, setCasterKind, setOutlineKind } from '../state/actions.ts';
import { useDoc, useDocValue, useRenderNow, useShadow, useStore, useTime, useUi } from '../state/hooks.tsx';
import { fmtNum } from '../state/format.ts';
import { formatClock } from '../state/parsers.ts';
import { isoDateInZone, parseIsoDate, secondsOfDay, zonedToInstant } from '../state/time.ts';
import { ExportsPanel } from './ExportsPanel.tsx';
import { OrientationPanel } from './OrientationPanel.tsx';
import { PlacePanel } from './PlacePanel.tsx';
import { ViewTabs } from './ViewTabs.tsx';

export const GUIDED_STEPS = ['place', 'wall', 'size', 'lines', 'gnomon', 'preview', 'export'] as const;
export type GuidedStep = (typeof GUIDED_STEPS)[number];

const PRESET_WITH_ANGLES: readonly PresetId[] = ['verticalDeclining', 'inclinedDeclining'];
const PRESET_ICON: Record<PresetId, IconName> = {
  horizontal: 'floor',
  verticalDirect: 'wall',
  verticalDeclining: 'compass',
  inclinedDeclining: 'tilt',
  polar: 'north',
  equatorial: 'lines',
  meridian: 'clock',
};

/**
 * A translated sentence in which some variables are measured values: they come out in a gn-mono span.
 * The markers survive the interpolation of `t`, then the text is cut on them. The visible text is unchanged.
 */
function rich(t: TFunction, key: string, vars: Record<string, string | number>, mono: readonly string[], live?: string): ReactNode {
  const marked: Record<string, string | number> = { ...vars };
  for (const m of mono) marked[m] = `\u0001${m}\u0001`;
  const parts = t(key, marked).split('\u0001');
  return parts.map((part, i) => {
    if (i % 2 === 0) return part;
    return (
      <span key={i} className={part === live ? 'gn-mono gn-guided__live' : 'gn-mono'}>
        {vars[part]}
      </span>
    );
  });
}

function WallStep() {
  const t = useT();
  const locale = useLocale();
  const store = useStore();
  const ui = useUi();
  const lang = locale === 'fr' ? 'fr' : 'en';
  return (
    <div className="gn-stack">
      <fieldset className="gn-guided__fieldset">
        <legend className="gn-over">{t('guided.wall.choose')}</legend>
        <div className="gn-guided__presets">
          {PRESET_IDS.map((p) => (
            <div className="gn-guided__preset" key={p}>
              <input type="radio" name="preset" id={`preset-${p}`} checked={ui.presetId === p} onChange={() => applyPreset(store, p)} data-testid={`preset-${p}`} />
              <label htmlFor={`preset-${p}`} className="gn-choice">
                <Icon name={PRESET_ICON[p]} size={22} />
                <span className="gn-guided__preset-text">
                  <span className="gn-guided__preset-title">{PRESET_LABELS[p][lang]}</span>
                  <span className="gn-hint">{t(`preset.help.${p}`)}</span>
                </span>
              </label>
            </div>
          ))}
        </div>
      </fieldset>
      {ui.presetId && PRESET_WITH_ANGLES.includes(ui.presetId) ? <OrientationPanel showRotation={false} /> : null}
    </div>
  );
}

function SizeStep() {
  const t = useT();
  const store = useStore();
  const doc = useDoc();
  const o = doc.outline;
  const lim = { min: 1, max: 1_000_000 };
  return (
    <div className="gn-stack">
      <TextField path="meta.title" label={t('f.meta.title')} maxLength={200} />
      <SelectField
        path="outline.kind"
        label={t('guided.size.shape')}
        options={(['rect', 'circle', 'ellipse'] as const).map((k) => ({ value: k, label: t(`outline.${k}`) }))}
        value={o.kind === 'polygon' ? 'rect' : o.kind}
        onChange={(v) => setOutlineKind(store, v as 'rect' | 'circle' | 'ellipse')}
      />
      {o.kind === 'rect' || o.kind === 'ellipse' ? (
        <div className="gn-grid2">
          <NumberField path="outline.widthMm" label={t('f.outline.widthMm')} unit="mm" step={5} {...lim} slider={{ min: 50, max: 800, step: 5 }} />
          <NumberField path="outline.heightMm" label={t('f.outline.heightMm')} unit="mm" step={5} {...lim} slider={{ min: 50, max: 800, step: 5 }} />
        </div>
      ) : null}
      {o.kind === 'circle' ? <NumberField path="outline.diameterMm" label={t('f.outline.diameterMm')} unit="mm" step={5} {...lim} slider={{ min: 50, max: 800, step: 5 }} /> : null}
      {o.kind === 'polygon' ? <p className="gn-hint field-help">{t('guided.size.polygon')}</p> : null}
    </div>
  );
}

function LinesStep() {
  const t = useT();
  const store = useStore();
  const step = useDocValue<number>('lines.hours.stepMinutes') ?? 30;
  const basis = useDocValue<string>('time.basis') ?? 'apparent';
  return (
    <div className="gn-stack">
      <section className="gn-guided__group" aria-label={t('f.lines.hours.enabled')}>
        <CheckField path="lines.hours.enabled" label={t('f.lines.hours.enabled')} />
        <SelectField
          path="lines.hours.stepMinutes"
          label={t('f.lines.hours.stepMinutes')}
          value={String(step)}
          options={[60, 30, 20, 15, 10, 5].map((m) => ({ value: String(m), label: t('lines.stepOption', { minutes: m }) }))}
          onChange={(s) => store.set('lines.hours.stepMinutes', Number(s))}
        />
      </section>
      <section className="gn-guided__group">
        <CheckField path="lines.declination.enabled" label={t('f.lines.declination.enabled')} help={t('help.guided.declination')} />
        <CheckField path="lines.analemmas.enabled" label={t('f.lines.analemmas.enabled')} help={t('help.guided.analemmas')} />
      </section>
      <section className="gn-guided__group">
        <SelectField path="time.basis" label={t('f.time.basis')} options={(['apparent', 'mean', 'civil'] as const).map((k) => ({ value: k, label: t(`basis.${k}`) }))} help={t(`help.basis.${basis}`)} />
        {basis === 'civil' ? <CheckField path="time.daylightSaving" label={t('f.time.daylightSaving')} help={t('help.time.daylightSaving')} /> : null}
        <CheckField path="lines.hours.longitudeCorrected" label={t('f.lines.hours.longitudeCorrected')} help={t('help.lines.hours.longitudeCorrected')} />
      </section>
      <section className="gn-guided__group">
        <CheckField path="layout.numerals.enabled" label={t('f.layout.numerals.enabled')} />
        <SelectField path="layout.numerals.style" label={t('f.layout.numerals.style')} options={[{ value: 'arabic', label: t('numerals.arabic') }, { value: 'roman', label: t('numerals.roman') }]} />
      </section>
    </div>
  );
}

function GnomonStep() {
  const t = useT();
  const locale = useLocale();
  const store = useStore();
  const doc = useDoc();
  const { info } = useRenderNow();
  const c = doc.caster;
  const size = Math.max(100, doc.outline.kind === 'circle' ? doc.outline.diameterMm : doc.outline.kind === 'polygon' ? 300 : Math.max(doc.outline.widthMm, doc.outline.heightMm));
  const slide = { min: 0, max: Math.ceil(size * 1.2), step: 1 };
  return (
    <div className="gn-stack">
      <SelectField
        path="caster.kind"
        label={t('f.caster.kind')}
        options={(['polarStyle', 'perpendicular', 'nodus'] as const).map((k) => ({ value: k, label: t(`caster.${k}`) }))}
        onChange={(v) => setCasterKind(store, v as 'polarStyle' | 'perpendicular' | 'nodus')}
        help={t(`help.caster.${c.kind}`)}
      />
      {c.kind === 'polarStyle' ? <NumberField path="caster.nodusAlongStyleMm" label={t('f.caster.nodusAlongStyleMm')} unit="mm" min={0} step={1} slider={slide} help={t('help.caster.nodusAlongStyleMm')} /> : null}
      {c.kind === 'perpendicular' ? <NumberField path="caster.heightMm" label={t('f.caster.heightMm')} unit="mm" min={0} step={1} slider={slide} /> : null}
      {c.kind === 'nodus' ? <NumberField path="caster.positionMm[2]" label={t('f.caster.positionMm[2]')} unit="mm" min={0} step={1} slider={slide} /> : null}
      {info ? (
        <p className="gn-hint" data-testid="style-angle">
          {rich(t, 'guided.gnomon.angle', { angle: fmtNum(locale, info.styleHeightDeg, 1) }, ['angle'])}
        </p>
      ) : null}
    </div>
  );
}

function PreviewStep() {
  const t = useT();
  const locale = useLocale();
  const sh = useShadow();
  const doc = useDoc();
  const time = useTime();
  // What a watch on the spot shows, daylight saving included (the kernel's civil time is zone time without it).
  const watch = formatClock(secondsOfDay(time.instantMs, doc.place.timeZone) / 3600);
  const placeVars = { name: doc.place.name || t('guided.preview.unnamed'), lat: fmtNum(locale, doc.place.latitudeDeg, 4, 0), lon: fmtNum(locale, doc.place.longitudeDeg, 4, 0), zone: doc.place.timeZone };
  return (
    <div className="gn-stack">
      <p className="gn-guided__lead">{t('guided.preview.text')}</p>
      <ul className="gn-guided__summary">
        <li>{rich(t, 'guided.preview.place', placeVars, ['lat', 'lon', 'zone'])}</li>
        <li>{rich(t, 'guided.preview.plane', { bearing: fmtNum(locale, doc.plane.normalAzimuthDeg, 1, 0), tilt: fmtNum(locale, doc.plane.tiltDeg, 1, 0) }, ['bearing', 'tilt'])}</li>
        {sh ? <li>{sh.sunlit ? rich(t, 'guided.preview.reading', { apparent: formatClock(sh.apparentTimeHours), civil: watch }, ['apparent', 'civil'], 'apparent') : t('guided.preview.dark')}</li> : null}
      </ul>
      <p className="gn-hint">{t('guided.preview.tip')}</p>
    </div>
  );
}

/** Daylight of the shown day as 0..1440 minute spans of the local day, from the sunrise and sunset of the engine. */
function useDaySpans(instantMs: number, zone: string, latDeg: number, lonDeg: number): [number, number][] {
  const day = isoDateInZone(instantMs, zone);
  return useMemo(() => {
    try {
      const d = parseIsoDate(day);
      if (!d) return [];
      const midnight = zonedToInstant(d.year, d.month, d.day, 0, 0, 0, zone);
      const ev = sunRiseTransitSet(midnight, (latDeg * Math.PI) / 180, (lonDeg * Math.PI) / 180);
      if (ev.state === 'polarDay') return [[0, 1440]] as [number, number][];
      if (ev.state === 'polarNight') return [];
      const minutes = (i: number): number => secondsOfDay(i, zone) / 60;
      const rise = ev.rise === null ? null : minutes(ev.rise);
      const set = ev.set === null ? null : minutes(ev.set);
      if (rise !== null && set !== null) return rise < set ? [[rise, set]] : [[0, set], [rise, 1440]];
      if (rise !== null) return [[rise, 1440]];
      if (set !== null) return [[0, set]];
      return [];
    } catch {
      return [];
    }
  }, [day, zone, latDeg, lonDeg]);
}

/** Preview card: the plain sentence about the watch and the dial, the day slider, the link to the Dial and watch view. */
function GapCard() {
  const t = useT();
  const locale = useLocale();
  const store = useStore();
  const ui = useUi();
  const doc = useDoc();
  const time = useTime();
  const sh = useShadow();
  const zone = doc.place.timeZone;
  const dateIso = isoDateInZone(time.instantMs, zone);
  const secs = secondsOfDay(time.instantMs, zone);
  const minutes = Math.floor(secs / 60);
  const spans = useDaySpans(time.instantMs, zone, doc.place.latitudeDeg, doc.place.longitudeDeg);
  const watch = formatClock(secs / 3600);
  const fmtDate = (() => {
    try {
      return new Intl.DateTimeFormat(intlTag(locale), { timeZone: zone, dateStyle: 'full' }).format(new Date(time.instantMs));
    } catch {
      return dateIso;
    }
  })();
  const setMinute = (m: number): void => {
    const d = parseIsoDate(dateIso);
    if (d) store.scrubTo(zonedToInstant(d.year, d.month, d.day, Math.floor(m / 60), m % 60, 0, zone));
  };
  const onWatch = ui.view === 'watch';
  return (
    <section className="gn-card gn-guided__gap" aria-label={t('guided.gap.card')} data-testid="gap-card">
      {sh ? (
        <p className="gn-guided__sentence" data-testid="gap-sentence">
          {sh.sunlit ? rich(t, 'guided.gap.reading', { watch, dial: formatClock(sh.apparentTimeHours) }, ['watch', 'dial'], 'dial') : rich(t, 'guided.gap.dark', { watch }, ['watch'])}
        </p>
      ) : null}
      <div className="gn-guided__day">
        <div className="gn-guided__track" aria-hidden="true" />
        {spans.map(([a, b]) => (
          <div key={a} className="gn-guided__band" aria-hidden="true" style={{ insetInlineStart: `${(a / 1440) * 100}%`, inlineSize: `${((b - a) / 1440) * 100}%` }} />
        ))}
        <RangeInput time min={0} max={1439} step={1} value={minutes} aria-label={t('guided.gap.slider')} aria-valuetext={watch} onChange={(e) => setMinute(Number(e.target.value))} data-testid="gap-slider" />
      </div>
      <div className="gn-guided__gapfoot">
        <span className="gn-hint">
          {fmtDate}, {zone}
        </span>
        <Button sm onClick={() => store.setUi({ view: onWatch ? '2d' : 'watch' })} data-testid="why-gap">
          {onWatch ? t('guided.gap.back') : t('guided.gap.why')}
        </Button>
      </div>
    </section>
  );
}

export function GuidedFlow() {
  const t = useT();
  const store = useStore();
  const ui = useUi();
  const step = Math.min(GUIDED_STEPS.length - 1, Math.max(0, ui.step));
  const id = GUIDED_STEPS[step]!;
  const last = step === GUIDED_STEPS.length - 1;
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);
  // The shell reads these two attributes: Export in the top bar is secondary until the last step of the guided flow.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset['mode'] = 'guided';
    root.dataset['guidedLast'] = String(last);
    return () => {
      if (root.dataset['mode'] === 'guided') delete root.dataset['mode'];
      delete root.dataset['guidedLast'];
    };
  }, [last]);
  // Horizontal stepper (narrow windows): keep the current step in view.
  useEffect(() => {
    const el = nav.current;
    const cur = el?.querySelector<HTMLElement>('[aria-current="step"]');
    if (el && cur && el.scrollWidth > el.clientWidth) el.scrollLeft = cur.offsetLeft - (el.clientWidth - cur.offsetWidth) / 2;
  }, [step]);
  const go = (n: number): void => store.setUi({ step: Math.min(GUIDED_STEPS.length - 1, Math.max(0, n)) });
  return (
    <div className="gn-guided" data-testid="guided" data-step={id}>
      <nav className="gn-guided__steps" aria-label={t('guided.stepsNav')} ref={nav}>
        <span className="gn-over gn-guided__steps-title">{t('guided.stepsTitle')}</span>
        <ol className="gn-guided__steplist">
          {GUIDED_STEPS.map((s, i) => (
            <li key={s}>
              <button type="button" className={`gn-step${i < step ? ' is-done' : ''}`} onClick={() => go(i)} aria-current={i === step ? 'step' : undefined} data-testid={`step-${s}`}>
                <i>{i < step ? <Icon name="check" size={12} /> : i + 1}</i>
                <span>{t(`guided.step.${s}`)}</span>
                {i < step ? <span className="gn-sr-only">{`, ${t('guided.stepDone')}`}</span> : null}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <section className="gn-guided__form" aria-label={t(`guided.step.${id}`)}>
        <header className="gn-guided__head">
          <h2 tabIndex={-1} ref={heading} className="gn-guided__title step-title" data-testid="step-title">
            <span className="gn-over">
              {t('guided.stepOf', { n: step + 1, total: GUIDED_STEPS.length })}
              <span className="gn-sr-only">. </span>
            </span>
            <span className="gn-title">{t(`guided.q.${id}`)}</span>
          </h2>
          <p className="gn-guided__intro step-intro">{t(`guided.intro.${id}`)}</p>
        </header>
        {step === 0 ? (
          <div className="gn-callout gn-guided__welcome" data-testid="welcome">
            <Icon name="info" />
            <div className="gn-guided__welcome-body">
              <p className="gn-h">{t('guided.welcomeTitle')}</p>
              <p>{t('guided.welcomeText')}</p>
              <Button sm variant="secondary" onClick={() => go(GUIDED_STEPS.length - 1)} data-testid="skip-to-export">
                {t('guided.skipToExport')}
              </Button>
            </div>
          </div>
        ) : null}
        {id === 'place' ? <PlacePanel adapt compact /> : null}
        {id === 'wall' ? <WallStep /> : null}
        {id === 'size' ? <SizeStep /> : null}
        {id === 'lines' ? <LinesStep /> : null}
        {id === 'gnomon' ? <GnomonStep /> : null}
        {id === 'preview' ? <PreviewStep /> : null}
        {id === 'export' ? <ExportsPanel primary /> : null}
        <footer className="gn-guided__foot step-nav">
          <Button variant="secondary" onClick={() => go(step - 1)} disabled={step === 0} data-testid="step-back">
            {t('guided.back')}
          </Button>
          {!last ? (
            <Button variant="primary" onClick={() => go(step + 1)} data-testid="step-next" className="gn-guided__next">
              <span>{t('guided.next', { name: t(`guided.step.${GUIDED_STEPS[step + 1]!}`) })}</span>
              <Icon name="right" size={16} />
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => store.setUi({ mode: 'expert' })}>
              {t('guided.toExpert')}
            </Button>
          )}
        </footer>
      </section>
      <div className="gn-guided__preview" role="region" aria-label={t('guided.preview.region')}>
        <div className="gn-guided__stage">
          <ViewTabs />
        </div>
        <GapCard />
      </div>
    </div>
  );
}
