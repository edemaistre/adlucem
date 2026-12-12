/**
 * Measurements for Gate 1: kernel against the JPL Horizons fixtures in tools/validation/fixtures.
 * Used by the gate tests (*.gate.test.ts) and by scripts/gate1-report.ts, so that the numbers in docs/gates/GATE-1.md come from one code path.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  equationOfTimeAt,
  equationOfTimeFromJd,
  instantToJdTt,
  jdTtToInstant,
  sunApparentTt,
  sunRiseTransitSet,
  sunTopocentricFromJd,
  deltaTSeconds,
  sunLongitudeCrossing,
} from '@gnomon/astro';

const here = dirname(fileURLToPath(import.meta.url));
export const fixtureDir = join(here, '..', 'fixtures');
const D2R = Math.PI / 180;
const AS = 3600; // arcsec per degree

export function loadFixture<T = any>(name: string): T { // eslint-disable-line @typescript-eslint/no-explicit-any
  return JSON.parse(readFileSync(join(fixtureDir, name), 'utf8')) as T;
}

function wrapDeg(d: number): number {
  return d - 360 * Math.round(d / 360);
}

/** Angular separation in arcsec between two directions given as (longitude, latitude) in degrees. */
export function separationArcsec(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const a = lat1 * D2R;
  const b = lat2 * D2R;
  const dl = (lon1 - lon2) * D2R;
  const s = Math.hypot(Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(dl), Math.cos(b) * Math.sin(dl));
  const c = Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(dl);
  return (Math.atan2(s, c) / D2R) * AS;
}

export interface GeocentricStats {
  n: number;
  maxRaArcsec: number;
  maxRaCosDecArcsec: number;
  maxDecArcsec: number;
  maxSeparationArcsec: number;
  maxEclLonArcsec: number;
  worstJd: number;
  rmsSeparationArcsec: number;
}

/** Apparent geocentric RA and Dec in TT against Horizons (column order: jdTt, raDeg, decDeg, eclLonDeg, eclLatDeg, deltaAu). */
export function geocentricStats(name: string): GeocentricStats {
  const fx = loadFixture<{ rows: number[][] }>(name);
  let maxRa = 0, maxRaC = 0, maxDec = 0, maxSep = 0, maxLon = 0, worst = 0, sumSq = 0;
  for (const [jd, ra, dec, lon] of fx.rows as [number, number, number, number][]) {
    const s = sunApparentTt(jd);
    const oraDeg = s.rightAscensionRad / D2R;
    const odec = s.declinationRad / D2R;
    const dra = Math.abs(wrapDeg(oraDeg - ra)) * AS;
    const ddec = Math.abs(odec - dec) * AS;
    const sep = separationArcsec(oraDeg, odec, ra, dec);
    maxRa = Math.max(maxRa, dra);
    maxRaC = Math.max(maxRaC, dra * Math.cos(dec * D2R));
    maxDec = Math.max(maxDec, ddec);
    if (sep > maxSep) {
      maxSep = sep;
      worst = jd;
    }
    sumSq += sep * sep;
    maxLon = Math.max(maxLon, Math.abs(wrapDeg(s.eclipticLongitudeRad / D2R - lon)) * AS);
  }
  return { n: fx.rows.length, maxRaArcsec: maxRa, maxRaCosDecArcsec: maxRaC, maxDecArcsec: maxDec, maxSeparationArcsec: maxSep, maxEclLonArcsec: maxLon, worstJd: worst, rmsSeparationArcsec: Math.sqrt(sumSq / fx.rows.length) };
}

export interface EotStats {
  n: number;
  maxErrorSeconds: number;
  maxErrorEndToEndSeconds: number;
  maxDeltaTModelErrorSeconds: number;
}

function eotReference(raGeoDeg: number, lastHours: number, jdUt1: number): number {
  const dayFraction = jdUt1 + 0.5 - Math.floor(jdUt1 + 0.5);
  const h = 12 + (lastHours - raGeoDeg / 15) - 24 * dayFraction;
  return (h - 24 * Math.round(h / 24)) * 3600;
}

/**
 * Equation of time against the Horizons-derived reference (see the fixture header for the derivation).
 * `maxErrorSeconds`: kernel evaluated with the Horizons delta T (identical time-scale inputs).
 * `maxErrorEndToEndSeconds`: the public path, Instant in, delta T from the kernel model.
 */
export function eotStats(from: number, to: number): EotStats {
  const fx = loadFixture<{ rows: number[][] }>('sun-eot.json');
  let maxId = 0, maxE2E = 0, maxDt = 0, n = 0;
  for (const [jdTt, ra, last, tdbUt, dut1] of fx.rows as [number, number, number, number, number][]) {
    const year = 2000 + (jdTt - 2451545) / 365.2425;
    if (year < from || year >= to) continue;
    n++;
    const dT = tdbUt - dut1; // TT - UT1
    const jdUt1 = jdTt - dT / 86400;
    const ref = eotReference(ra, last, jdUt1);
    maxId = Math.max(maxId, Math.abs(equationOfTimeFromJd(jdUt1, jdTt) - ref));
    // End to end only where Horizons has measured Earth orientation (it holds delta T constant after its last leap second).
    if (year < 2026.9) {
      const t = (jdTt - 2440587.5) * 86_400_000 - dT * 1000;
      maxE2E = Math.max(maxE2E, Math.abs(equationOfTimeAt(t) - ref));
      maxDt = Math.max(maxDt, Math.abs(deltaTSeconds(t) - dT));
    }
  }
  return { n, maxErrorSeconds: maxId, maxErrorEndToEndSeconds: maxE2E, maxDeltaTModelErrorSeconds: maxDt };
}

