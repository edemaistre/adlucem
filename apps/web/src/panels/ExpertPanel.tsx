import { insertItem, removePath, setPath, type DeclinationSet, type DialDocument } from '@adlucem/document';
import { CheckField, friendlyKernelMessage, NumberField, NumberListField, SelectField, TextField } from '../components/fields.tsx';
import { Suspense, useId, useRef } from 'react';
import { InstrumentsPanel, SolverPanel } from '../instruments/lazy.tsx';
import { Button } from '../components/Button.tsx';
import { Icon, type IconName } from '../components/icons.tsx';
import { translatePlural, useLocale, useT } from '../i18n/index.ts';
import { docLang } from '../i18n/docLang.ts';
import { addFrame, outlineSize, setCasterKind, setOutlineKind, wallAnglesOf } from '../state/actions.ts';
import { fmtNum } from '../state/format.ts';
import { formatCoordinate } from '../state/parsers.ts';
import { useDoc, useDocValue, useExportDialog, useRenderNow, useStore, useUi } from '../state/hooks.tsx';
import { DialTypePicker } from './DialTypePicker.tsx';
import { OrientationPanel } from './OrientationPanel.tsx';
import { PlacePanel } from './PlacePanel.tsx';

const fl = (path: string): string => `f.${path.replace(/\[\d+\](?=\.|\[)/g, '')}`;

function Num({ n, ...props }: { path: string; unit?: string; min?: number; max?: number; step?: number; slider?: { min: number; max: number; step?: number }; optional?: boolean; help?: string; n?: number; value?: number | undefined; onCommit?: (v: number, coalesceKey: string) => string | null }) {
  const t = useT();
  return <NumberField {...props} label={t(fl(props.path)) + (n !== undefined ? ` ${n}` : '')} help={props.help ? t(props.help) : undefined} />;
}
function Check({ path, help }: { path: string; help?: string }) {
  const t = useT();
  return <CheckField path={path} label={t(fl(path))} help={help ? t(help) : undefined} />;
}
/** A sub-group of a section: a thin rule above, an over-title (gn-over), fields 16 px apart. */
function Group({ title, children, nested }: { title: string; children: React.ReactNode; nested?: boolean }) {
  const id = useId();
  return (
    <div className={`gn-set${nested ? ' gn-set--nested' : ''}`} role="group" aria-labelledby={id}>
      <h3 className="gn-over" id={id}>{title}</h3>
      {children}
    </div>
  );
}

