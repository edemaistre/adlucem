/**
 * sceneDescription(doc, instantMs): everything the 3D view draws, as plain data in ENU millimetres (x East, y North, z Up),
 * computed from the kernel. No three.js here, so it is testable in Node.
 *
 * Mapping used everywhere (conventions.md sections 4 and 5): a point (x, y, z) in the drawing axes of the plane (z along
 * the outward normal) is the ENU point x U + y V + z n, with (U, V, n) from planeFrame. The plane origin is the ENU origin.
 */
import type { DialDocument } from '@adlucem/document';
import { buildContext, fromPlane, render, simulate } from '@adlucem/gnomonics';
import { sunDirectionEnu } from '@adlucem/astro';
import type { Layer } from '@adlucem/drawing';

export type V3 = [number, number, number];
export type V2 = [number, number];

/** How a line is coloured, the same classes as the 2D view (Dial2D classOf): each maps to one --d-* token of the page. */
export type LineRole = 'cut' | 'engrave' | 'hour' | 'half' | 'decl' | 'mark';

export interface SceneLine {
  id: string;
  layer: Layer;
  tone: 'ink' | 'accent' | 'muted';
  role: LineRole;
  closed: boolean;
  /** Points in the drawing axes of the plane, mm. */
  points: V2[];
  /** The same points in ENU, mm. */
  pointsEnu: V3[];
}

/** A text entity of the drawing IR (numerals, labels, scale text) placed on the plane, same mapping as the lines. */
export interface SceneText {
  id: string;
  layer: Layer;
  tone: 'ink' | 'accent' | 'muted';
  text: string;
  /** Em height of the lettering, mm (the 2D view uses it as the font size). */
  heightMm: number;
  /** Counter-clockwise degrees as seen from the front of the plane. */
  angleDeg: number;
  anchor: 'start' | 'middle' | 'end';
  /** Anchor point (on the baseline) in the drawing axes of the plane, mm. */
  position: V2;
  /** The same point in ENU, mm. */
  positionEnu: V3;
  /** Unit vector along the baseline (reading direction) in ENU. */
  baselineEnu: V3;
  /** Unit vector from the baseline towards the top of the letters in ENU. */
  upEnu: V3;
}

export type SurfaceKind = 'wall' | 'ground' | 'free';

/**
 * What the plate is fixed on. 'ground': a flat plate (normal within 5 degrees of the vertical), pavement against its back.
 * 'wall': a standing plate (normal within 5 degrees of the horizontal), bricks against its back. 'free': any tilted plate (inclined,
 * polar, equatorial): the ground stays HORIZONTAL, below the plate, and the plate stands above it on two posts. The ground is never
 * parallel to a tilted plate (it is only at the poles, where the equatorial plate is flat).
 */
export function surfaceOf(n: V3): SurfaceKind {
  const z = Math.abs(n[2]);
  if (z >= Math.cos((5 * Math.PI) / 180)) return 'ground';
  if (z <= Math.sin((5 * Math.PI) / 180)) return 'wall';
  return 'free';
}

export interface SceneDescription {
  instantMs: number;
  /** Plane frame vectors in ENU: drawing axes U, V and outward normal n. */
  frame: { U: V3; V: V3; n: V3 };
  plate: {
    /** Outline polygon in the drawing axes, mm, counter-clockwise as drawn. */
    outline: V2[];
    /** The outline vertices in ENU, mm. */
    vertices: V3[];
    /** Largest distance of an outline vertex from the plane origin, mm. */
    radiusMm: number;
    /** Centre of the outline bounding box in ENU, mm. */
    centre: V3;
  };
  gnomon: {
    kind: 'polarStyle' | 'perpendicular' | 'nodus';
    /** Lower end of the gnomon segment (foot, or style base) in ENU. */
    from: V3;
    /** Free end of the gnomon segment in ENU. */
    to: V3;
    /** Nodus in ENU. */
    nodus: V3;
    /** Rendered thickness, mm. */
    thicknessMm: number;
  };
  /** What the plate is fixed on: a wall (brick pattern) when the plane stands up, the ground (pavement pattern) when it lies flat. */
  surface: SurfaceKind;
  /** ENU height (mm) of the horizontal ground under a tilted plate ('free' surface only), else null. */
  groundZMm: number | null;
  /** Unit vector from the site to the Sun in ENU. */
  sunDirection: V3;
  sunAltitudeDeg: number;
  sunAzimuthDeg: number;
  /** Sun above the horizon and in front of the plane. */
  sunlit: boolean;
  /** Where the kernel puts the shadow of the nodus, ENU mm on the plane, or null when the face is not lit. */
  shadowTip: V3 | null;
  /** Shadow of the style or gnomon, ENU mm, or null. */
  styleShadow: { from: V3; to: V3 } | null;
  /** Hour lines and the other drawing lines (circles sampled), from render(doc). */
  lines: SceneLine[];
  /** Hour numerals, labels and every other text entity of the drawing, from render(doc). */
  texts: SceneText[];
  /** Hash of everything that does not move with the instant (plate, frame, gnomon, lines, texts): equal keys mean the static meshes can stay. */
  staticKey: string;
}

