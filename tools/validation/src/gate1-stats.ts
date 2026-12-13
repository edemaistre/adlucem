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
  sunApparentTt,
  sunRiseTransitSet,
  sunTopocentricFromJd,
  deltaTSeconds,
  deltaTUncertaintySeconds,
  EOP_LAST_INSTANT,
  EOP_POLAR_FIRST_INSTANT,
  refractionRad,
} from '@adlucem/astro';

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
      const t = (jdTt - 2440587.5) * 86_400_000 - (dT + dut1) * 1000; // the UTC Instant: TT - delta T - (UT1 - UTC), UT1 - UTC is 0 before 1962
      maxE2E = Math.max(maxE2E, Math.abs(equationOfTimeAt(t) - ref));
      maxDt = Math.max(maxDt, Math.abs(deltaTSeconds(t) - dT));
    }
  }
  return { n, maxErrorSeconds: maxId, maxErrorEndToEndSeconds: maxE2E, maxDeltaTModelErrorSeconds: maxDt };
}

export interface TopocentricStats {
  n: number;
  /** Largest angular separation of the (azimuth, elevation) directions, degrees */
  maxSeparationDeg: number;
  /** Largest elevation difference, degrees (azimuth is ill-conditioned at the poles, elevation is not) */
  maxElevationDeg: number;
  worst: string;
}

export type EopCoverage = 'inside' | 'outside' | 'all';

/** True when the Horizons UT1 instant lies inside the IERS data used by the kernel (1962-01-01 to the last sample). */
export function insideEopData(jdUt1: number): boolean {
  const t = (jdUt1 - 2440587.5) * 86_400_000;
  return t >= EOP_POLAR_FIRST_INSTANT && t <= EOP_LAST_INSTANT;
}

interface TopoRow {
  latDeg: number;
  lonDeg: number;
  altKm: number;
  jdTt: number;
  azDeg: number;
  elDeg: number;
  tdbMinusUt: number;
  ut1MinusUtc: number;
}

/** All topocentric reference rows: the 46-site fixture (1900-2100) and the polar fixture (48 sites with |latitude| >= 80 degrees, inside and outside the EOP data). */
export function topocentricRows(sources: ReadonlyArray<'general' | 'polar'> = ['general', 'polar']): TopoRow[] {
  const rows: TopoRow[] = [];
  if (sources.includes('general')) {
    const fx = loadFixture<{ sites: Array<{ lonDeg: number; latDeg: number; altKm: number; rows: number[][] }> }>('sun-topocentric.json');
    for (const site of fx.sites) for (const [jdTt, az, el, , , tdbUt, dut1] of site.rows as [number, number, number, number, number, number, number][]) rows.push({ latDeg: site.latDeg, lonDeg: site.lonDeg, altKm: site.altKm, jdTt, azDeg: az, elDeg: el, tdbMinusUt: tdbUt, ut1MinusUtc: dut1 });
  }
  if (sources.includes('polar')) {
    const fx = loadFixture<{ sites: Array<{ lonDeg: number; latDeg: number; altKm: number; rows: number[][] }> }>('sun-topocentric-polar.json');
    for (const site of fx.sites) for (const [jdTt, az, el, tdbUt, dut1] of site.rows as [number, number, number, number, number, number][]) rows.push({ latDeg: site.latDeg, lonDeg: site.lonDeg, altKm: site.altKm, jdTt, azDeg: az, elDeg: el, tdbMinusUt: tdbUt, ut1MinusUtc: dut1 });
  }
  return rows;
}

/**
 * Topocentric airless apparent direction against Horizons Azimuth/Elevation (a-app), identical time-scale inputs (Horizons delta T and UT1), with the kernel
 * Earth orientation (polar motion from the IERS data). Latitude band |lat| in [minAbsLatDeg, maxAbsLatDeg). `coverage` selects the instants inside the IERS
 * data (1962 to 2026-11-09), outside it, or all; `fromYear` drops earlier instants. Both fixtures are used unless `sources` says otherwise.
 */
export function topocentricStats(maxAbsLatDeg = 90.0001, minAbsLatDeg = 0, coverage: EopCoverage = 'all', sources: ReadonlyArray<'general' | 'polar'> = ['general', 'polar'], polarMotion: 'kernel' | 'off' = 'kernel', fromYear = -Infinity): TopocentricStats {
  let maxSep = 0, maxEl = 0, n = 0, worst = '';
  for (const r of topocentricRows(sources)) {
    const a = Math.abs(r.latDeg);
    if (a >= maxAbsLatDeg || a < minAbsLatDeg) continue;
    const jdUt1 = r.jdTt - (r.tdbMinusUt - r.ut1MinusUtc) / 86400;
    if (2000 + (jdUt1 - 2451545) / 365.2425 < fromYear) continue;
    const inside = insideEopData(jdUt1);
    if ((coverage === 'inside' && !inside) || (coverage === 'outside' && inside)) continue;
    const s = sunTopocentricFromJd(jdUt1, r.jdTt, r.latDeg * D2R, r.lonDeg * D2R, { heightM: r.altKm * 1000, ...(polarMotion === 'off' ? { polarMotionArcsec: false as const } : {}) });
    const sep = separationArcsec(s.azimuthRad / D2R, s.altitudeRad / D2R, r.azDeg, r.elDeg) / AS;
    n++;
    maxEl = Math.max(maxEl, Math.abs(s.altitudeRad / D2R - r.elDeg));
    if (sep > maxSep) {
      maxSep = sep;
      worst = `lat ${r.latDeg} lon ${r.lonDeg} jd ${r.jdTt}`;
    }
  }
  return { n, maxSeparationDeg: maxSep, maxElevationDeg: maxEl, worst };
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
  return { n: fx.seasons.length, maxLongitudeErrorArcsec: maxLon, maxTimeErrorSeconds: (maxLon / AS / 0.9856) * 86400 };
}

