// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createDocument } from '@adlucem/document';
import { View3D } from './View3D.tsx';
import { view3dCatalog } from './catalog.ts';
import { translatorFor } from '../types.ts';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const doc = createDocument({ preset: 'horizontal', place: { latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' }, epochYear: 2026 });
let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

async function mount(lang: 'en' | 'fr', instantMs: number): Promise<HTMLElement> {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<View3D doc={doc} instantMs={instantMs} t={translatorFor(view3dCatalog, lang)} />);
  });
  return host;
}

describe('View3D without WebGL (jsdom has no canvas context)', () => {
  it('shows a status message instead of a blank canvas, in English', async () => {
    const el = await mount('en', Date.UTC(2026, 5, 21, 10, 0, 0));
    const fb = el.querySelector('[data-testid="view3d-fallback"]')!;
    expect(fb).not.toBeNull();
    expect(fb.getAttribute('role')).toBe('status');
    expect(fb.textContent).toBe(view3dCatalog.en['view3d.noWebgl']);
    expect(el.querySelector('canvas')).toBeNull();
    expect(el.querySelector('[data-testid="view3d"]')!.getAttribute('data-status')).toBe('unavailable');
  });

  it('shows the message in French and still describes the Sun and the shadow in text', async () => {
    const el = await mount('fr', Date.UTC(2026, 5, 21, 10, 0, 0));
    expect(el.querySelector('[role="status"]')!.textContent).toBe(view3dCatalog.fr['view3d.noWebgl']);
    expect(el.querySelector('[data-testid="view3d-state"]')!.textContent).toContain('L’ombre du nodus tombe à');
  });

  it('says there is no shadow at night', async () => {
    const el = await mount('en', Date.UTC(2026, 5, 21, 0, 30, 0));
    expect(el.querySelector('[data-testid="view3d-state"]')!.textContent).toContain('below the horizon');
  });
});

describe('view3dCatalog', () => {
  it('has the same keys and placeholders in English and French, and no em dash', () => {
    expect(Object.keys(view3dCatalog.fr).sort()).toEqual(Object.keys(view3dCatalog.en).sort());
    expect(Object.keys(view3dCatalog.es).sort()).toEqual(Object.keys(view3dCatalog.en).sort());
    expect(Object.keys(view3dCatalog.de).sort()).toEqual(Object.keys(view3dCatalog.en).sort());
    expect(Object.keys(view3dCatalog.it).sort()).toEqual(Object.keys(view3dCatalog.en).sort());
    const ph = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
    for (const k of Object.keys(view3dCatalog.en)) {
      expect(ph(view3dCatalog.fr[k]!), k).toEqual(ph(view3dCatalog.en[k]!));
      expect(ph(view3dCatalog.es[k]!), k).toEqual(ph(view3dCatalog.en[k]!));
      expect(ph(view3dCatalog.de[k]!), k).toEqual(ph(view3dCatalog.en[k]!));
      expect(ph(view3dCatalog.it[k]!), k).toEqual(ph(view3dCatalog.en[k]!));
      expect(view3dCatalog.en[k]! + view3dCatalog.fr[k]! + view3dCatalog.es[k]! + view3dCatalog.de[k]! + view3dCatalog.it[k]!).not.toContain('—');
    }
  });
});