const LINE_LAYERS: ReadonlySet<Layer> = new Set<Layer>(['hours', 'declination', 'analemma', 'furniture', 'construction', 'engrave', 'cut']);
const ARC_STEPS = 96;

/** Outline polygon in the drawing axes (rectangles, circles and ellipses are sampled; polygons are used as given). */
export function outlinePolygon(doc: DialDocument): V2[] {
  const o = doc.outline;
  switch (o.kind) {
    case 'rect': {
      const [cx, cy] = o.centerMm;
      const hw = o.widthMm / 2;
      const hh = o.heightMm / 2;
      return [[cx - hw, cy - hh], [cx + hw, cy - hh], [cx + hw, cy + hh], [cx - hw, cy + hh]];
    }
    case 'circle':
    case 'ellipse': {
      const rx = o.kind === 'circle' ? o.diameterMm / 2 : o.widthMm / 2;
      const ry = o.kind === 'circle' ? o.diameterMm / 2 : o.heightMm / 2;
      const [cx, cy] = o.centerMm;
      return Array.from({ length: ARC_STEPS }, (_, i) => {
        const a = (2 * Math.PI * i) / ARC_STEPS;
        return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as V2;
      });
    }
    case 'polygon':
      return o.pointsMm.map((p) => [p[0], p[1]] as V2);
  }
}

/** Colour class of a line, as in the 2D view (Dial2D.tsx classOf), so that 2D and 3D agree on which lines are ink, light, blue or grey. */
export function lineRole(layer: Layer, tone: 'ink' | 'accent' | 'muted' | undefined, strokeMm: number | undefined): LineRole {
  switch (layer) {
    case 'cut': return 'cut';
    case 'engrave': return 'engrave';
    case 'hours': return tone === 'muted' || (strokeMm !== undefined && strokeMm < 0.3) ? 'half' : 'hour';
    case 'declination':
    case 'analemma': return 'decl';
    case 'construction': return 'mark';
    case 'furniture': return tone === 'muted' ? 'mark' : 'hour';
    default: return 'hour';
  }
}

/** Plane vector (x, y) in the drawing axes to ENU (x U + y V). */
const planeVec = (f: { U: V3; V: V3 }, x: number, y: number): V3 => [x * f.U[0] + y * f.V[0], x * f.U[1] + y * f.V[1], x * f.U[2] + y * f.V[2]];

