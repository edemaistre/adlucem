/**
 * Canvas-drawn textures of the 3D view (no image file: the application is offline). Everything here takes colours as three.js
 * Color objects that the engine resolved from the design tokens, and returns textures the engine owns and disposes.
 * Greys used for bump and alpha maps are scalars (not interface colours).
 */
import { CanvasTexture, Color, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';

/** Deterministic pseudo-random sequence (mulberry32) so that the same pattern is drawn every time. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const css = (c: Color): string => c.getStyle();
const grey = (v: number): string => {
  const x = Math.min(1, Math.max(0, v));
  return new Color().setRGB(x, x, x, SRGBColorSpace).getStyle();
};

function canvasOf(w: number, h: number): { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D | null } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return { canvas, g: canvas.getContext('2d') };
}

function finish(tex: CanvasTexture, srgb: boolean, repeat: boolean): CanvasTexture {
  tex.colorSpace = srgb ? SRGBColorSpace : tex.colorSpace;
  if (repeat) {
    tex.wrapS = RepeatWrapping;
    tex.wrapT = RepeatWrapping;
  }
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface PatternMaps {
  map: CanvasTexture;
  bump: CanvasTexture;
  /** Size in mm of one repeat of the pattern. */
  tileMm: [number, number];
}

interface Unit {
  /** Position and size in canvas px, wrapping index (so a unit cut by the canvas edge keeps one colour). */
  x: number;
  y: number;
  w: number;
  h: number;
  key: number;
}

/**
 * Bricks (wall) or pavers (ground) as soft clay tiles: each unit has its own tone, a lit top-left edge and a shaded
 * bottom-right edge, the joints are the darkened tone of the unit. The bump map raises the units with soft shoulders.
 * Real sizes: brick 215 x 65 mm with 10 mm joints, paver 300 x 300 mm with 6 mm joints.
 */
export function patternMaps(kind: 'wall' | 'ground', unit: Color, tint: Color): PatternMaps {
  const px = 0.8; // canvas pixels per mm
  const tileMm: [number, number] = kind === 'wall' ? [860, 260] : [600, 600];
  const W = Math.round(tileMm[0] * px);
  const H = Math.round(tileMm[1] * px);
  const colour = canvasOf(W, H);
  const bump = canvasOf(W, H);
  const units: Unit[] = [];
  if (kind === 'wall') {
    const bw = 215 * px;
    const bh = 65 * px;
    for (let row = 0; row < 4; row++) {
      const off = row % 2 === 0 ? 0 : bw / 2;
      for (let i = -1; i < 5; i++) units.push({ x: i * bw + off, y: row * bh, w: bw, h: bh, key: row * 8 + (((i % 4) + 4) % 4) });
    }
  } else {
    const s = 300 * px;
    for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) units.push({ x: c * s, y: r * s, w: s, h: s, key: r * 2 + c });
  }
  const jointMm = kind === 'wall' ? 10 : 6;
  const j = jointMm * px;
  const radius = (kind === 'wall' ? 7 : 9) * px;
  const jointColour = unit.clone().multiplyScalar(0.5);
  const rnd = seeded(kind === 'wall' ? 7 : 11);
  // One tone per unit key.
  const tones = new Map<number, Color>();
  for (const u of units) {
    if (tones.has(u.key)) continue;
    const c = unit.clone();
    c.lerp(tint, rnd() * 0.35);
    c.multiplyScalar(0.88 + rnd() * 0.2);
    tones.set(u.key, c);
  }
  const g = colour.g;
  const gb = bump.g;
  const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  };
  if (g && gb) {
    g.fillStyle = css(jointColour);
    g.fillRect(0, 0, W, H);
    gb.fillStyle = grey(0.1);
    gb.fillRect(0, 0, W, H);
    for (const u of units) {
      const x = u.x + j / 2;
      const y = u.y + j / 2;
      const w = u.w - j;
      const h = u.h - j;
      const tone = tones.get(u.key)!;
      g.fillStyle = css(tone);
      roundRect(g, x, y, w, h, radius);
      g.fill();
      // Soft shoulders: lit on the top-left, shaded on the bottom-right (the light of the clay model comes from above the viewer).
      g.save();
      roundRect(g, x, y, w, h, radius);
      g.clip();
      const grad = g.createLinearGradient(x, y, x + w * 0.35, y + h);
      grad.addColorStop(0, css(tone.clone().multiplyScalar(1.1)));
      grad.addColorStop(1, css(tone.clone().multiplyScalar(0.9)));
      g.globalAlpha = 0.55;
      g.fillStyle = grad;
      g.fillRect(x, y, w, h);
      g.globalAlpha = 1;
      // A few soft pits, like a thumb pressed in clay.
      const pits = Math.round((w * h) / (px * px * 900));
      for (let k = 0; k < pits; k++) {
        const cx = x + rnd() * w;
        const cy = y + rnd() * h;
        const r = (0.8 + rnd() * 2.2) * px;
        const dark = rnd() < 0.5;
        const rg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        rg.addColorStop(0, css(dark ? tone.clone().multiplyScalar(0.8) : tone.clone().multiplyScalar(1.15)));
        rg.addColorStop(1, css(tone));
        g.globalAlpha = 0.5;
        g.fillStyle = rg;
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
      // Bump: a raised unit with a blurred shoulder (shadowBlur works in every browser, unlike the canvas filter property).
      gb.save();
      gb.shadowColor = grey(0.8);
      gb.shadowBlur = 5 * px;
      gb.fillStyle = grey(0.8);
      roundRect(gb, x + 1 * px, y + 1 * px, w - 2 * px, h - 2 * px, radius);
      gb.fill();
      gb.restore();
    }
  }
  const map = finish(new CanvasTexture(colour.canvas), true, true);
  const bumpTex = finish(new CanvasTexture(bump.canvas), false, true);
  return { map, bump: bumpTex, tileMm };
}

