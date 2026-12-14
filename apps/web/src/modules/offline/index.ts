/**
 * Offline use. registerOffline() registers /sw.js (see public/sw.js) in the production build and hands it the list of the
 * resources the page has already loaded, so that lazy chunks are available offline even without a precache manifest.
 */
import type { CatalogFragment } from '../types.ts';

export type OfflineResult = 'registered' | 'unsupported' | 'failed';

export interface RegisterOfflineOptions {
  /** Register in development too. Default false: a service worker in front of a dev server hides edits. */
  force?: boolean;
  /** URL of the worker. Default: BASE_URL + 'sw.js'. */
  scriptUrl?: string;
}

/** Same-origin URLs of the resources the page has loaded, plus the page itself. */
export function loadedResourceUrls(): string[] {
  const origin = location.origin;
  const urls = new Set<string>([location.origin + location.pathname]);
  for (const e of performance.getEntriesByType('resource')) {
    try {
      const u = new URL(e.name);
      if (u.origin === origin) urls.add(u.href);
    } catch {
      // not a URL: ignore
    }
  }
  return [...urls];
}

export async function registerOffline(options: RegisterOfflineOptions = {}): Promise<OfflineResult> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return 'unsupported';
  if (!import.meta.env.PROD && !options.force) return 'unsupported';
  try {
    const base = import.meta.env.BASE_URL || '/';
    const reg = await navigator.serviceWorker.register(options.scriptUrl ?? `${base}sw.js`, { scope: base });
    const ready = await navigator.serviceWorker.ready;
    const target = ready.active ?? reg.active;
    target?.postMessage({ type: 'CACHE_URLS', urls: loadedResourceUrls() });
    return 'registered';
  } catch {
    return 'failed';
  }
}

/** Strings for a status line, if the shell wants to show one. */
export const offlineCatalog: CatalogFragment = {
  en: {
    'offline.ready': 'Available offline: this page is stored on this device.',
    'offline.unsupported': 'Offline use is not available in this browser.',
  },
  es: {
    'offline.ready': 'Disponible sin conexión: esta página está guardada en este dispositivo.',
    'offline.unsupported': 'El uso sin conexión no está disponible en este navegador.',
  },
  fr: {
    'offline.ready': 'Disponible hors connexion : cette page est enregistrée sur cet appareil.',
    'offline.unsupported': 'L’usage hors connexion n’est pas disponible dans ce navigateur.',
  },
  de: {
    'offline.ready': 'Offline verfügbar: Diese Seite ist auf diesem Gerät gespeichert.',
    'offline.unsupported': 'Die Offline-Nutzung ist in diesem Browser nicht verfügbar.',
  },
  it: {
    'offline.ready': 'Disponibile offline: questa pagina è salvata su questo dispositivo.',
    'offline.unsupported': 'L’uso offline non è disponibile in questo browser.',
  },
};
