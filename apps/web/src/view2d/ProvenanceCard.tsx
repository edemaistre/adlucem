import type { Entity } from '@adlucem/drawing';
import { useLocale, useT } from '../i18n/index.ts';
import { fmtNum } from '../state/format.ts';
import { entityLabel, kindLabel } from './provenanceLabel.ts';

/** Provenance of one drawing entity: the label the kernel attached and the quantities behind it. */
export function ProvenanceCard({ entity }: { entity: Entity }) {
  const t = useT();
  const locale = useLocale();
  const p = entity.provenance;
  const rows: [string, string, boolean?][] = [];
  rows.push([t('prov.layer'), t(`layer.${entity.layer}`)]);
  rows.push([t('prov.kind'), kindLabel(p.kind, t)]);
  if (p.family && p.family !== p.kind && locale === 'en') rows.push([t('prov.family'), p.family]);
  if (p.hourAngleDeg !== undefined) rows.push([t('prov.hourAngle'), `${fmtNum(locale, p.hourAngleDeg, 2)}°`, true]);
  if (p.declinationDeg !== undefined) rows.push([t('prov.declination'), `${fmtNum(locale, p.declinationDeg, 2)}°`, true]);
  if (p.dateIso) rows.push([t('prov.date'), p.dateIso, true]);
  if (p.timeBasis) rows.push([t('prov.timeBasis'), t(`basis.${p.timeBasis}`)]);
  if (p.reads) rows.push([t('prov.reads'), t(`prov.reads.${p.reads}`)]);
  if (p.azimuthDeg !== undefined) rows.push([t('prov.azimuth'), `${fmtNum(locale, p.azimuthDeg, 2, 0)}°`, true]);
  if (p.altitudeDeg !== undefined) rows.push([t('prov.altitude'), `${fmtNum(locale, p.altitudeDeg, 2, 0)}°`, true]);
  if (p.branch) rows.push([t('prov.branch'), locale === 'en' ? p.branch : t(`prov.branch.${p.branch}`)]);
  return (
    <div className="prov-card" role="status" data-testid="provenance">
      <strong>{entityLabel(entity, t, locale)}</strong>
      <dl>
        {rows.map(([k, v, mono]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className={mono ? 'gn-mono' : undefined}>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