/** Soft blotches in grey, seamless, for the faint fingerprints of the clay (bump map of the plate and the gnomon). */
export function clayBumpTexture(): CanvasTexture {
  const S = 256;
  const { canvas, g } = canvasOf(S, S);
  if (g) {
    g.fillStyle = grey(0.5);
    g.fillRect(0, 0, S, S);
    const rnd = seeded(23);
    for (let k = 0; k < 520; k++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const r = 2 + rnd() * 9;
      const v = rnd() < 0.5 ? 0.28 : 0.74;
      for (const dx of [-S, 0, S]) {
        for (const dy of [-S, 0, S]) {
          const rg = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
          rg.addColorStop(0, grey(v));
          rg.addColorStop(1, grey(0.5));
          g.globalAlpha = 0.35;
          g.fillStyle = rg;
          g.beginPath();
          g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    g.globalAlpha = 1;
  }
  return finish(new CanvasTexture(canvas), false, true);
}

/** Vertical gradient for the backdrop of the scene (top and bottom colours are mixes of tokens). */
export function backdropTexture(top: Color, bottom: Color): CanvasTexture {
  const { canvas, g } = canvasOf(4, 256);
  if (g) {
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, css(top));
    grad.addColorStop(1, css(bottom));
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 256);
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

/** Radial falloff used as an alpha map: white in the middle, black at the edge (`hard` is the radius, 0..1, where the fall starts). */
export function falloffTexture(hard = 0): CanvasTexture {
  const S = 128;
  const { canvas, g } = canvasOf(S, S);
  if (g) {
    const rg = g.createRadialGradient(S / 2, S / 2, (S / 2) * hard, S / 2, S / 2, S / 2);
    rg.addColorStop(0, grey(1));
    rg.addColorStop(1, grey(0));
    g.fillStyle = rg;
    g.fillRect(0, 0, S, S);
  }
  const tex = new CanvasTexture(canvas);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

export interface TextTexture {
  /** Colour: opaque everywhere (the halo colour behind the letters), so that mipmaps never blend the letters with transparent black. */
  texture: Texture;
  /** Coverage of the letters and their halo, read from the green channel (material.alphaMap). */
  alpha: Texture;
  /** Width of the text, in em. */
  widthEm: number;
  /** Margin around the text in the texture, em. */
  padEm: number;
  /** Extent above and below the baseline, em (excluding the margin). */
  ascentEm: number;
  descentEm: number;
}

const EM_PX = 112;
const ASCENT_EM = 0.95;
const DESCENT_EM = 0.3;
const PAD_EM = 0.3;

/**
 * Lettering for the plate: `text` in `fill` with a halo of `halo` (the colour of the plate, as the 2D view's paper halo), drawn at a
 * fixed size and scaled by the engine to the entity's height. The font is the page font (Inter), read from `--font-ui`.
 */
export function textTexture(text: string, fill: Color, halo: Color, fontFamily: string): TextTexture {
  const font = `500 ${EM_PX}px ${fontFamily}`;
  const probe = canvasOf(8, 8);
  let widthPx = text.length * EM_PX * 0.6;
  if (probe.g) {
    probe.g.font = font;
    widthPx = probe.g.measureText(text).width;
  }
  const pad = PAD_EM * EM_PX;
  const w = Math.ceil(widthPx + 2 * pad);
  const h = Math.ceil((ASCENT_EM + DESCENT_EM) * EM_PX + 2 * pad);
  const { canvas, g } = canvasOf(w, h);
  const cover = canvasOf(w, h);
  const draw = (ctx: CanvasRenderingContext2D, stroke: string, ink: string, ground: string | null): void => {
    if (ground !== null) {
      ctx.fillStyle = ground;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.font = font;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.44 * EM_PX;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, pad, pad + ASCENT_EM * EM_PX);
    ctx.fillStyle = ink;
    ctx.fillText(text, pad, pad + ASCENT_EM * EM_PX);
  };
  if (g) draw(g, css(halo), css(fill), css(halo));
  if (cover.g) draw(cover.g, '#fff', '#fff', '#000');
  const finishText = (c: HTMLCanvasElement, srgb: boolean): CanvasTexture => {
    const t = new CanvasTexture(c);
    if (srgb) t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    t.generateMipmaps = true;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    return t;
  };
  const tex = finishText(canvas, true);
  const alpha = finishText(cover.canvas, false);
  return { texture: tex, alpha, widthEm: widthPx / EM_PX, padEm: PAD_EM, ascentEm: ASCENT_EM, descentEm: DESCENT_EM };
}

/** Resolves once the page font is usable for canvas text (offline, the font files are bundled), so that textures are not drawn in a fallback face. */
export function fontReady(): Promise<void> {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts) return Promise.resolve();
  return fonts.load('500 32px Inter').then(() => undefined).catch(() => undefined);
}

/** Where, in the plate's local frame, the quad of a text sits: x range and y range (in em) relative to the anchor point on the baseline. */
export function textQuadBox(tt: TextTexture, anchor: 'start' | 'middle' | 'end'): { x0: number; x1: number; y0: number; y1: number } {
  const left = anchor === 'start' ? 0 : anchor === 'middle' ? -tt.widthEm / 2 : -tt.widthEm;
  return { x0: left - tt.padEm, x1: left + tt.widthEm + tt.padEm, y0: -(tt.descentEm + tt.padEm), y1: tt.ascentEm + tt.padEm };
}
