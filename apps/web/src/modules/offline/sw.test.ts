import { describe, expect, it } from 'vitest';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildAssetManifest, writeOfflineFiles } from '../../../vite.offline-plugin.ts';

/** Scratch space inside the repository (git-ignored), so tests never write outside the project folder. */
function scratchRoot(): string {
  const dir = join(process.cwd(), '.cache', 'test-tmp');
  mkdirSync(dir, { recursive: true });
  return dir;
}

interface Helpers {
  hashString(s: string): string;
  cacheNameFor(v: string): string;
  manifestVersion(m: unknown): string;
  manifestUrls(m: unknown, scope: string): string[];
  htmlAssetUrls(html: string, page: string): string[];
  staleCaches(names: string[], current: string | null): string[];
  shouldHandle(method: string, url: string, origin: string, hasRange: boolean): boolean;
  sameOriginUrls(urls: unknown, origin: string): string[];
  isCacheable(status: number, type: string): boolean;
}

const swSource = readFileSync(new URL('../../../public/sw.js', import.meta.url), 'utf8');
function loadHelpers(): Helpers {
  const module = { exports: {} as unknown };
  new Function('module', swSource)(module);
  return module.exports as Helpers;
}
const h = loadHelpers();
const SCOPE = 'http://127.0.0.1:4173/';

