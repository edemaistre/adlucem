/** Form state of the instruments area, shared by the settings panel and the preview (same lazy chunk). */
import { useSyncExternalStore } from 'react';
import { DEFAULTS, INSTRUMENT_KINDS, type FormValues, type InstrumentKind } from './model.ts';

interface InstState {
  kind: InstrumentKind;
  values: Record<InstrumentKind, FormValues>;
}

let state: InstState = { kind: 'analemmatic', values: structuredClone(DEFAULTS) };
const subs = new Set<() => void>();
const emit = (): void => subs.forEach((l) => l());

export const getInstState = (): InstState => state;
export const subscribeInst = (l: () => void): (() => void) => {
  subs.add(l);
  return () => subs.delete(l);
};
export function useInstState(): InstState {
  return useSyncExternalStore(subscribeInst, getInstState);
}

export function setKind(kind: InstrumentKind): void {
  if (!INSTRUMENT_KINDS.includes(kind)) return;
  state = { ...state, kind };
  emit();
}
export function setValue(kind: InstrumentKind, key: string, value: string | boolean): void {
  state = { ...state, values: { ...state.values, [kind]: { ...state.values[kind], [key]: value } } };
  emit();
}
export function resetKind(kind: InstrumentKind): void {
  state = { ...state, values: { ...state.values, [kind]: { ...DEFAULTS[kind] } } };
  emit();
}
