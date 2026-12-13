// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDocument } from '@adlucem/document';
import { setLocale } from '../i18n/index.ts';
import { StoreProvider } from '../state/hooks.tsx';
import { AppStore } from '../state/store.ts';
import { GuidedFlow } from './GuidedFlow.tsx';
import { NoticeBar } from './Notice.tsx';
import { OrientationPanel } from './OrientationPanel.tsx';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const place = { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' };
const SUMMER = Date.UTC(2026, 5, 21, 10, 0, 0);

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
function mount(ui: React.ReactNode, preset: 'horizontal' | 'verticalDeclining' = 'horizontal'): AppStore {
  const store = new AppStore(createDocument({ preset, place, epochYear: 2026 }), SUMMER);
  act(() => root.render(<StoreProvider store={store}>{ui}</StoreProvider>));
  return store;
}

describe('guided layout', () => {
  it('has the steps, the form and the preview; the current step carries aria-current and the done ones a check', () => {
    const store = mount(<GuidedFlow />);
    act(() => store.setUi({ step: 2 }));
    const steps = [...host.querySelectorAll<HTMLButtonElement>('.gn-step')];
    expect(steps).toHaveLength(7);
    expect(steps[2]!.getAttribute('aria-current')).toBe('step');
    expect(steps.filter((s) => s.classList.contains('is-done'))).toHaveLength(2);
    expect(steps[0]!.querySelector('svg')).not.toBeNull();
    expect(host.querySelector('[data-testid=step-title] .gn-title')!.textContent).toBe('What size and shape should the plate be?');
    expect(host.querySelector('.gn-guided__preview')).not.toBeNull();
  });
  it('every step is clickable, Back is secondary and Continue is the one primary button', () => {
    const store = mount(<GuidedFlow />);
    act(() => (host.querySelector('[data-testid=step-lines]') as HTMLButtonElement).click());
    expect(store.getUi().step).toBe(3);
    expect(host.querySelector('[data-testid=step-back]')!.className).toContain('gn-btn--secondary');
    expect(host.querySelector('.gn-guided__foot .gn-btn--primary')).toBe(host.querySelector('[data-testid=step-next]'));
    expect(host.querySelector('[data-testid=step-next]')!.textContent).toContain('Gnomon');
  });
  it('exposes mode and guidedLast on the root element, and removes them on unmount', () => {
    const store = mount(<GuidedFlow />);
    const d = document.documentElement.dataset;
    expect(d['mode']).toBe('guided');
    expect(d['guidedLast']).toBe('false');
    act(() => store.setUi({ step: 6 }));
    expect(d['guidedLast']).toBe('true');
    act(() => root.unmount());
    expect(d['mode']).toBeUndefined();
    expect(d['guidedLast']).toBeUndefined();
    root = createRoot(host);
  });
  it('the preview card states the watch and dial times and Why this gap? opens the Dial and watch view', () => {
    const store = mount(<GuidedFlow />);
    const s = host.querySelector('[data-testid=gap-sentence]')!;
    expect(s.textContent).toBe('At 12:00 on your watch, the dial reads 10:09.'.replace('10:09', s.querySelectorAll('.gn-mono')[1]!.textContent!));
    expect(s.querySelectorAll('.gn-mono')).toHaveLength(2);
    act(() => (host.querySelector('[data-testid=why-gap]') as HTMLButtonElement).click());
    expect(store.getUi().view).toBe('watch');
    act(() => setLocale('fr', false));
    expect(host.querySelector('[data-testid=gap-sentence]')!.textContent).toMatch(/^À 12:00 à votre montre, le cadran indique /);
  });
  it('the day slider moves the shadow through the day', () => {
    const store = mount(<GuidedFlow />);
    const slider = host.querySelector('#time-slider') as HTMLInputElement;
    expect(slider.value).toBe('720');
    const before = store.getTime().instantMs;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      set.call(slider, '840');
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(store.getTime().instantMs - before).toBe(2 * 3600_000);
  });
  it('the wall step keeps real radio inputs inside the choice cards', () => {
    const store = mount(<GuidedFlow />);
    act(() => store.setUi({ step: 1 }));
    const r = host.querySelector('[data-testid=preset-verticalDirect]') as HTMLInputElement;
    expect(r.type).toBe('radio');
    act(() => r.click());
    expect(store.getUi().presetId).toBe('verticalDirect');
  });
});

describe('orientation panel', () => {
  it('shows the compass and the result, and asks each value once: direction by the chosen convention, one tilt', () => {
    mount(<OrientationPanel showRotation={false} />, 'verticalDeclining');
    expect(host.querySelector('svg.topview')).not.toBeNull();
    expect(host.querySelectorAll('.gn-readout .gn-mono, .gn-readout').length).toBeGreaterThan(2);
    expect(host.querySelector('[data-testid=open-solver]')!.textContent).toBe('Find my wall orientation');
    const pathsOf = (): string[] => [...host.querySelectorAll('.gn-orient input[type=text]')].map((i) => i.id.split('-')[0]!);
    // Compass bearing by default: one direction field and one tilt field, no second convention and no reclination field.
    expect(host.querySelectorAll('.gn-orient input[type=text]')).toHaveLength(2);
    expect(host.querySelector('input[id^="decl-"]')).toBeNull();
    expect(host.querySelector('input[id^="recl-"]')).toBeNull();
    const before = pathsOf();
    act(() => (host.querySelector('[data-testid=orient-method-declination]') as HTMLButtonElement).click());
    // Declination method: the declination field replaces the bearing field, still two fields in all.
    expect(host.querySelectorAll('.gn-orient input[type=text]')).toHaveLength(2);
    expect(host.querySelector('input[id^="decl-"]')).not.toBeNull();
    expect(host.querySelector('input[id^="recl-"]')).toBeNull();
    expect(pathsOf()).not.toEqual(before);
  });
});

describe('notice', () => {
  it('is a gn-callout with an alert role for errors and a status role otherwise, and can be dismissed', () => {
    const store = mount(<NoticeBar />);
    act(() => store.notify({ kind: 'error', key: 'notice.shareFailed' }));
    const n = host.querySelector('[data-testid=notice]')!;
    expect(n.getAttribute('role')).toBe('alert');
    expect(n.querySelector('.gn-callout.gn-callout--error')).not.toBeNull();
    act(() => store.notify({ kind: 'info', key: 'notice.shareLoaded' }));
    expect(host.querySelector('[data-testid=notice]')!.getAttribute('role')).toBe('status');
    act(() => (host.querySelector('[data-testid=notice] button') as HTMLButtonElement).click());
    expect(host.querySelector('[data-testid=notice]')).toBeNull();
  });
});
