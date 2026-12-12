/**
 * Nutation (IAU 2000B, 77 luni-solar terms plus fixed planetary offsets, as in ERFA nut00b.c), mean obliquity (IAU 2006, ERFA obl06.c),
 * and the equation of the equinoxes. Arguments are Julian centuries of TT from J2000.0.
 *
 * Accuracy of nutation: about 1 mas for 1995 to 2050 (the ERFA documentation); the fundamental arguments are linear in T, so the error
 * grows outside 1900 to 2100 (below 0.6 arcsec at T = +-30 centuries, docs/error-budget.md).
 */
import { NUT00B_ROWS } from './data/nut00b-data.ts';

const AS2R = Math.PI / 648000;
const TURN_AS = 1296000;
const U2R = AS2R / 1e7;
const DP_PLANETARY = -0.135e-3 * AS2R;
const DE_PLANETARY = 0.388e-3 * AS2R;

export interface Nutation {
  /** Nutation in longitude, radians */
  dpsi: number;
  /** Nutation in obliquity, radians */
  deps: number;
}

/** Mean longitude of the ascending node of the Moon, radians (IAU 2000B linear expression). */
export function moonNodeRad(T: number): number {
  return ((450160.398036 - 6962890.5431 * T) % TURN_AS) * AS2R;
}

/** IAU 2000B nutation at Julian centuries T of TT from J2000.0. */
export function nutation(T: number): Nutation {
  const l = ((485868.249036 + 1717915923.2178 * T) % TURN_AS) * AS2R;
  const lp = ((1287104.79305 + 129596581.0481 * T) % TURN_AS) * AS2R;
  const F = ((335779.526232 + 1739527262.8478 * T) % TURN_AS) * AS2R;
  const D = ((1072260.70369 + 1602961601.209 * T) % TURN_AS) * AS2R;
  const Om = moonNodeRad(T);
  let dp = 0;
  let de = 0;
  for (let i = NUT00B_ROWS.length - 1; i >= 0; i--) {
    const r = NUT00B_ROWS[i]!;
    const arg = (r[0]! * l + r[1]! * lp + r[2]! * F + r[3]! * D + r[4]! * Om) % (2 * Math.PI);
    const s = Math.sin(arg);
    const c = Math.cos(arg);
    dp += (r[5]! + r[6]! * T) * s + r[7]! * c;
    de += (r[8]! + r[9]! * T) * c + r[10]! * s;
  }
  return { dpsi: dp * U2R + DP_PLANETARY, deps: de * U2R + DE_PLANETARY };
}

/** Mean obliquity of the ecliptic, radians (IAU 2006 polynomial of Capitaine et al., ERFA obl06). */
export function meanObliquityRad(T: number): number {
  const as = 84381.406 + (-46.836769 + (-0.0001831 + (0.0020034 + (-0.000000576 + -0.0000000434 * T) * T) * T) * T) * T;
  return as * AS2R;
}

/** Equation of the equinoxes: dpsi cos(eps) plus the complementary terms of the IERS Conventions (0.00264 and 0.000063 arcsec). */
export function equationOfEquinoxesRad(T: number, n: Nutation, trueObliquityRad: number): number {
  const Om = moonNodeRad(T);
  return n.dpsi * Math.cos(trueObliquityRad) + (0.00264 * Math.sin(Om) + 0.000063 * Math.sin(2 * Om)) * AS2R;
}
