import { insertItem, removePath, setPath, type DeclinationSet, type DialDocument } from '@adlucem/document';
import { CheckField, NumberField, NumberListField, SelectField, TextField } from '../components/fields.tsx';
import { Suspense } from 'react';
import { InstrumentsPanel, SolverPanel } from '../instruments/lazy.tsx';
import { Tabs } from '../components/Tabs.tsx';
import { useT } from '../i18n/index.ts';
import { addFrame, outlineSize, setCasterKind, setOutlineKind } from '../state/actions.ts';
import { useDoc, useDocValue, useStore, useUi } from '../state/hooks.tsx';
import { ExportsPanel } from './ExportsPanel.tsx';
import { OrientationPanel } from './OrientationPanel.tsx';
import { PlacePanel } from './PlacePanel.tsx';

const fl = (path: string): string => `f.${path.replace(/\[\d+\](?=\.|\[)/g, '')}`;

function Num({ n, ...props }: { path: string; unit?: string; min?: number; max?: number; step?: number; slider?: { min: number; max: number; step?: number }; optional?: boolean; help?: string; n?: number }) {
  const t = useT();
  return <NumberField {...props} label={t(fl(props.path)) + (n !== undefined ? ` ${n}` : '')} help={props.help ? t(props.help) : undefined} />;
}
function Check({ path, help }: { path: string; help?: string }) {
  const t = useT();
  return <CheckField path={path} label={t(fl(path))} help={help ? t(help) : undefined} />;
}
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="group">
      <legend>{title}</legend>
      {children}
    </fieldset>
  );
}

function OutlineTab() {
  const t = useT();
  const store = useStore();
  const doc = useDoc();
  const o = doc.outline;
  const size = Math.max(100, outlineSize(o));
  const lim = { min: 1, max: 1_000_000 };
  const slide = { min: 10, max: Math.max(1000, Math.ceil(size * 2)), step: 1 };
  return (
    <div className="panel-section">
      <SelectField
        path="outline.kind"
        label={t('f.outline.kind')}
        options={(['rect', 'circle', 'ellipse', 'polygon'] as const).map((k) => ({ value: k, label: t(`outline.${k}`) }))}
        onChange={(v) => setOutlineKind(store, v as DialDocument['outline']['kind'])}
      />
      {o.kind === 'rect' || o.kind === 'ellipse' ? (
        <>
          <Num path="outline.widthMm" unit="mm" step={5} {...lim} slider={slide} />
          <Num path="outline.heightMm" unit="mm" step={5} {...lim} slider={slide} />
        </>
      ) : null}
      {o.kind === 'circle' ? <Num path="outline.diameterMm" unit="mm" step={5} {...lim} slider={slide} /> : null}
      {o.kind !== 'polygon' ? (
        <div className="grid2">
          <Num path="outline.centerMm[0]" unit="mm" step={5} />
          <Num path="outline.centerMm[1]" unit="mm" step={5} />
        </div>
      ) : (
        <Group title={t('f.outline.pointsMm')}>
          {o.pointsMm.map((_, i) => (
            <div className="grid2 point" key={i}>
              <Num path={`outline.pointsMm[${i}][0]`} unit="mm" step={5} n={i + 1} />
              <Num path={`outline.pointsMm[${i}][1]`} unit="mm" step={5} n={i + 1} />
              <button type="button" onClick={() => store.apply(removePath(`outline.pointsMm[${i}]`))} aria-label={t('common.removeItem', { n: i + 1 })}>
                {t('common.remove')}
              </button>
            </div>
          ))}
          <button type="button" onClick={() => store.apply(insertItem('outline.pointsMm', o.pointsMm.length, [o.pointsMm[0]![0] + 10, o.pointsMm[0]![1] + 10]))}>
            {t('outline.addPoint')}
          </button>
        </Group>
      )}
    </div>
  );
}

