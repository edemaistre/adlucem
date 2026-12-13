// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDocument } from '@adlucem/document';
import { ToastProvider } from '../components/Toast.tsx';
import { setLocale } from '../i18n/index.ts';
import { StoreProvider, setExportDialogOpen, useExportDialog } from '../state/hooks.tsx';
import { AppStore } from '../state/store.ts';
import { MemoryStorage } from '../state/storage.ts';
import { dayBand, TimeBar } from './TimeBar.tsx';
import { ExpertPanel, ExpertRail, EXPERT_TABS } from './ExpertPanel.tsx';
import { TopBar } from './TopBar.tsx';
import { duplicate, keep, readLibrary, remove, rename, writeLibrary } from './documentLibrary.ts';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const place = { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' };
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

function mount(ui: React.ReactNode, instant = Date.UTC(2026, 5, 21, 10, 0, 0)): AppStore {
  const store = new AppStore(createDocument({ preset: 'horizontal', place, epochYear: 2026 }), instant);
  act(() => root.render(<StoreProvider store={store}><ToastProvider>{ui}</ToastProvider></StoreProvider>));
  return store;
}

describe('day band from the astronomy engine', () => {
  it('runs from sunrise to sunset of the date and place (Lyon, summer solstice, zone time)', () => {
    const b = dayBand('2026-06-21', 'Europe/Paris', 45.76, 4.84);
    expect(b.state).toBe('normal');
    expect(b.bands).toHaveLength(1);
    const [a, z] = b.bands[0]!;
    // Lyon on 21 June: sunrise about 05:48 and sunset about 21:34 local summer time
    expect(a * 24).toBeGreaterThan(5.6);
    expect(a * 24).toBeLessThan(6.1);
    expect(z * 24).toBeGreaterThan(21.4);
    expect(z * 24).toBeLessThan(21.8);
    expect(b.rise).toMatch(/^05:/);
  });
  it('is the whole day in polar summer and empty in polar winter', () => {
    expect(dayBand('2026-06-21', 'Europe/Oslo', 78, 15).bands).toEqual([[0, 1]]);
    expect(dayBand('2026-12-21', 'Europe/Oslo', 78, 15)).toMatchObject({ bands: [], state: 'polarNight' });
  });
  it('is drawn in the time bar for the current date', () => {
    mount(<TimeBar />);
    expect(host.querySelectorAll('.gn-daybar__band').length).toBe(1);
  });
});

describe('the rail', () => {
  it('has one button per section in the order of the former tabs, the current one carries aria-current', () => {
    const store = mount(<ExpertRail />);
    const buttons = [...host.querySelectorAll('button.gn-railitem')];
    expect(buttons.map((b) => b.getAttribute('data-testid'))).toEqual(EXPERT_TABS.map((t) => `rail-${t}`));
    expect(buttons.filter((b) => b.getAttribute('aria-current') === 'true')).toHaveLength(1);
    expect(buttons[0]!.getAttribute('aria-current')).toBe('true');
    act(() => (buttons[2] as HTMLButtonElement).click());
    expect(store.getUi().expertTab).toBe('outline');
    expect(host.querySelector('[data-testid=rail-outline]')!.getAttribute('aria-current')).toBe('true');
  });
  it('arrow keys move to the next section', () => {
    const store = mount(<ExpertRail />);
    const first = host.querySelector('[data-testid=rail-place]') as HTMLButtonElement;
    act(() => { first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
    expect(store.getUi().expertTab).toBe('plane');
  });
});

describe('the panel', () => {
  it('has a title, a hint, a footer with the summary in figures and the next section', () => {
    const store = mount(<ExpertPanel />);
    expect(host.querySelector('h2')!.textContent).toBe('Place');
    expect(host.querySelector('[data-testid=panel-summary]')!.textContent).toBe('45.76° N, 4.84° E');
    expect(host.querySelector('[data-testid=panel-foot] button')!.textContent).toBe('Next: Wall');
    act(() => store.setUi({ expertTab: 'layout' }));
    expect(host.querySelector('[data-testid=panel-foot] button')!.textContent).toBe('Export');
    act(() => store.setUi({ expertTab: 'instruments' }));
    expect(host.querySelector('[data-testid=panel-foot]')).toBeNull();
  });
  it('folds the long explanation of the declination group into a Learn more disclosure', () => {
    const store = mount(<ExpertPanel />);
    act(() => store.setUi({ expertTab: 'lines' }));
    const more = host.querySelector('details.gn-more')!;
    expect(more.querySelector('summary')!.textContent).toBe('Learn more');
    expect(more.hasAttribute('open')).toBe(false);
  });
});

describe('the top bar', () => {
  it('has the dial menu (current dial and its actions, My dials, new, files, delete), icon buttons with names, one primary button', () => {
    const store = mount(<TopBar />);
    act(() => store.setUi({ mode: 'expert' }));
    const docBtn = host.querySelector('[data-testid=document-menu]') as HTMLButtonElement;
    expect(docBtn.getAttribute('aria-haspopup')).toBe('dialog');
    expect(docBtn.textContent).toContain('Lyon');
    act(() => docBtn.click());
    const panel = host.querySelector('[role=dialog]')!;
    expect(panel.getAttribute('aria-label')).toBe('Document menu');
    for (const id of ['menu-current', 'menu-rename', 'menu-duplicate', 'menu-export', 'menu-share', 'menu-new', 'open-documents', 'menu-delete']) expect(panel.querySelector(`[data-testid=${id}]`), id).not.toBeNull();
    expect(panel.textContent).toContain('Saved automatically in this browser');
    expect(panel.textContent).toContain('My dials');
    act(() => (panel.querySelector('[data-testid=open-documents]') as HTMLButtonElement).click());
    expect(store.getUi().dialog).toBe('documents');
    expect(host.querySelector('[role=dialog]')).toBeNull();
    expect(host.querySelector('[data-testid=undo]')!.getAttribute('aria-label')).toBe('Undo');
    expect(host.querySelector('[data-testid=redo]')!.getAttribute('aria-label')).toBe('Redo');
    expect(host.querySelectorAll('.gn-btn--primary')).toHaveLength(1);
  });
  it('the account menu (top right) holds language, theme, data and erase, and says there is no sign-in', () => {
    const store = mount(<TopBar />);
    const btn = host.querySelector('[data-testid=account-menu]') as HTMLButtonElement;
    expect(btn.getAttribute('aria-label')).toBe('Settings and data');
    act(() => btn.click());
    const panel = host.querySelector('[role=dialog]')!;
    expect(panel.textContent).toContain('Local profile');
    expect(panel.textContent).toContain('No account needed');
    for (const id of ['locale-en', 'locale-fr', 'theme-light', 'theme-dark', 'theme-system', 'account-files', 'open-about', 'menu-erase']) expect(panel.querySelector(`[data-testid=${id}]`), id).not.toBeNull();
    act(() => (panel.querySelector('[data-testid=menu-erase]') as HTMLButtonElement).click());
    expect(store.getUi().dialog).toBe('erase');
  });
  it('Export is primary in Expert, secondary in Guided', () => {
    const store = mount(<TopBar />);
    act(() => store.setUi({ mode: 'expert' }));
    const exp = (): Element => host.querySelector('[data-testid=open-export]')!;
    expect(exp().className).toContain('gn-btn--primary');
    act(() => store.setUi({ mode: 'guided', step: 2 }));
    expect(exp().className).not.toContain('gn-btn--primary');
    // the last Guided step carries its own primary (Download PDF), so the top bar button stays secondary there: one primary per window
    act(() => store.setUi({ step: 6 }));
    expect(exp().className).not.toContain('gn-btn--primary');
  });
  it('the theme setting offers Light, Dark and System, one on', () => {
    mount(<TopBar />);
    act(() => (host.querySelector('[data-testid=account-menu]') as HTMLButtonElement).click());
    const opts = ['light', 'dark', 'system'].map((c) => host.querySelector(`[data-testid=theme-${c}]`) as HTMLButtonElement);
    expect(opts.map((o) => o.textContent)).toEqual(['Light', 'Dark', 'System']);
    expect(opts.filter((o) => o.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
  });
  it('the Export button opens the export dialog (shared state read by App)', () => {
    function Probe() {
      return <span data-testid="probe">{String(useExportDialog().open)}</span>;
    }
    const store = mount(<><TopBar /><Probe /></>);
    expect(host.querySelector('[data-testid=probe]')!.textContent).toBe('false');
    act(() => (host.querySelector('[data-testid=open-export]') as HTMLButtonElement).click());
    expect(host.querySelector('[data-testid=probe]')!.textContent).toBe('true');
    act(() => setExportDialogOpen(store, false));
    expect(host.querySelector('[data-testid=probe]')!.textContent).toBe('false');
  });
});

describe('the kept documents', () => {
  it('keeps, renames, duplicates and deletes copies, and refuses nothing silently', () => {
    const storage = new MemoryStorage();
    const doc = createDocument({ preset: 'horizontal', place, epochYear: 2026 });
    let list = keep(readLibrary(storage), doc, 'First', 1000);
    expect(writeLibrary(storage, list)).toBe(true);
    expect(readLibrary(storage)).toHaveLength(1);
    list = rename(list, list[0]!.id, 'Renamed');
    expect(list[0]!.name).toBe('Renamed');
    expect(JSON.parse(list[0]!.json).meta.title).toBe('Renamed');
    list = duplicate(list, list[0]!.id, 'Renamed (copy)', 2000);
    expect(list.map((d) => d.name)).toEqual(['Renamed', 'Renamed (copy)']);
    expect(new Set(list.map((d) => d.id)).size).toBe(2);
    list = remove(list, list[0]!.id);
    expect(list.map((d) => d.name)).toEqual(['Renamed (copy)']);
  });
  it('reports a refused write', () => {
    const refusing = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => undefined };
    expect(writeLibrary(refusing, [])).toBe(false);
  });
  it('ignores damaged storage', () => {
    const storage = new MemoryStorage();
    storage.setItem('adlucem.library.v1', '{not json');
    expect(readLibrary(storage)).toEqual([]);
  });
});
