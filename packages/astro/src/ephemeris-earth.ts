/**
 * Heliocentric position of the Earth from the VSOP87 theory, version D (Bretagnon and Francou 1988):
 * spherical coordinates L, B, R referred to the dynamical mean ecliptic and equinox of date.
 * Series are truncated (see data/vsop87d-earth.ts header for the cutoffs and counts).
 *
 * Reference: Meeus, Astronomical Algorithms, 2nd ed., chapter 32 and Appendix III (use of the same series).
 */
import { VSOP87D_EARTH_B, VSOP87D_EARTH_L, VSOP87D_EARTH_R } from './data/vsop87d-earth.ts';

export interface EarthHeliocentric {
  /** Longitude, radians (not wrapped) */
  L: number;
  /** Latitude, radians */
  B: number;
  /** Distance, AU */
  R: number;
}

function sumSeries(series: ReadonlyArray<ReadonlyArray<number>>, T: number): number {
  let total = 0;
  let tp = 1;
  for (const terms of series) {
    let s = 0;
    for (let i = 0; i < terms.length; i += 3) s += terms[i]! * Math.cos(terms[i + 1]! + terms[i + 2]! * T);
    total += s * tp;
    tp *= T;
  }
  return total;
}

/** Earth heliocentric L, B, R at T Julian millennia of TT from J2000.0 (T = (JD_TT - 2451545) / 365250). */
export function earthHeliocentric(T: number): EarthHeliocentric {
  return { L: sumSeries(VSOP87D_EARTH_L, T), B: sumSeries(VSOP87D_EARTH_B, T), R: sumSeries(VSOP87D_EARTH_R, T) };
}
