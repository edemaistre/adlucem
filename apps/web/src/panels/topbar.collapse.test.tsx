// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDocument } from '@adlucem/document';
import { ToastProvider } from '../components/Toast.tsx';
import { setLocale } from '../i18n/index.ts';
import { StoreProvider } from '../state/hooks.tsx';
import { AppStore } from '../state/store.ts';
import { TopBar } from './TopBar.tsx';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  setLocale('en', false);
});

/** New dial, Save and Share lose their text under a width breakpoint (shell.css): the name must then still come from aria-label. */
describe('top bar buttons that collapse to an icon on narrow windows', () => {
  for (const [lang, names] of [['en', { 'new-dial': 'New dial', 'save-dial': 'Save', share: 'Share' }], ['fr', { 'new-dial': 'Nouveau', 'save-dial': 'Enregistrer', share: 'Partager' }]] as const) {
    it(`keeps an accessible name and a hideable text span (${lang})`, () => {
      setLocale(lang, false);
      const store = new AppStore(createDocument({ preset: 'horizontal', place: { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, elevationM: 200, timeZone: 'Europe/Paris' }, epochYear: 2026 }));
      act(() => root.render(<StoreProvider store={store}><ToastProvider><TopBar /></ToastProvider></StoreProvider>));
      for (const [id, name] of Object.entries(names)) {
        const b = host.querySelector(`[data-testid="${id}"]`);
        expect(b?.getAttribute('aria-label')).toBe(name);
        expect(b?.classList.contains('gn-topbar__collapse')).toBe(true);
        expect(b?.querySelector('.gn-topbar__label')?.textContent).toBe(name);
      }
    });
  }
});
