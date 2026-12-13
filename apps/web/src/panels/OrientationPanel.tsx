import { hemisphereOf } from '@adlucem/document';
import { useId } from 'react';
import { NumberField } from '../components/fields.tsx';
import { useT } from '../i18n/index.ts';
import { setReclination, setWallDeclination, wallAnglesOf } from '../state/actions.ts';
import { useDoc, useStore } from '../state/hooks.tsx';

/** Top view of the wall: north up, east right, the outward normal and the equator-facing reference. */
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
  return (
    <svg className="topview" viewBox="-100 -100 200 200" role="img" aria-labelledby={titleId}>
      <title id={titleId}>{t('orient.topViewTitle', { bearing: Math.round(bearingDeg * 10) / 10 })}</title>
      <circle r={R + 18} fill="#f7f7f7" stroke="#767676" />
      <path d={`M0 ${-R - 18} L0 ${R + 18} M${-R - 18} 0 L${R + 18} 0`} stroke="#c4c4c4" />
      <text x="0" y={-R - 24} textAnchor="middle" fontSize="11" fill="#1a1a1a">{t('compass.N')}</text>
      <text x={R + 30} y="4" textAnchor="middle" fontSize="11" fill="#1a1a1a">{t('compass.E')}</text>
      <text x="0" y={R + 34} textAnchor="middle" fontSize="11" fill="#1a1a1a">{t('compass.S')}</text>
      <text x={-R - 30} y="4" textAnchor="middle" fontSize="11" fill="#1a1a1a">{t('compass.W')}</text>
      <line x1={0} y1={0} x2={Math.sin(ra) * (R - 6)} y2={-Math.cos(ra) * (R - 6)} stroke="#6b6b6b" strokeDasharray="4 3" />
      <line x1={wx * -34} y1={wy * -34} x2={wx * 34} y2={wy * 34} stroke="#141414" strokeWidth="7" strokeLinecap="round" />
      <line x1={0} y1={0} x2={nx * R} y2={ny * R} stroke="#0b4a9e" strokeWidth="2.5" />
      <circle cx={nx * R} cy={ny * R} r="4.5" fill="#0b4a9e" />
    </svg>
  );
}

export function OrientationPanel({ showRotation = true }: { showRotation?: boolean }) {
  const t = useT();
  const store = useStore();
  const doc = useDoc();
  const southern = hemisphereOf(doc.place.latitudeDeg) === 'south';
  const wall = wallAnglesOf(doc);
  const round = (x: number): number => Math.round(x * 1e6) / 1e6;
  return (
    <div className="panel-section orientation">
      <div className="orient-top">
        <TopView bearingDeg={doc.plane.normalAzimuthDeg} southern={southern} />
        <p className="field-help">{t(southern ? 'orient.ruleSouth' : 'orient.ruleNorth')}</p>
      </div>
      <NumberField path="plane.normalAzimuthDeg" label={t('f.plane.normalAzimuthDeg')} unit="°" step={1} min={-360} max={360} slider={{ min: 0, max: 360, step: 1 }} help={t('help.bearing')} />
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
      <NumberField path="plane.tiltDeg" label={t('f.plane.tiltDeg')} unit="°" step={1} min={0} max={180} slider={{ min: 0, max: 180, step: 1 }} help={t('help.tilt')} />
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
      {showRotation ? <NumberField path="plane.rotationDeg" label={t('f.plane.rotationDeg')} unit="°" step={1} min={-360} max={360} slider={{ min: -180, max: 180, step: 1 }} help={t('help.rotation')} /> : null}
    </div>
  );
}
