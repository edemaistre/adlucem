/**
 * The classical arrangement as a ready parameter object: wire 1 along the drawing x axis (east-west), wire 2 along the drawing y axis
 * (north-south), footprints crossing at the plate origin. With `equalSpacing` (default) wire 1 is `|sin(lat)|` times as high as wire 2, which
 * makes the hour lines 15 degrees apart; the plate is centred on the noon equinox crossing.
 */
import { buildGeom, crossingAt } from './geometry.ts';
import { resolveBifilar, type BifilarParams } from './types.ts';

export interface ClassicalOptions {
  latitudeDeg: number;
  longitudeDeg: number;
  /** Height of the north-south wire (wire 2), mm. Default 0.2 x sizeMm. */
  heightMm?: number;
  /** Larger side of the square plate, mm. Default 300. */
  sizeMm?: number;
  /** Wire 1 height = |sin(lat)| x wire 2 height (equal 15 degree spacing). Default true; false gives wire 1 the same height ratio 0.7. */
  equalSpacing?: boolean;
}

export function classicalBifilar(o: ClassicalOptions): BifilarParams {
  const size = o.sizeMm ?? 300;
  const h2 = o.heightMm ?? 0.2 * size;
  const ratio = o.equalSpacing === false ? 0.7 : Math.max(0.05, Math.abs(Math.sin((o.latitudeDeg * Math.PI) / 180)));
  const base: BifilarParams = {
    latitudeDeg: o.latitudeDeg,
    longitudeDeg: o.longitudeDeg,
    wires: [
      { footMm: [0, 0], bearingDeg: 0, heightMm: h2 * ratio },
      { footMm: [0, 0], bearingDeg: 90, heightMm: h2 },
    ],
    outline: { kind: 'rect', widthMm: size, heightMm: size, centerMm: [0, 0] },
  };
  // Centre the plate on the noon equinox crossing when it is finite and not far away.
  const G = buildGeom(resolveBifilar(base));
  const c = crossingAt(G, 0, 0);
  const cy = c && Math.abs(c[1]) < size ? c[1] : 0;
  return { ...base, outline: { kind: 'rect', widthMm: size, heightMm: size, centerMm: [0, Math.round(cy * 10) / 10] } };
}
