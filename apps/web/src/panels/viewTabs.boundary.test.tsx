// @vitest-environment jsdom
import { act, lazy } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDocument } from '@adlucem/document';
import { setLocale } from '../i18n/index.ts';
import { StoreProvider } from '../state/hooks.tsx';
import { AppStore } from '../state/store.ts';

const flag = vi.hoisted(() => ({ broken: true }));

// The 3D module is replaced by a component that fails while `flag.broken` is on, as a render error of the real one would.
vi.mock('../state/modules.ts', () => ({
  hasView3d: true,
  WatchPanel: null,
  View3D: lazy(async () => ({
    default: () => {
      if (flag.broken) throw new Error('render failure of the 3D view');
      return <p data-testid="fake-3d">3D drawn</p>;
    },
  })),
}));

const { ViewTabs } = await import('./ViewTabs.tsx');

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  setLocale('en', false);
  flag.broken = true;
  // jsdom has no WebGL: the view only needs to believe there is one.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({})) as unknown as HTMLCanvasElement['getContext']);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

async function mount(): Promise<AppStore> {
  const store = new AppStore(createDocument({ preset: 'horizontal', place: { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, elevationM: 200, timeZone: 'Europe/Paris' }, epochYear: 2026 }));
  store.setUi({ view: '3d' });
  await act(async () => root.render(<StoreProvider store={store}><ViewTabs /></StoreProvider>));
  await act(async () => undefined);
  return store;
}

describe('the 3D error boundary of the view tabs', () => {
  it('shows the message and the Reload button when the 3D view throws', async () => {
    await mount();
    const alert = host.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('The 3D view could not start');
    expect(host.querySelector('[data-testid="view3d-reload"]')).not.toBeNull();
  });

  it('draws the view again when the dial is edited and the cause is gone', async () => {
    const store = await mount();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    flag.broken = false;
    await act(async () => {
      store.set('place.latitudeDeg', 30);
    });
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector('[data-testid="fake-3d"]')).not.toBeNull();
  });

  it('keeps the message while the same dial is on screen, and shows it again if the next dial fails too', async () => {
    const store = await mount();
    await act(async () => store.scrubTo(Date.UTC(2026, 5, 21, 9, 0, 0)));
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    await act(async () => {
      store.set('place.latitudeDeg', 31);
    });
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
  });
});
