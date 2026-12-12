import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { History, applyCommand, batch, insertItem, isCommand, removePath, replay, setPath } from './history.ts';
import type { Command } from './history.ts';
import { CommandError } from './paths.ts';
import { cloneJson, deepEqual } from './json.ts';
import type { JsonValue } from './json.ts';
import { gallery } from './gallery.ts';
import { validateDocument } from './validate.ts';
import type { DialDocument } from './types.ts';
import { deepFreeze, leafPaths } from '../test/arbitraries.ts';

const doc0 = (): DialDocument => cloneJson(gallery.find((g) => g.id === 'declining-wall-analemmas-lyon')!.document);

/** A command generator over the real document: valid paths with replacement values of the same JSON type. */
function arbCommand(doc: DialDocument): fc.Arbitrary<Command> {
  const leaves = leafPaths(doc).filter((p) => p !== '');
  const value = fc.oneof(
    fc.double({ noNaN: true, noDefaultInfinity: true }).map((x) => (x === 0 ? 0 : x)),
    fc.boolean(),
    fc.string({ maxLength: 12 }),
    fc.constant(null),
    fc.array(fc.integer({ min: -5, max: 5 }), { maxLength: 4 }),
  ) as fc.Arbitrary<JsonValue>;
  const key = fc.option(fc.constantFrom('drag:a', 'drag:b'), { nil: undefined });
  const single = fc.tuple(fc.constantFrom(...leaves), value, key).map(([p, v, k]) => setPath(p, v, k === undefined ? {} : { coalesceKey: k }));
  return fc.oneof(single, fc.array(single, { minLength: 1, maxLength: 4 }).map((cs) => batch(cs)));
}

