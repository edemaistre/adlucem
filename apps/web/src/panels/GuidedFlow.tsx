import { useEffect, useRef } from 'react';
import { PRESET_IDS, PRESET_LABELS, type PresetId } from '@adlucem/document';
import { CheckField, NumberField, SelectField, TextField } from '../components/fields.tsx';
import { useLocale, useT } from '../i18n/index.ts';
import { applyPreset, setCasterKind, setOutlineKind } from '../state/actions.ts';
import { useDoc, useDocValue, useRenderNow, useShadow, useStore, useTime, useUi } from '../state/hooks.tsx';
import { fmtNum } from '../state/format.ts';
import { formatClock } from '../state/parsers.ts';
import { secondsOfDay } from '../state/time.ts';
import { ExportsPanel } from './ExportsPanel.tsx';
import { OrientationPanel } from './OrientationPanel.tsx';
import { PlacePanel } from './PlacePanel.tsx';

export const GUIDED_STEPS = ['place', 'wall', 'size', 'lines', 'gnomon', 'preview', 'export'] as const;
export type GuidedStep = (typeof GUIDED_STEPS)[number];

const PRESET_WITH_ANGLES: readonly PresetId[] = ['verticalDeclining', 'inclinedDeclining'];

function WallStep() {
  const t = useT();
  const locale = useLocale();
  const store = useStore();
  const ui = useUi();
  const lang = locale === 'fr' ? 'fr' : 'en';
  return (
    <div className="panel-section">
      <fieldset className="presets">
        <legend>{t('guided.wall.choose')}</legend>
        {PRESET_IDS.map((p) => (
          <div className="radio" key={p}>
            <input type="radio" name="preset" id={`preset-${p}`} checked={ui.presetId === p} onChange={() => applyPreset(store, p)} data-testid={`preset-${p}`} />
            <label htmlFor={`preset-${p}`}>
              <span className="radio-title">{PRESET_LABELS[p][lang]}</span>
              <span className="radio-help">{t(`preset.help.${p}`)}</span>
            </label>
          </div>
        ))}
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
    <div className="panel-section">
      <TextField path="meta.title" label={t('f.meta.title')} maxLength={200} />
      <SelectField
        path="outline.kind"
        label={t('guided.size.shape')}
        options={(['rect', 'circle', 'ellipse'] as const).map((k) => ({ value: k, label: t(`outline.${k}`) }))}
        value={o.kind === 'polygon' ? 'rect' : o.kind}
        onChange={(v) => setOutlineKind(store, v as 'rect' | 'circle' | 'ellipse')}
      />
      {o.kind === 'rect' || o.kind === 'ellipse' ? (
        <div className="grid2">
          <NumberField path="outline.widthMm" label={t('f.outline.widthMm')} unit="mm" step={5} {...lim} slider={{ min: 50, max: 800, step: 5 }} />
          <NumberField path="outline.heightMm" label={t('f.outline.heightMm')} unit="mm" step={5} {...lim} slider={{ min: 50, max: 800, step: 5 }} />
        </div>
      ) : null}
      {o.kind === 'circle' ? <NumberField path="outline.diameterMm" label={t('f.outline.diameterMm')} unit="mm" step={5} {...lim} slider={{ min: 50, max: 800, step: 5 }} /> : null}
      {o.kind === 'polygon' ? <p className="field-help">{t('guided.size.polygon')}</p> : null}
    </div>
  );
}

