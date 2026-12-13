import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('dial colour variables', () => {
  const dial = read('./Dial2D.tsx');
  const css = read('../styles/app.css');
  const rootBlock = /:root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
  const defined = new Set([...rootBlock.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((m) => m[1]!));
  // --minw is the stroke floor set inline on the svg element, not a colour.
  const used = [...new Set([...dial.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]!))].filter((n) => n !== '--minw');

  it('Dial2D reads at least the tone, layer, analemma, shadow and halo variables', () => {
    for (const n of ['--dial-ink', '--dial-accent', '--dial-muted', '--dial-analemma', '--dial-cut', '--dial-halo', '--dial-shadow', '--dial-highlight']) expect(used).toContain(n);
  });
  it('every colour variable used by Dial2D is defined on :root', () => {
    expect(used.filter((n) => !defined.has(n))).toEqual([]);
  });
  it('Dial2D holds no literal colour apart from the attribute fallback of the numeral halo', () => {
    const literals = dial.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
    expect(literals).toEqual(['#fff']);
  });
  it('the default values on :root are the original dial colours', () => {
    const val = (n: string): string => new RegExp(`${n}:\\s*([^;]+);`).exec(rootBlock)?.[1] ?? '';
    expect(val('--dial-ink')).toBe('#141414');
    expect(val('--dial-accent')).toBe('#a31515');
    expect(val('--dial-muted')).toBe('#6b6b6b');
    expect(val('--dial-analemma')).toBe('#00695c');
    expect(val('--dial-shadow')).toBe('#0b4a9e');
  });
});
