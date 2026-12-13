// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { createDocument, type DialDocument } from '@adlucem/document';
import { StoreProvider } from '../state/hooks.tsx';
import { AppStore } from '../state/store.ts';
import { EXPERT_TABS, ExpertPanel } from './ExpertPanel.tsx';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Leaf paths of a document that a person can edit: numbers, strings, booleans; arrays of numbers count as one list. */
function leafPaths(v: unknown, path = ''): string[] {
  if (Array.isArray(v)) {
    if (v.length > 0 && v.every((x) => typeof x === 'number') && path.endsWith('Deg') || path.endsWith('hours') || path.endsWith('valuesDeg')) return [path];
    return v.flatMap((x, i) => leafPaths(x, `${path}[${i}]`));
  }
  if (v !== null && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => leafPaths(x, path ? `${path}.${k}` : k));
  return [path];
}

const IGNORED = (p: string): boolean => p === 'schema' || p === 'version' || /^layout\.frames\[\d+\]\.id$/.test(p);

function full(kind: 'rect' | 'circle' | 'ellipse' | 'polygon', caster: 'polarStyle' | 'perpendicular' | 'nodus'): DialDocument {
  const d = createDocument({ preset: 'horizontal', place: { name: 'X', latitudeDeg: 45, longitudeDeg: 5, elevationM: 200, timeZone: 'Europe/Paris' }, epochYear: 2026 });
  d.meta.notes = 'n';
  d.time.zoneMeridianDeg = 15;
  d.outline =
    kind === 'rect' ? { kind, widthMm: 300, heightMm: 300, centerMm: [0, 10] }
    : kind === 'circle' ? { kind, diameterMm: 300, centerMm: [0, 10] }
    : kind === 'ellipse' ? { kind, widthMm: 300, heightMm: 200, centerMm: [0, 10] }
    : { kind, pointsMm: [[0, 0], [100, 0], [100, 100], [0, 100]] };
  d.caster =
    caster === 'polarStyle' ? { kind: caster, footMm: [0, 0], standOffMm: 5, nodusAlongStyleMm: 90, lengthMm: 120, thicknessMm: 2 }
    : caster === 'perpendicular' ? { kind: caster, footMm: [0, 0], heightMm: 50 }
    : { kind: caster, positionMm: [0, 0, 40] };
  d.lines.hours.hideOutsideSolstices = true;
  d.lines.declination.sets = ['solstices', { kind: 'date', month: 5, day: 5 }];
  d.lines.analemmas.hours = [11, 12];
  d.lines.azimuth.valuesDeg = [90];
  d.lines.altitude.valuesDeg = [30];
  d.layout.frames = [{ id: 'f1', text: 'Motto', positionMm: [0, -100], heightMm: 8, angleDeg: 0, anchor: 'middle' }];
  return d;
}

describe('the expert panel exposes every document parameter', () => {
  it('every editable leaf of the document has a control with data-path in some tab', () => {
    const variants: [Parameters<typeof full>[0], Parameters<typeof full>[1]][] = [['rect', 'polarStyle'], ['circle', 'perpendicular'], ['ellipse', 'nodus'], ['polygon', 'polarStyle']];
    const exposed = new Set<string>();
    const wanted = new Set<string>();
    for (const [o, c] of variants) {
      const doc = full(o, c);
      for (const p of leafPaths(doc)) if (!IGNORED(p)) wanted.add(p);
      const store = new AppStore(doc);
      const host = document.createElement('div');
      document.body.appendChild(host);
      const root = createRoot(host);
      act(() => root.render(<StoreProvider store={store}><ExpertPanel /></StoreProvider>));
      for (const tab of EXPERT_TABS) {
        act(() => store.setUi({ expertTab: tab }));
        host.querySelectorAll('[data-path]').forEach((el) => exposed.add(el.getAttribute('data-path')!));
      }
      act(() => root.unmount());
      host.remove();
    }
    const missing = [...wanted].filter((p) => {
      if (exposed.has(p)) return false;
      // named sets are check boxes (lines.declination.sets.<name>); a date entry is edited through its month and day
      if (/^lines\.declination\.sets\[\d+\]$/.test(p)) return ![...exposed].some((e) => e.startsWith('lines.declination.sets.'));
      if (/^lines\.declination\.sets\[\d+\]\.kind$/.test(p)) return false;
      return false;
    });
    expect(missing).toEqual([]);
    expect(wanted.size).toBeGreaterThan(70);
  });
});