describe('sw.js pure helpers', () => {
  it('does not start a worker when loaded as a module', () => {
    expect(typeof h.hashString).toBe('function');
  });

  it('hashes deterministically and names the cache from the version', () => {
    expect(h.hashString('abc')).toBe(h.hashString('abc'));
    expect(h.hashString('abc')).not.toBe(h.hashString('abd'));
    expect(h.hashString('')).toBe('811c9dc5');
    expect(h.cacheNameFor('v1')).toBe('adlucem-v1');
  });

  it('takes the version from the manifest, else from the sorted file list', () => {
    expect(h.manifestVersion({ version: 'abc123', files: [] })).toBe('abc123');
    expect(h.manifestVersion({ files: ['b', 'a'] })).toBe(h.manifestVersion({ files: ['a', 'b'] }));
    expect(h.manifestVersion({ files: ['a'] })).not.toBe(h.manifestVersion({ files: ['a', 'b'] }));
  });

  it('lists manifest files as absolute same-origin URLs with the scope root and index.html, without the worker', () => {
    const urls = h.manifestUrls({ files: ['index.html', 'assets/app-1.js', 'sw.js', 'asset-manifest.json', 'https://evil.example/x.js', 'icon.svg', 'assets/app-1.js'] }, SCOPE);
    expect(urls).toContain(SCOPE);
    expect(urls).toContain(`${SCOPE}index.html`);
    expect(urls).toContain(`${SCOPE}assets/app-1.js`);
    expect(urls).toContain(`${SCOPE}icon.svg`);
    expect(urls.some((u) => u.endsWith('sw.js') || u.endsWith('asset-manifest.json') || u.includes('evil'))).toBe(false);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('respects a sub-path scope', () => {
    const urls = h.manifestUrls({ files: ['assets/a.js'] }, 'http://x.test/adlucem/');
    expect(urls).toContain('http://x.test/adlucem/assets/a.js');
    expect(urls).toContain('http://x.test/adlucem/index.html');
  });

  it('finds scripts, styles, preloads and icons in index.html, same-origin only', () => {
    const html = `<!doctype html><link rel="icon" href="/icon.svg"><link rel="manifest" href="manifest.webmanifest">
      <link rel="stylesheet" crossorigin href="/assets/index-AB.css"><script type="module" crossorigin src="/assets/index-AB.js"></script>
      <link rel="modulepreload" href="/assets/vendor.js"><script src="https://cdn.example/x.js"></script><link rel="canonical" href="/x">`;
    const urls = h.htmlAssetUrls(html, `${SCOPE}index.html`);
    expect(urls.sort()).toEqual([`${SCOPE}assets/index-AB.css`, `${SCOPE}assets/index-AB.js`, `${SCOPE}assets/vendor.js`, `${SCOPE}icon.svg`, `${SCOPE}manifest.webmanifest`].sort());
  });

  it('deletes only older caches of this application and keeps the current and the meta cache', () => {
    expect(h.staleCaches(['adlucem-old', 'adlucem-new', 'adlucem-meta', 'other-app', 'workbox-x'], 'adlucem-new')).toEqual(['adlucem-old']);
    expect(h.staleCaches(['adlucem-a'], null)).toEqual(['adlucem-a']);
  });

  it('also deletes the caches written under the former name Gnomon, meta cache included', () => {
    expect(h.staleCaches(['gnomon-v1', 'gnomon-meta', 'adlucem-new', 'adlucem-meta'], 'adlucem-new')).toEqual(['gnomon-v1', 'gnomon-meta']);
  });

  it('answers only same-origin GET requests that are not range requests', () => {
    const o = 'http://127.0.0.1:4173';
    expect(h.shouldHandle('GET', `${o}/a.js`, o, false)).toBe(true);
    expect(h.shouldHandle('POST', `${o}/a`, o, false)).toBe(false);
    expect(h.shouldHandle('GET', 'https://cdn.example/a.js', o, false)).toBe(false);
    expect(h.shouldHandle('GET', `${o}/video.mp4`, o, true)).toBe(false);
    expect(h.shouldHandle('GET', 'chrome-extension://abc/x', o, false)).toBe(false);
    expect(h.shouldHandle('GET', 'not a url', o, false)).toBe(false);
  });

  it('filters message URLs to same-origin http(s) and strips fragments', () => {
    const o = 'http://127.0.0.1:4173';
    expect(h.sameOriginUrls([`${o}/a.js#x`, '/b.css', 'https://evil.example/c.js', 'data:text/plain,1', 7, `${o}/a.js`], o).sort()).toEqual([`${o}/a.js`, `${o}/b.css`]);
    expect(h.sameOriginUrls('nope', o)).toEqual([]);
  });

  it('caches only complete same-origin 200 responses', () => {
    expect(h.isCacheable(200, 'basic')).toBe(true);
    expect(h.isCacheable(206, 'basic')).toBe(false);
    expect(h.isCacheable(404, 'basic')).toBe(false);
    expect(h.isCacheable(200, 'opaque')).toBe(false);
  });
});

describe('vite.offline-plugin', () => {
  function fixture(): string {
    const dir = mkdtempSync(join(scratchRoot(), 'adlucem-offline-'));
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<html></html>');
    writeFileSync(join(dir, 'assets', 'app.js'), 'console.log(1)');
    writeFileSync(join(dir, 'assets', 'app.js.map'), '{}');
    writeFileSync(join(dir, 'icon.svg'), '<svg/>');
    writeFileSync(join(dir, 'sw.js'), "const BUILD_ID = '';\n");
    return dir;
  }

  it('lists the built files without the worker, the manifest and source maps', () => {
    const m = buildAssetManifest(fixture());
    expect(m.files).toEqual(['assets/app.js', 'icon.svg', 'index.html']);
    expect(m.version).toMatch(/^[0-9a-f]{12}$/);
  });

  it('changes the version when a file changes and is stable otherwise', () => {
    const dir = fixture();
    const a = buildAssetManifest(dir).version;
    expect(buildAssetManifest(dir).version).toBe(a);
    writeFileSync(join(dir, 'assets', 'app.js'), 'console.log(2)');
    expect(buildAssetManifest(dir).version).not.toBe(a);
  });

  it('writes asset-manifest.json and stamps the version into sw.js', () => {
    const dir = fixture();
    const m = writeOfflineFiles(dir);
    const written = JSON.parse(readFileSync(join(dir, 'asset-manifest.json'), 'utf8')) as { version: string; files: string[] };
    expect(written).toEqual(m);
    expect(readFileSync(join(dir, 'sw.js'), 'utf8')).toBe(`const BUILD_ID = '${m.version}';\n`);
    // A second run on the same output is stable: the worker is excluded from the hash, so the version does not move.
    expect(writeOfflineFiles(dir).version).toBe(m.version);
  });
});
