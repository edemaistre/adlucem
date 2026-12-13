import { hemisphereOf } from '@adlucem/document';
import { useId, useState } from 'react';
import { Button } from '../components/Button.tsx';
import { ChoiceCard, ChoiceGrid } from '../components/ChoiceCard.tsx';
import { Readout } from '../components/Readout.tsx';
import { NumberField } from '../components/fields.tsx';
import { useLocale, useT } from '../i18n/index.ts';
import { setReclination, setWallDeclination, wallAnglesOf } from '../state/actions.ts';
import { fmtNum } from '../state/format.ts';
import { useDoc, useStore } from '../state/hooks.tsx';

/** Top view of the wall: north up, east right, the outward normal and the equator-facing reference. Colours come from the tokens through classes (guided.css). */
export function TopView({ bearingDeg, southern }: { bearingDeg: number; southern: boolean }) {
  const t = useT();
  const titleId = useId();
  const a = (bearingDeg * Math.PI) / 180;
  const nx = Math.sin(a);
  const ny = -Math.cos(a);
  const wx = -ny;
  const wy = nx;
  const R = 62;
  const refAz = southern ? 0 : 180;
  const ra = (refAz * Math.PI) / 180;
  const ticks = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);
  return (
    <svg className="topview gn-compass" viewBox="-100 -100 200 200" role="img" aria-labelledby={titleId}>
      <title id={titleId}>{t('orient.topViewTitle', { bearing: Math.round(bearingDeg * 10) / 10 })}</title>
      <circle className="gn-compass__ring" r={R + 18} />
      <path className="gn-compass__axes" d={`M0 ${-R - 18} L0 ${R + 18} M${-R - 18} 0 L${R + 18} 0`} />
      {ticks.map((r) => (
        <line key={r} className="gn-compass__tick" x1={Math.sin(r) * (R + 12)} y1={-Math.cos(r) * (R + 12)} x2={Math.sin(r) * (R + 18)} y2={-Math.cos(r) * (R + 18)} />
      ))}
      <text className="gn-compass__north" x="0" y={-R - 24} textAnchor="middle">{t('compass.N')}</text>
      <text className="gn-compass__label" x={R + 30} y="4" textAnchor="middle">{t('compass.E')}</text>
      <text className="gn-compass__label" x="0" y={R + 34} textAnchor="middle">{t('compass.S')}</text>
      <text className="gn-compass__label" x={-R - 30} y="4" textAnchor="middle">{t('compass.W')}</text>
      <line className="gn-compass__ref" x1={0} y1={0} x2={Math.sin(ra) * (R - 6)} y2={-Math.cos(ra) * (R - 6)} />
      <line className="gn-compass__wall" x1={wx * -34} y1={wy * -34} x2={wx * 34} y2={wy * 34} />
      <line className="gn-compass__normal" x1={0} y1={0} x2={nx * R} y2={ny * R} />
      <circle className="gn-compass__tip" cx={nx * R} cy={ny * R} r="4.5" />
    </svg>
  );
}

const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;

type Method = 'bearing' | 'declination';

