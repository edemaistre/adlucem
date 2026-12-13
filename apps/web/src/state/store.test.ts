import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDocument, serializeDocument, setPath, validateDocument } from '@adlucem/document';
import { AppStore } from './store.ts';
import { DOC_BACKUP_KEY, DOC_KEY, LEGACY_DOC_KEY, LEGACY_UI_KEY, UI_KEY, MemoryStorage, loadUiPrefs, restoreDocument } from './storage.ts';

const place = { name: 'Lyon', latitudeDeg: 45.76, longitudeDeg: 4.84, timeZone: 'Europe/Paris' };
const mk = () => createDocument({ preset: 'horizontal', place, epochYear: 2026 });

describe('AppStore edits and history', () => {
  it('applies a command, undoes and redoes it, restoring the identical document', () => {
    const doc = mk();
    const s = new AppStore(doc);
    const r = s.set('place.latitudeDeg', 10);
    expect(r).toEqual({ ok: true, changed: true });
    const after = s.getDocument();
    expect(after.place.latitudeDeg).toBe(10);
    expect(s.canUndo).toBe(true);
    s.undo();
    expect(s.getDocument()).toBe(doc);
    expect(s.canRedo).toBe(true);
    s.redo();
    expect(s.getDocument()).toBe(after);
  });
  it('rejects an invalid value, keeps the document and reports the path', () => {
    const doc = mk();
    const s = new AppStore(doc);
    const r = s.set('place.latitudeDeg', 123);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.path).toBe('place.latitudeDeg');
    expect(s.getDocument()).toBe(doc);
    expect(s.canUndo).toBe(false);
  });
  it('coalesces a drag into one undo step and breakCoalescing starts a new one', () => {
    const s = new AppStore(mk());
    for (let v = 1; v <= 50; v++) s.set('plane.rotationDeg', v, { coalesceKey: 'drag' });
    expect(s.getDocument().plane.rotationDeg).toBe(50);
    s.undo();
    expect(s.getDocument().plane.rotationDeg).toBe(0);
    expect(s.canUndo).toBe(false);
    s.set('plane.rotationDeg', 5, { coalesceKey: 'drag' });
    s.breakCoalescing();
    s.set('plane.rotationDeg', 6, { coalesceKey: 'drag' });
    s.undo();
    expect(s.getDocument().plane.rotationDeg).toBe(5);
  });
  it('a no-op edit records nothing', () => {
    const s = new AppStore(mk());
    expect(s.set('place.latitudeDeg', 45.76)).toEqual({ ok: true, changed: false });
    expect(s.canUndo).toBe(false);
  });
  it('every state reached through commands stays valid', () => {
    const s = new AppStore(mk());
    s.set('lines.hours.stepMinutes', 15);
    s.set('outline', { kind: 'circle', diameterMm: 200, centerMm: [0, 0] });
    s.apply(setPath('layout.numerals.style', 'arabic'));
    expect(validateDocument(s.getDocument()).ok).toBe(true);
  });
  it('loadDocument is undoable by default and can forget history on first load', () => {
    const doc = mk();
    const s = new AppStore(doc);
    const other = createDocument({ preset: 'polar', place, epochYear: 2026 });
    s.loadDocument(other, 'polar');
    expect(s.getDocument()).toEqual(other);
    expect(s.getUi().presetId).toBe('polar');
    s.undo();
    expect(s.getDocument()).toBe(doc);
    s.loadDocument(other, null, false);
    expect(s.canUndo).toBe(false);
  });
});

describe('memoisation and frame coalescing', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('renders once per document identity', () => {
    const s = new AppStore(mk());
    const a = s.getRender();
    const b = s.getRender();
    expect(a).toBe(b);
    expect(s.renderCount).toBe(1);
    s.set('plane.rotationDeg', 3);
    s.getRender();
    expect(s.renderCount).toBe(2);
    s.undo();
    s.set('plane.rotationDeg', 3);
    expect(s.getRender().ir.entities.length).toBeGreaterThan(0);
  });
  it('shadow depends on the instant and is memoised', () => {
    const s = new AppStore(mk(), Date.UTC(2026, 5, 21, 10, 0, 0));
    const a = s.getShadow();
    expect(a?.sunlit).toBe(true);
    expect(s.getShadow()).toBe(a);
    s.scrubTo(Date.UTC(2026, 5, 21, 23, 0, 0));
    expect(s.getShadow()?.sunlit).toBe(false);
    expect(s.getTime().clock).toBe('manual');
  });
  it('frame listeners are notified once per frame however many edits arrive', () => {
    const s = new AppStore(mk());
    const frame = vi.fn();
    s.subscribeFrame(frame);
    for (let i = 1; i <= 20; i++) s.set('plane.rotationDeg', i, { coalesceKey: 'k' });
    expect(frame).not.toHaveBeenCalled();
    s.flushFrame();
    expect(frame).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    expect(frame).toHaveBeenCalledTimes(1);
  });
  it('a render error becomes a state, not an exception', () => {
    const s = new AppStore(mk());
    const bad = JSON.parse(JSON.stringify(s.getDocument()));
    bad.caster = { kind: 'perpendicular', footMm: [0, 0], heightMm: 0 };
    s.loadDocument(bad, null, false);
    const r = s.getRender();
    expect(r.error === null || typeof r.error === 'string').toBe(true);
    expect(Array.isArray(r.ir.entities)).toBe(true);
  });
});