export interface RefractionStats {
  n: number;
  minAltitudeDeg: number;
  maxAltitudeDeg: number;
  /** Largest absolute difference between the kernel refraction (Saemundsson, 1010 hPa, 10 degrees C) and the Horizons refraction, arcsec */
  maxErrorArcsec: number;
  /** Mean of kernel minus Horizons, arcsec */
  meanErrorArcsec: number;
  /** Largest minus smallest value of kernel minus Horizons, arcsec: how far the two refraction curves differ in shape once a constant offset is removed */
  errorSpreadArcsec: number;
  /** Largest Horizons refraction in the sample, arcsec */
  maxHorizonsRefractionArcsec: number;
  worst: string;
}

/**
 * Kernel refraction against Horizons. For each instant and site Horizons gives the airless (APPARENT=AIRLESS) and the refracted (APPARENT=REFRACTED)
 * elevation; the Horizons refraction is their difference, the kernel value is `refractionRad` at the Horizons airless elevation. Row layout:
 * latDeg, lonDeg, altKm, jdTt, azAirless, elAirless, azRefracted, elRefracted.
 */
export function refractionStats(): RefractionStats {
  const fx = loadFixture<{ rows: number[][] }>('sun-refraction.json');
  let maxErr = 0, sum = 0, lo = Infinity, hi = -Infinity, minAlt = 90, maxAlt = -90, maxRef = 0, worst = '';
  for (const [lat, lon, , jd, , elAir, , elRef] of fx.rows as [number, number, number, number, number, number, number, number][]) {
    const horizons = (elRef - elAir) * AS; // degrees to arcsec
    const kernel = (refractionRad(elAir * D2R) / D2R) * AS;
    const err = kernel - horizons;
    sum += err;
    lo = Math.min(lo, err);
    hi = Math.max(hi, err);
    minAlt = Math.min(minAlt, elAir);
    maxAlt = Math.max(maxAlt, elAir);
    maxRef = Math.max(maxRef, horizons);
    if (Math.abs(err) > maxErr) {
      maxErr = Math.abs(err);
      worst = `lat ${lat} lon ${lon} jd ${jd} el ${elAir}`;
    }
  }
  return { n: fx.rows.length, minAltitudeDeg: minAlt, maxAltitudeDeg: maxAlt, maxErrorArcsec: maxErr, meanErrorArcsec: sum / fx.rows.length, errorSpreadArcsec: hi - lo, maxHorizonsRefractionArcsec: maxRef, worst };
}

export interface DeltaTOutOfSampleStats {
  n: number;
  nBefore1800: number;
  nFrom1800: number;
  /** Fraction of samples where |kernel - Horizons| <= stated uncertainty */
  coverage: number;
  worstRatio: number;
  maxDifferenceSeconds: number;
  worst: string;
}

/**
 * Delta T envelope against Horizons instants that were not used to calibrate it (fixture sun-deltat-oos.json, seed 5150, 200 instants from -1000 to 1799 and
 * 200 from 1800 to 2026-10-25; the envelope was calibrated on sun-eot.json, seed 777).
 */
export function deltaTOutOfSampleStats(): DeltaTOutOfSampleStats {
  const fx = loadFixture<{ rows: number[][] }>('sun-deltat-oos.json');
  let covered = 0, worstRatio = 0, maxDiff = 0, before = 0, worst = '';
  for (const [jdTt, tdbUt, dut1] of fx.rows as [number, number, number][]) {
    const dT = tdbUt - dut1; // TT - UT1
    const year = 2000 + (jdTt - 2451545) / 365.2425;
    const t = (jdTt - 2440587.5) * 86_400_000 - (dT + dut1) * 1000; // the UTC Instant
    const diff = Math.abs(deltaTSeconds(t) - dT);
    const u = deltaTUncertaintySeconds(t);
    if (year < 1800) before++;
    if (diff <= u) covered++;
    maxDiff = Math.max(maxDiff, diff);
    if (diff / u > worstRatio) {
      worstRatio = diff / u;
      worst = `year ${year.toFixed(2)} diff ${diff.toFixed(4)} s stated ${u.toFixed(4)} s`;
    }
  }
  return { n: fx.rows.length, nBefore1800: before, nFrom1800: fx.rows.length - before, coverage: covered / fx.rows.length, worstRatio, maxDifferenceSeconds: maxDiff, worst };
}
