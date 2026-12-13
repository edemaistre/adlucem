import type { DrawingIR, Entity } from '@adlucem/drawing';

const D2R = Math.PI / 180;

export interface SkeletonDial {
  ir: DrawingIR;
  /** Shadow tip of the nodus, mm on the plane (x east, y north), or null when the Sun is down. */
  shadowTip: [number, number] | null;
}

/**
 * Walking skeleton: horizontal dial (conventions.md section 5, A_n = 180 deg in the north), polar style.
 * Hour line for hour angle H: tan(theta) = sin(phi) tan(H), theta from the noon line (north) towards east.
 * Replaced by the Phase 2 kernel.
 *
 * @deprecated Use `render(doc)` and `simulate(doc, instant)`. Kept because apps/web still imports it.
 */
export function horizontalDialSkeleton(opts: {
  latitudeDeg: number;
  sizeMm: number;
  nodusHeightMm: number;
  sunDeclinationRad?: number;
  sunHourAngleRad?: number;
}): SkeletonDial {
  const phi = opts.latitudeDeg * D2R;
  const half = opts.sizeMm / 2;
  const entities: Entity[] = [];
  const northern = phi >= 0;
  for (let hour = 6; hour <= 18; hour++) {
    const H = (hour - 12) * 15 * D2R;
    // Direction on the plane: (sin(phi) sin H, cos H); sign flipped for the southern hemisphere preset (v = south).
    let dx = Math.sin(phi) * Math.sin(H);
    let dy = Math.cos(H);
    if (!northern) {
      dx = -dx;
      dy = -dy;
    }
    if (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12) continue;
    const scale = half / Math.max(Math.abs(dx), Math.abs(dy));
    const label = `${hour} h apparent solar time`;
    entities.push({
      id: `hour-${hour}`,
      type: 'polyline',
      layer: 'hours',
      provenance: { kind: 'hour', label, hourAngleDeg: (hour - 12) * 15 },
      points: [[0, 0], [dx * scale, dy * scale]],
      style: { strokeMm: 0.3 },
    });
  }
  entities.push({
    id: 'outline',
    type: 'polyline',
    layer: 'furniture',
    provenance: { kind: 'outline', label: 'Dial plate outline' },
    points: [[-half, -half], [half, -half], [half, half], [-half, half]],
    closed: true,
    style: { strokeMm: 0.5 },
  });
  let shadowTip: [number, number] | null = null;
  if (opts.sunDeclinationRad !== undefined && opts.sunHourAngleRad !== undefined) {
    const d = opts.sunDeclinationRad;
    const H = opts.sunHourAngleRad;
    // Sun direction in ENU (conventions.md section 4); plane axes for A_n = 180: u = east, v = north, n = up.
    const sx = -Math.cos(d) * Math.sin(H);
    const sy = Math.sin(d) * Math.cos(phi) - Math.cos(d) * Math.sin(phi) * Math.cos(H);
    const sz = Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(H);
    if (sz > 0.01) {
      const zn = opts.nodusHeightMm;
      let tx = -zn * (sx / sz);
      let ty = -zn * (sy / sz);
      if (!northern) {
        tx = -tx;
        ty = -ty;
      }
      shadowTip = [tx, ty];
    }
  }
  return { ir: { version: 1, bounds: [-half, -half, half, half], entities }, shadowTip };
}