/** FNV-1a style rolling hash over numbers (to 0.001) and strings, as 8 hex digits. */
function hashScene(parts: Iterable<number | string>): string {
  let h = 0x811c9dc5;
  for (const x of parts) {
    if (typeof x === 'string') {
      for (let i = 0; i < x.length; i++) h = Math.imul(h ^ x.charCodeAt(i), 16777619);
      h = Math.imul(h ^ 0x1f, 16777619);
    } else {
      h = Math.imul(h ^ (Math.round(x * 1000) | 0), 16777619);
    }
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export interface SunRay {
  /** Start of the ray, towards the Sun, ENU mm. */
  from: V3;
  /** End of the ray: where it meets the plane of the plate, or `from` + maxLength when it does not (grazing Sun), ENU mm. */
  to: V3;
  lengthMm: number;
  /** The ray meets the plane of the plate within the length cap. */
  reachesPlane: boolean;
  /** Offsets of the ray from the central one along the two axes of the bundle (see SunRays.axes), mm. */
  offsetMm: [number, number];
  /** Rank along each axis: -half..+half; the central ray is [0, 0]. */
  rank: [number, number];
  central: boolean;
}

export interface SunRays {
  /** Unit direction of travel of the light: minus SceneDescription.sunDirection. */
  direction: V3;
  /** Axes across which the bundle is spread, both unit and perpendicular to the direction: `across` lies in the plane of the plate, `along` is perpendicular to `across`. */
  axes: { across: V3; along: V3 };
  /** Position of the Sun glyph: on the line through the nodus, `distanceMm` towards the Sun. */
  sunPosition: V3;
  distanceMm: number;
  /** The Sun is above the horizon. When false the bundle is not to be drawn, only a dimmed glyph. */
  aboveHorizon: boolean;
  /** The Sun is in front of the plate (its face is lit). When false the rays point at the back of the plate and are dimmed. */
  facing: boolean;
  /** Rays ordered by `along` rank, then by `across` rank, both ascending. */
  rays: SunRay[];
}

export interface SunRayOptions {
  /** Distance of the Sun glyph from the nodus, mm. Default 2.2 plate radii. */
  distanceMm?: number;
  /** Rays across the plate width (odd). Default 7. */
  columns?: number;
  /** Rays in the other direction (odd). Default 3. */
  rows?: number;
}

/**
 * The bundle of parallel rays drawn from the Sun to the plate: every ray runs along minus the true Sun direction, the central
 * one through the nodus. They start on a plane perpendicular to the Sun at `distanceMm` from the nodus and end where they meet
 * the plane of the plate (the central one at the kernel's shadow tip when the face is lit). The spread covers the plate width.
 */
export function sunRays(d: SceneDescription, opts: SunRayOptions = {}): SunRays {
  const R = Math.max(d.plate.radiusMm, 1e-9);
  const s = unit3(d.sunDirection);
  const n = d.frame.n;
  const distanceMm = opts.distanceMm ?? 2.2 * R;
  const columns = Math.max(1, Math.floor(opts.columns ?? 7) | 1);
  const rows = Math.max(1, Math.floor(opts.rows ?? 3) | 1);
  // `across`: in the plate plane and perpendicular to the Sun, so that the length of the rays does not change along it. When the Sun is on the normal any in-plane direction will do.
  let across = cross3(s, n);
  if (Math.hypot(across[0], across[1], across[2]) < 1e-6) across = d.frame.U;
  across = unit3(across);
  const along = unit3(cross3(s, across));
  const nodus = d.gnomon.nodus;
  const sunPosition: V3 = [nodus[0] + s[0] * distanceMm, nodus[1] + s[1] * distanceMm, nodus[2] + s[2] * distanceMm];
  const sn = dot3(s, n);
  const maxLength = 4 * distanceMm;
  const stepAcross = columns > 1 ? (2 * 0.9 * R) / (columns - 1) : 0;
  const stepAlong = rows > 1 ? (2 * 0.5 * R) / (rows - 1) : 0;
  const rays: SunRay[] = [];
  const halfC = (columns - 1) / 2;
  const halfR = (rows - 1) / 2;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const rj = j - halfR;
      const ri = i - halfC;
      const oa = ri * stepAcross;
      const ob = rj * stepAlong;
      const from: V3 = [
        sunPosition[0] + oa * across[0] + ob * along[0],
        sunPosition[1] + oa * across[1] + ob * along[1],
        sunPosition[2] + oa * across[2] + ob * along[2],
      ];
      // Distance along minus s from `from` to the plane n . p = 0.
      const tPlane = Math.abs(sn) > 1e-9 ? dot3(from, n) / sn : Infinity;
      const reachesPlane = tPlane > 0 && tPlane <= maxLength;
      const lengthMm = reachesPlane ? tPlane : maxLength;
      rays.push({
        from,
        to: [from[0] - s[0] * lengthMm, from[1] - s[1] * lengthMm, from[2] - s[2] * lengthMm],
        lengthMm,
        reachesPlane,
        offsetMm: [oa, ob],
        rank: [ri, rj],
        central: ri === 0 && rj === 0,
      });
    }
  }
  return { direction: [-s[0], -s[1], -s[2]], axes: { across, along }, sunPosition, distanceMm, aboveHorizon: d.sunAltitudeDeg > 0, facing: sn > 0, rays };
}

