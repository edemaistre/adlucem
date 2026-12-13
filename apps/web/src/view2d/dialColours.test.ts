import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');

/**
 * The screen colours and widths of the dial come from the d-* classes of the design system (styles/components.css), which read the --d-* tokens
 * (styles/tokens.css, light and dark). Dial2D only picks a class per entity. The exports never read any of this.
 */
describe('dial colour variables', () => {
  const dial = read('./Dial2D.tsx');
  const tokens = read('../styles/tokens.css');
  const components = read('../styles/components.css');
  const dialCss = read('../styles/dial.css');
  const app = read('../styles/app.css');
  const block = (head: string): string => {
    const start = tokens.indexOf(head);
    return tokens.slice(start, tokens.indexOf('\n}', start));
  };
  const light = block(':root {');
  const dark = block(':root[data-theme="dark"] {');
  const names = (b: string): Set<string> => new Set([...b.matchAll(/^\s*(--[\w-]+)\s*:|[;{]\s*(--[\w-]+)\s*:/gm)].map((m) => (m[1] ?? m[2])!));
  const definedLight = names(light);
  const definedDark = names(dark);
  const rule = (css: string, cls: string): string => new RegExp(`^\\.${cls}\\s*\\{([^}]*)\\}`, 'm').exec(css)?.[1] ?? '';

  it('the d-* tokens exist in the light and in the dark theme', () => {
    for (const n of ['--d-cut', '--d-engrave', '--d-hour', '--d-half', '--d-decl', '--d-mark', '--d-shadow', '--d-text']) {
      expect(definedLight.has(n), `${n} light`).toBe(true);
      expect(definedDark.has(n), `${n} dark`).toBe(true);
    }
  });
  it('each d-* class of the kit reads its token (paper for the cut fill and the numeral halo)', () => {
    const expected: Record<string, string> = { 'd-cut': '--d-cut', 'd-engrave': '--d-engrave', 'd-hour': '--d-hour', 'd-half': '--d-half', 'd-decl': '--d-decl', 'd-mark': '--d-mark', 'd-shadow': '--d-shadow', 'd-nodus': '--d-shadow', 'd-text': '--d-text' };
    for (const [cls, token] of Object.entries(expected)) expect(rule(components, cls), cls).toContain(`var(${token})`);
    expect(rule(components, 'd-cut')).toContain('fill: var(--paper)');
    expect(rule(components, 'd-text')).toContain('stroke: var(--paper)');
    expect(rule(components, 'd-text')).toContain('paint-order: stroke');
  });
  it('Dial2D picks a d-* class for every layer and for the shadow, and takes no colour or width from the entity style', () => {
    for (const cls of ['d-cut', 'd-engrave', 'd-hour', 'd-half', 'd-decl', 'd-mark', 'd-shadow', 'd-nodus', 'd-text']) expect(dial, cls).toContain(cls);
    expect(dial).not.toMatch(/stroke=\{|fill=\{|strokeWidth=/);
  });
  it('the layer chips are coloured by the d-* tokens only', () => {
    const used = [...new Set([...dial.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]!))];
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((n) => !/^--d-/.test(n))).toEqual([]);
    for (const n of used) expect(definedLight.has(n), n).toBe(true);
  });
  it('the retired --dial-* aliases are gone', () => {
    expect(app).not.toMatch(/--dial-/);
    expect(dial).not.toMatch(/--dial-/);
  });
  it('the files of the dial area hold no literal colour', () => {
    const files = ['./Dial2D.tsx', '../styles/dial.css', '../styles/instruments.css', '../modules/view3d/View3D.tsx', '../modules/view3d/engine.ts', '../modules/watch/WatchPanel.tsx', '../instruments/InstrumentsPanel.tsx', '../instruments/InstrumentsStage.tsx', '../instruments/SolverPanel.tsx', '../instruments/SolverStage.tsx'];
    for (const f of files) {
      const text = read(f);
      expect(text.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [], `${f}: hex`).toEqual([]);
      expect(text.match(/\b(rgba?|hsla?)\(/g) ?? [], `${f}: functional colour`).toEqual([]);
    }
  });
  it('the 3D engine reads its colours from the page tokens and exposes a theme refresh', () => {
    const engine = read('../modules/view3d/engine.ts');
    for (const n of ['--canvas', '--paper', '--d-cut', '--d-hour', '--d-decl', '--d-mark', '--d-shadow', '--sun', '--ink-2']) expect(engine, n).toContain(n);
    expect(engine).toContain('refreshTheme');
    expect(read('../modules/view3d/View3D.tsx')).toContain("attributeFilter: ['data-theme']");
  });
  it('the dark theme changes the drawing tokens (ink strokes become light)', () => {
    const val = (b: string, n: string): string => new RegExp(`${n}:\\s*([^;]+);`).exec(b)?.[1]?.trim() ?? '';
    expect(val(light, '--d-hour')).toBe('#111318');
    expect(val(dark, '--d-hour')).toBe('#F1F2F4');
    expect(val(light, '--d-shadow')).toBe('#F26A1B');
    expect(val(dark, '--d-shadow')).toBe('#FF8A3D');
  });
  it('the screen widths are in dial.css, not in the exports', () => {
    expect(dialCss).toContain('.dial .d-hour');
    const exporters = ['../../../../packages/exporters/src/svg.ts', '../../../../packages/exporters/src/pdf.ts', '../../../../packages/exporters/src/dxf.ts'];
    for (const f of exporters) {
      try {
        expect(read(f)).not.toMatch(/--d-|dial\.css|d-hour/);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      }
    }
  });
});