/** A long explanation folded under the field it belongs to: a native disclosure, closed by default. */
function More({ children }: { children: React.ReactNode }) {
  const t = useT();
  return (
    <details className="gn-more">
      <summary>{t('panel.learnMore')}</summary>
      <p className="gn-hint">{children}</p>
    </details>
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
        <div className="gn-pair">
          <Num path="outline.centerMm[0]" unit="mm" step={5} />
          <Num path="outline.centerMm[1]" unit="mm" step={5} />
        </div>
      ) : (
        <Group title={t('f.outline.pointsMm')}>
          {o.pointsMm.map((_, i) => (
            <div className="gn-pair gn-pair--action" key={i}>
              <Num path={`outline.pointsMm[${i}][0]`} unit="mm" step={5} n={i + 1} />
              <Num path={`outline.pointsMm[${i}][1]`} unit="mm" step={5} n={i + 1} />
              <Button sm variant="secondary" onClick={() => store.apply(removePath(`outline.pointsMm[${i}]`))} aria-label={t('common.removeItem', { n: i + 1 })}>
                {t('common.remove')}
              </Button>
            </div>
          ))}
          <Button sm variant="secondary" icon="plus" onClick={() => store.apply(insertItem('outline.pointsMm', o.pointsMm.length, [o.pointsMm[0]![0] + 10, o.pointsMm[0]![1] + 10]))}>
            {t('outline.addPoint')}
          </Button>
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
  const tipAtNodus = c.kind === 'polarStyle' && c.lengthMm !== undefined && c.lengthMm === c.nodusAlongStyleMm;
  const posSlide = { min: -Math.ceil(size), max: Math.ceil(size), step: 1 };
  return (
    <div className="panel-section">
      <SelectField
        path="caster.kind"
        label={t('f.caster.kind')}
        options={(['polarStyle', 'perpendicular', 'nodus'] as const).map((k) => ({ value: k, label: t(`caster.${k}`) }))}
        onChange={(v) => setCasterKind(store, v as DialDocument['caster']['kind'])}
      />
      <More>{t(`help.caster.${c.kind}`)}</More>
      {c.kind === 'polarStyle' ? (
        <>
          <div className="gn-pair">
            <Num path="caster.footMm[0]" unit="mm" step={5} slider={posSlide} />
            <Num path="caster.footMm[1]" unit="mm" step={5} slider={posSlide} />
          </div>
          <Num path="caster.standOffMm" unit="mm" min={0} step={1} slider={slide} help="help.caster.standOffMm" />
          <Num
            path="caster.nodusAlongStyleMm"
            unit="mm"
            min={0}
            step={1}
            slider={slide}
            help="help.caster.nodusAlongStyleMm"
            onCommit={(v, coalesceKey) => {
              // The tip follows the nodus while the option is on, so the two never drift apart: one edit, one Undo step.
              const r = tipAtNodus && v > 0 ? store.set('caster', { ...c, nodusAlongStyleMm: v, lengthMm: v } as unknown as Parameters<typeof store.set>[1], { coalesceKey }) : store.set('caster.nodusAlongStyleMm', v, { coalesceKey });
              return r.ok ? null : friendlyKernelMessage(r.error, r.path);
            }}
          />
          <CheckField
            path="caster.lengthMm"
            label={t('f.caster.tipAtNodus')}
            help={t('help.caster.tipAtNodus')}
            checked={tipAtNodus}
            onChange={(on) => {
              if (on && c.nodusAlongStyleMm > 0) store.set('caster.lengthMm', c.nodusAlongStyleMm, { label: 'tipAtNodus' });
              else store.apply(removePath('caster.lengthMm', { label: 'tipAtNodus' }));
            }}
          />
          <Num path="caster.lengthMm" unit="mm" min={1} step={1} slider={{ min: 1, max: Math.ceil(size * 1.5), step: 1 }} optional help="help.caster.lengthMm" />
          <Num path="caster.thicknessMm" unit="mm" min={0.1} step={0.1} slider={{ min: 0.5, max: 20, step: 0.5 }} optional />
        </>
      ) : null}
      {c.kind === 'perpendicular' ? (
        <>
          <div className="gn-pair">
            <Num path="caster.footMm[0]" unit="mm" step={5} slider={posSlide} />
            <Num path="caster.footMm[1]" unit="mm" step={5} slider={posSlide} />
          </div>
          <Num path="caster.heightMm" unit="mm" min={0} step={1} slider={slide} />
        </>
      ) : null}
      {c.kind === 'nodus' ? (
        <div className="gn-triple">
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
      <SelectField path="time.basis" label={t('f.time.basis')} options={(['apparent', 'mean', 'civil'] as const).map((k) => ({ value: k, label: t(`basis.${k}`) }))} />
      <More>{t(`help.basis.${basis ?? 'apparent'}`)}</More>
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
          <div className="gn-triple gn-triple--action" key={i}>
            <Num path={`lines.declination.sets[${i}].month`} min={1} max={12} step={1} n={i + 1} />
            <Num path={`lines.declination.sets[${i}].day`} min={1} max={31} step={1} n={i + 1} />
            <Button sm variant="secondary" onClick={() => store.apply(removePath(`lines.declination.sets[${i}]`))} aria-label={t('common.removeItem', { n: i + 1 })}>
              {t('common.remove')}
            </Button>
          </div>
        ),
      )}
      <Button sm variant="secondary" icon="plus" onClick={() => store.apply(insertItem('lines.declination.sets', sets.length, { kind: 'date', month: 6, day: 1 }))}>
        {t('declset.addDate')}
      </Button>
    </Group>
  );
}