describe('autosave and restore', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('debounces writes and restores the same document', () => {
    const storage = new MemoryStorage();
    const s = new AppStore(mk());
    s.attachStorage(storage, 400);
    for (let i = 1; i <= 10; i++) s.set('plane.rotationDeg', i, { coalesceKey: 'k' });
    expect(storage.getItem(DOC_KEY)).toBeNull();
    vi.advanceTimersByTime(399);
    expect(storage.getItem(DOC_KEY)).toBeNull();
    vi.advanceTimersByTime(2);
    expect(storage.getItem(DOC_KEY)).toBe(serializeDocument(s.getDocument()));
    const s2 = new AppStore(mk());
    expect(s2.attachStorage(storage)).toBeNull();
    expect(s2.getDocument()).toEqual(s.getDocument());
    expect(s2.getUi().mode).toBe('expert');
  });
  it('flushAutosave writes immediately', () => {
    const storage = new MemoryStorage();
    const s = new AppStore(mk());
    s.attachStorage(storage, 5000);
    s.set('place.name', 'Paris');
    s.flushAutosave();
    expect(storage.getItem(DOC_KEY)).toContain('Paris');
  });
  it.each([['not json at all {'], ['{"schema":"gnomon.dial","version":1}'], ['{"schema":"other","version":1}'], ['null'], ['[]'], ['{"schema":"gnomon.dial","version":99}']])(
    'garbage %s falls back safely, keeps a backup, and does not throw',
    (garbage) => {
      const storage = new MemoryStorage();
      storage.setItem(DOC_KEY, garbage);
      const r = restoreDocument(storage);
      expect(r.ok).toBe(false);
      const s = new AppStore(mk());
      const before = s.getDocument();
      storage.setItem(DOC_KEY, garbage);
      const notice = s.attachStorage(storage);
      expect(notice?.key).toBe('notice.restoreFailed');
      expect(s.getDocument()).toBe(before);
      expect(storage.getItem(DOC_BACKUP_KEY)).toBe(garbage);
      expect(storage.getItem(DOC_KEY)).toBeNull();
    },
  );
  it('an autosave written under the former key gnomon.doc.v1 is restored and copied to the new key', () => {
    const a = new AppStore(mk());
    a.set('place.name', 'Lyon legacy');
    const text = serializeDocument(a.getDocument());
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_DOC_KEY, text);
    const r = restoreDocument(storage);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.document.place.name).toBe('Lyon legacy');
    expect(storage.getItem(DOC_KEY)).toBe(text);
    expect(storage.getItem(LEGACY_DOC_KEY)).toBe(text);
  });
  it('the new key wins over the former key', () => {
    const a = new AppStore(mk());
    a.set('place.name', 'New key');
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_DOC_KEY, 'not json');
    storage.setItem(DOC_KEY, serializeDocument(a.getDocument()));
    const r = restoreDocument(storage);
    expect(r.ok).toBe(true);
  });
  it('ui preferences saved under gnomon.ui.v1 are still read', () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_UI_KEY, JSON.stringify({ mode: 'expert' }));
    expect(loadUiPrefs(storage).mode).toBe('expert');
    expect(storage.getItem(UI_KEY)).not.toBeNull();
  });
  it('empty storage restores nothing', () => {
    expect(restoreDocument(new MemoryStorage())).toEqual({ ok: false, reason: 'empty' });
  });
  it('storage that throws never breaks the app', () => {
    const bad = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => { throw new Error('x'); } };
    const s = new AppStore(mk());
    expect(() => s.attachStorage(bad)).not.toThrow();
    s.set('place.name', 'X');
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
  });
});

describe('clock state', () => {
  it('tick keeps the mode, scrub and now switch it', () => {
    const s = new AppStore(mk());
    s.tick(1000);
    expect(s.getTime()).toMatchObject({ instantMs: 1000, clock: 'now' });
    s.scrubTo(5000);
    expect(s.getTime().clock).toBe('manual');
    s.setClockNow(7000);
    expect(s.getTime()).toMatchObject({ instantMs: 7000, clock: 'now', playing: 'off' });
    s.play('day');
    expect(s.getTime()).toMatchObject({ playing: 'day', clock: 'manual' });
  });
});
