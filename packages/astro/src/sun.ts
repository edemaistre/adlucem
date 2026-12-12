/**
 * Apparent Sun, sidereal time, equation of time and topocentric direction.
 * Frames and signs: docs/conventions.md sections 1 to 4. Algorithms: Meeus, Astronomical Algorithms 2nd ed. (chapters 12, 22, 25, 28, 40),
 * Reda and Andreas, NREL/TP-560-34302 (SPA), with the Sun from VSOP87D and nutation from IAU 2000B.
 *
 * Functions with a `Tt` suffix take a Julian Date on the TT scale and, where Earth rotation matters, a delta T in seconds,
 * so that tests can feed identical time-scale inputs to the kernel and to a reference.
 */
import { earthHeliocentric } from './ephemeris-earth.ts';
import { equationOfEquinoxesRad, meanObliquityRad, nutation } from './nutation.ts';
import { instantToJdTt, instantToJdUt1, deltaTSeconds } from './deltat.ts';
import { polarMotionArcsec } from './eop.ts';
import type { Instant } from './types.ts';

const TWO_PI = 2 * Math.PI;
const AS2R = Math.PI / 648000;
/** Light-time for 1 AU in days (499.004784 s / 86400). IAU 2012 AU and c. */
const LIGHT_TIME_DAYS_PER_AU = 499.00478383615643 / 86400;
export const AU_KM = 149597870.7;
/** WGS84 equatorial radius (km) and flattening. */
export const EARTH_EQUATORIAL_RADIUS_KM = 6378.137;
export const EARTH_FLATTENING = 1 / 298.257223563;
/** IAU 2015 nominal solar radius, km. */
export const SOLAR_RADIUS_KM = 695700;

/**
 * The VSOP87 series and the nutation arguments are polynomial in T and diverge far outside their fit (the distance goes negative beyond about
 * +-100000 years). The ephemeris epoch is therefore clamped to +-100 Julian centuries (years -8000 to +12000), so that every
 * Instant gives a finite, physically plausible Sun. Accuracy is only validated for years -1000 to +3000 (ASTRO_VALIDATED_*_YEAR).
 */
const T_LIMIT_CENTURIES = 100;

function clampCenturies(Tc: number): number {
  return Math.max(-T_LIMIT_CENTURIES, Math.min(T_LIMIT_CENTURIES, Tc));
}

function wrap2pi(x: number): number {
  const r = x % TWO_PI;
  return r < 0 ? r + TWO_PI : r;
}
/** Wrap to (-pi, pi]. */
function wrapPiLocal(x: number): number {
  const y = x - TWO_PI * Math.floor((x + Math.PI) / TWO_PI);
  return y === -Math.PI ? Math.PI : y;
}

export interface SunApparent {
  /** Apparent right ascension, true equator and equinox of date, radians in [0, 2pi) */
  rightAscensionRad: number;
  /** Apparent declination, radians */
  declinationRad: number;
  /** Apparent ecliptic longitude (true equinox of date, includes nutation and aberration), radians in [0, 2pi) */
  eclipticLongitudeRad: number;
  /** Apparent ecliptic latitude, radians */
  eclipticLatitudeRad: number;
  /** Geocentric distance, AU */
  distanceAu: number;
  /** True obliquity (mean plus nutation), radians */
  trueObliquityRad: number;
  /** Nutation in longitude, radians */
  nutationLongitudeRad: number;
}

/**
 * Apparent geocentric place of the Sun at a Julian Date TT.
 * Steps: Earth heliocentric L, B, R (VSOP87D) at the retarded time t - R/c (light time and aberration together), Sun = opposite direction,
 * correction to the FK5 frame (Meeus 25.9), nutation in longitude, true obliquity, rotation to the equator of date.
 */
