import type { DrawingIR, Entity } from '@adlucem/drawing';

export interface GnomonTemplateParams {
  /** Length of the base edge (the edge that lies on the dial face), mm. */
  baseMm: number;
  /**
   * Style angle, degrees, between the base and the style edge (the hypotenuse), measured at the far end of the base.
   * For a polar style on a horizontal dial this is the latitude. Open interval (0, 90).
   */
  styleAngleDeg: number;
  /** Mounting tab hanging below the base: width along the base and length away from it, mm. */
  tab: { widthMm: number; lengthMm: number; /** Distance from the near end of the base to the tab, mm. Default: centred. */ offsetMm?: number };
  /** Diameter of one mounting hole centred in the tab, mm. Omit for none. */
  holeDiameterMm?: number;
  /** Text engraved on the plate (for example the latitude it was cut for). Omit for none. */
  label?: string;
  /** Height of the engraved label, mm. Default 4. */
  labelHeightMm?: number;
}

export interface GnomonTemplateGeometry {
  baseMm: number;
  /** Height of the plate, perpendicular to the base: base * tan(style angle). */
  heightMm: number;
  /** Length of the style edge. */
  hypotenuseMm: number;
  /** Area of the right triangle alone. */
  triangleAreaMm2: number;
  /** Area of the whole cut-out, triangle plus tab. */
  plateAreaMm2: number;
  tabOffsetMm: number;
}

/** Closed-form dimensions of the template. Throws RangeError on impossible input. */
export function gnomonTemplateGeometry(p: GnomonTemplateParams): GnomonTemplateGeometry {
  if (!(Number.isFinite(p.baseMm) && p.baseMm > 0)) throw new RangeError('baseMm must be positive');
  if (!(Number.isFinite(p.styleAngleDeg) && p.styleAngleDeg > 0 && p.styleAngleDeg < 90)) throw new RangeError('styleAngleDeg must be between 0 and 90 exclusive');
  const { widthMm, lengthMm } = p.tab;
  if (!(Number.isFinite(widthMm) && widthMm > 0 && Number.isFinite(lengthMm) && lengthMm > 0)) throw new RangeError('tab width and length must be positive');
  if (widthMm > p.baseMm) throw new RangeError('tab is wider than the base');
  const offset = p.tab.offsetMm ?? (p.baseMm - widthMm) / 2;
  if (!(Number.isFinite(offset) && offset >= 0 && offset + widthMm <= p.baseMm + 1e-9)) throw new RangeError('tab offset puts the tab outside the base');
  if (p.holeDiameterMm !== undefined && !(p.holeDiameterMm > 0 && p.holeDiameterMm < Math.min(widthMm, lengthMm))) throw new RangeError('hole diameter must be positive and smaller than the tab');
  const a = (p.styleAngleDeg * Math.PI) / 180;
  const h = p.baseMm * Math.tan(a);
  return {
    baseMm: p.baseMm,
    heightMm: h,
    hypotenuseMm: p.baseMm / Math.cos(a),
    triangleAreaMm2: (p.baseMm * h) / 2,
    plateAreaMm2: (p.baseMm * h) / 2 + widthMm * lengthMm,
    tabOffsetMm: offset,
  };
}

/**
 * Flat cut-out of a right-triangle gnomon plate for a polar style, in the Drawing IR (mm, y up).
 *
 * Plate frame: the right angle is at the origin, the base runs along +x to (baseMm, 0), the vertical edge rises along +y to
 * (0, height) and the style edge joins (baseMm, 0) to (0, height). The mounting tab hangs below the base (negative y).
 * The outline is one closed counter-clockwise polyline on the 'cut' layer. The hole is a circle on 'cut', the label is text on 'engrave'.
 */
export function gnomonTemplateIr(p: GnomonTemplateParams): DrawingIR {
  const g = gnomonTemplateGeometry(p);
  const x0 = g.tabOffsetMm;
  const x1 = x0 + p.tab.widthMm;
  const t = p.tab.lengthMm;
  const outline: [number, number][] = [
    [0, 0],
    [x0, 0],
    [x0, -t],
    [x1, -t],
    [x1, 0],
    [p.baseMm, 0],
    [0, g.heightMm],
  ];
  const entities: Entity[] = [
    {
      id: 'gnomon-outline',
      type: 'polyline',
      layer: 'cut',
      closed: true,
      points: outline,
      provenance: { kind: 'gnomon-template', label: `Gnomon plate, style angle ${p.styleAngleDeg} deg` },
      style: { strokeMm: 0.1 },
    },
  ];
  if (p.holeDiameterMm !== undefined) {
    entities.push({
      id: 'gnomon-hole',
      type: 'circle',
      layer: 'cut',
      center: [(x0 + x1) / 2, -t / 2],
      radiusMm: p.holeDiameterMm / 2,
      provenance: { kind: 'gnomon-template', label: 'Mounting hole' },
      style: { strokeMm: 0.1 },
    });
  }
  if (p.label) {
    const lh = p.labelHeightMm ?? 4;
    entities.push({
      id: 'gnomon-label',
      type: 'text',
      layer: 'engrave',
      position: [p.baseMm * 0.08, lh],
      text: p.label,
      heightMm: lh,
      provenance: { kind: 'gnomon-template', label: 'Plate label' },
    });
  }
  return { version: 1, bounds: [0, -t, p.baseMm, g.heightMm], entities };
}