export function sceneDescription(doc: DialDocument, instantMs: number): SceneDescription {
  const ctx = buildContext(doc);
  const f = ctx.frame;
  const toEnu = (p: V3): V3 => fromPlane(f, p);
  const state = simulate(doc, instantMs);
  const sun = sunDirectionEnu(instantMs, ctx.latRad, ctx.lonRad);

  const outline = outlinePolygon(doc);
  const vertices = outline.map((p) => toEnu([p[0], p[1], 0]));
  const radiusMm = Math.max(...outline.map((p) => Math.hypot(p[0], p[1])), 1e-9);
  const xs = outline.map((p) => p[0]);
  const ys = outline.map((p) => p[1]);
  const centre = toEnu([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 0]);

  const c = ctx.caster;
  const nodus = toEnu(c.nodus);
  let from: V3;
  let to: V3;
  if (c.kind === 'polarStyle' && c.styleBase && c.styleDir) {
    from = toEnu(c.styleBase);
    to = toEnu([c.styleBase[0] + c.styleLengthMm * c.styleDir[0], c.styleBase[1] + c.styleLengthMm * c.styleDir[1], c.styleBase[2] + c.styleLengthMm * c.styleDir[2]]);
  } else {
    from = toEnu([c.foot[0], c.foot[1], 0]);
    to = nodus;
  }

  const ir = render(doc);
  const lines: SceneLine[] = [];
  const texts: SceneText[] = [];
  for (const e of ir.entities) {
    if (e.type === 'text') {
      if (e.text.length === 0 || !(e.heightMm > 0)) continue;
      const a = ((e.angleDeg ?? 0) * Math.PI) / 180;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      texts.push({
        id: e.id, layer: e.layer, tone: e.style?.tone ?? 'ink', text: e.text, heightMm: e.heightMm, angleDeg: e.angleDeg ?? 0, anchor: e.anchor ?? 'middle',
        position: [e.position[0], e.position[1]], positionEnu: planeVec(f, e.position[0], e.position[1]), baselineEnu: planeVec(f, ca, sa), upEnu: planeVec(f, -sa, ca),
      });
      continue;
    }
    if (!LINE_LAYERS.has(e.layer)) continue;
    let pts: V2[];
    let closed: boolean;
    if (e.type === 'circle') {
      pts = Array.from({ length: ARC_STEPS }, (_, i) => [e.center[0] + e.radiusMm * Math.cos((2 * Math.PI * i) / ARC_STEPS), e.center[1] + e.radiusMm * Math.sin((2 * Math.PI * i) / ARC_STEPS)] as V2);
      closed = true;
    } else {
      if (e.points.length < 2) continue;
      pts = e.points.map((p) => [p[0], p[1]] as V2);
      closed = e.closed === true;
    }
    lines.push({ id: e.id, layer: e.layer, tone: e.style?.tone ?? 'ink', role: lineRole(e.layer, e.style?.tone, e.style?.strokeMm), closed, points: pts, pointsEnu: pts.map((p) => toEnu([p[0], p[1], 0])) });
  }

  const keyParts: (number | string)[] = [doc.outline.kind, ...f.U, ...f.V, ...f.n, ...from, ...to, ...nodus, c.thicknessMm, c.kind];
  for (const p of outline) keyParts.push(p[0], p[1]);
  for (const l of lines) {
    keyParts.push(l.id, l.role, l.closed ? 1 : 0, l.points.length);
    for (const p of l.points) keyParts.push(p[0], p[1]);
  }
  for (const tx of texts) keyParts.push(tx.id, tx.text, tx.layer, tx.tone, tx.heightMm, tx.angleDeg, tx.anchor, tx.position[0], tx.position[1]);

  return {
    instantMs,
    frame: { U: f.U, V: f.V, n: f.n },
    plate: { outline, vertices, radiusMm, centre },
    gnomon: { kind: c.kind, from, to, nodus, thicknessMm: c.thicknessMm },
    surface: surfaceOf(f.n),
    groundZMm: surfaceOf(f.n) === 'free' ? Math.min(...outline.map((q) => toEnu([q[0], q[1], 0])[2])) - 0.3 * radiusMm : null,
    sunDirection: [sun[0], sun[1], sun[2]],
    sunAltitudeDeg: state.sunAltitudeDeg,
    sunAzimuthDeg: state.sunAzimuthDeg,
    sunlit: state.sunlit,
    shadowTip: state.shadowTipMm ? toEnu([state.shadowTipMm[0], state.shadowTipMm[1], 0]) : null,
    styleShadow: state.styleShadowMm ? { from: toEnu([state.styleShadowMm.from[0], state.styleShadowMm.from[1], 0]), to: toEnu([state.styleShadowMm.to[0], state.styleShadowMm.to[1], 0]) } : null,
    lines,
    texts,
    staticKey: hashScene(keyParts),
  };
}

/** ENU (x East, y North, z Up) to three.js world axes (x right = East, y up, z towards the viewer = South). */
export const enuToThree = (p: V3): V3 => [p[0], p[2], -p[1]];
