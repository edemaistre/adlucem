import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { graphicPairs, readTokens, textPairs } from './contrast.ts';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const components = readFileSync(new URL('./components.css', import.meta.url), 'utf8');
const kit = JSON.parse(readFileSync(new URL('../../../../design/adlucem-design-system-0.1-source/tokens/tokens.json', import.meta.url), 'utf8')) as { color: Record<'light' | 'dark', Record<string, string>>; effects_and_drawing: Record<'light' | 'dark', Record<string, string>> };

describe('tokens.css', () => {
  for (const theme of ['light', 'dark'] as const) {
    const t = readTokens(css, theme);
    it(`${theme}: every text pair that occurs in the interface reaches 4.5:1 (11 px labels included)`, () => {
      const failing = textPairs(t).filter((p) => !p.ok).map((p) => `${p.fg} on ${p.bg}: ${p.ratio.toFixed(2)}`);
      expect(failing).toEqual([]);
    });
    it(`${theme}: focus ring, sun and the dial strokes reach 3:1 on the paper`, () => {
      const failing = graphicPairs(t).filter((p) => !p.ok).map((p) => `${p.fg} on ${p.bg}: ${p.ratio.toFixed(2)}`);
      expect(failing).toEqual([]);
    });
    it(`${theme}: carries every token of the design kit, with the kit values except the two documented contrast fixes`, () => {
      const changed: Record<string, string> = theme === 'light' ? { 'sun-ink': '#B5460A', ok: '#147A3A' } : {};
      const kitTokens = { ...kit.color[theme], ...kit.effects_and_drawing[theme] };
      const norm = (v: string): string => v.replace(/\s+/g, '').toLowerCase();
      for (const [name, value] of Object.entries(kitTokens)) {
        expect(t[name], `--${name} missing`).toBeDefined();
        expect(norm(t[name]!), `--${name}`).toBe(norm(changed[name] ?? value));
      }
    });
  }
  it('the two themes define the same names', () => {
    const l = Object.keys(readTokens(css, 'light'));
    const d = Object.keys(readTokens(css, 'dark'));
    for (const n of d) expect(l, `--${n} is dark-only`).toContain(n);
  });
  it('layout tokens, titlebar insets and coarse-pointer sizing are present', () => {
    for (const n of ['--titlebar-inset-left', '--titlebar-inset-right', '--topbar-h', '--rail-w', '--inspector-w', '--sheet-max']) expect(css).toContain(n);
    expect(/@media \(pointer: coarse\)\s*\{[^}]*--h-control: 44px/.test(css)).toBe(true);
  });
  it('components.css holds no literal colour, no gradient, no url() and no font request', () => {
    const noComments = components.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(noComments.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
    expect(noComments.match(/\brgba?\(/g) ?? []).toEqual([]);
    expect(noComments).not.toMatch(/gradient\(/);
    expect(noComments).not.toMatch(/url\(|@import/);
  });
  it('components.css respects prefers-reduced-motion', () => {
    expect(components).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });
});

describe('fonts.css', () => {
  const fonts = readFileSync(new URL('./fonts.css', import.meta.url), 'utf8');
  it('serves every face from /fonts with swap and a unicode-range, and never from a remote host', () => {
    const faces = fonts.match(/@font-face[^}]*}/g) ?? [];
    expect(faces).toHaveLength(8);
    for (const f of faces) {
      expect(f).toMatch(/url\('\/fonts\/[\w-]+\.woff2'\)/);
      expect(f).toContain('font-display: swap');
      expect(f).toContain('unicode-range');
    }
    expect(fonts).not.toMatch(/https?:/);
    for (const m of fonts.matchAll(/url\('\/fonts\/([\w-]+\.woff2)'\)/g)) expect(existsSync(fileURLToPath(new URL(`../../public/fonts/${m[1]!}`, import.meta.url))), m[1]).toBe(true);
  });
});