function CasterTab() {
  const t = useT();
  const store = useStore();
  const doc = useDoc();
  const c = doc.caster;
  const size = Math.max(100, outlineSize(doc.outline));
  const slide = { min: 0, max: Math.ceil(size * 1.5), step: 1 };
  const posSlide = { min: -Math.ceil(size), max: Math.ceil(size), step: 1 };
  return (
    <div className="panel-section">
      <SelectField
        path="caster.kind"
        label={t('f.caster.kind')}
        options={(['polarStyle', 'perpendicular', 'nodus'] as const).map((k) => ({ value: k, label: t(`caster.${k}`) }))}
        onChange={(v) => setCasterKind(store, v as DialDocument['caster']['kind'])}
        help={t(`help.caster.${c.kind}`)}
      />
      {c.kind === 'polarStyle' ? (
        <>
          <div className="grid2">
            <Num path="caster.footMm[0]" unit="mm" step={5} slider={posSlide} />
            <Num path="caster.footMm[1]" unit="mm" step={5} slider={posSlide} />
          </div>
          <Num path="caster.standOffMm" unit="mm" min={0} step={1} slider={slide} help="help.caster.standOffMm" />
          <Num path="caster.nodusAlongStyleMm" unit="mm" min={0} step={1} slider={slide} help="help.caster.nodusAlongStyleMm" />
          <Num path="caster.lengthMm" unit="mm" min={0} step={1} optional help="help.caster.lengthMm" />
          <Num path="caster.thicknessMm" unit="mm" min={0} step={0.1} optional />
        </>
      ) : null}
      {c.kind === 'perpendicular' ? (
        <>
          <div className="grid2">
            <Num path="caster.footMm[0]" unit="mm" step={5} slider={posSlide} />
            <Num path="caster.footMm[1]" unit="mm" step={5} slider={posSlide} />
          </div>
          <Num path="caster.heightMm" unit="mm" min={0} step={1} slider={slide} />
        </>
      ) : null}
      {c.kind === 'nodus' ? (
        <div className="grid3">
          <Num path="caster.positionMm[0]" unit="mm" step={5} slider={posSlide} />
          <Num path="caster.positionMm[1]" unit="mm" step={5} slider={posSlide} />
          <Num path="caster.positionMm[2]" unit="mm" step={1} slider={slide} />
        </div>
      ) : null}
    </div>
  );
}

function TimeTab() {
  const t = useT();
  const basis = useDocValue<string>('time.basis');
  return (
    <div className="panel-section">
      <SelectField path="time.basis" label={t('f.time.basis')} options={(['apparent', 'mean', 'civil'] as const).map((k) => ({ value: k, label: t(`basis.${k}`) }))} help={t(`help.basis.${basis ?? 'apparent'}`)} />
      <Check path="time.daylightSaving" help="help.time.daylightSaving" />
      <Num path="time.zoneMeridianDeg" unit="°" step={1} min={-180} max={180} optional help="help.time.zoneMeridianDeg" />
      <Num path="time.epochYear" step={1} min={1600} max={2600} help="help.time.epochYear" />
      <Check path="time.leapCycleMean" help="help.time.leapCycleMean" />
    </div>
  );
}

const SET_NAMES = ['solstices', 'equinoxes', 'zodiac', 'months'] as const;

function DeclinationSets() {
  const t = useT();
  const store = useStore();
  const sets = useDocValue<DeclinationSet[]>('lines.declination.sets') ?? [];
  const names = sets.filter((s): s is (typeof SET_NAMES)[number] => typeof s === 'string');
  const toggle = (name: (typeof SET_NAMES)[number], on: boolean): void => {
    const next = on ? [...sets, name] : sets.filter((s) => s !== name);
    store.apply(setPath('lines.declination.sets', next as never));
  };
  return (
    <Group title={t('f.lines.declination.sets')}>
      {SET_NAMES.map((n) => (
        <CheckField key={n} path={`lines.declination.sets.${n}`} label={t(`declset.${n}`)} checked={names.includes(n)} onChange={(on) => toggle(n, on)} />
      ))}
      {sets.map((s, i) =>
        typeof s === 'string' ? null : (
          <div className="grid3 point" key={i}>
            <Num path={`lines.declination.sets[${i}].month`} min={1} max={12} step={1} n={i + 1} />
            <Num path={`lines.declination.sets[${i}].day`} min={1} max={31} step={1} n={i + 1} />
            <button type="button" onClick={() => store.apply(removePath(`lines.declination.sets[${i}]`))} aria-label={t('common.removeItem', { n: i + 1 })}>
              {t('common.remove')}
            </button>
          </div>
        ),
      )}
      <button type="button" onClick={() => store.apply(insertItem('lines.declination.sets', sets.length, { kind: 'date', month: 6, day: 1 }))}>
        {t('declset.addDate')}
      </button>
    </Group>
  );
}