function LinesTab() {
  const t = useT();
  return (
    <div className="panel-section">
      <Group title={t('lines.hours')}>
        <Check path="lines.hours.enabled" />
        <div className="gn-pair">
          <Num path="lines.hours.firstHour" min={0} max={24} step={1} />
          <Num path="lines.hours.lastHour" min={0} max={24} step={1} />
        </div>
        <StepSelect />
        <Check path="lines.hours.longitudeCorrected" help="help.lines.hours.longitudeCorrected" />
        <Check path="lines.hours.hideOutsideSolstices" help="help.lines.hours.hideOutsideSolstices" />
      </Group>
      <Group title={t('lines.declination')}>
        <More>{t('help.lines.declinationGroup')}</More>
        <Check path="lines.declination.enabled" />
        <DeclinationSets />
      </Group>
      <Group title={t('lines.analemmas')}>
        <More>{t('help.lines.analemmaGroup')}</More>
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
      <SelectField path="layout.language" label={t('f.layout.language')} options={[{ value: 'en', label: t('lang.en') }, { value: 'fr', label: t('lang.fr') }, { value: 'es', label: t('lang.es') }, { value: 'de', label: t('lang.de') }, { value: 'it', label: t('lang.it') }]} />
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
          <Group nested key={f.id} title={t('layout.frameN', { n: i + 1 })}>
            <TextField path={`layout.frames[${i}].text`} label={t('f.layout.frames.text')} maxLength={500} />
            <div className="gn-pair">
              <Num path={`layout.frames[${i}].positionMm[0]`} unit="mm" step={1} n={i + 1} />
              <Num path={`layout.frames[${i}].positionMm[1]`} unit="mm" step={1} n={i + 1} />
            </div>
            <div className="gn-pair">
              <Num path={`layout.frames[${i}].heightMm`} unit="mm" min={0.1} step={0.5} n={i + 1} />
              <Num path={`layout.frames[${i}].angleDeg`} unit="°" min={-360} max={360} step={1} n={i + 1} />
            </div>
            <SelectField path={`layout.frames[${i}].anchor`} label={t('f.layout.frames.anchor')} options={(['start', 'middle', 'end'] as const).map((a) => ({ value: a, label: t(`anchor.${a}`) }))} />
            <Button sm variant="secondary" onClick={() => store.apply(removePath(`layout.frames[${i}]`))}>
              {t('common.removeItem', { n: i + 1 })}
            </Button>
          </Group>
        ))}
        <Button sm variant="secondary" icon="plus" onClick={() => addFrame(store)}>
          {t('layout.addFrame')}
        </Button>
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

/** Rail sections in order. Export is not one of them: it is the Export button of the top bar, which opens a dialog. */
export const EXPERT_TABS = ['place', 'plane', 'outline', 'caster', 'time', 'lines', 'layout', 'instruments', 'solver'] as const;
export type ExpertTab = (typeof EXPERT_TABS)[number];

/** Closest icon of the kit for each section (design/ADDENDUM-shell.md). */
const RAIL_ICON: Record<ExpertTab, IconName> = { place: 'pin', plane: 'wall', outline: 'contour', caster: 'gnomon', time: 'clock', lines: 'lines', layout: 'layout', instruments: 'compass', solver: 'north' };

/** Sections whose content is hosted from another area: they bring their own footer-free layout. */
const HOSTED: readonly ExpertTab[] = ['instruments', 'solver'];

export function currentTab(expertTab: string): ExpertTab {
  return (EXPERT_TABS as readonly string[]).includes(expertTab) ? (expertTab as ExpertTab) : 'place';
}

/** The rail: one button per section, 92 px wide. A column of buttons with aria-current (a row on a phone). Arrows move to the next section, like the former tabs. */
export function ExpertRail() {
  const t = useT();
  const store = useStore();
  const ui = useUi();
  const tab = currentTab(ui.expertTab);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKey = (e: React.KeyboardEvent, idx: number): void => {
    const rtl = document.documentElement.dir === 'rtl';
    let next: number;
    if (e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) next = (idx + 1) % EXPERT_TABS.length;
    else if (e.key === 'ArrowUp' || e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) next = (idx - 1 + EXPERT_TABS.length) % EXPERT_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = EXPERT_TABS.length - 1;
    else return;
    e.preventDefault();
    const id = EXPERT_TABS[next]!;
    store.setUi({ expertTab: id });
    refs.current[id]?.focus();
  };
  return (
    <nav className="gn-rail" aria-label={t('rail.label')}>
      {EXPERT_TABS.map((id, i) => (
        <button
          key={id}
          ref={(el) => {
            refs.current[id] = el;
          }}
          type="button"
          className="gn-railitem"
          aria-current={id === tab ? 'true' : undefined}
          tabIndex={id === tab ? 0 : -1}
          data-testid={`rail-${id}`}
          title={t(`expert.tab.${id}`)}
          onClick={() => store.setUi({ expertTab: id })}
          onKeyDown={(e) => onKey(e, i)}
        >
          <Icon name={RAIL_ICON[id]} size={20} />
          <span>{t(`rail.${id}`)}</span>
        </button>
      ))}
    </nav>
  );
}