describe('D.4 History: basics', () => {
  it('applies, undoes and redoes a setPath without touching the original', () => {
    const original = deepFreeze(doc0());
    const h = new History<DialDocument>(original);
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(false);
    expect(h.apply(setPath('place.latitudeDeg', 10))).toBe(true);
    expect(h.state.place.latitudeDeg).toBe(10);
    expect(original.place.latitudeDeg).toBeCloseTo(45.76, 2);
    expect(h.canUndo).toBe(true);
    expect(h.undo()).toBe(true);
    expect(h.state).toBe(original); // the identical reference comes back
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(true);
    expect(h.redo()).toBe(true);
    expect(h.state.place.latitudeDeg).toBe(10);
    expect(h.redo()).toBe(false);
    expect(h.undo()).toBe(true);
    expect(h.undo()).toBe(false);
  });

  it('shares untouched branches (structural sharing) and copies only the path', () => {
    const h = new History<DialDocument>(deepFreeze(doc0()));
    const before = h.state;
    h.apply(setPath('plane.tiltDeg', 80));
    expect(h.state.lines).toBe(before.lines);
    expect(h.state.outline).toBe(before.outline);
    expect(h.state.plane).not.toBe(before.plane);
    expect(h.state).not.toBe(before);
  });

  it('a command with no effect records nothing', () => {
    const h = new History<DialDocument>(doc0());
    expect(h.apply(setPath('plane.tiltDeg', h.state.plane.tiltDeg))).toBe(false);
    expect(h.canUndo).toBe(false);
    expect(h.apply(removePath('place.elevationM'))).toBe(false);
    expect(h.apply(batch([]))).toBe(false);
    expect(h.revision).toBe(0);
  });

  it('a new command after undo drops the redo branch', () => {
    const h = new History<DialDocument>(doc0());
    h.apply(setPath('plane.tiltDeg', 10));
    h.apply(setPath('plane.tiltDeg', 20));
    h.undo();
    expect(h.canRedo).toBe(true);
    h.apply(setPath('plane.tiltDeg', 30));
    expect(h.canRedo).toBe(false);
    expect(h.redoDepth).toBe(0);
    expect(h.undoDepth).toBe(2);
  });

  it('supports insert, removePath and nested batches, all or nothing', () => {
    const h = new History<DialDocument>(doc0());
    const frame = { id: 'n1', text: 'hi', positionMm: [0, 0], heightMm: 5, angleDeg: 0, anchor: 'start' } as unknown as JsonValue;
    h.apply(insertItem('layout.frames', 0, frame));
    expect(h.state.layout.frames).toHaveLength(1);
    h.apply(batch([setPath('layout.frames[0].text', 'bye'), batch([setPath('meta.title', 'T'), removePath('meta.notes')])], { label: 'edit' }));
    expect(h.state.layout.frames[0]!.text).toBe('bye');
    expect(h.state.meta.title).toBe('T');
    expect(h.peekUndo()).toMatchObject({ type: 'batch', label: 'edit' });
    const snapshot = h.state;
    expect(() => h.apply(batch([setPath('meta.title', 'X'), setPath('nope.deeper', 1)]))).toThrow(CommandError);
    expect(h.state).toBe(snapshot);
    h.apply(removePath('layout.frames[0]'));
    expect(h.state.layout.frames).toHaveLength(0);
    h.undo();
    h.undo();
    h.undo();
    expect(h.state).toEqual(doc0());
  });

  it('tryApply reports errors instead of throwing', () => {
    const h = new History<DialDocument>(doc0());
    expect(h.tryApply(setPath('place.latitudeDeg', 3))).toEqual({ ok: true, changed: true });
    expect(h.tryApply(setPath('place.latitudeDeg', 3))).toEqual({ ok: true, changed: false });
    const bad = h.tryApply(setPath('lines.nothing.here', 3));
    expect(bad.ok).toBe(false);
    expect(h.tryApply({ type: 'nope' } as unknown as Command).ok).toBe(false);
    expect(h.tryApply('x' as unknown as Command).ok).toBe(false);
  });

  it('validate option rejects commands that would make the state invalid and leaves the history untouched', () => {
    const h = new History<DialDocument>(doc0(), { validate: validateDocument });
    expect(h.apply(setPath('plane.tiltDeg', 45))).toBe(true);
    const state = h.state;
    expect(() => h.apply(setPath('plane.tiltDeg', 500))).toThrow(/command rejected: plane\.tiltDeg/);
    expect(h.state).toBe(state);
    expect(h.undoDepth).toBe(1);
    const odd = new History<number>(1, { validate: () => ({ ok: false, errors: [] }) });
    expect(() => odd.apply(setPath('', 2))).toThrow(/invalid state/);
  });

  it('maxDepth drops the oldest steps', () => {
    const h = new History<DialDocument>(doc0(), { maxDepth: 3 });
    for (let i = 1; i <= 6; i++) h.apply(setPath('plane.tiltDeg', i));
    expect(h.undoDepth).toBe(3);
    while (h.undo());
    expect(h.state.plane.tiltDeg).toBe(3);
  });

  it('notifies subscribers, bumps the revision, and reset clears everything', () => {
    const h = new History<DialDocument>(doc0());
    let calls = 0;
    const off = h.subscribe(() => calls++);
    h.apply(setPath('plane.tiltDeg', 10));
    h.undo();
    h.redo();
    expect(calls).toBe(3);
    expect(h.revision).toBe(3);
    off();
    h.apply(setPath('plane.tiltDeg', 11));
    expect(calls).toBe(3);
    const fresh = doc0();
    h.reset(fresh);
    expect(h.state).toBe(fresh);
    expect(h.canUndo || h.canRedo).toBe(false);
    expect(h.log()).toEqual([]);
  });
});

