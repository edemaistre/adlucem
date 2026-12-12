import { cloneJson, deepEqual, isPlainObject, setOwn } from './json.ts';

export type PathSegment = string | number;

/** Raised by path and command operations on a bad path, bad index or rejected state. */
export class CommandError extends Error {
  readonly path: string;
  constructor(message: string, path = '') {
    super(message);
    this.name = 'CommandError';
    this.path = path;
  }
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const KEY_RE = /^[A-Za-z_$][A-Za-z0-9_$-]*$/;

/**
 * Parse `a.b[2].c` into segments. Keys are identifiers; array indexes are written `[n]`.
 * The empty string is the root. Throws CommandError on any other syntax.
 */
export function parsePath(path: string): PathSegment[] {
  if (typeof path !== 'string') throw new CommandError('path must be a string');
  if (path === '') return [];
  const segs: PathSegment[] = [];
  let i = 0;
  while (i < path.length) {
    const ch = path[i]!;
    if (ch === '[') {
      const end = path.indexOf(']', i);
      const body = end < 0 ? '' : path.slice(i + 1, end);
      if (!/^(0|[1-9][0-9]{0,8})$/.test(body)) throw new CommandError(`bad array index in path "${path}"`, path);
      segs.push(Number(body));
      i = end + 1;
      continue;
    }
    if (ch === '.') {
      if (i === 0) throw new CommandError(`path "${path}" must not start with "."`, path);
      i++;
      if (i >= path.length) throw new CommandError(`path "${path}" must not end with "."`, path);
    } else if (i > 0) {
      throw new CommandError(`unexpected "${ch}" in path "${path}"`, path);
    }
    let j = i;
    while (j < path.length && path[j] !== '.' && path[j] !== '[') j++;
    const key = path.slice(i, j);
    if (!KEY_RE.test(key)) throw new CommandError(`bad key "${key}" in path "${path}"`, path);
    if (FORBIDDEN_KEYS.has(key)) throw new CommandError(`forbidden key "${key}" in path "${path}"`, path);
    segs.push(key);
    i = j;
  }
  return segs;
}

/** Inverse of {@link parsePath}. */
export function formatPath(segments: readonly PathSegment[]): string {
  let out = '';
  for (const s of segments) {
    if (typeof s === 'number') out += `[${s}]`;
    else out += out === '' ? s : `.${s}`;
  }
  return out;
}

function child(node: unknown, seg: PathSegment, path: string): unknown {
  if (typeof seg === 'number') {
    if (!Array.isArray(node)) throw new CommandError(`"${path}" expects an array`, path);
    if (seg >= node.length) throw new CommandError(`index ${seg} out of range in "${path}"`, path);
    return node[seg];
  }
  if (!isPlainObject(node)) throw new CommandError(`"${path}" expects an object`, path);
  if (!Object.prototype.hasOwnProperty.call(node, seg)) throw new CommandError(`no property "${seg}" in "${path}"`, path);
  return node[seg];
}

/** Value at `path`, or `undefined` when any step is missing (never throws). */
export function getPath(root: unknown, path: string | readonly PathSegment[]): unknown {
  const segs = typeof path === 'string' ? parsePath(path) : path;
  let node = root;
  for (const s of segs) {
    if (typeof s === 'number') {
      if (!Array.isArray(node) || s >= node.length) return undefined;
      node = node[s];
    } else {
      if (!isPlainObject(node) || !Object.prototype.hasOwnProperty.call(node, s)) return undefined;
      node = node[s];
    }
  }
  return node;
}

/**
 * Rebuild the containers along `segs` (copy on write) and let `leaf` produce the replacement of the
 * last container. Untouched branches keep their references. Returns the same root when `leaf`
 * returns its argument unchanged.
 */
function updateAt(root: unknown, segs: readonly PathSegment[], leaf: (container: unknown) => unknown): unknown {
  const walk = (node: unknown, depth: number): unknown => {
    if (depth === segs.length) return leaf(node);
    const seg = segs[depth]!;
    const at = formatPath(segs.slice(0, depth + 1));
    const old = child(node, seg, at);
    const next = walk(old, depth + 1);
    if (next === old) return node;
    if (typeof seg === 'number') {
      const copy = (node as unknown[]).slice();
      copy[seg] = next;
      return copy;
    }
    const copy: Record<string, unknown> = {};
    for (const k of Object.keys(node as object)) setOwn(copy, k, (node as Record<string, unknown>)[k]);
    setOwn(copy, seg, next);
    return copy;
  };
  return walk(root, 0);
}

/**
 * Immutable `root[path] = value`. The parent must exist; a missing object key is created, an array
 * index must already exist (use {@link insertAt} to grow an array). The value is deep-copied. Returns
 * the same root reference when the value already equals the current one.
 */
export function setAt<T>(root: T, path: string, value: unknown): T {
  const segs = parsePath(path);
  const copy = cloneJson(value);
  if (segs.length === 0) return deepEqual(root, copy) ? root : (copy as T);
  const parentSegs = segs.slice(0, -1);
  const last = segs[segs.length - 1]!;
  return updateAt(root, parentSegs, (container) => {
    if (typeof last === 'number') {
      if (!Array.isArray(container)) throw new CommandError(`"${path}": parent is not an array`, path);
      if (last >= container.length) throw new CommandError(`"${path}": index ${last} out of range (length ${container.length})`, path);
      if (deepEqual(container[last], copy)) return container;
      const arr = container.slice();
      arr[last] = copy;
      return arr;
    }
    if (!isPlainObject(container)) throw new CommandError(`"${path}": parent is not an object`, path);
    if (Object.prototype.hasOwnProperty.call(container, last) && deepEqual(container[last], copy)) return container;
    const obj: Record<string, unknown> = {};
    for (const k of Object.keys(container)) setOwn(obj, k, container[k]);
    setOwn(obj, last, copy);
    return obj;
  }) as T;
}

/** Immutable removal: deletes an object key (no-op when absent) or splices an array item (index must exist). */
export function removeAt<T>(root: T, path: string): T {
  const segs = parsePath(path);
  if (segs.length === 0) throw new CommandError('cannot remove the root', path);
  const parentSegs = segs.slice(0, -1);
  const last = segs[segs.length - 1]!;
  return updateAt(root, parentSegs, (container) => {
    if (typeof last === 'number') {
      if (!Array.isArray(container)) throw new CommandError(`"${path}": parent is not an array`, path);
      if (last >= container.length) throw new CommandError(`"${path}": index ${last} out of range (length ${container.length})`, path);
      const arr = container.slice();
      arr.splice(last, 1);
      return arr;
    }
    if (!isPlainObject(container)) throw new CommandError(`"${path}": parent is not an object`, path);
    if (!Object.prototype.hasOwnProperty.call(container, last)) return container;
    const obj: Record<string, unknown> = {};
    for (const k of Object.keys(container)) if (k !== last) setOwn(obj, k, container[k]);
    return obj;
  }) as T;
}

/** Immutable array insertion: `path` names the array, `index` is 0..length. The value is deep-copied. */
export function insertAt<T>(root: T, path: string, index: number, value: unknown): T {
  const segs = parsePath(path);
  const copy = cloneJson(value);
  if (!Number.isInteger(index) || index < 0) throw new CommandError(`"${path}": bad insert index ${index}`, path);
  return updateAt(root, segs, (container) => {
    if (!Array.isArray(container)) throw new CommandError(`"${path}" is not an array`, path);
    if (index > container.length) throw new CommandError(`"${path}": insert index ${index} out of range (length ${container.length})`, path);
    const arr = container.slice();
    arr.splice(index, 0, copy);
    return arr;
  }) as T;
}
