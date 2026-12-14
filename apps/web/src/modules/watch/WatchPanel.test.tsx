import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createDocument } from '@adlucem/document';
import { WatchPanel } from './WatchPanel.tsx';
import { watchCatalog } from './catalog.ts';
import { explainWatchDifference } from './explain.ts';
import { translatorFor } from '../types.ts';

const doc = createDocument({ preset: 'horizontal', place: { latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' }, epochYear: 2026 });
const instant = Date.UTC(2026, 5, 21, 10, 0, 0);

describe('WatchPanel', () => {
  for (const lang of ['en', 'fr', 'es', 'de', 'it'] as const) {
    it(`renders the contributions and sentences in ${lang}`, () => {
      const html = renderToStaticMarkup(<WatchPanel doc={doc} instantMs={instant} t={translatorFor(watchCatalog, lang)} />);
      const e = explainWatchDifference(doc, instant);
      expect(html).toContain('data-testid="watch-panel"');
      expect(html).toContain(e.civilClockTime.text);
      expect(html).toContain(e.apparentTime.text);
      for (const p of e.parts) expect(html).toContain(`data-part="${p.kind}"`);
      expect(html).toContain('role="img"');
      expect(html).not.toMatch(/\{\w+\}/); // no placeholder left unresolved
      expect(html).not.toMatch(/watch\.[a-zA-Z]+\./); // no raw key
      expect(html).not.toContain('—');
    });
  }

  it('June in Lyon: daylight saving and longitude both make the watch read later, one sentence each (Lyon lies west of its zone meridian)', () => {
    const e = explainWatchDifference(doc, instant);
    expect(e.parts.find((p) => p.kind === 'daylightSaving')!.seconds).toBe(3600);
    const html = renderToStaticMarkup(<WatchPanel doc={doc} instantMs={instant} t={translatorFor(watchCatalog, 'en')} />);
    expect(html).toContain('Daylight saving time is in force');
    expect(html).toContain('degrees west of the meridian');
  });
});

describe('watchCatalog', () => {
  it('has the same keys in English and French, all non-empty, without em dashes', () => {
    const en = Object.keys(watchCatalog.en).sort();
    const fr = Object.keys(watchCatalog.fr).sort();
    expect(fr).toEqual(en);
    expect(Object.keys(watchCatalog.es).sort()).toEqual(en);
    expect(Object.keys(watchCatalog.de).sort()).toEqual(en);
    expect(Object.keys(watchCatalog.it).sort()).toEqual(en);
    for (const lang of ['en', 'fr', 'es', 'de', 'it'] as const) {
      for (const [k, v] of Object.entries(watchCatalog[lang])) {
        expect(v.length, k).toBeGreaterThan(0);
        expect(v, k).not.toContain('—');
      }
    }
  });

  it('has a sentence for every explanation key the explainer can produce, with the same placeholders in both languages', () => {
    const keys = [
      'watch.part.equationOfTime.dialLater', 'watch.part.equationOfTime.dialEarlier', 'watch.part.equationOfTime.none',
      'watch.part.longitude.dialLater', 'watch.part.longitude.dialEarlier', 'watch.part.longitude.none',
      'watch.part.daylightSaving.on', 'watch.part.daylightSaving.off', 'watch.part.zoneOffsetRounding.some',
    ];
    const ph = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
    for (const k of keys) {
      expect(watchCatalog.en[k], k).toBeDefined();
      expect(ph(watchCatalog.fr[k]!), k).toEqual(ph(watchCatalog.en[k]!));
      expect(ph(watchCatalog.es[k]!), k).toEqual(ph(watchCatalog.en[k]!));
      expect(ph(watchCatalog.de[k]!), k).toEqual(ph(watchCatalog.en[k]!));
      expect(ph(watchCatalog.it[k]!), k).toEqual(ph(watchCatalog.en[k]!));
    }
  });
});
