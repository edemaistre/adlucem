import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { decodeShare } from '@adlucem/document';
import { App } from './App.tsx';
import { BUILD } from './buildInfo.ts';
import { initI18n, setLocale, setRtl, registerCatalog } from './i18n/index.ts';
import { StoreProvider } from './state/hooks.tsx';
import { registerModuleCatalogs, registerOfflineIfAvailable } from './state/modules.ts';
import { AppStore } from './state/store.ts';
import { createLocalStorageAdapter } from './state/storage.ts';
import './theme.ts';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/components.css';
import './styles/app.css';
import './styles/shell.css';
import './styles/guided.css';
import './styles/dial.css';
import './styles/instruments.css';

initI18n();
document.documentElement.dataset['build'] = BUILD;
registerModuleCatalogs();

const store = new AppStore();
store.attachStorage(createLocalStorageAdapter());

// A share link carries the document in the URL fragment; it is decoded here and never sent anywhere.
const hash = location.hash;
if (/^#g\d+\./.test(hash)) {
  const res = decodeShare(hash);
  if (res.ok) {
    store.loadDocument(res.document, null);
    store.setUi({ mode: 'expert', notice: { kind: 'info', key: 'notice.shareLoaded' } });
  } else {
    // The kernel's message is English and technical; the notice says what to do instead.
    store.setUi({ notice: { kind: 'error', key: 'notice.shareFailed' } });
  }
  history.replaceState(null, '', location.pathname + location.search);
}

window.addEventListener('pagehide', () => store.flushAutosave());

if (new URLSearchParams(location.search).has('test')) {
  (window as unknown as Record<string, unknown>)['__adlucem'] = { store, setLocale, setRtl, registerCatalog };
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider store={store}>
      <App />
    </StoreProvider>
  </StrictMode>,
);

if (import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void registerOfflineIfAvailable();
  });
}