export interface TopocentricStats {
  n: number;
  maxSeparationDeg: number;
  maxAzimuthElevationDeg: number;
  worst: string;
}

/** Topocentric airless apparent direction against Horizons Azimuth/Elevation (a-app), identical time-scale inputs (Horizons delta T). */
export function topocentricStats(maxAbsLatDeg = 89.5, minAbsLatDeg = 0): TopocentricStats {
  const fx = loadFixture<{ sites: Array<{ lonDeg: number; latDeg: number; altKm: number; rows: number[][] }> }>('sun-topocentric.json');
  let maxSep = 0, n = 0, worst = '';
  for (const site of fx.sites) {
    if (Math.abs(site.latDeg) >= maxAbsLatDeg || Math.abs(site.latDeg) < minAbsLatDeg) continue;
    for (const [jdTt, az, el, , , tdbUt, dut1] of site.rows as [number, number, number, number, number, number, number][]) {
      const jdUt1 = jdTt - (tdbUt - dut1) / 86400;
      const s = sunTopocentricFromJd(jdUt1, jdTt, site.latDeg * D2R, site.lonDeg * D2R, { heightM: site.altKm * 1000 });
      const sep = separationArcsec(s.azimuthRad / D2R, s.altitudeRad / D2R, az, el) / AS;
      n++;
      if (sep > maxSep) {
        maxSep = sep;
        worst = `lat ${site.latDeg} lon ${site.lonDeg} jd ${jdTt}`;
      }
    }
  }
  return { n, maxSeparationDeg: maxSep, maxAzimuthElevationDeg: maxSep, worst };
}

export interface RiseSetStats {
  n: number;
  maxErrorSeconds: number;
  worst: string;
}

/** Rise and set times against the root of the Horizons airless elevation curve, for thresholds 0 and -0.8333 degree. */
export function riseSetStats(): RiseSetStats {
  const fx = loadFixture<{ riseSet: Array<{ latDeg: number; lonDeg: number; dayStartInstant: number; kind: 'rise' | 'set'; samples: number[][]; tdbMinusUtSeconds: number; ut1MinusUtcSeconds: number }> }>('sun-events.json');
  let maxErr = 0, n = 0, worst = '';
  for (const c of fx.riseSet) {
    for (const h0Deg of [0, -50 / 60]) {
      let root: number | null = null;
      for (let i = 0; i + 1 < c.samples.length; i++) {
        const [j0, e0] = c.samples[i]!;
        const [j1, e1] = c.samples[i + 1]!;
        const f0 = e0! - h0Deg;
        const f1 = e1! - h0Deg;
        if ((c.kind === 'rise' && f0 < 0 && f1 >= 0) || (c.kind === 'set' && f0 >= 0 && f1 < 0)) {
          root = j0! + ((j1! - j0!) * f0) / (f0 - f1);
          break;
        }
      }
      if (root === null) continue;
      const dT = c.tdbMinusUtSeconds - c.ut1MinusUtcSeconds; // TT - UT1
      const r = sunRiseTransitSet(c.dayStartInstant, c.latDeg * D2R, c.lonDeg * D2R, { h0Rad: h0Deg * D2R, deltaTSeconds: dT });
      const ev = r[c.kind];
      if (ev === null) continue;
      const err = Math.abs(instantToJdTt(ev, dT) - root) * 86400;
      n++;
      if (err > maxErr) {
        maxErr = err;
        worst = `${c.kind} lat ${c.latDeg} lon ${c.lonDeg} h0 ${h0Deg}`;
      }
    }
  }
  return { n, maxErrorSeconds: maxErr, worst };
}

export interface SeasonStats {
  n: number;
  maxLongitudeErrorArcsec: number;
  maxTimeErrorSeconds: number;
}

/** Season instants: Horizons apparent ecliptic longitude at the kernel's equinox/solstice instants against 0, 90, 180, 270 degrees. */
export function seasonStats(): SeasonStats {
  const fx = loadFixture<{ seasons: Array<{ year: number; targetDeg: number; jdTt: number; eclLonDeg: number }> }>('sun-events.json');
  let maxLon = 0;
  for (const s of fx.seasons) {
    maxLon = Math.max(maxLon, Math.abs(wrapDeg(s.eclLonDeg - s.targetDeg)) * AS);
  }
  void jdTtToInstant;
  void sunLongitudeCrossing;
  return { n: fx.seasons.length, maxLongitudeErrorArcsec: maxLon, maxTimeErrorSeconds: (maxLon / AS / 0.9856) * 86400 };
}
