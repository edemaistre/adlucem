// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gallery } from '@adlucem/document';
import { StoreProvider } from '../state/hooks.tsx';
import { AppStore } from '../state/store.ts';
import { Dial2D } from './Dial2D.tsx';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function p95(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]!;
}

let host: HTMLElement;
let root: Root;
beforeAll(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
});
afterAll(() => {
  act(() => root?.unmount());
  host.remove();
});

describe('drag redraw: real kernel render plus real React commit', () => {
  const cases: { id: string; path: string; from: number; to: number }[] = [
    { id: 'horizontal-lyon', path: 'caster.nodusAlongStyleMm', from: 60, to: 140 },
    { id: 'declining-wall-analemmas-lyon', path: 'plane.normalAzimuthDeg', from: 190, to: 250 },
    { id: 'civil-time-dst-wall-lyon', path: 'place.latitudeDeg', from: 40, to: 50 },
    { id: 'horizontal-quito', path: 'outline.widthMm', from: 200, to: 320 },
  ];
  it.each(cases)('$id: 95th percentile of $path drag is at most 20 ms', ({ id, path, from, to }) => {
    const entry = gallery.find((g) => g.id === id)!;
    const store = new AppStore(entry.document, Date.UTC(2026, 5, 21, 10, 0, 0));
    root = createRoot(host);
    act(() => root.render(<StoreProvider store={store}><Dial2D /></StoreProvider>));
    expect(host.querySelectorAll('[data-testid=dial] polyline').length).toBeGreaterThan(5);
    const N = 160;
    const times: number[] = [];
    for (let i = 0; i < N; i++) {
      const v = from + ((to - from) * i) / (N - 1);
      const t0 = performance.now();
      act(() => {
        const r = store.set(path, v, { coalesceKey: 'drag' });
        if (!r.ok) throw new Error(r.error);
        store.flushFrame();
      });
      times.push(performance.now() - t0);
    }
    const measured = times.slice(20);
    const worst = p95(measured);
    console.info(`[perf] ${id} ${path}: p50 ${p95(measured.slice().sort((a, b) => a - b).slice(0, Math.ceil(measured.length / 2))).toFixed(2)} ms, p95 ${worst.toFixed(2)} ms over ${measured.length} drags (jsdom, real render and commit)`);
    expect(worst).toBeLessThanOrEqual(20);
    act(() => root.unmount());
    host.replaceChildren();
  });

  it('a redraw reflects the dragged value in the DOM', () => {
    const entry = gallery.find((g) => g.id === 'horizontal-lyon')!;
    const store = new AppStore(entry.document);
    root = createRoot(host);
    act(() => root.render(<StoreProvider store={store}><Dial2D /></StoreProvider>));
    const before = host.querySelector('[data-testid=dial]')!.innerHTML;
    act(() => {
      store.set('outline.widthMm', 250, { coalesceKey: 'd' });
      store.flushFrame();
    });
    expect(host.querySelector('[data-testid=dial]')!.innerHTML).not.toBe(before);
    act(() => root.unmount());
    host.replaceChildren();
  });
});
