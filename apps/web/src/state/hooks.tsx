import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { getPath, type DialDocument } from '@adlucem/document';
import type { ShadowState } from '@adlucem/gnomonics';
import { AppStore, type RenderState, type TimeState, type UiState } from './store.ts';

const StoreContext = createContext<AppStore | null>(null);

export function StoreProvider({ store, children }: { store: AppStore; children: ReactNode }) {
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): AppStore {
  const s = useContext(StoreContext);
  if (!s) throw new Error('StoreProvider is missing');
  return s;
}

export function useDoc(): DialDocument {
  const s = useStore();
  return useSyncExternalStore(s.subscribe, () => s.getDocument());
}

/** A single value of the document: the component re-renders only when this value changes. */
export function useDocValue<T = unknown>(path: string): T | undefined {
  const s = useStore();
  return useSyncExternalStore(s.subscribe, () => getPath(s.getDocument(), path) as T | undefined);
}

export function useUi(): UiState {
  const s = useStore();
  return useSyncExternalStore(s.subscribeUi, () => s.getUi());
}

export function useTime(): TimeState {
  const s = useStore();
  return useSyncExternalStore(s.subscribeTime, () => s.getTime());
}

/** Drawing for the current document, notified at most once per animation frame. */
export function useRender(): RenderState {
  const s = useStore();
  return useSyncExternalStore(s.subscribeFrame, () => s.getRender());
}

/** Render result without frame coalescing (panels that need exact values). */
export function useRenderNow(): RenderState {
  const s = useStore();
  return useSyncExternalStore(s.subscribe, () => s.getRender());
}

function subscribeBoth(s: AppStore, l: () => void): () => void {
  const a = s.subscribe(l);
  const b = s.subscribeTime(l);
  return () => {
    a();
    b();
  };
}

export function useShadow(): ShadowState | null {
  const s = useStore();
  return useSyncExternalStore((l) => subscribeBoth(s, l), () => s.getShadow());
}

export function useCanUndoRedo(): { canUndo: boolean; canRedo: boolean } {
  const s = useStore();
  const rev = useSyncExternalStore(s.subscribe, () => s.revision);
  void rev;
  return { canUndo: s.canUndo, canRedo: s.canRedo };
}
