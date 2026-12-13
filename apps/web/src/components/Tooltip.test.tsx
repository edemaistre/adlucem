// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Tooltip } from './Tooltip.tsx';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<Tooltip label="Share"><button type="button" aria-label="Share">i</button></Tooltip>));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});
const tip = (): HTMLElement => host.querySelector('[role="tooltip"]')!;
const button = (): HTMLElement => host.querySelector('button')!;
const pointer = (type: string, pointerType: string): void => {
  const e = new Event(type, { bubbles: true });
  Object.defineProperty(e, 'pointerType', { value: pointerType });
  act(() => void button().dispatchEvent(e));
};

describe('Tooltip', () => {
  it('opens after the hover delay for a mouse, never for touch, and closes on leave', () => {
    expect(tip().dataset.open).toBe('false');
    pointer('pointerover', 'touch');
    act(() => void vi.advanceTimersByTime(1000));
    expect(tip().dataset.open).toBe('false');
    pointer('pointerover', 'mouse');
    act(() => void vi.advanceTimersByTime(200));
    expect(tip().dataset.open).toBe('false');
    act(() => void vi.advanceTimersByTime(300));
    expect(tip().dataset.open).toBe('true');
    pointer('pointerout', 'mouse');
    expect(tip().dataset.open).toBe('false');
  });
  it('opens at once on keyboard focus, closes on blur and on Escape', () => {
    act(() => button().focus());
    expect(tip().dataset.open).toBe('true');
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(tip().dataset.open).toBe('false');
    act(() => button().blur());
    act(() => button().focus());
    expect(tip().dataset.open).toBe('true');
    act(() => button().blur());
    expect(tip().dataset.open).toBe('false');
  });
  it('the button is described by the tooltip', () => {
    expect(button().getAttribute('aria-describedby')).toBe(tip().id);
  });
});
