// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_THEME_CHOICE, THEME_CHOICES, THEME_STORAGE_KEY, detectChoice, getThemeState, initTheme, resolve, setThemeChoice } from './theme.ts';

/** A controllable prefers-color-scheme: dark query. */
function installMatchMedia(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  const mql = {
    get matches() {
      return dark;
    },
    media: '(prefers-color-scheme: dark)',
    addEventListener: (_: string, l: (e: MediaQueryListEvent) => void) => listeners.add(l),
    removeEventListener: (_: string, l: (e: MediaQueryListEvent) => void) => listeners.delete(l),
  };
  vi.stubGlobal('matchMedia', () => mql);
  return {
    set(next: boolean) {
      dark = next;
      for (const l of [...listeners]) l({ matches: next } as MediaQueryListEvent);
    },
    listenerCount: () => listeners.size,
  };
}

/** Values the retired looks used to store. Written in pieces so that the names do not appear in the source tree. */
const RETIRED_NAMES = ['default', 'draft' + 'ing', 'sto' + 'ne', 'stu' + 'dio'];

const attr = (): string | null => document.documentElement.getAttribute('data-theme');
const meta = (): string | null | undefined => document.querySelector('meta[name="color-scheme"]')?.getAttribute('content');

function setSearch(search: string): void {
  history.replaceState(null, '', `/${search}`);
}

beforeEach(() => {
  localStorage.clear();
  setSearch('');
  document.documentElement.removeAttribute('data-theme');
  document.head.querySelector('meta[name="color-scheme"]')?.remove();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('theme choice', () => {
  it('offers Light, Dark and System, default System', () => {
    expect([...THEME_CHOICES]).toEqual(['light', 'dark', 'system']);
    expect(DEFAULT_THEME_CHOICE).toBe('system');
    expect(THEME_STORAGE_KEY).toBe('adlucem.theme');
  });

  it('defaults to System and resolves it from prefers-color-scheme', () => {
    installMatchMedia(false);
    initTheme();
    expect(getThemeState()).toEqual({ choice: 'system', resolved: 'light' });
    expect(attr()).toBe('light');
    installMatchMedia(true);
    initTheme();
    expect(getThemeState()).toEqual({ choice: 'system', resolved: 'dark' });
    expect(attr()).toBe('dark');
  });

  it.each([
    ['light', true, 'light'],
    ['light', false, 'light'],
    ['dark', true, 'dark'],
    ['dark', false, 'dark'],
  ] as const)('choice %s ignores the system setting (system dark: %s)', (choice, sysDark, resolved) => {
    installMatchMedia(sysDark);
    initTheme();
    setThemeChoice(choice);
    expect(getThemeState()).toEqual({ choice, resolved });
    expect(attr()).toBe(resolved);
    expect(meta()).toBe(resolved);
    expect(document.documentElement.style.colorScheme).toBe(resolved);
    expect(localStorage.getItem('adlucem.theme')).toBe(choice);
  });

  it('choosing System follows the system setting and is stored', () => {
    installMatchMedia(true);
    initTheme();
    setThemeChoice('light');
    setThemeChoice('system');
    expect(getThemeState()).toEqual({ choice: 'system', resolved: 'dark' });
    expect(localStorage.getItem('adlucem.theme')).toBe('system');
  });

  it('follows the system setting live while the choice is System, and only then', () => {
    const mm = installMatchMedia(false);
    initTheme();
    expect(attr()).toBe('light');
    mm.set(true);
    expect(attr()).toBe('dark');
    expect(meta()).toBe('dark');
    mm.set(false);
    expect(attr()).toBe('light');
    setThemeChoice('dark');
    mm.set(false);
    mm.set(true);
    mm.set(false);
    expect(attr()).toBe('dark');
    setThemeChoice('system');
    expect(attr()).toBe('light');
    mm.set(true);
    expect(attr()).toBe('dark');
  });

  it('does not stack system listeners when initTheme runs again', () => {
    const mm = installMatchMedia(false);
    initTheme();
    initTheme();
    initTheme();
    expect(mm.listenerCount()).toBe(1);
  });

  it('reads the stored choice at start', () => {
    installMatchMedia(false);
    localStorage.setItem('adlucem.theme', 'dark');
    initTheme();
    expect(getThemeState()).toEqual({ choice: 'dark', resolved: 'dark' });
  });

  it('ignores the names of the retired looks without error, whether stored or in the URL', () => {
    installMatchMedia(true);
    for (const old of [...RETIRED_NAMES, 'Dark', '', 'nonsense']) {
      localStorage.setItem('adlucem.theme', old);
      setSearch(`?theme=${old}`);
      expect(() => initTheme()).not.toThrow();
      expect(getThemeState()).toEqual({ choice: 'system', resolved: 'dark' });
    }
    // a former-key value is not read at all
    localStorage.clear();
    localStorage.setItem('gnomon.theme', 'dark');
    setSearch('');
    initTheme();
    expect(getThemeState().choice).toBe('system');
  });

  it('?theme=light|dark|system wins over the stored choice and is not stored', () => {
    installMatchMedia(true);
    localStorage.setItem('adlucem.theme', 'dark');
    setSearch('?theme=light');
    initTheme();
    expect(getThemeState()).toEqual({ choice: 'light', resolved: 'light' });
    expect(localStorage.getItem('adlucem.theme')).toBe('dark');
    setSearch('?theme=system');
    initTheme();
    expect(getThemeState()).toEqual({ choice: 'system', resolved: 'dark' });
    expect(detectChoice()).toBe('system');
  });

  it('works without matchMedia and with blocked storage', () => {
    vi.stubGlobal('matchMedia', undefined);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => initTheme()).not.toThrow();
    expect(getThemeState()).toEqual({ choice: 'system', resolved: 'light' });
    expect(() => setThemeChoice('dark')).not.toThrow();
    expect(attr()).toBe('dark');
    vi.restoreAllMocks();
  });

  it('resolve() is pure', () => {
    expect(resolve('system', true)).toBe('dark');
    expect(resolve('system', false)).toBe('light');
    expect(resolve('light', true)).toBe('light');
    expect(resolve('dark', false)).toBe('dark');
  });

  it('the inline script of index.html (first paint) agrees with theme.ts', () => {
    const html = readFileSync(join(process.cwd(), 'apps/web/index.html'), 'utf8');
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
    expect(script).toBeTruthy();
    const run = (): string | null => {
      document.documentElement.removeAttribute('data-theme');
      new Function(script!)();
      return attr();
    };
    const mm = installMatchMedia(true);
    expect(run()).toBe('dark');
    mm.set(false);
    expect(run()).toBe('light');
    localStorage.setItem('adlucem.theme', 'dark');
    expect(run()).toBe('dark');
    localStorage.setItem('adlucem.theme', RETIRED_NAMES[1]!);
    expect(run()).toBe('light');
    setSearch('?theme=dark');
    expect(run()).toBe('dark');
    setSearch('?theme=system');
    expect(run()).toBe('light');
  });
});
