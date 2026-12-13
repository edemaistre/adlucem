import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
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

// ---- Export dialog: open from the top bar, the Layout footer or the guided flow ----

interface ExportDialogState {
  open: boolean;
  subs: Set<() => void>;
}
const exportStates = new WeakMap<AppStore, ExportDialogState>();
function exportState(s: AppStore): ExportDialogState {
  let st = exportStates.get(s);
  if (!st) {
    st = { open: false, subs: new Set() };
    exportStates.set(s, st);
  }
  return st;
}

/** Opens or closes the Export dialog hosted by App. Kept next to the store, not in it: the dialog is a view, not document state. */
export function setExportDialogOpen(s: AppStore, open: boolean): void {
  const st = exportState(s);
  if (st.open === open) return;
  st.open = open;
  for (const l of [...st.subs]) l();
}

export function useExportDialog(): { open: boolean; setOpen: (open: boolean) => void } {
  const s = useStore();
  const st = exportState(s);
  const open = useSyncExternalStore(
    (l) => {
      st.subs.add(l);
      return () => st.subs.delete(l);
    },
    () => st.open,
  );
  return { open, setOpen: (o) => setExportDialogOpen(s, o) };
}

// ---- Slot in the drawing toolbar (right side), filled by the drawing view ----

/** undefined: no toolbar host (the view is rendered alone, in a test or a page): the tools render in place. null: host not mounted yet. */
const StageToolsContext = createContext<HTMLElement | null | undefined>(undefined);

/** The right side of the 60 px drawing toolbar. ViewTabs renders the slot element and passes it here. */
export function StageToolsHost({ element, children }: { element: HTMLElement | null; children: ReactNode }) {
  return <StageToolsContext.Provider value={element}>{children}</StageToolsContext.Provider>;
}

/**
 * Wrap the zoom group and the line navigation group of the drawing in <StageTools>: they appear on the right of the toolbar, next to
 * the view switch. Outside the shell (no host) the children render where they are written.
 */
export function StageTools({ children }: { children: ReactNode }) {
  const host = useContext(StageToolsContext);
  if (host === undefined) return <>{children}</>;
  return host ? createPortal(children, host) : null;
}

/** State holder for the slot element (a callback ref target). */
export function useStageToolsElement(): [HTMLElement | null, (el: HTMLElement | null) => void] {
  return useState<HTMLElement | null>(null);
}