function LinesTab() {
  const t = useT();
  return (
    <div className="panel-section">
      <Group title={t('lines.hours')}>
        <Check path="lines.hours.enabled" />
        <div className="grid2">
          <Num path="lines.hours.firstHour" min={0} max={24} step={1} />
          <Num path="lines.hours.lastHour" min={0} max={24} step={1} />
        </div>
        <StepSelect />
        <Check path="lines.hours.longitudeCorrected" help="help.lines.hours.longitudeCorrected" />
      </Group>
      <Group title={t('lines.declination')}>
        <p className="field-help">{t('help.lines.declinationGroup')}</p>
        <Check path="lines.declination.enabled" />
        <DeclinationSets />
      </Group>
      <Group title={t('lines.analemmas')}>
        <p className="field-help">{t('help.lines.analemmaGroup')}</p>
        <Check path="lines.analemmas.enabled" />
        <NumberListField path="lines.analemmas.hours" label={t('f.lines.analemmas.hours')} min={0} max={24} />
        <SelectField path="lines.analemmas.branches" label={t('f.lines.analemmas.branches')} options={(['full', 'halfYear'] as const).map((k) => ({ value: k, label: t(`branches.${k}`) }))} />
      </Group>
      <Group title={t('lines.other')}>
        <Check path="lines.babylonian.enabled" help="help.lines.babylonian" />
        <Check path="lines.italian.enabled" help="help.lines.italian" />
        <Check path="lines.unequal.enabled" help="help.lines.unequal" />
        <Check path="lines.sidereal.enabled" help="help.lines.sidereal" />
        <Check path="lines.horizon.enabled" />
        <Check path="lines.noonMark.enabled" help="help.lines.noonMark" />
        <Check path="lines.azimuth.enabled" />
        <NumberListField path="lines.azimuth.valuesDeg" label={t('f.lines.azimuth.valuesDeg')} unit="°" min={-360} max={360} />
        <Check path="lines.altitude.enabled" />
        <NumberListField path="lines.altitude.valuesDeg" label={t('f.lines.altitude.valuesDeg')} unit="°" min={-90} max={90} />
        <Check path="lines.noonOtherPlace.enabled" />
        <Num path="lines.noonOtherPlace.longitudeDeg" unit="°" min={-180} max={180} step={1} />
      </Group>
      <Group title={t('lines.furniture')}>
        <Check path="lines.furniture.centreMark" />
        <Check path="lines.furniture.substyleLine" help="help.lines.substyleLine" />
        <Check path="lines.furniture.nodusFoot" help="help.lines.nodusFoot" />
        <Check path="lines.furniture.styleOutline" help="help.lines.styleOutline" />
      </Group>
    </div>
  );
}

