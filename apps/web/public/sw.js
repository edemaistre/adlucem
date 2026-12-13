/*
 * AdLucem service worker. Plain JavaScript, no libraries.
 *
 * Precache: the production build lists its files in asset-manifest.json (written by vite.offline-plugin.ts). The worker
 * fetches that file at install time. Without it, the worker reads index.html and precaches the scripts, styles and icons that
 * page names. Anything else the page loads later is stored on first fetch, and the page can also send the list of the
 * resources it has loaded with {type: 'CACHE_URLS', urls}.
 *
 * Strategy: cache first for the app shell and every same-origin GET, navigation fallback to index.html, one versioned
 * cache per build ("adlucem-" plus the manifest hash), older caches deleted on activate.
 *
 * The pure helpers sit in the first block and are exported for unit tests (apps/web/src/modules/offline/sw.test.ts).
 */
/* global self, caches, fetch, Response, URL, module */
'use strict';

/** Replaced at build time by vite.offline-plugin.ts, so that sw.js changes byte for byte whenever the build changes. */
const BUILD_ID = '';

const CACHE_PREFIX = 'adlucem-';
const META_CACHE = 'adlucem-meta';
/** Caches written before the rename to AdLucem; deleted on activate. */
const LEGACY_PREFIX = 'gnomon-';
const META_KEY = '__current_cache__';
const MANIFEST_FILE = 'asset-manifest.json';
const NEVER_CACHE = new Set(['sw.js', 'asset-manifest.json']);

// ---------------------------------------------------------------- pure helpers