function LinesStep() {
  const t = useT();
  const store = useStore();
  const step = useDocValue<number>('lines.hours.stepMinutes') ?? 30;
  const basis = useDocValue<string>('time.basis') ?? 'apparent';
  return (
    <div className="panel-section">
      <CheckField path="lines.hours.enabled" label={t('f.lines.hours.enabled')} />
      <SelectField
        path="lines.hours.stepMinutes"
        label={t('f.lines.hours.stepMinutes')}
        value={String(step)}
        options={[60, 30, 20, 15, 10, 5].map((m) => ({ value: String(m), label: t('lines.stepOption', { minutes: m }) }))}
        onChange={(s) => store.set('lines.hours.stepMinutes', Number(s))}
      />
      <CheckField path="lines.declination.enabled" label={t('f.lines.declination.enabled')} help={t('help.guided.declination')} />
      <CheckField path="lines.analemmas.enabled" label={t('f.lines.analemmas.enabled')} help={t('help.guided.analemmas')} />
      <SelectField path="time.basis" label={t('f.time.basis')} options={(['apparent', 'mean', 'civil'] as const).map((k) => ({ value: k, label: t(`basis.${k}`) }))} help={t(`help.basis.${basis}`)} />
      {basis === 'civil' ? <CheckField path="time.daylightSaving" label={t('f.time.daylightSaving')} help={t('help.time.daylightSaving')} /> : null}
      <CheckField path="lines.hours.longitudeCorrected" label={t('f.lines.hours.longitudeCorrected')} help={t('help.lines.hours.longitudeCorrected')} />
      <CheckField path="layout.numerals.enabled" label={t('f.layout.numerals.enabled')} />
      <SelectField path="layout.numerals.style" label={t('f.layout.numerals.style')} options={[{ value: 'arabic', label: t('numerals.arabic') }, { value: 'roman', label: t('numerals.roman') }]} />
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
    <div className="panel-section">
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
      {info ? <p className="field-help" data-testid="style-angle">{t('guided.gnomon.angle', { angle: fmtNum(locale, info.styleHeightDeg, 1) })}</p> : null}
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
  return (
    <div className="panel-section">
      <p>{t('guided.preview.text')}</p>
      <ul className="summary">
        <li>{t('guided.preview.place', { name: doc.place.name || t('guided.preview.unnamed'), lat: fmtNum(locale, doc.place.latitudeDeg, 4, 0), lon: fmtNum(locale, doc.place.longitudeDeg, 4, 0), zone: doc.place.timeZone })}</li>
        <li>{t('guided.preview.plane', { bearing: fmtNum(locale, doc.plane.normalAzimuthDeg, 1, 0), tilt: fmtNum(locale, doc.plane.tiltDeg, 1, 0) })}</li>
        {sh ? <li>{sh.sunlit ? t('guided.preview.reading', { apparent: formatClock(sh.apparentTimeHours), civil: watch }) : t('guided.preview.dark')}</li> : null}
      </ul>
      <p className="field-help">{t('guided.preview.tip')}</p>
    </div>
  );
}

export function GuidedFlow() {
  const t = useT();
  const store = useStore();
  const ui = useUi();
  const step = Math.min(GUIDED_STEPS.length - 1, Math.max(0, ui.step));
  const id = GUIDED_STEPS[step]!;
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);
  const go = (n: number): void => store.setUi({ step: Math.min(GUIDED_STEPS.length - 1, Math.max(0, n)) });
  return (
    <div className="guided" data-testid="guided">
      {step === 0 ? (
        <div className="welcome" data-testid="welcome">
          <p className="welcome-title">{t('guided.welcomeTitle')}</p>
          <p>{t('guided.welcomeText')}</p>
          <button type="button" onClick={() => go(GUIDED_STEPS.length - 1)} data-testid="skip-to-export">
            {t('guided.skipToExport')}
          </button>
        </div>
      ) : null}
      <nav aria-label={t('guided.stepsNav')}>
        <ol className="stepper">
          {GUIDED_STEPS.map((s, i) => (
            <li key={s}>
              <button type="button" onClick={() => go(i)} aria-current={i === step ? 'step' : undefined} data-testid={`step-${s}`}>
                <span className="n">{i + 1}</span>
                <span>{t(`guided.step.${s}`)}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <h2 tabIndex={-1} ref={heading} className="step-title" data-testid="step-title">
        {t('guided.stepOf', { n: step + 1, total: GUIDED_STEPS.length })}: {t(`guided.step.${id}`)}
      </h2>
      <p className="step-intro">{t(`guided.intro.${id}`)}</p>
      {id === 'place' ? <PlacePanel adapt compact /> : null}
      {id === 'wall' ? <WallStep /> : null}
      {id === 'size' ? <SizeStep /> : null}
      {id === 'lines' ? <LinesStep /> : null}
      {id === 'gnomon' ? <GnomonStep /> : null}
      {id === 'preview' ? <PreviewStep /> : null}
      {id === 'export' ? <ExportsPanel primary /> : null}
      <div className="step-nav">
        <button type="button" onClick={() => go(step - 1)} disabled={step === 0} data-testid="step-back">
          {t('guided.back')}
        </button>
        {step < GUIDED_STEPS.length - 1 ? (
          <button type="button" className="primary" onClick={() => go(step + 1)} data-testid="step-next">
            {t('guided.next', { name: t(`guided.step.${GUIDED_STEPS[step + 1]!}`) })}
          </button>
        ) : (
          <button type="button" onClick={() => store.setUi({ mode: 'expert' })}>
            {t('guided.toExpert')}
          </button>
        )}
      </div>
    </div>
  );
}
