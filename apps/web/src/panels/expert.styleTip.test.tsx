// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDocument, type DialDocument } from '@adlucem/document';
import { setLocale } from '../i18n/index.ts';
import { StoreProvider } from '../state/hooks.tsx';
import { AppStore } from '../state/store.ts';
import { ExpertPanel } from './ExpertPanel.tsx';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
});

function polar(): DialDocument {
  return createDocument({ preset: 'polar', place: { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, elevationM: 200, timeZone: 'Europe/Paris' }, epochYear: 2026 });
}

function mount(doc: DialDocument): AppStore {
  const store = new AppStore(doc);
  act(() => root.render(<StoreProvider store={store}><ExpertPanel /></StoreProvider>));
  act(() => store.setUi({ expertTab: 'caster' }));
  return store;
}

const style = (store: AppStore): { nodusAlongStyleMm: number; lengthMm?: number; thicknessMm?: number } => {
  const c = store.getDocument().caster;
  if (c.kind !== 'polarStyle') throw new Error('not a polar style');
  return c;
};

function range(label: string): HTMLInputElement {
  const el = host.querySelector<HTMLInputElement>(`input[type="range"][aria-label^="${label}"]`);
  if (!el) throw new Error(`no slider ${label}`);
  return el;
}
function setRange(el: HTMLInputElement, value: number): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(el, String(value));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
function tipBox(): HTMLInputElement {
  const el = host.querySelector<HTMLInputElement>('input[type="checkbox"][data-path="caster.lengthMm"]');
  if (!el) throw new Error('no tip check box');
  return el;
}

describe('style length, style thickness and the tip at the nodus (polar style)', () => {
  it('has a slider for the style length and one for the style thickness, and they edit the document', () => {
    const store = mount(polar());
    expect(style(store).lengthMm).toBeUndefined();
    const len = range('Style length');
    const thick = range('Style thickness');
    expect(Number(thick.min)).toBeGreaterThan(0);
    expect(Number(thick.max)).toBeLessThanOrEqual(50);
    setRange(len, 140);
    expect(style(store).lengthMm).toBe(140);
    setRange(thick, 6);
    expect(style(store).thicknessMm).toBe(6);
  });

  it('checking the option sets lengthMm to the nodus distance, and the two stay equal when the nodus slider moves', () => {
    const store = mount(polar());
    const nodus = style(store).nodusAlongStyleMm;
    expect(tipBox().checked).toBe(false);
    act(() => tipBox().click());
    expect(style(store).lengthMm).toBe(nodus);
    expect(tipBox().checked).toBe(true);
    for (const v of [40, 120, 75]) {
      setRange(range('Nodus distance along the style'), v);
      expect(style(store).nodusAlongStyleMm).toBe(v);
      expect(style(store).lengthMm).toBe(v);
      expect(tipBox().checked).toBe(true);
    }
  });

  it('moving the nodus is one Undo step that restores both values together', () => {
    const store = mount(polar());
    act(() => tipBox().click());
    const before = style(store).nodusAlongStyleMm;
    setRange(range('Nodus distance along the style'), 33);
    expect(style(store)).toMatchObject({ nodusAlongStyleMm: 33, lengthMm: 33 });
    act(() => {
      store.undo();
    });
    expect(style(store)).toMatchObject({ nodusAlongStyleMm: before, lengthMm: before });
    expect(tipBox().checked).toBe(true);
  });

  it('unchecking removes lengthMm; the nodus slider then leaves no length behind', () => {
    const store = mount(polar());
    act(() => tipBox().click());
    expect(style(store).lengthMm).toBeDefined();
    act(() => tipBox().click());
    expect('lengthMm' in store.getDocument().caster).toBe(false);
    setRange(range('Nodus distance along the style'), 60);
    expect(style(store).nodusAlongStyleMm).toBe(60);
    expect('lengthMm' in store.getDocument().caster).toBe(false);
  });

  it('a style length typed apart from the nodus switches the option off and the nodus slider no longer drags it', () => {
    const store = mount(polar());
    act(() => tipBox().click());
    setRange(range('Style length'), 200);
    expect(tipBox().checked).toBe(false);
    setRange(range('Nodus distance along the style'), 50);
    expect(style(store)).toMatchObject({ nodusAlongStyleMm: 50, lengthMm: 200 });
  });
});