export function sunApparentTt(jdTt: number): SunApparent {
  const Tc = clampCenturies((jdTt - 2451545) / 36525);
  const T = Tc / 10;
  const first = earthHeliocentric(T);
  const E = earthHeliocentric(T - (LIGHT_TIME_DAYS_PER_AU * first.R) / 365250);
  let lon = E.L + Math.PI;
  let lat = -E.B;
  // Dynamical to FK5 (Meeus chapter 32, eq. 32.3 with the Earth seen from the Sun): -0.09033" in longitude, +0.03916" (cos L' - sin L') in latitude.
  const Lp = E.L + Math.PI;
  lon += -0.09033 * AS2R;
  lat += 0.03916 * AS2R * (Math.cos(Lp) + Math.sin(Lp));
  const n = nutation(Tc);
  const eps = meanObliquityRad(Tc) + n.deps;
  lon += n.dpsi;
  const sl = Math.sin(lon);
  const cl = Math.cos(lon);
  const se = Math.sin(eps);
  const ce = Math.cos(eps);
  const ra = Math.atan2(sl * ce - Math.tan(lat) * se, cl);
  const dec = Math.asin(Math.sin(lat) * ce + Math.cos(lat) * se * sl);
  return {
    rightAscensionRad: wrap2pi(ra),
    declinationRad: dec,
    eclipticLongitudeRad: wrap2pi(lon),
    eclipticLatitudeRad: lat,
    distanceAu: first.R,
    trueObliquityRad: eps,
    nutationLongitudeRad: n.dpsi,
  };
}

/** Apparent geocentric Sun at an Instant (delta T from the model unless given). */
export function sunApparent(t: Instant, deltaT?: number): SunApparent {
  return sunApparentTt(instantToJdTt(t, deltaT));
}

/** Greenwich mean sidereal time in radians [0, 2pi) from JD UT1 (Meeus 12.4, IAU 1982 expression; T from UT1). */
export function greenwichMeanSiderealTimeRad(jdUt1: number): number {
  const d = jdUt1 - 2451545;
  const T = d / 36525;
  const deg = 280.46061837 + 360.98564736629 * d + 0.000387933 * T * T - (T * T * T) / 38710000;
  return wrap2pi(((deg % 360) * Math.PI) / 180);
}

/** Greenwich apparent sidereal time: GMST(UT1) plus the equation of the equinoxes (function of TT). */
export function greenwichApparentSiderealTimeRad(jdUt1: number, jdTt: number): number {
  const Tc = clampCenturies((jdTt - 2451545) / 36525);
  const n = nutation(Tc);
  const eps = meanObliquityRad(Tc) + n.deps;
  return wrap2pi(greenwichMeanSiderealTimeRad(jdUt1) + equationOfEquinoxesRad(Tc, n, eps));
}

/**
 * Equation of time in seconds, apparent minus mean solar time, from JD UT1 and JD TT.
 * EoT = (12 h + H_Greenwich) - UT1 time of day, H_Greenwich = GAST - alpha_apparent, wrapped to (-12 h, 12 h].
 * Sensitivity to delta T: d EoT / d deltaT = 0.0027 s per s (docs/error-budget.md).
 */
export function equationOfTimeFromJd(jdUt1: number, jdTt: number): number {
  const sun = sunApparentTt(jdTt);
  const H0 = greenwichApparentSiderealTimeRad(jdUt1, jdTt) - sun.rightAscensionRad;
  const dayFraction = jdUt1 + 0.5 - Math.floor(jdUt1 + 0.5);
  const diff = wrapPiLocal(H0 + Math.PI - TWO_PI * dayFraction);
  return (diff * 43200) / Math.PI;
}

/** Equation of time at an Instant, seconds (apparent minus mean). `deltaT` overrides the model. */
export function equationOfTimeAt(t: Instant, deltaT?: number): number {
  const dT = deltaT ?? deltaTSeconds(t);
  return equationOfTimeFromJd(instantToJdUt1(t), instantToJdUt1(t) + dT / 86400);
}

export interface RefractionOptions {
  /** Pressure, hPa. Default 1010. */
  pressureHPa?: number;
  /** Temperature, degrees Celsius. Default 10. */
  temperatureC?: number;
}

/**
 * Atmospheric refraction in radians for a true (airless) altitude, Saemundsson's formula (Meeus 16.4):
 * R = 1.02 / tan(h + 10.3 / (h + 5.11)) arcmin for h in degrees, scaled by pressure and temperature.
 * Below -1 degree the value tapers linearly to zero at -2 degrees, so that the function is continuous and finite everywhere.
 */
