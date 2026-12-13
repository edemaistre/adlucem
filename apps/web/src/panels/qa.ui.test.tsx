// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDocument, type DialDocument } from '@adlucem/document';
import { setLocale } from '../i18n/index.ts';
import { StoreProvider } from '../state/hooks.tsx';
import { AppStore } from '../state/store.ts';
import { Dial2D } from '../view2d/Dial2D.tsx';
import { ExportsPanel } from './ExportsPanel.tsx';
import { GuidedFlow } from './GuidedFlow.tsx';
import { TimeBar } from './TimeBar.tsx';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const place = { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' };
const SUMMER = Date.UTC(2026, 5, 21, 10, 0, 0);
const NIGHT = Date.UTC(2026, 5, 21, 23, 30, 0);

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

function mount(doc: DialDocument, ui: React.ReactNode, instant = SUMMER): AppStore {
  const store = new AppStore(doc, instant);
  act(() => root.render(<StoreProvider store={store}>{ui}</StoreProvider>));
  return store;
}

describe('start screen', () => {
  it('step 1 says what the app does and offers the shortest path to the last step', () => {
    const store = mount(createDocument({ preset: 'horizontal', place, epochYear: 2026 }), <GuidedFlow />);
    const welcome = host.querySelector('[data-testid=welcome]')!;
    expect(welcome.textContent).toMatch(/sundial/i);
    expect(welcome.textContent).toMatch(/true size/i);
    act(() => (host.querySelector('[data-testid=skip-to-export]') as HTMLButtonElement).click());
    expect(store.getUi().step).toBe(6);
    expect(host.querySelector('[data-testid=welcome]')).toBeNull();
  });
  it('the shortcut button name does not collide with the names of the other buttons', () => {
    mount(createDocument({ preset: 'horizontal', place, epochYear: 2026 }), <GuidedFlow />);
    const names = [...host.querySelectorAll('button')].map((b) => (b.textContent ?? '').trim().toLowerCase());
    const skip = (host.querySelector('[data-testid=skip-to-export]')!.textContent ?? '').trim().toLowerCase();
    for (const other of ['now', 'export', 'next', 'back', 'place', 'lines', 'preview']) expect(skip.includes(other), `"${skip}" contains "${other}"`).toBe(false);
    expect(names.length).toBeGreaterThan(8);
  });
  it('the gnomon step explains the nodus in plain words, in both languages', () => {
    const store = mount(createDocument({ preset: 'horizontal', place, epochYear: 2026 }), <GuidedFlow />);
    act(() => store.setUi({ step: 4 }));
    expect(host.querySelector('.step-intro')!.textContent).toMatch(/nodus is its tip/);
    act(() => setLocale('fr', false));
    expect(host.querySelector('.step-intro')!.textContent).toMatch(/nodus en est la pointe/);
  });
  it('the preview step shows the watch reading of the zone, daylight saving included, with French decimals', () => {
    const store = mount(createDocument({ preset: 'horizontal', place, epochYear: 2026 }), <GuidedFlow />);
    act(() => store.setUi({ step: 5 }));
    expect(host.textContent).toMatch(/a watch there reads about 12:00/);
    act(() => setLocale('fr', false));
    expect(host.textContent).toMatch(/latitude 45,76, longitude 4,84/);
    expect(host.textContent).toMatch(/environ 12:00/);
  });
});

describe('time readout', () => {
  it('shows the watch time when summer time makes it differ from civil time, and hides the row otherwise', () => {
    mount(createDocument({ preset: 'horizontal', place, epochYear: 2026 }), <TimeBar />);
    expect(host.querySelector('[data-testid=t-civil]')!.textContent).toBe('11:00:00');
    expect(host.querySelector('[data-testid=t-watch]')!.textContent).toBe('12:00:00');
    act(() => root.unmount());
    root = createRoot(host);
    mount(createDocument({ preset: 'horizontal', place, epochYear: 2026 }), <TimeBar />, Date.UTC(2026, 0, 15, 11, 0, 0));
    expect(host.querySelector('[data-testid=t-watch]')).toBeNull();
    expect(host.querySelector('[data-testid=t-civil]')!.textContent).toBe('12:00:00');
  });
  it('says the sun is below the horizon at night, not only that it is off the surface', () => {
    mount(createDocument({ preset: 'horizontal', place, epochYear: 2026 }), <TimeBar />, NIGHT);
    expect(host.querySelector('[data-testid=readout]')!.textContent).toMatch(/below the horizon/);
  });
});

describe('dial drawing', () => {
  it('numerals carry a halo in the paper colour so hour lines do not run through them (d-text class, stroke painted under the fill)', () => {
    mount(createDocument({ preset: 'horizontal', place, epochYear: 2026 }), <Dial2D />);
    const text = host.querySelector('[data-testid=dial] text')!;
    expect(text.getAttribute('paint-order')).toBe('stroke');
    expect(text.getAttribute('class')).toContain('d-text');
    // The halo colour and width are in the d-text class (stroke var(--paper), .444 em): the markup carries no literal colour.
    expect(text.getAttribute('stroke')).toBeNull();
  });
  it('analemmas are drawn in a different pattern from the declination lines, and the legend shows a swatch for each layer', () => {
    const doc = createDocument({ preset: 'horizontal', place, epochYear: 2026 });
    doc.lines.analemmas.enabled = true;
    mount(doc, <Dial2D />);
    const cls = (sel: string): string => host.querySelector(`[data-testid=dial] ${sel}`)!.getAttribute('class')!;
    const analemma = cls('[data-eid^=analemma]');
    const decl = cls('[data-eid^=decl-]');
    expect(analemma).not.toBe(decl);
    expect(analemma).toContain('dial-analemma');
    expect(decl).not.toContain('dial-analemma');
    expect(host.querySelectorAll('.dial-layers-list .gn-toggle .gn-sw').length).toBeGreaterThanOrEqual(6);
  });
  it('a dial with no centre explains why the hour lines are parallel', () => {
    mount(createDocument({ preset: 'polar', place, epochYear: 2026 }), <Dial2D />);
    expect(host.querySelector('[data-testid=no-centre-note]')!.textContent).toMatch(/no centre/);
    act(() => root.unmount());
    root = createRoot(host);
    mount(createDocument({ preset: 'horizontal', place, epochYear: 2026 }), <Dial2D />);
    expect(host.querySelector('[data-testid=no-centre-note]')).toBeNull();
  });
});

describe('export sheet statement', () => {
  it('says "one sheet" for a small dial and counts sheets for a large one, in English and French', () => {
    mount(createDocument({ preset: 'horizontal', place, epochYear: 2026, sizeMm: 120 }), <ExportsPanel />);
    const text = (): string => host.querySelector('[data-testid=scale-statement]')!.textContent ?? '';
    expect(text()).toMatch(/fits on one sheet of (A4|Letter)/);
    expect(text()).not.toMatch(/1 sheets/);
    act(() => setLocale('fr', false));
    expect(text()).toMatch(/tient sur une seule feuille/);
    act(() => root.unmount());
    root = createRoot(host);
    setLocale('en', false);
    mount(createDocument({ preset: 'horizontal', place, epochYear: 2026, sizeMm: 600 }), <ExportsPanel />);
    expect(text()).toMatch(/needs \d+ sheets \(\d+ across, \d+ down\)/);
  });
});