function LayoutTab() {
  const t = useT();
  const store = useStore();
  const doc = useDoc();
  return (
    <div className="panel-section">
      <TextField path="meta.title" label={t('f.meta.title')} maxLength={200} />
      <TextField path="meta.notes" label={t('f.meta.notes')} multiline />
      <SelectField path="layout.language" label={t('f.layout.language')} options={[{ value: 'en', label: t('lang.en') }, { value: 'fr', label: t('lang.fr') }]} />
      <Group title={t('layout.numerals')}>
        <Check path="layout.numerals.enabled" />
        <SelectField path="layout.numerals.style" label={t('f.layout.numerals.style')} options={[{ value: 'arabic', label: t('numerals.arabic') }, { value: 'roman', label: t('numerals.roman') }]} />
        <Num path="layout.numerals.heightMm" unit="mm" min={1} step={0.5} slider={{ min: 2, max: 40, step: 0.5 }} />
      </Group>
      <Group title={t('layout.border')}>
        <Check path="layout.border.enabled" />
        <Num path="layout.border.offsetMm" unit="mm" min={0} step={0.5} />
      </Group>
      <Group title={t('layout.frames')}>
        {doc.layout.frames.map((f, i) => (
          <fieldset className="group nested" key={f.id}>
            <legend>{t('layout.frameN', { n: i + 1 })}</legend>
            <TextField path={`layout.frames[${i}].text`} label={t('f.layout.frames.text')} maxLength={500} />
            <div className="grid2">
              <Num path={`layout.frames[${i}].positionMm[0]`} unit="mm" step={1} n={i + 1} />
              <Num path={`layout.frames[${i}].positionMm[1]`} unit="mm" step={1} n={i + 1} />
            </div>
            <div className="grid2">
              <Num path={`layout.frames[${i}].heightMm`} unit="mm" min={0.1} step={0.5} n={i + 1} />
              <Num path={`layout.frames[${i}].angleDeg`} unit="°" min={-360} max={360} step={1} n={i + 1} />
            </div>
            <SelectField path={`layout.frames[${i}].anchor`} label={t('f.layout.frames.anchor')} options={(['start', 'middle', 'end'] as const).map((a) => ({ value: a, label: t(`anchor.${a}`) }))} />
            <button type="button" onClick={() => store.apply(removePath(`layout.frames[${i}]`))}>
              {t('common.removeItem', { n: i + 1 })}
            </button>
          </fieldset>
        ))}
        <button type="button" onClick={() => addFrame(store)}>
          {t('layout.addFrame')}
        </button>
      </Group>
    </div>
  );
}

function StepSelect() {
  const t = useT();
  const store = useStore();
  const v = useDocValue<number>('lines.hours.stepMinutes') ?? 30;
  return (
    <SelectField
      path="lines.hours.stepMinutes"
      label={t('f.lines.hours.stepMinutes')}
      value={String(v)}
      options={[60, 30, 20, 15, 10, 5, 1].map((m) => ({ value: String(m), label: t('lines.stepOption', { minutes: m }) }))}
      onChange={(s) => store.set('lines.hours.stepMinutes', Number(s))}
    />
  );
}

export const EXPERT_TABS = ['place', 'plane', 'outline', 'caster', 'time', 'lines', 'layout', 'instruments', 'solver', 'exports'] as const;

export function ExpertPanel() {
  const t = useT();
  const store = useStore();
  const ui = useUi();
  const tab = (EXPERT_TABS as readonly string[]).includes(ui.expertTab) ? ui.expertTab : 'place';
  return (
    <Tabs
      idBase="expert"
      label={t('expert.tabs')}
      active={tab}
      onChange={(id) => store.setUi({ expertTab: id })}
      tabs={EXPERT_TABS.map((id) => ({ id, label: t(`expert.tab.${id}`) }))}
    >
      {tab === 'place' ? <PlacePanel /> : null}
      {tab === 'plane' ? <OrientationPanel /> : null}
      {tab === 'outline' ? <OutlineTab /> : null}
      {tab === 'caster' ? <CasterTab /> : null}
      {tab === 'time' ? <TimeTab /> : null}
      {tab === 'lines' ? <LinesTab /> : null}
      {tab === 'layout' ? <LayoutTab /> : null}
      {tab === 'exports' ? <ExportsPanel /> : null}
      {tab === 'instruments' ? (
        <Suspense fallback={<p className="placeholder" role="status">{t('common.loading')}</p>}>
          <InstrumentsPanel />
        </Suspense>
      ) : null}
      {tab === 'solver' ? (
        <Suspense fallback={<p className="placeholder" role="status">{t('common.loading')}</p>}>
          <SolverPanel />
        </Suspense>
      ) : null}
    </Tabs>
  );
}

