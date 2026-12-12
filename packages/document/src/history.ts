import type { JsonValue } from './json.ts';
import { isPlainObject } from './json.ts';
import { CommandError, insertAt, parsePath, removeAt, setAt } from './paths.ts';

/** Fields every command may carry. */
interface CommandBase {
  /** Edits with the same key that follow each other are merged into one undo step (one drag). */
  coalesceKey?: string;
  /** Free text for the undo menu. */
  label?: string;
}

export interface SetPathCommand extends CommandBase {
  type: 'setPath';
  path: string;
  value: JsonValue;
}
export interface RemovePathCommand extends CommandBase {
  type: 'removePath';
  path: string;
}
export interface InsertCommand extends CommandBase {
  type: 'insert';
  /** Path of the array. */
  path: string;
  index: number;
  value: JsonValue;
}
export interface BatchCommand extends CommandBase {
  type: 'batch';
  commands: Command[];
}

/** Commands are plain data: JSON.stringify them to store or send. */
export type Command = SetPathCommand | RemovePathCommand | InsertCommand | BatchCommand;

const MAX_BATCH_DEPTH = 16;
const MAX_BATCH_SIZE = 10_000;

export interface CommandOptions {
  coalesceKey?: string;
  label?: string;
}

export function setPath(path: string, value: JsonValue, options: CommandOptions = {}): SetPathCommand {
  return { type: 'setPath', path, value, ...options };
}
export function removePath(path: string, options: CommandOptions = {}): RemovePathCommand {
  return { type: 'removePath', path, ...options };
}
export function insertItem(path: string, index: number, value: JsonValue, options: CommandOptions = {}): InsertCommand {
  return { type: 'insert', path, index, value, ...options };
}
export function batch(commands: Command[], options: CommandOptions = {}): BatchCommand {
  return { type: 'batch', commands, ...options };
}

/** Structural check of a command received as unknown data (for example read back from storage). */
export function isCommand(x: unknown, depth = 0): x is Command {
  if (!isPlainObject(x) || depth > MAX_BATCH_DEPTH) return false;
  if (x['coalesceKey'] !== undefined && typeof x['coalesceKey'] !== 'string') return false;
  if (x['label'] !== undefined && typeof x['label'] !== 'string') return false;
  switch (x['type']) {
    case 'setPath':
      return typeof x['path'] === 'string' && 'value' in x;
    case 'removePath':
      return typeof x['path'] === 'string';
    case 'insert':
      return typeof x['path'] === 'string' && typeof x['index'] === 'number' && 'value' in x;
    case 'batch': {
      const list = x['commands'];
      return Array.isArray(list) && list.length <= MAX_BATCH_SIZE && list.every((c) => isCommand(c, depth + 1));
    }
    default:
      return false;
  }
}

/**
 * Pure application of one command: returns a new state, never mutates `state`, returns the same
 * reference when the command changes nothing. Throws CommandError on a bad path or index; a batch
 * is all or nothing.
 */
export function applyCommand<T>(state: T, command: Command, depth = 0): T {
  if (depth > MAX_BATCH_DEPTH) throw new CommandError('batch nesting too deep');
  switch (command.type) {
    case 'setPath':
      parsePath(command.path);
      return setAt(state, command.path, command.value);
    case 'removePath':
      return removeAt(state, command.path);
    case 'insert':
      return insertAt(state, command.path, command.index, command.value);
    case 'batch': {
      let s = state;
      for (const c of command.commands) s = applyCommand(s, c, depth + 1);
      return s;
    }
    default:
      throw new CommandError(`unknown command type "${(command as { type?: unknown }).type}"`);
  }
}

function flatten(c: Command): Command[] {
  return c.type === 'batch' ? c.commands.flatMap(flatten) : [c];
}

/** Merge two consecutive commands of one coalescing run into a single command with the same net effect. */
function mergeCommands(a: Command, b: Command): Command {
  if (a.type === 'setPath' && b.type === 'setPath' && a.path === b.path) {
    return { ...b, ...(a.label !== undefined && b.label === undefined ? { label: a.label } : {}) };
  }
  const list = [...flatten(a)];
  for (const next of flatten(b)) {
    const last = list[list.length - 1];
    if (last && last.type === 'setPath' && next.type === 'setPath' && last.path === next.path) list[list.length - 1] = next;
    else list.push(next);
  }
  const out: BatchCommand = { type: 'batch', commands: list };
  const key = b.coalesceKey ?? a.coalesceKey;
  const label = a.label ?? b.label;
  if (key !== undefined) out.coalesceKey = key;
  if (label !== undefined) out.label = label;
  return out;
}

