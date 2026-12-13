// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { seeded, textQuadBox, textTexture, type TextTexture } from './clay.ts';

const tt = { texture: {}, widthEm: 2, padEm: 0.3, ascentEm: 0.95, descentEm: 0.3 } as unknown as TextTexture;

describe('seeded', () => {
  it('gives the same sequence for the same seed, in [0, 1), and another one for another seed', () => {
    const a = seeded(7);
    const b = seeded(7);
    const xs = Array.from({ length: 50 }, () => a());
    expect(Array.from({ length: 50 }, () => b())).toEqual(xs);
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    const c = seeded(8);
    expect(Array.from({ length: 50 }, () => c())).not.toEqual(xs);
  });
});

describe('textQuadBox: the quad of a text relative to its anchor on the baseline, in em', () => {
  it('centres the text on the anchor for middle, starts at it for start and ends at it for end, with the margin around', () => {
    const mid = textQuadBox(tt, 'middle');
    expect(mid.x0).toBeCloseTo(-1.3, 12);
    expect(mid.x1).toBeCloseTo(1.3, 12);
    const start = textQuadBox(tt, 'start');
    expect(start.x0).toBeCloseTo(-0.3, 12);
    expect(start.x1).toBeCloseTo(2.3, 12);
    const end = textQuadBox(tt, 'end');
    expect(end.x0).toBeCloseTo(-2.3, 12);
    expect(end.x1).toBeCloseTo(0.3, 12);
    // The baseline (y = 0) is inside the quad: letters rise by the ascent and descend by the descent.
    expect(mid.y0).toBeCloseTo(-0.6, 12);
    expect(mid.y1).toBeCloseTo(1.25, 12);
  });
});

describe('textTexture: colour and coverage are separate textures', () => {
  it('returns an opaque colour map and a distinct coverage map, so that mipmaps do not draw a dark fringe around the halo', () => {
    const t = textTexture('XII', new Color(0.1, 0.1, 0.1), new Color(0.8, 0.7, 0.6), 'sans-serif');
    expect(t.alpha).not.toBe(t.texture);
    expect(t.alpha.image).not.toBe(t.texture.image);
    expect(t.texture.colorSpace).toBe('srgb');
    expect(t.alpha.colorSpace).not.toBe('srgb');
    t.texture.dispose();
    t.alpha.dispose();
  });
});

describe('engine source guards', () => {
  it('does not use PCFSoftShadowMap, which three removed (it logs a console warning on every renderer)', () => {
    const src = readFileSync(fileURLToPath(import.meta.resolve('./engine.ts')), 'utf8');
    expect(src).not.toMatch(/PCFSoftShadowMap(?! is removed)/);
    expect(src).toMatch(/shadowMap\.type = PCFShadowMap/);
  });
  it('gives the lettering quads the coverage map as alphaMap', () => {
    const src = readFileSync(fileURLToPath(import.meta.resolve('./engine.ts')), 'utf8');
    expect(src).toMatch(/alphaMap: tt\.alpha/);
  });
});
