import { useSyncExternalStore } from 'react';
import { emptyRow, type Row, type RunOutcome, type SolverInput } from './solverModel.ts';

interface SolverState {
  input: SolverInput;
  outcome: RunOutcome | null;
  /** Set when the result was applied to the document. */
  applied: boolean;
}

let state: SolverState = { input: { heightMm: '', zone: null, rows: [emptyRow(), emptyRow(), emptyRow()] }, outcome: null, applied: false };
const subs = new Set<() => void>();
const emit = (): void => subs.forEach((l) => l());
const subscribe = (l: () => void): (() => void) => {
  subs.add(l);
  return () => subs.delete(l);
};
export const getSolverState = (): SolverState => state;
export const useSolverState = (): SolverState => useSyncExternalStore(subscribe, getSolverState);

const edit = (input: SolverInput): void => {
  state = { input, outcome: null, applied: false };
  emit();
};
export const setHeight = (heightMm: string): void => edit({ ...state.input, heightMm });
export const setZone = (zone: string): void => edit({ ...state.input, zone });
export const setRow = (i: number, patch: Partial<Row>): void => edit({ ...state.input, rows: state.input.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
export const addRow = (): void => edit({ ...state.input, rows: [...state.input.rows, emptyRow()] });
export const removeRow = (i: number): void => edit({ ...state.input, rows: state.input.rows.filter((_, j) => j !== i) });
export const setOutcome = (outcome: RunOutcome): void => {
  state = { ...state, outcome, applied: false };
  emit();
};
export const markApplied = (): void => {
  state = { ...state, applied: true };
  emit();
};