interface Entry<T> {
  command: Command;
  before: T;
  after: T;
}

export interface HistoryOptions<T> {
  /** Oldest undo steps are dropped beyond this depth. Default 500. */
  maxDepth?: number;
  /** Reject commands whose result fails this check, for example `validateDocument`. */
  validate?: (state: T) => { ok: boolean; errors: { path: string; message: string }[] };
}

export type TryApplyResult = { ok: true; changed: boolean } | { ok: false; error: string };

/**
 * Command-based undo and redo over an immutable state. The state is never mutated: every command
 * produces a new object that shares the untouched branches with the previous one, and each undo
 * step keeps the exact before and after objects, so undo returns the identical original reference.
 * Deterministic: no clock, no randomness; the sequence of applied commands (see {@link log}) replays
 * to the same state.
 */
export class History<T> {
  private present: T;
  private past: Entry<T>[] = [];
  private future: Entry<T>[] = [];
  private openKey: string | undefined;
  private rev = 0;
  private readonly maxDepth: number;
  private readonly validateFn: HistoryOptions<T>['validate'];
  private readonly listeners = new Set<() => void>();

  constructor(initial: T, options: HistoryOptions<T> = {}) {
    this.present = initial;
    this.maxDepth = Math.max(1, Math.floor(options.maxDepth ?? 500));
    this.validateFn = options.validate;
  }

  /** The current state. A new reference after every change. */
  get state(): T {
    return this.present;
  }
  /** Counter increased by every change of state (apply, undo, redo, reset). */
  get revision(): number {
    return this.rev;
  }
  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }
  get undoDepth(): number {
    return this.past.length;
  }
  get redoDepth(): number {
    return this.future.length;
  }
  /** The command that undo would revert, if any. */
  peekUndo(): Command | undefined {
    return this.past[this.past.length - 1]?.command;
  }
  /** The command that redo would re-apply, if any. */
  peekRedo(): Command | undefined {
    return this.future[this.future.length - 1]?.command;
  }
  /** The commands currently applied, oldest first. Replaying them on the initial state gives `state`. */
  log(): Command[] {
    return this.past.map((e) => e.command);
  }

  /**
   * Apply a command. Returns true when the state changed and false for a command with no effect
   * (nothing is recorded then). Throws CommandError on a bad path or when the validator rejects the
   * result; the history is then untouched.
   */
  apply(command: Command): boolean {
    const next = applyCommand(this.present, command);
    if (next === this.present) return false;
    if (this.validateFn) {
      const res = this.validateFn(next);
      if (!res.ok) {
        const first = res.errors[0];
        throw new CommandError(`command rejected: ${first ? `${first.path || '(root)'} ${first.message}` : 'invalid state'}`, first?.path ?? '');
      }
    }
    const top = this.past[this.past.length - 1];
    const key = command.coalesceKey;
    if (key !== undefined && this.openKey === key && top && this.future.length === 0) {
      top.command = mergeCommands(top.command, command);
      top.after = next;
    } else {
      this.past.push({ command, before: this.present, after: next });
      if (this.past.length > this.maxDepth) this.past.shift();
      this.future = [];
      this.openKey = key;
    }
    this.present = next;
    this.changed();
    return true;
  }

  /** Non-throwing variant of {@link apply}. */
  tryApply(command: Command): TryApplyResult {
    try {
      return { ok: true, changed: this.apply(command) };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  /** Revert the last undo step. Returns false when there is nothing to undo. */
  undo(): boolean {
    const e = this.past.pop();
    if (!e) return false;
    this.future.push(e);
    this.present = e.before;
    this.openKey = undefined;
    this.changed();
    return true;
  }

  /** Re-apply the last undone step. Returns false when there is nothing to redo. */
  redo(): boolean {
    const e = this.future.pop();
    if (!e) return false;
    this.past.push(e);
    this.present = e.after;
    this.openKey = undefined;
    this.changed();
    return true;
  }

  /** End the current coalescing run (call when a drag ends); the next edit starts a new undo step. */
  breakCoalescing(): void {
    this.openKey = undefined;
  }

  /** Replace the state and forget all steps, for example after opening another document. */
  reset(initial: T): void {
    this.present = initial;
    this.past = [];
    this.future = [];
    this.openKey = undefined;
    this.changed();
  }

  /** Listen to changes; returns the unsubscribe function. Fits React's `useSyncExternalStore` with `() => history.state`. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private changed(): void {
    this.rev++;
    for (const l of [...this.listeners]) l();
  }
}

/** Replay a command log on an initial state (pure). */
export function replay<T>(initial: T, commands: readonly Command[]): T {
  return commands.reduce<T>((s, c) => applyCommand(s, c), initial);
}