/** FNV-1a 32 bit hash of a string, as 8 hex digits. */
function hashString(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Name of the cache for a version string. */
function cacheNameFor(version) {
  return CACHE_PREFIX + String(version);
}

/** Version of a manifest: its own `version`, otherwise a hash of the sorted file list. */
function manifestVersion(manifest) {
  if (manifest && typeof manifest.version === 'string' && manifest.version !== '') return manifest.version;
  const files = manifest && Array.isArray(manifest.files) ? manifest.files.slice().sort() : [];
  return hashString(files.join('\n'));
}

/** Absolute same-origin URLs of the manifest files, with the scope root and index.html, without duplicates and without the worker itself. */
function manifestUrls(manifest, scope) {
  const base = new URL(scope);
  const out = new Set();
  out.add(base.href);
  const files = manifest && Array.isArray(manifest.files) ? manifest.files : [];
  for (const f of files) {
    if (typeof f !== 'string') continue;
    let u;
    try {
      u = new URL(f, base);
    } catch {
      continue;
    }
    if (u.origin !== base.origin) continue;
    const name = u.pathname.slice(base.pathname.length);
    if (NEVER_CACHE.has(name)) continue;
    u.hash = '';
    out.add(u.href);
  }
  out.add(new URL('index.html', base).href);
  return Array.from(out);
}

/** Same-origin URLs of the scripts, styles, module preloads, icons and manifest an HTML page refers to. */
function htmlAssetUrls(html, pageUrl) {
  const base = new URL(pageUrl);
  const out = new Set();
  const tag = /<(script|link)\b([^>]*)>/gi;
  let m;
  while ((m = tag.exec(html)) !== null) {
    const attrs = m[2];
    const kind = m[1].toLowerCase();
    const attr = kind === 'script' ? /\bsrc\s*=\s*["']([^"']+)["']/i : /\bhref\s*=\s*["']([^"']+)["']/i;
    const a = attr.exec(attrs);
    if (!a) continue;
    if (kind === 'link' && !/\brel\s*=\s*["'][^"']*\b(stylesheet|modulepreload|icon|manifest|preload|apple-touch-icon)\b/i.test(attrs)) continue;
    let u;
    try {
      u = new URL(a[1], base);
    } catch {
      continue;
    }
    if (u.origin !== base.origin) continue;
    u.hash = '';
    out.add(u.href);
  }
  return Array.from(out);
}

/** Caches of this application that are not the current one (the meta cache is kept). */
function staleCaches(names, current) {
  return names.filter((n) => n.indexOf(LEGACY_PREFIX) === 0 || (n.indexOf(CACHE_PREFIX) === 0 && n !== current && n !== META_CACHE));
}

/** Whether the worker answers this request at all: same-origin GET, not a range request, http or https. */
function shouldHandle(method, url, origin, hasRange) {
  if (method !== 'GET' || hasRange) return false;
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  if (u.origin !== origin) return false;
  return true;
}

/** Same-origin http(s) URLs out of an arbitrary list, without fragments or duplicates. */
function sameOriginUrls(urls, origin) {
  const out = new Set();
  for (const raw of Array.isArray(urls) ? urls : []) {
    if (typeof raw !== 'string') continue;
    let u;
    try {
      u = new URL(raw, origin);
    } catch {
      continue;
    }
    if (u.origin !== origin || (u.protocol !== 'http:' && u.protocol !== 'https:')) continue;
    u.hash = '';
    out.add(u.href);
  }
  return Array.from(out);
}

/** Cache-worthy response: complete, successful, same-origin. */
function isCacheable(status, type) {
  return status === 200 && (type === 'basic' || type === 'default');
}

const helpers = { hashString, cacheNameFor, manifestVersion, manifestUrls, htmlAssetUrls, staleCaches, shouldHandle, sameOriginUrls, isCacheable, CACHE_PREFIX, META_CACHE, MANIFEST_FILE };

if (typeof module !== 'undefined' && module.exports) module.exports = helpers;

// ---------------------------------------------------------------- worker

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function' && self.registration) {
  const scope = self.registration.scope;
  const indexUrl = new URL('index.html', scope).href;

  const currentCacheName = async () => {
    const meta = await caches.open(META_CACHE);
    const hit = await meta.match(META_KEY);
    return hit ? hit.text() : null;
  };

  const putAll = async (cache, urls) => {
    const results = await Promise.allSettled(
      urls.map(async (url) => {
        const res = await fetch(url, { cache: 'reload' });
        if (!isCacheable(res.status, res.type)) throw new Error('not cacheable: ' + url);
        await cache.put(url, res);
      }),
    );
    return results;
  };

  const precache = async () => {
    let version = BUILD_ID;
    let urls;
    try {
      const res = await fetch(new URL(MANIFEST_FILE, scope).href, { cache: 'no-store' });
      if (!res.ok) throw new Error('no manifest');
      const manifest = await res.json();
      urls = manifestUrls(manifest, scope);
      if (!version) version = manifestVersion(manifest);
    } catch {
      // No manifest (plugin not wired, or a dev server): read index.html and take what it names.
      const res = await fetch(indexUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error('index.html unavailable', { cause: res.status });
      const html = await res.text();
      urls = [scope, indexUrl].concat(htmlAssetUrls(html, indexUrl));
      for (const extra of ['manifest.webmanifest', 'icon.svg']) urls.push(new URL(extra, scope).href);
      urls = Array.from(new Set(urls));
      if (!version) version = hashString(html);
    }
    const name = cacheNameFor(version);
    const cache = await caches.open(name);
    const results = await putAll(cache, urls);
    // The shell must be there, or the install fails and the previous worker stays in charge.
    const shellOk = results.length > 0 && (await cache.match(indexUrl, { ignoreVary: true })) !== undefined;
    if (!shellOk) throw new Error('app shell not cached', { cause: results });
    const meta = await caches.open(META_CACHE);
    await meta.put(META_KEY, new Response(name));
  };

  self.addEventListener('install', (event) => {
    event.waitUntil(precache().then(() => self.skipWaiting()));
  });

  self.addEventListener('activate', (event) => {
    event.waitUntil(
      (async () => {
        const current = await currentCacheName();
        const names = await caches.keys();
        await Promise.all(staleCaches(names, current).map((n) => caches.delete(n)));
        await self.clients.claim();
      })(),
    );
  });

  const offlineResponse = () => new Response('Offline', { status: 503, statusText: 'Offline', headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

  const remember = async (request, response) => {
    if (!isCacheable(response.status, response.type)) return;
    const name = await currentCacheName();
    if (!name) return;
    const cache = await caches.open(name);
    await cache.put(request, response);
  };

  self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (!shouldHandle(request.method, request.url, self.location.origin, request.headers.has('range'))) return;
    event.respondWith(
      (async () => {
        if (request.mode === 'navigate') {
          const hit = (await caches.match(request, { ignoreSearch: true, ignoreVary: true })) || (await caches.match(indexUrl, { ignoreVary: true }));
          if (hit) return hit;
          try {
            return await fetch(request);
          } catch {
            return offlineResponse();
          }
        }
        // ignoreVary: module scripts are requested with an Origin header and the server answers "Vary: Origin".
        const hit = await caches.match(request, { ignoreVary: true });
        if (hit) return hit;
        try {
          const res = await fetch(request);
          event.waitUntil(remember(request, res.clone()));
          return res;
        } catch {
          return offlineResponse();
        }
      })(),
    );
  });

  self.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'SKIP_WAITING') {
      self.skipWaiting();
    } else if (data.type === 'CACHE_URLS') {
      const urls = sameOriginUrls(data.urls, self.location.origin);
      event.waitUntil(
        (async () => {
          const name = await currentCacheName();
          if (!name) return;
          const cache = await caches.open(name);
          const missing = [];
          for (const u of urls) if (!(await cache.match(u, { ignoreVary: true }))) missing.push(u);
          await putAll(cache, missing);
        })(),
      );
    }
  });
}