function SectionSummary({ tab }: { tab: ExpertTab }) {
  const t = useT();
  const locale = useLocale();
  const doc = useDoc();
  const rendered = useRenderNow();
  const lang = docLang(locale);
  const n = (v: number, d = 1): string => fmtNum(locale, v, d, 0);
  const deg = (v: number, d = 1): string => `${n(v, d)}°`;
  switch (tab) {
    case 'place':
      return <>{t('summary.place', { lat: formatCoordinate(doc.place.latitudeDeg, 'lat', 2, lang), lon: formatCoordinate(doc.place.longitudeDeg, 'lon', 2, lang) })}</>;
    case 'plane': {
      const w = wallAnglesOf(doc);
      return <>{t('summary.plane', { decl: deg(w.declinationDeg), recl: deg(w.reclinationDeg) })}</>;
    }
    case 'outline': {
      const o = doc.outline;
      if (o.kind === 'rect' || o.kind === 'ellipse') return <>{t('summary.outline.rect', { w: n(o.widthMm, 0), h: n(o.heightMm, 0) })}</>;
      if (o.kind === 'circle') return <>{t('summary.outline.circle', { d: n(o.diameterMm, 0) })}</>;
      return <>{translatePlural(locale, 'summary.outline.polygon', o.pointsMm.length)}</>;
    }
    case 'caster': {
      const c = doc.caster;
      if (c.kind === 'polarStyle') return <>{rendered.info ? t('summary.caster.polarStyle', { angle: deg(rendered.info.styleHeightDeg) }) : ''}</>;
      if (c.kind === 'perpendicular') return <>{t('summary.caster.perpendicular', { h: n(c.heightMm, 0) })}</>;
      return <>{t('summary.caster.nodus', { h: n(c.positionMm[2], 0) })}</>;
    }
    case 'time':
      return <>{t(`summary.time.${doc.time.basis}`)}</>;
    case 'lines': {
      const count = Object.values(doc.lines).filter((v) => typeof v === 'object' && v !== null && (v as { enabled?: boolean }).enabled === true).length;
      return <>{translatePlural(locale, 'summary.lines', count)}</>;
    }
    case 'layout':
      return <>{translatePlural(locale, 'summary.layout', doc.layout.frames.length)}</>;
    default:
      return null;
  }
}

/** The panel: title (gn-h) and one sentence of help, the fields in a column (this part scrolls), and a footer with the section in figures and the next section. */
export function ExpertPanel() {
  const t = useT();
  const store = useStore();
  const ui = useUi();
  const exportDialog = useExportDialog();
  const tab = currentTab(ui.expertTab);
  const idx = EXPERT_TABS.indexOf(tab);
  const hosted = HOSTED.includes(tab);
  const nextTab = idx < EXPERT_TABS.length - 1 ? EXPERT_TABS[idx + 1]! : null;
  const isLayout = tab === 'layout';
  return (
    <div className="gn-panelwrap" data-testid="expert-panel" data-tab={tab}>
      <div className="gn-panel__head">
        <h2 className="gn-h" id="panel-title">{t(`expert.tab.${tab}`)}</h2>
        {t(`panel.hint.${tab}`) !== `panel.hint.${tab}` ? <p className="gn-hint">{t(`panel.hint.${tab}`)}</p> : null}
      </div>
      <div className="gn-panel__body" role="region" aria-labelledby="panel-title" tabIndex={-1}>
        {tab === 'place' ? <PlacePanel /> : null}
        {tab === 'plane' ? (
          <>
            <DialTypePicker compact />
            <OrientationPanel />
          </>
        ) : null}
        {tab === 'outline' ? <OutlineTab /> : null}
        {tab === 'caster' ? <CasterTab /> : null}
        {tab === 'time' ? <TimeTab /> : null}
        {tab === 'lines' ? <LinesTab /> : null}
        {tab === 'layout' ? <LayoutTab /> : null}
        {tab === 'instruments' ? (
          <Suspense fallback={<p className="gn-hint" role="status">{t('common.loading')}</p>}>
            <InstrumentsPanel />
          </Suspense>
        ) : null}
        {tab === 'solver' ? (
          <Suspense fallback={<p className="gn-hint" role="status">{t('common.loading')}</p>}>
            <SolverPanel />
          </Suspense>
        ) : null}
      </div>
      {hosted ? null : (
        <div className="gn-panel__foot" data-testid="panel-foot">
          <span className="gn-mono gn-panel__sum" data-testid="panel-summary">
            <SectionSummary tab={tab} />
          </span>
          {isLayout ? (
            <Button sm variant="secondary" icon="export" onClick={() => exportDialog.setOpen(true)}>
              {t('shell.export')}
            </Button>
          ) : nextTab ? (
            <Button sm variant="secondary" onClick={() => store.setUi({ expertTab: nextTab })}>
              {t('panel.next', { section: t(`rail.${nextTab}`) })}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
