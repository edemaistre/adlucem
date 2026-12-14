/**
 * Application store: the current Dial Document with its History (undo and redo through commands), the
 * "now" or scrubbed instant, and UI state. The real clock is read only by the app layer (useClock), never here.
 */
import { History, createDocument, setPath, validateDocument, type Command, type DialDocument, type JsonValue, type PresetId } from '@adlucem/document';
import { renderDetailed, simulate, type RenderInfo, type ShadowState } from '@adlucem/gnomonics';
import { emptyIR, type DrawingIR } from '@adlucem/drawing';
import { detectTimeZone } from './time.ts';
import { loadUiPrefs, restoreDocument, saveUiPrefs, attachAutosave, type Autosave, type StorageAdapter } from './storage.ts';
import { docLang } from '../i18n/docLang.ts';
import { getLocale } from '../i18n/index.ts';

export interface RenderState {
  ir: DrawingIR;
  info: RenderInfo | null;
  /** Message of the exception when the kernel could not draw this document. */
  error: string | null;
}

export type ViewTab = '2d' | '3d' | 'watch';
export type PlayMode = 'off' | 'day' | 'year';

export interface Notice {
  kind: 'error' | 'info';
  /** Catalogue key, translated at display time so a language switch updates it. */
  key: string;
  vars?: Record<string, string | number>;
  /** Extra detail that is not translated (a kernel message). */
  detail?: string;
}

export interface UiState {
  mode: 'guided' | 'expert';
  step: number;
  view: ViewTab;
  expertTab: string;
  presetId: PresetId | null;
  hiddenLayers: string[];
  notice: Notice | null;
  dialog: 'about' | 'documents' | 'new' | 'erase' | 'delete' | 'rename' | 'welcome' | null;
}

export interface TimeState {
  instantMs: number;
  /** 'now': follows the clock; 'manual': the scrubbed instant. */
  clock: 'now' | 'manual';
  playing: PlayMode;
}

export type EditResult = { ok: true; changed: boolean } | { ok: false; error: string; path: string };

export function defaultDocument(): DialDocument {
  return createDocument({
    preset: 'horizontal',
    place: { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: detectTimeZone() },
    epochYear: 2026,
    language: docLang(getLocale()),
  });
}

const frameScheduler = (cb: () => void): void => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => cb());
  else setTimeout(cb, 16);
};

export class AppStore {
  private history: History<DialDocument>;
  private ui: UiState;
  private time: TimeState;
  private readonly listeners = new Set<() => void>();
  private readonly frameListeners = new Set<() => void>();
  private framePending = false;
  private renderCache: { doc: DialDocument; value: RenderState } | null = null;
  private shadowCache: { doc: DialDocument; instant: number; value: ShadowState | null } | null = null;
  private uiSubs = new Set<() => void>();
  private timeSubs = new Set<() => void>();
  private autosave: Autosave | null = null;
  private storage: StorageAdapter | null = null;
  /** Counts kernel renders, for tests of the memoisation. */
  renderCount = 0;

  constructor(initial: DialDocument = defaultDocument(), instantMs = Date.UTC(2026, 5, 21, 10, 0, 0)) {
    this.history = new History<DialDocument>(initial, { validate: validateDocument });
    this.ui = { mode: 'guided', step: 0, view: '2d', expertTab: 'place', presetId: 'horizontal', hiddenLayers: [], notice: null, dialog: null };
    this.time = { instantMs, clock: 'now', playing: 'off' };
    this.history.subscribe(() => {
      for (const l of [...this.listeners]) l();
      this.scheduleFrame();
    });
  }

  /** Restore the autosaved document and UI preferences, then keep saving. Returns a notice when the saved data was rejected. */
  attachStorage(storage: StorageAdapter, delayMs = 400): Notice | null {
    this.storage = storage;
    let notice: Notice | null = null;
    const r = restoreDocument(storage);
    if (r.ok) {
      this.history.reset(r.document);
      this.ui = { ...this.ui, mode: 'expert' };
    } else if (r.reason === 'invalid') {
      notice = { kind: 'error', key: 'notice.restoreFailed', detail: r.errors[0] ? `${r.errors[0].path} ${r.errors[0].message}`.trim() : undefined };
    }
    const prefs = loadUiPrefs(storage);
    this.ui = {
      ...this.ui,
      ...(prefs.mode ? { mode: prefs.mode } : {}),
      ...(prefs.hiddenLayers ? { hiddenLayers: prefs.hiddenLayers } : {}),
      presetId: (prefs.presetId as PresetId | null | undefined) ?? this.ui.presetId,
      notice,
    };
    this.autosave?.dispose();
    this.autosave = attachAutosave(this, storage, delayMs);
    return notice;
  }

  flushAutosave(): void {
    this.autosave?.flush();
  }

  /** Stops saving (a pending write is dropped) so that erasing the stored data is not undone by the next autosave. */
  stopAutosave(): void {
    this.autosave?.dispose();
    this.autosave = null;
  }