export function refractionRad(trueAltitudeRad: number, opts: RefractionOptions = {}): number {
  const P = opts.pressureHPa ?? 1010;
  const Tc = opts.temperatureC ?? 10;
  const scale = (P / 1010) * (283 / (273 + Tc));
  const eval0 = (hDeg: number): number => (1.02 / Math.tan(((hDeg + 10.3 / (hDeg + 5.11)) * Math.PI) / 180)) * scale;
  const hDeg = (trueAltitudeRad * 180) / Math.PI;
  let arcmin: number;
  if (hDeg >= -1) arcmin = Math.max(0, eval0(Math.min(hDeg, 90)));
  else if (hDeg > -2) arcmin = eval0(-1) * (hDeg + 2);
  else arcmin = 0;
  return (arcmin / 60) * (Math.PI / 180);
}

export interface TopocentricOptions {
  /** Height above the ellipsoid, metres. Default 0. */
  heightM?: number;
  /** Apply refraction to `apparentAltitudeRad`. Default off (airless). */
  refraction?: RefractionOptions | false;
  /** delta T in seconds, overriding the model. */
  deltaTSeconds?: number;
  /**
   * Polar motion [x, y] in arcseconds applied to the observer (x towards Greenwich, y towards 90 degrees west). Default: the IERS value at the instant
   * (`polarMotionArcsec`, taken from the Julian Date UT1, which differs from UTC by less than a second). `false` switches it off (the behaviour before
   * 2026-12-13: azimuth and hour angle then refer to the geodetic north, wrong by up to 0.3 arcsec divided by cos(latitude) near the poles); an explicit
   * pair overrides the data, for tests with identical inputs.
   */
  polarMotionArcsec?: readonly [number, number] | false;
}

export interface SunTopocentric {
  /** Azimuth from North clockwise, radians in [0, 2pi) */
  azimuthRad: number;
  /** Geometric (airless) topocentric altitude of the Sun's centre, radians */
  altitudeRad: number;
  /** Altitude with refraction when requested, else equal to altitudeRad */
  apparentAltitudeRad: number;
  /** Unit vector toward the airless topocentric Sun in ENU (east, north, up) */
  directionEnu: [number, number, number];
  /** Topocentric hour angle, radians in (-pi, pi], zero at culmination, positive westward */
  hourAngleRad: number;
  /** Topocentric declination, radians */
  declinationRad: number;
  /** Angle between the geocentric and the topocentric direction, radians */
  parallaxRad: number;
  /** Topocentric distance, AU */
  distanceAu: number;
}

/**
 * Topocentric Sun for a geodetic latitude and east-positive longitude, from JD UT1 and JD TT.
 * Method: observer vector on the WGS84 ellipsoid (Meeus chapter 11), moved by polar motion and rotated by the Greenwich apparent sidereal time, subtracted
 * from the geocentric Sun vector, projected on the local geodetic east, north, up axes (exact parallax, no small-angle formula). The hour angle is
 * measured from the local meridian plane (the plane of the polar axis and the local vertical).
 */
