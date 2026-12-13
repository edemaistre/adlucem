// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { gallery } from '@adlucem/document';
import { render } from '@adlucem/gnomonics';
import { StoreProvider } from '../state/hooks.tsx';
import { AppStore } from '../state/store.ts';
import { Dial2D } from './Dial2D.tsx';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * A closed polyline in the Drawing IR has an implicit last edge from its final point back to its first. The view must draw it:
 * a plain SVG polyline leaves that edge out (the plate then shows no border on one side).
 */
describe('closed polylines in the 2D view', () => {
  it.each(gallery.map((g) => g.id))('%s: every closed polyline of the IR is drawn as a closed shape', (id) => {
    const entry = gallery.find((g) => g.id === id)!;
    const ir = render(entry.document);
    const closedIds = ir.entities.filter((e) => e.type === 'polyline' && e.closed).map((e) => e.id);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const store = new AppStore(entry.document, Date.UTC(2026, 5, 21, 10, 0, 0));
    act(() => root.render(<StoreProvider store={store}><Dial2D /></StoreProvider>));
    for (const eid of closedIds) {
      const el = host.querySelector(`[data-testid=dial] [data-eid="${eid}"]`);
      expect(el, `entity ${eid}`).not.toBeNull();
      expect(el!.tagName.toLowerCase(), `entity ${eid}`).toBe('polygon');
    }
    // No closed entity is drawn as an open polyline.
    for (const eid of closedIds) expect(host.querySelector(`polyline[data-eid="${eid}"]`)).toBeNull();
    act(() => root.unmount());
    host.remove();
  });

  it('the cut outline of the default dial is closed in the IR (guards the premise of the test above)', () => {
    const ir = render(gallery[0]!.document);
    const cut = ir.entities.filter((e) => e.layer === 'cut' && e.type === 'polyline');
    expect(cut.length).toBeGreaterThan(0);
    expect(cut.every((e) => e.type === 'polyline' && e.closed === true)).toBe(true);
  });
});