export function OrientationPanel({ showRotation = true }: { showRotation?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const store = useStore();
  const doc = useDoc();
  const [method, setMethod] = useState<Method>('bearing');
  const southern = hemisphereOf(doc.place.latitudeDeg) === 'south';
  const wall = wallAnglesOf(doc);
  const round = (x: number): number => Math.round(x * 1e6) / 1e6;
  const bearing = ((doc.plane.normalAzimuthDeg % 360) + 360) % 360;
  const dir = DIRS[Math.round(bearing / 45) % 8]!;
  const flat = doc.plane.tiltDeg < 0.05;

  const bearingFields = (
    <>
      <NumberField path="plane.normalAzimuthDeg" label={t('f.plane.normalAzimuthDeg')} unit="°" step={1} min={-360} max={360} slider={{ min: 0, max: 360, step: 1 }} help={t('help.bearing')} />
      <NumberField path="plane.tiltDeg" label={t('f.plane.tiltDeg')} unit="°" step={1} min={0} max={180} slider={{ min: 0, max: 180, step: 1 }} help={t('help.tilt')} />
    </>
  );
  const declinationFields = (
    <>
      <NumberField
        path="plane.normalAzimuthDeg"
        idPrefix="decl"
        label={t(southern ? 'orient.declinationSouth' : 'orient.declinationNorth')}
        unit="°"
        step={1}
        value={round(wall.declinationDeg)}
        onCommit={(v, key) => {
          const r = setWallDeclination(store, v, key);
          return r.ok ? null : r.error;
        }}
        slider={{ min: -180, max: 180, step: 1 }}
        help={t(southern ? 'help.declinationSouth' : 'help.declinationNorth')}
      />
      <NumberField
        path="plane.tiltDeg"
        idPrefix="recl"
        label={t('orient.reclination')}
        unit="°"
        step={1}
        value={round(wall.reclinationDeg)}
        onCommit={(v, key) => {
          const r = setReclination(store, v, key);
          return r.ok ? null : r.error;
        }}
        help={t('help.reclination')}
      />
    </>
  );

  return (
    <div className="gn-stack gn-orient" data-testid="orientation">
      <div className="gn-stack gn-orient__method">
        <ChoiceGrid label={t('guided.orient.method')}>
          <ChoiceCard pressed={method === 'bearing'} icon="compass" onClick={() => setMethod('bearing')} data-testid="orient-method-bearing">
            {t('guided.orient.method.bearing')}
          </ChoiceCard>
          <ChoiceCard pressed={method === 'declination'} icon="wall" onClick={() => setMethod('declination')} data-testid="orient-method-declination">
            {t('guided.orient.method.declination')}
          </ChoiceCard>
        </ChoiceGrid>
        <p className="gn-hint" role="status">{t(`guided.orient.help.${method}`)}</p>
      </div>

      <section className="gn-card gn-orient__result" aria-label={t('guided.orient.result')}>
        <TopView bearingDeg={doc.plane.normalAzimuthDeg} southern={southern} />
        <div className="gn-orient__readouts">
          <span className="gn-over">{t('guided.orient.result')}</span>
          <div className="gn-orient__values">
            <Readout label={t('guided.orient.bearing')} value={`${fmtNum(locale, bearing, 1, 0)}°`} />
            <Readout label={t('guided.orient.declination')} value={`${fmtNum(locale, wall.declinationDeg, 1, 0)}°`} />
            <Readout label={t('guided.orient.tilt')} value={`${fmtNum(locale, doc.plane.tiltDeg, 1, 0)}°`} />
          </div>
          <p>{flat ? t('guided.orient.flat') : t('guided.orient.facing', { dir: t(`guided.orient.dir.${dir}`) })}</p>
          <p className="gn-hint">{t(southern ? 'orient.ruleSouth' : 'orient.ruleNorth')}</p>
        </div>
      </section>

      <div className="gn-stack">
        {method === 'bearing' ? bearingFields : declinationFields}
        <span className="gn-over gn-orient__other">{t('guided.orient.equivalent')}</span>
        {method === 'bearing' ? declinationFields : bearingFields}
        {showRotation ? <NumberField path="plane.rotationDeg" label={t('f.plane.rotationDeg')} unit="°" step={1} min={-360} max={360} slider={{ min: -180, max: 180, step: 1 }} help={t('help.rotation')} /> : null}
      </div>

      <div className="gn-stack gn-orient__finder">
        <p className="gn-hint">{t('guided.orient.noCompass')}</p>
        <Button variant="secondary" icon="locate" className="gn-orient__finder-btn" onClick={() => store.setUi({ mode: 'expert', expertTab: 'solver' })} data-testid="open-solver">
          {t('expert.tab.solver')}
        </Button>
      </div>
    </div>
  );
}
