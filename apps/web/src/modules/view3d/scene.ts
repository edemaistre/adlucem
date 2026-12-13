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

export interface SceneLine {
  id: string;
  layer: Layer;
  tone: 'ink' | 'accent' | 'muted';
  closed: boolean;
  /** Points in the drawing axes of the plane, mm. */
  points: V2[];
  /** The same points in ENU, mm. */
  pointsEnu: V3[];
}

export type SurfaceKind = 'wall' | 'ground';

/** Ground when the outward normal of the plane is closer to the vertical than 60 degrees, a wall otherwise. */
export function surfaceOf(n: V3): SurfaceKind {
  return Math.abs(n[2]) >= 0.5 ? 'ground' : 'wall';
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
  /** Hour lines and the other drawing lines, from render(doc). */
  lines: SceneLine[];
}

const LINE_LAYERS: ReadonlySet<Layer> = new Set<Layer>(['hours', 'declination', 'analemma', 'furniture', 'engrave', 'cut']);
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
  for (const e of ir.entities) {
    if (e.type !== 'polyline' || !LINE_LAYERS.has(e.layer) || e.points.length < 2) continue;
    const pts = e.points.map((p) => [p[0], p[1]] as V2);
    lines.push({ id: e.id, layer: e.layer, tone: e.style?.tone ?? 'ink', closed: e.closed === true, points: pts, pointsEnu: pts.map((p) => toEnu([p[0], p[1], 0])) });
  }

  return {
    instantMs,
    frame: { U: f.U, V: f.V, n: f.n },
    plate: { outline, vertices, radiusMm, centre },
    gnomon: { kind: c.kind, from, to, nodus, thicknessMm: c.thicknessMm },
    surface: surfaceOf(f.n),
    sunDirection: [sun[0], sun[1], sun[2]],
    sunAltitudeDeg: state.sunAltitudeDeg,
    sunAzimuthDeg: state.sunAzimuthDeg,
    sunlit: state.sunlit,
    shadowTip: state.shadowTipMm ? toEnu([state.shadowTipMm[0], state.shadowTipMm[1], 0]) : null,
    styleShadow: state.styleShadowMm ? { from: toEnu([state.styleShadowMm.from[0], state.styleShadowMm.from[1], 0]), to: toEnu([state.styleShadowMm.to[0], state.styleShadowMm.to[1], 0]) } : null,
    lines,
  };
}

/** ENU (x East, y North, z Up) to three.js world axes (x right = East, y up, z towards the viewer = South). */
export const enuToThree = (p: V3): V3 => [p[0], p[2], -p[1]];
