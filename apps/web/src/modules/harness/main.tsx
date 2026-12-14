/** Stand-alone page for checking the modules in a browser (not part of the application build). Query: theme (light|dark), preset, lat, lon, zone, t (ISO UTC), lang, markers, panel (view3d|watch|both). */
import { createRoot } from 'react-dom/client';
import '../../styles/fonts.css';
import '../../styles/tokens.css';
import '../../styles/components.css';
import '../../styles/dial.css';
import { createDocument, type PresetId } from '@adlucem/document';
import { View3D, sceneDescription } from '../view3d/index.ts';
import { view3dCatalog } from '../view3d/catalog.ts';
import { WatchPanel } from '../watch/index.ts';
import { watchCatalog } from '../watch/catalog.ts';
import { translatorFor, type Language } from '../types.ts';

const q = new URLSearchParams(location.search);
const langParam = q.get('lang');
const lang: Language = langParam === 'fr' || langParam === 'es' || langParam === 'de' || langParam === 'it' ? langParam : 'en';
const doc = createDocument({
  preset: (q.get('preset') ?? 'horizontal') as PresetId,
  place: { name: q.get('name') ?? 'Lyon', latitudeDeg: Number(q.get('lat') ?? 45.76), longitudeDeg: Number(q.get('lon') ?? 4.84), timeZone: q.get('zone') ?? 'Europe/Paris' },
  epochYear: 2026,
  ...(q.has('dec') ? { wallDeclinationDeg: Number(q.get('dec')) } : {}),
});
if (q.get('lines') === '0') {
  doc.lines.hours.enabled = false;
  doc.lines.declination.enabled = false;
}
const instantMs = Date.parse(q.get('t') ?? '2026-06-21T10:00:00Z');
const panel = q.get('panel') ?? 'both';
const merged = { en: { ...view3dCatalog.en, ...watchCatalog.en }, fr: { ...view3dCatalog.fr, ...watchCatalog.fr }, es: { ...view3dCatalog.es, ...watchCatalog.es }, de: { ...view3dCatalog.de, ...watchCatalog.de }, it: { ...view3dCatalog.it, ...watchCatalog.it } };
const t = translatorFor(merged, lang);
document.documentElement.lang = lang;
document.documentElement.dataset['theme'] = q.get('theme') === 'dark' ? 'dark' : 'light';
(window as unknown as Record<string, unknown>)['__doc'] = doc;
(window as unknown as Record<string, unknown>)['__scene'] = sceneDescription(doc, instantMs);

createRoot(document.getElementById('root')!).render(
  <main style={{ padding: 16, maxInlineSize: 900 }}>
    {panel !== 'watch' ? <View3D doc={doc} instantMs={instantMs} t={t} markers={q.get('markers') !== '0'} /> : null}
    {panel !== 'view3d' ? <WatchPanel doc={doc} instantMs={instantMs} t={t} /> : null}
  </main>,
);
