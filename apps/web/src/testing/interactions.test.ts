import { describe, expect, it } from 'vitest';
import { countInteractions, type RawEvent } from './interactions.ts';

const click = (tag = 'button', target = 'b', inputType?: string): RawEvent => ({ type: 'click', tag, target, inputType });
const input = (target: string, inputType = 'text', tag = 'input'): RawEvent => ({ type: 'input', tag, target, inputType });
const key = (k: string, tag = 'button', target = 'b', inputType?: string, mods: Partial<RawEvent> = {}): RawEvent => ({ type: 'keydown', tag, target, key: k, inputType, ...mods });

describe('countInteractions', () => {
  it('counts button clicks', () => {
    expect(countInteractions([click(), click(), click()])).toBe(3);
  });
  it('counts one typing run in a field as one entry, however many characters', () => {
    const typed: RawEvent[] = [];
    for (const ch of '45.76') {
      typed.push(key(ch, 'input', 'lat', 'text'), input('lat'));
    }
    expect(countInteractions(typed)).toBe(1);
  });
  it('two fields are two entries, and returning to a field is a new entry', () => {
    expect(countInteractions([input('a'), input('a'), input('b'), input('b')])).toBe(2);
    expect(countInteractions([input('a'), click(), input('a')])).toBe(3);
  });
  it('counts non-printing keys on controls and ignores bare modifiers', () => {
    expect(countInteractions([key('Enter'), key('Tab'), key('Shift'), key('ArrowUp', 'input', 'n', 'text')])).toBe(3);
  });
  it('a printable key outside a text field counts, a shortcut inside a field counts', () => {
    expect(countInteractions([key('a', 'button')])).toBe(1);
    expect(countInteractions([key('z', 'input', 'f', 'text', { ctrl: true })])).toBe(1);
  });
  it('checkbox: one click, its input and change events add nothing; select counts on change only', () => {
    expect(countInteractions([click('input', 'c', 'checkbox'), input('c', 'checkbox'), { type: 'change', tag: 'input', target: 'c', inputType: 'checkbox' }])).toBe(1);
    expect(countInteractions([click('select', 's'), { type: 'change', tag: 'select', target: 's' }])).toBe(1);
  });
  it('clicks on plain containers do not count', () => {
    expect(countInteractions([click('div'), click('svg'), click('p')])).toBe(0);
  });
  it('the shortest guided path: two entries, six Next, one download is 9', () => {
    const path: RawEvent[] = [input('lat'), input('lon'), ...Array.from({ length: 6 }, () => click('button', 'next')), click('button', 'pdf')];
    expect(countInteractions(path)).toBe(9);
  });
});
