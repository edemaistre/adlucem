// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createDocument } from '@adlucem/document';
import { view3dCatalog } from './catalog.ts';
import { translatorFor } from '../types.ts';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// A WebGL context and three.js do not exist in jsdom: a stand-in engine records what the view asks of it.
const calls = vi.hoisted(() => ({ hidden: [] as string[][], scenes: 0, disposed: 0 }));
vi.mock('./webgl.ts', () => ({ webglAvailable: () => true }));
vi.mock('./engine.ts', () => ({
  createEngine: () => ({
    canvas: document.createElement('canvas'),
    setScene: () => void calls.scenes++,
    setMarkers: () => undefined,
    setHiddenLayers: (l: string[]) => void calls.hidden.push([...l]),
    refreshTheme: () => undefined,
    resetView: () => undefined,
    rotate: () => undefined,
    zoom: () => undefined,
    project: () => ({ x: 0, y: 0 }),
    renderNow: () => undefined,
    dispose: () => void calls.disposed++,
  }),
}));
const { View3D } = await import('./View3D.tsx');

const doc = createDocument({ preset: 'horizontal', place: { latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' }, epochYear: 2026 });
let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  document.documentElement.lang = '';
  calls.hidden.length = 0;
});

async function mount(lang: 'en' | 'fr', instantMs: number, hiddenLayers?: string[]): Promise<HTMLElement> {
  document.documentElement.lang = lang;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<View3D doc={doc} instantMs={instantMs} t={translatorFor(view3dCatalog, lang)} {...(hiddenLayers ? { hiddenLayers } : {})} />);
  });
  await act(async () => {
    await Promise.resolve();
  });
  return host;
}
const LIT = Date.UTC(2026, 5, 21, 10, 0, 0);

describe('the caption of the 3D view', () => {
  it('lives inside the stage, as label and value pairs, so that it is never cut below the view', async () => {
    const el = await mount('en', LIT);
    const stage = el.querySelector('.v3d-stage')!;
    const caption = stage.querySelector('[data-testid="view3d-caption"]');
    expect(caption).not.toBeNull();
    expect(el.querySelector('.v3d-info')).toBeNull();
    const pairs = [...caption!.querySelectorAll('.gn-readout')].map((r) => [r.querySelector('dt')!.textContent, r.querySelector('dd')!.textContent]);
    expect(pairs.map((p) => p[0])).toEqual(['Sun altitude', 'Azimuth', 'Shadow x', 'Shadow y']);
    expect(pairs[0]![1]).toMatch(/^\d+\.\d°$/);
    expect(pairs[2]![1]).toMatch(/^-?[\d,]+\.\d mm$/);
    for (const r of caption!.querySelectorAll('.gn-readout dd')) expect(r.classList.contains('gn-mono')).toBe(true);
  });

  it('keeps the sentence for screen readers as a polite live region and the test id of the old caption', async () => {
    const el = await mount('en', LIT);
    const s = el.querySelector('[data-testid="view3d-state"]')!;
    expect(s.getAttribute('aria-live')).toBe('polite');
    expect(s.textContent).toContain('The shadow of the nodus falls at');
    // The pairs repeat the same numbers visually; assistive technology reads the sentence only.
    expect(el.querySelector('[data-testid="view3d-readouts"]')!.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('.v3d-stage')!.getAttribute('aria-describedby')).toBe(el.querySelector('[data-testid="view3d-help"]')!.id);
  });

  it('puts the keyboard help behind a toggle that opens and closes it, and Escape closes it', async () => {
    const el = await mount('en', LIT);
    const btn = el.querySelector<HTMLButtonElement>('[data-testid="view3d-help-toggle"]')!;
    const help = el.querySelector<HTMLElement>('[data-testid="view3d-help"]')!;
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(help.hidden).toBe(true);
    expect(btn.getAttribute('aria-controls')).toBe(help.id);
    await act(async () => btn.click());
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(help.hidden).toBe(false);
    expect(help.textContent).toContain(view3dCatalog.en['view3d.help']);
    await act(async () => {
      el.querySelector('.v3d-stage')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(help.hidden).toBe(true);
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });

  it('formats the numbers for the interface language (decimal comma in French) and says why there is no shadow', async () => {
    const fr = await mount('fr', LIT);
    const vals = [...fr.querySelectorAll('.gn-readout dd')].map((d) => d.textContent ?? '');
    expect(vals[0]).toMatch(/^\d+,\d°$/);
    expect(fr.querySelector('[data-testid="view3d-state"]')!.textContent).toMatch(/à \d+,\d degrés/);
    act(() => root?.unmount());
    fr.remove();
    const night = await mount('en', Date.UTC(2026, 5, 21, 0, 30, 0));
    expect(night.querySelector('[data-testid="view3d-readouts"]')!.getAttribute('data-kind')).toBe('night');
    expect(night.querySelector('[data-testid="view3d-readouts"]')!.textContent).toContain('Sun below the horizon');
    expect(night.querySelector('[data-testid="view3d-readouts"] dd')!.textContent).toMatch(/^-\d+\.\d°$/);
  });

  it('passes the layers hidden in 2D to the engine, and again when they change', async () => {
    await mount('en', LIT, ['text']);
    expect(calls.hidden.at(-1)).toEqual(['text']);
    await act(async () => {
      root!.render(<View3D doc={doc} instantMs={LIT} t={translatorFor(view3dCatalog, 'en')} hiddenLayers={['text', 'declination']} />);
    });
    expect(calls.hidden.at(-1)).toEqual(['text', 'declination']);
  });
});
