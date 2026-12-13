/** simulateBifilar(params, instant): the state of the two wire shadows and of their crossing at one instant (pure; time is an argument). */
import { equationOfTimeSeconds, sunDirectionEnu, sunHourAngleRad } from '@adlucem/astro';
import { regionBounds } from '@adlucem/drawing';
import { LIT_EPS, toPlane } from '../../frames.ts';
import { outlineRegion } from '../../render.ts';
import { R2D, dot } from '../../vec.ts';
import { buildGeom, crossingFromSunPlane, sunFromPoint, wireEnds, type P2 } from './geometry.ts';
import { resolveBifilar, validateBifilar, type BifilarIssue, type BifilarParams } from './types.ts';

export interface BifilarShadowState {
  instantMs: number;
  /** Sun above the horizon (the plate is horizontal). */
  sunlit: boolean;
  sunAzimuthDeg: number;
  sunAltitudeDeg: number;
  hourAngleDeg: number;
  declinationDeg: number;
  equationOfTimeMinutes: number;
  /** Hours in [0, 24). */
  apparentTimeHours: number;
  meanTimeHours: number;
  /** Crossing of the two wire shadows on the drawing axes, mm, or null when the Sun is not above the plate. This is where the time is read. */
  crossingMm: P2 | null;
  /** Shadow of each wire between its two post ends (plate axes, mm); null when not lit. A wire without `lengthMm` is taken as long as the clipped span used by the renderer. */
  wireShadowsMm: [{ from: P2; to: P2 } | null, { from: P2; to: P2 } | null];
  /** Apparent solar time read back from the crossing by the inverse (cast the ray back through both wires), hours in [0, 24), or null. */
  readApparentTimeHours: number | null;
}

const wrap24 = (h: number): number => ((h % 24) + 24) % 24;

export function simulateBifilar(params: BifilarParams, instant: number): { state: BifilarShadowState | null; errors: BifilarIssue[] } {
  const errors = validateBifilar(params);
  if (errors.length > 0) return { state: null, errors };
  const P = resolveBifilar(params);
  const G = buildGeom(P);
  const bounds = regionBounds(outlineRegion(P.outline));
  const diag = Math.hypot(bounds[2] - bounds[0], bounds[3] - bounds[1]);
  const bc: P2 = [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
  const s = sunDirectionEnu(instant, G.latRad, P.longitudeDeg * (Math.PI / 180));
  const Hrad = sunHourAngleRad(instant, P.longitudeDeg * (Math.PI / 180));
  const eot = equationOfTimeSeconds(instant);
  const sp = toPlane(G.frame, s);
  const lit = sp[2] > LIT_EPS && s[2] > 0;
  const crossing = lit ? crossingFromSunPlane(G, sp) : null;
  const shadows: BifilarShadowState['wireShadowsMm'] = [null, null];
  if (lit) {
    ([0, 1] as const).forEach((i) => {
      const h = i === 0 ? G.h1 : G.h2;
      const [a, b] = wireEnds(G, i, P.wires[i].lengthMm, bc, diag);
      const cast = (q: P2): P2 => [q[0] - (h * sp[0]) / sp[2], q[1] - (h * sp[1]) / sp[2]];
      shadows[i] = { from: cast(a), to: cast(b) };
    });
  }
  let read: number | null = null;
  if (crossing) {
    const inv = sunFromPoint(G, crossing);
    if (inv) read = wrap24(12 + (inv.hourAngle * R2D) / 15);
  }
  const apparent = wrap24(12 + (Hrad * R2D) / 15);
  const state: BifilarShadowState = {
    instantMs: instant,
    sunlit: lit,
    sunAzimuthDeg: ((Math.atan2(s[0], s[1]) * R2D) % 360 + 360) % 360,
    sunAltitudeDeg: Math.asin(Math.max(-1, Math.min(1, s[2]))) * R2D,
    hourAngleDeg: Hrad * R2D,
    declinationDeg: Math.asin(Math.max(-1, Math.min(1, dot(s, [0, G.cosLat, G.sinLat])))) * R2D,
    equationOfTimeMinutes: eot / 60,
    apparentTimeHours: apparent,
    meanTimeHours: wrap24(apparent - eot / 3600),
    crossingMm: crossing,
    wireShadowsMm: shadows,
    readApparentTimeHours: read,
  };
  return { state, errors };
}