export function sunTopocentricFromJd(jdUt1: number, jdTt: number, latitudeRad: number, longitudeRad: number, opts: TopocentricOptions = {}): SunTopocentric {
  const sun = sunApparentTt(jdTt);
  const gast = greenwichApparentSiderealTimeRad(jdUt1, jdTt);
  const sp = Math.sin(latitudeRad);
  const cp = Math.cos(latitudeRad);
  const f = EARTH_FLATTENING;
  const e2 = f * (2 - f);
  const N = EARTH_EQUATORIAL_RADIUS_KM / Math.sqrt(1 - e2 * sp * sp);
  const h = (opts.heightM ?? 0) / 1000;
  const obsXY = (N + h) * cp;
  const obsZ = (N * (1 - e2) + h) * sp;
  const pm = opts.polarMotionArcsec === undefined ? polarMotionArcsec((jdUt1 - 2440587.5) * 86_400_000) : opts.polarMotionArcsec;
  const xp = pm ? pm[0] * AS2R : 0;
  const yp = pm ? pm[1] * AS2R : 0;
  const sl = Math.sin(longitudeRad);
  const cl = Math.cos(longitudeRad);
  // Terrestrial vectors (observer position and local vertical) are built in the Earth-fixed frame ITRS and moved to TIRS by polar motion,
  // V_TIRS = W V_ITRS with W = R2(xp) R1(yp) (IERS Conventions 2010 eq. 5.3, exact rotations; the CIP lies at (+xp, -yp) from the ITRS pole), then rotated
  // by the Greenwich apparent sidereal time to the true equator of date.
  const g = Math.sin(gast);
  const c = Math.cos(gast);
  const cxp = Math.cos(xp);
  const sxp = Math.sin(xp);
  const cyp = Math.cos(yp);
  const syp = Math.sin(yp);
  const toTod = (x: number, y: number, z: number): [number, number, number] => {
    const y1 = cyp * y + syp * z;
    const z1 = -syp * y + cyp * z;
    const x2 = cxp * x - sxp * z1;
    const z2 = sxp * x + cxp * z1;
    return [x2 * c - y1 * g, x2 * g + y1 * c, z2];
  };
  const [ox, oy, oz] = toTod((obsXY * cl) / AU_KM, (obsXY * sl) / AU_KM, obsZ / AU_KM);
  const [vx, vy, vz] = toTod(cp * cl, cp * sl, sp);
  // Astronomical north: the horizontal direction towards the celestial pole (the CIP, the rotation axis). It equals the geodetic north when polar
  // motion is zero and differs from it by the polar motion divided by cos(latitude) near a pole, which is what an observer measures (the meridian plane
  // that holds the Sun at noon contains the rotation axis) and what JPL Horizons and the almanacs report. Within 1e-12 of a pole without polar motion
  // the direction is undefined and the geodetic north is used.
  const m = Math.hypot(vx, vy);
  let nx: number;
  let ny: number;
  let nz: number;
  if (m > 1e-12) {
    nx = (-vz * vx) / m;
    ny = (-vz * vy) / m;
    nz = m;
  } else {
    [nx, ny, nz] = toTod(-sp * cl, -sp * sl, cp);
  }
  const ex = ny * vz - nz * vy;
  const ey = nz * vx - nx * vz;
  const ez = nx * vy - ny * vx;
  const cd = Math.cos(sun.declinationRad);
  const R = sun.distanceAu;
  const sx = R * cd * Math.cos(sun.rightAscensionRad) - ox;
  const sy = R * cd * Math.sin(sun.rightAscensionRad) - oy;
  const sz = R * Math.sin(sun.declinationRad) - oz;
  const dist = Math.hypot(sx, sy, sz);
  const ux = sx / dist;
  const uy = sy / dist;
  const uz = sz / dist;
  const east = ex * ux + ey * uy + ez * uz;
  const north = nx * ux + ny * uy + nz * uz;
  const up = vx * ux + vy * uy + vz * uz;
  const alt = Math.asin(Math.max(-1, Math.min(1, up)));
  const az = wrap2pi(Math.atan2(east, north));
  const refr = opts.refraction ? refractionRad(alt, opts.refraction) : 0;
  const geoDot = cd * Math.cos(sun.rightAscensionRad) * ux + cd * Math.sin(sun.rightAscensionRad) * uy + Math.sin(sun.declinationRad) * uz;
  return {
    azimuthRad: az,
    altitudeRad: alt,
    apparentAltitudeRad: alt + refr,
    directionEnu: [east, north, up],
    hourAngleRad: wrapPiLocal(Math.atan2(-east, up * nz - north * vz)),
    declinationRad: Math.asin(Math.max(-1, Math.min(1, uz))),
    parallaxRad: Math.acos(Math.max(-1, Math.min(1, geoDot))),
    distanceAu: dist,
  };
}

/** Topocentric Sun at an Instant. Latitude and longitude in radians (north and east positive). */
export function sunTopocentric(t: Instant, latitudeRad: number, longitudeRad: number, opts: TopocentricOptions = {}): SunTopocentric {
  const dT = opts.deltaTSeconds ?? deltaTSeconds(t);
  const ut1 = instantToJdUt1(t);
  return sunTopocentricFromJd(ut1, ut1 + dT / 86400, latitudeRad, longitudeRad, opts);
}

/** Angular radius of the Sun in radians at a distance in AU. */
export function sunAngularRadiusRad(distanceAu: number): number {
  return Math.asin(SOLAR_RADIUS_KM / (distanceAu * AU_KM));
}
