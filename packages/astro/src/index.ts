// @adlucem/astro public API. Time is always an argument. See docs/conventions.md and packages/astro/README.md.
export type { Instant, SunEquatorial } from './types.ts';
export { julianDayUtc, julianCenturiesFromInstant } from './time.ts';
export { sunLowPrecision } from './sun-low.ts';
export {
  wrapPi,
  greenwichSiderealTimeRad,
  sunHourAngleRad,
  equationOfTimeSeconds,
  sunDirectionEnu,
  sunDirectionFromHourAngle,
  declinationAndEotForDate,
  leapCycleDrift,
  createIntlTimeZoneProvider,
} from './api.ts';
export type { DeclinationAndEot, LeapCycleDriftReport, TimeZoneProvider } from './api.ts';

// Phase 1 kernel additions (Gate 1).
export { calendarToJd, jdToCalendar, isLeapYear, daysInMonth, instantFromGregorian, gregorianFromInstant, GREGORIAN_REFORM_JD } from './calendar.ts';
export type { CalendarDate, CalendarKind } from './calendar.ts';
export {
  deltaTSeconds,
  deltaTUncertaintySeconds,
  deltaTEspenakMeeus,
  taiMinusUtcSeconds,
  decimalYear,
  instantToJdTt,
  instantToJdUt1,
  jdTtToInstant,
  TT_MINUS_TAI_SECONDS,
  LEAP_ERA_START_INSTANT,
  LEAP_TABLE_EXPIRY_INSTANT,
} from './deltat.ts';
export {
  ut1MinusUtcSeconds,
  ut1MinusUtcUncertaintySeconds,
  ut1MinusUtcExtrapolationUncertaintySeconds,
  polarMotionArcsec,
  polarMotionUncertaintyArcsec,
  createEopModel,
  EOP_UT1_FIRST_INSTANT,
  EOP_POLAR_FIRST_INSTANT,
  EOP_LAST_INSTANT,
  UT1_UTC_BOUND_SECONDS,
} from './eop.ts';
export type { EopModel, EopModelData, EopSeries } from './eop.ts';
export { nutation, meanObliquityRad, equationOfEquinoxesRad } from './nutation.ts';
export type { Nutation } from './nutation.ts';
export { earthHeliocentric } from './ephemeris-earth.ts';
export type { EarthHeliocentric } from './ephemeris-earth.ts';
export {
  sunApparent,
  sunApparentTt,
  greenwichMeanSiderealTimeRad,
  greenwichApparentSiderealTimeRad,
  equationOfTimeFromJd,
  equationOfTimeAt,
  refractionRad,
  sunTopocentric,
  sunTopocentricFromJd,
  sunAngularRadiusRad,
  AU_KM,
} from './sun.ts';
export type { SunApparent, SunTopocentric, TopocentricOptions, RefractionOptions } from './sun.ts';
export { sunRiseTransitSet, sunTwilights, sunLongitudeCrossing, sunSeasons, zodiacIngresses, STANDARD_RISE_SET_ALTITUDE_RAD } from './events.ts';
export type { RiseSetOptions, RiseTransitSet, Twilights, Seasons, DayState } from './events.ts';
export { ASTRO_VALIDATED_FROM_YEAR, ASTRO_VALIDATED_TO_YEAR } from './validity.ts';