describe('D.4 History: coalescing', () => {
  it('merges consecutive edits with the same key into one undo step (a drag)', () => {
    const h = new History<DialDocument>(doc0());
    const start = h.state;
    for (const v of [41, 42, 43, 44, 45]) h.apply(setPath('plane.tiltDeg', v, { coalesceKey: 'drag:tilt' }));
    expect(h.undoDepth).toBe(1);
    expect(h.state.plane.tiltDeg).toBe(45);
    expect(h.peekUndo()).toEqual({ type: 'setPath', path: 'plane.tiltDeg', value: 45, coalesceKey: 'drag:tilt' });
    h.undo();
    expect(h.state).toBe(start);
    h.redo();
    expect(h.state.plane.tiltDeg).toBe(45);
  });

  it('a different key, no key, undo, or breakCoalescing starts a new step', () => {
    const h = new History<DialDocument>(doc0());
    h.apply(setPath('plane.tiltDeg', 41, { coalesceKey: 'a' }));
    h.apply(setPath('plane.tiltDeg', 42, { coalesceKey: 'b' }));
    expect(h.undoDepth).toBe(2);
    h.apply(setPath('plane.tiltDeg', 43));
    h.apply(setPath('plane.tiltDeg', 44));
    expect(h.undoDepth).toBe(4);
    h.apply(setPath('plane.tiltDeg', 45, { coalesceKey: 'c' }));
    h.breakCoalescing();
    h.apply(setPath('plane.tiltDeg', 46, { coalesceKey: 'c' }));
    expect(h.undoDepth).toBe(6);
    h.undo();
    h.redo();
    h.apply(setPath('plane.tiltDeg', 47, { coalesceKey: 'c' }));
    h.apply(setPath('plane.tiltDeg', 48, { coalesceKey: 'c' }));
    expect(h.undoDepth).toBe(7);
  });

  it('merges edits of different paths under one key into one batch step that replays to the same state', () => {
    const h = new History<DialDocument>(doc0());
    h.apply(setPath('plane.tiltDeg', 41, { coalesceKey: 'k' }));
    h.apply(setPath('plane.rotationDeg', 5, { coalesceKey: 'k' }));
    h.apply(setPath('plane.tiltDeg', 42, { coalesceKey: 'k' }));
    expect(h.undoDepth).toBe(1);
    const merged = h.peekUndo()!;
    expect(merged).toMatchObject({ type: 'batch', coalesceKey: 'k' });
    expect(replay(doc0(), [merged])).toEqual(h.state);
    expect(h.state.plane).toMatchObject({ tiltDeg: 42, rotationDeg: 5 });
    h.undo();
    expect(h.state).toEqual(doc0());
  });

  it('coalescing keeps the label of the first edit', () => {
    const h = new History<DialDocument>(doc0());
    h.apply(setPath('plane.tiltDeg', 41, { coalesceKey: 'k', label: 'Tilt' }));
    h.apply(setPath('plane.tiltDeg', 42, { coalesceKey: 'k' }));
    expect(h.peekUndo()).toMatchObject({ label: 'Tilt', value: 42 });
    h.apply(batch([setPath('plane.rotationDeg', 1)], { coalesceKey: 'k', label: 'Batch' }));
    h.apply(setPath('plane.rotationDeg', 2, { coalesceKey: 'k' }));
    expect(h.undoDepth).toBe(1);
    expect(h.peekUndo()).toMatchObject({ type: 'batch', coalesceKey: 'k', label: 'Tilt' });
  });

  it('a coalesced run replays to the same state as the uncoalesced edits (property)', () => {
    fc.assert(fc.property(fc.array(fc.tuple(fc.constantFrom('plane.tiltDeg', 'plane.rotationDeg', 'place.latitudeDeg'), fc.integer({ min: -80, max: 80 })), { minLength: 1, maxLength: 30 }), (edits) => {
      const a = new History<DialDocument>(doc0());
      const b = new History<DialDocument>(doc0());
      for (const [p, v] of edits) {
        a.apply(setPath(p, v, { coalesceKey: 'drag' }));
        b.apply(setPath(p, v));
      }
      expect(a.state).toEqual(b.state);
      expect(a.undoDepth).toBeLessThanOrEqual(1);
      expect(replay(doc0(), a.log())).toEqual(a.state);
      a.undo();
      expect(a.state).toEqual(doc0());
    }), { numRuns: 200 });
  });
});

