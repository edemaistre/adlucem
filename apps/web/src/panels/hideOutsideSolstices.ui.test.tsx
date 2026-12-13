// @vitest-environment jsdom
/** The option "Hide hour lines outside the solstice lines" (lines.hours.hideOutsideSolstices) in the Guided flow and the Expert panel. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDocument } from '@adlucem/document';
import { setLocale } from '../i18n/index.ts';
import { pseudoize } from '../i18n/pseudo.ts';
import { StoreProvider } from '../state/hooks.tsx';
import { AppStore } from '../state/store.ts';
import { ExpertPanel } from './ExpertPanel.tsx';
import { GuidedFlow } from './GuidedFlow.tsx';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const place = { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' };
const PATH = 'lines.hours.hideOutsideSolstices';

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  setLocale('en', false);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  setLocale('en', false);
});
function mount(ui: React.ReactNode): AppStore {
  const store = new AppStore(createDocument({ preset: 'horizontal', place, epochYear: 2026 }), Date.UTC(2026, 5, 21, 10, 0, 0));
  act(() => root.render(<StoreProvider store={store}>{ui}</StoreProvider>));
  return store;
}
const box = (): HTMLInputElement | null => host.querySelector<HTMLInputElement>(`input[data-path="${PATH}"]`);
const hourLine = (store: AppStore, id: string): number => {
  const e = store.getRender().ir.entities.find((x) => x.id === id);
  if (!e || e.type !== 'polyline') throw new Error(`no polyline ${id}`);
  const a = e.points[0]!, b = e.points[e.points.length - 1]!;
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
};

describe.each([
  ['Guided flow, step 4 (Lines)', <GuidedFlow />, (s: AppStore) => s.setUi({ step: 3 })],
  ['Expert panel, Lines tab', <ExpertPanel />, (s: AppStore) => s.setUi({ mode: 'expert', expertTab: 'lines' })],
] as const)('%s', (_name, ui, open) => {
  it('shows the check box, off by default, with its one line help', () => {
    const store = mount(ui);
    act(() => open(store));
    const b = box();
    expect(b).not.toBeNull();
    expect(b!.type).toBe('checkbox');
    expect(b!.checked).toBe(false);
    expect(b!.closest('label, div')!.textContent).toContain('Hide hour lines outside the solstice lines');
    expect(host.textContent).toContain('Each hour line stops at the summer and winter solstice curves');
    expect(getComputedStyle(b!).display).not.toBe('none');
  });
  it('toggles the document value, on and off, and Undo reverts it', () => {
    const store = mount(ui);
    act(() => open(store));
    expect(store.getDocument().lines.hours.hideOutsideSolstices).toBeUndefined();
    act(() => box()!.click());
    expect(store.getDocument().lines.hours.hideOutsideSolstices).toBe(true);
    expect(box()!.checked).toBe(true);
    act(() => box()!.click());
    expect(store.getDocument().lines.hours.hideOutsideSolstices).toBe(false);
    act(() => { store.undo(); });
    expect(store.getDocument().lines.hours.hideOutsideSolstices).toBe(true);
  });
  it('changes the drawing: the noon line gets shorter, and longer again when it is switched off', () => {
    const store = mount(ui);
    act(() => open(store));
    const full = hourLine(store, 'hour-12:00');
    act(() => box()!.click());
    const cut = hourLine(store, 'hour-12:00');
    expect(cut).toBeLessThan(full - 1);
    act(() => box()!.click());
    expect(hourLine(store, 'hour-12:00')).toBeCloseTo(full, 9);
  });
  it('stays enabled when the declination (solstice) lines are not shown: the cut is geometric', () => {
    const store = mount(ui);
    act(() => { store.set('lines.declination.enabled', false); open(store); });
    expect(box()!.disabled).toBe(false);
    act(() => box()!.click());
    expect(store.getDocument().lines.hours.hideOutsideSolstices).toBe(true);
  });
  it('speaks French and the pseudo-locale', () => {
    const store = mount(ui);
    act(() => open(store));
    act(() => setLocale('fr', false));
    expect(host.textContent).toContain('Masquer les lignes horaires au-delà des lignes de solstice');
    expect(host.textContent).toContain('Chaque ligne horaire s\'arrête aux courbes des solstices');
    act(() => setLocale('en-XA', false));
    expect(host.textContent).toContain(pseudoize('Hide hour lines outside the solstice lines'));
    expect(host.textContent).toContain(pseudoize('Each hour line stops at the summer and winter solstice curves, even when those curves are not drawn.'));
  });
});