  /** A blank dial (default place and horizontal preset) and the guided flow back at step 1. Undoable, so Undo brings the previous dial back. */
  startNewDial(preset: PresetId = 'horizontal'): void {
    const base = defaultDocument();
    this.loadDocument(preset === 'horizontal' ? base : createDocument({ preset, place: base.place, epochYear: base.time.epochYear, language: base.layout.language }), preset);
    this.setUi({ mode: 'guided', step: 0 });
  }

  // ---- document

  getDocument(): DialDocument {
    return this.history.state;
  }
  get canUndo(): boolean {
    return this.history.canUndo;
  }
  get canRedo(): boolean {
    return this.history.canRedo;
  }
  get revision(): number {
    return this.history.revision;
  }

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  /** Subscribe to changes coalesced to one notification per animation frame (view redraws). */
  subscribeFrame = (l: () => void): (() => void) => {
    this.frameListeners.add(l);
    return () => this.frameListeners.delete(l);
  };

  private scheduleFrame(): void {
    if (this.framePending) return;
    this.framePending = true;
    frameScheduler(() => this.flushFrame());
  }

  /** Run pending frame listeners now (the scheduled frame then finds nothing to do). Used by tests. */
  flushFrame(): void {
    if (!this.framePending) return;
    this.framePending = false;
    for (const l of [...this.frameListeners]) l();
  }

  apply(command: Command): EditResult {
    const r = this.history.tryApply(command);
    if (r.ok) return r;
    const path = 'path' in command ? command.path : '';
    return { ok: false, error: r.error, path };
  }

  set(path: string, value: JsonValue, opts: { coalesceKey?: string; label?: string } = {}): EditResult {
    return this.apply(setPath(path, value, opts));
  }

  undo(): boolean {
    return this.history.undo();
  }
  redo(): boolean {
    return this.history.redo();
  }
  breakCoalescing(): void {
    this.history.breakCoalescing();
  }

  /**
   * Replace the document (new, open, share, gallery). Undoable by default, so opening another document never
   * destroys the work in progress; `undoable: false` forgets the undo steps (first load).
   */
  loadDocument(doc: DialDocument, presetId: PresetId | null = null, undoable = true): void {
    if (undoable) {
      const r = this.apply(setPath('', doc as unknown as JsonValue, { label: 'load' }));
      if (!r.ok) this.history.reset(doc);
      else this.history.breakCoalescing();
    } else {
      this.history.reset(doc);
    }
    this.setUi({ presetId, notice: null });
  }

  // ---- derived values, memoised by document identity

  getRender(): RenderState {
    const doc = this.history.state;
    if (this.renderCache && this.renderCache.doc === doc) return this.renderCache.value;
    this.renderCount++;
    let value: RenderState;
    try {
      const r = renderDetailed(doc);
      value = { ir: r.ir, info: r.info, error: null };
    } catch (e) {
      value = { ir: emptyIR(), info: null, error: e instanceof Error ? e.message : String(e) };
    }
    this.renderCache = { doc, value };
    return value;
  }

  getShadow(): ShadowState | null {
    const doc = this.history.state;
    const instant = this.time.instantMs;
    const c = this.shadowCache;
    if (c && c.doc === doc && c.instant === instant) return c.value;
    let value: ShadowState | null;
    try {
      value = simulate(doc, instant);
    } catch {
      value = null;
    }
    this.shadowCache = { doc, instant, value };
    return value;
  }

  // ---- UI state

  getUi(): UiState {
    return this.ui;
  }
  subscribeUi = (l: () => void): (() => void) => {
    this.uiSubs.add(l);
    return () => this.uiSubs.delete(l);
  };
  setUi(patch: Partial<UiState>): void {
    this.ui = { ...this.ui, ...patch };
    if (this.storage && ('mode' in patch || 'hiddenLayers' in patch || 'presetId' in patch)) {
      saveUiPrefs(this.storage, { mode: this.ui.mode, hiddenLayers: this.ui.hiddenLayers, presetId: this.ui.presetId });
    }
    for (const l of [...this.uiSubs]) l();
  }
  notify(notice: Notice | null): void {
    this.setUi({ notice });
  }
  toggleLayer(layer: string): void {
    const hidden = this.ui.hiddenLayers;
    this.setUi({ hiddenLayers: hidden.includes(layer) ? hidden.filter((l) => l !== layer) : [...hidden, layer] });
  }

  // ---- time state (the real clock is fed in by the app layer)

  getTime(): TimeState {
    return this.time;
  }
  subscribeTime = (l: () => void): (() => void) => {
    this.timeSubs.add(l);
    return () => this.timeSubs.delete(l);
  };
  private setTime(patch: Partial<TimeState>): void {
    this.time = { ...this.time, ...patch };
    for (const l of [...this.timeSubs]) l();
  }
  /** Feed an instant from the clock (mode stays as it is). */
  tick(instantMs: number): void {
    if (instantMs === this.time.instantMs) return;
    this.setTime({ instantMs });
  }
  /** The user scrubs: switch to manual time. */
  scrubTo(instantMs: number): void {
    this.setTime({ instantMs, clock: 'manual' });
  }
  setClockNow(nowMs: number): void {
    this.setTime({ instantMs: nowMs, clock: 'now', playing: 'off' });
  }
  play(mode: PlayMode): void {
    this.setTime({ playing: mode, clock: mode === 'off' ? this.time.clock : 'manual' });
  }
}