describe('D.4 History: property tests', () => {
  it('apply then undo returns the exact original (same reference), redo after undo equals the edited state', () => {
    const original = deepFreeze(doc0());
    fc.assert(fc.property(arbCommand(original), (cmd) => {
      const h = new History<DialDocument>(original);
      let changed: boolean;
      try {
        changed = h.apply(cmd);
      } catch {
        expect(h.state).toBe(original);
        return;
      }
      const edited = h.state;
      if (!changed) {
        expect(edited).toBe(original);
        return;
      }
      expect(h.undo()).toBe(true);
      expect(h.state).toBe(original);
      expect(h.redo()).toBe(true);
      expect(h.state).toBe(edited);
      expect(deepEqual(h.state, edited)).toBe(true);
    }), { numRuns: 500 });
  });

  it('after any sequence, undoing everything restores the original and redoing everything restores the final state', () => {
    const original = deepFreeze(doc0());
    fc.assert(fc.property(fc.array(arbCommand(original), { minLength: 1, maxLength: 25 }), (cmds) => {
      const h = new History<DialDocument>(original);
      for (const c of cmds) h.tryApply(c); // a path that an earlier command made unreachable is skipped
      const final = h.state;
      const steps = h.undoDepth;
      for (let i = 0; i < steps; i++) expect(h.undo()).toBe(true);
      expect(h.canUndo).toBe(false);
      expect(h.state).toBe(original);
      expect(deepEqual(h.state, original)).toBe(true);
      for (let i = 0; i < steps; i++) expect(h.redo()).toBe(true);
      expect(h.canRedo).toBe(false);
      expect(h.state).toBe(final);
    }), { numRuns: 300 });
  });

  it('is deterministic: the logged commands, serialised to JSON and replayed, give the same states', () => {
    const original = deepFreeze(doc0());
    fc.assert(fc.property(fc.array(arbCommand(original), { minLength: 1, maxLength: 20 }), (cmds) => {
      const h = new History<DialDocument>(original);
      for (const c of cmds) h.tryApply(c);
      const wire = JSON.parse(JSON.stringify(h.log())) as unknown[];
      expect(wire.every((c) => isCommand(c))).toBe(true);
      const replayed = replay(original, wire as Command[]);
      expect(replayed).toEqual(h.state);
      // two histories fed the same commands end in equal states with equal logs
      const h2 = new History<DialDocument>(original);
      for (const c of cmds) h2.tryApply(c);
      expect(h2.state).toEqual(h.state);
      expect(h2.log()).toEqual(h.log());
    }), { numRuns: 200 });
  });

  it('never mutates the original or earlier states (frozen inputs)', () => {
    const original = deepFreeze(doc0());
    fc.assert(fc.property(fc.array(arbCommand(original), { minLength: 1, maxLength: 12 }), (cmds) => {
      const h = new History<DialDocument>(original);
      const snaps: [DialDocument, string][] = [];
      for (const c of cmds) {
        snaps.push([h.state, JSON.stringify(h.state)]);
        h.tryApply(c);
      }
      for (const [s, text] of snaps) expect(JSON.stringify(s)).toBe(text);
      expect(JSON.stringify(original)).toBe(snaps[0]![1]);
    }), { numRuns: 150 });
  });

  it('values stored by a command are copied: later mutation of the caller value changes nothing', () => {
    const h = new History<DialDocument>(doc0());
    const value = { kind: 'date', month: 3, day: 21 };
    h.apply(setPath('lines.declination.sets[0]', value));
    value.day = 22;
    expect(h.state.lines.declination.sets[0]).toEqual({ kind: 'date', month: 3, day: 21 });
  });
});

describe('commands as plain data', () => {
  it('isCommand accepts well-formed commands and rejects the rest', () => {
    expect(isCommand(setPath('a.b', 1))).toBe(true);
    expect(isCommand(removePath('a'))).toBe(true);
    expect(isCommand(insertItem('a', 0, 1))).toBe(true);
    expect(isCommand(batch([setPath('a', 1), batch([removePath('b')])]))).toBe(true);
    expect(isCommand(null)).toBe(false);
    expect(isCommand({ type: 'setPath', path: 3, value: 1 })).toBe(false);
    expect(isCommand({ type: 'setPath', path: 'a' })).toBe(false);
    expect(isCommand({ type: 'insert', path: 'a', index: 'x', value: 1 })).toBe(false);
    expect(isCommand({ type: 'batch', commands: [{}] })).toBe(false);
    expect(isCommand({ type: 'batch', commands: 'x' })).toBe(false);
    expect(isCommand({ type: 'setPath', path: 'a', value: 1, coalesceKey: 3 })).toBe(false);
    expect(isCommand({ type: 'setPath', path: 'a', value: 1, label: 3 })).toBe(false);
    expect(isCommand({ type: 'zap' })).toBe(false);
    let deep: Command = setPath('a', 1);
    for (let i = 0; i < 20; i++) deep = batch([deep]);
    expect(isCommand(deep)).toBe(false);
    expect(() => applyCommand({}, deep)).toThrow(CommandError);
  });

  it('applyCommand is pure and returns the same reference for a no-op', () => {
    const d = deepFreeze(doc0());
    expect(applyCommand(d, setPath('plane.tiltDeg', d.plane.tiltDeg))).toBe(d);
    const next = applyCommand(d, setPath('plane.tiltDeg', 12));
    expect(next).not.toBe(d);
    expect(next.plane.tiltDeg).toBe(12);
    expect(() => applyCommand(d, { type: 'bogus' } as unknown as Command)).toThrow(CommandError);
  });
});
