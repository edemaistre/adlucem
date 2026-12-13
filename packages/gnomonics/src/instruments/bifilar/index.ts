// Horizontal bifilar dial: public API. See README.md.
export type { BifilarWire, BifilarParams, BifilarIssue, ResolvedBifilar } from './types.ts';
export { validateBifilar, resolveBifilar, zodiacDeclinationsDeg, MIN_SIN_ANGLE, MIN_HEIGHT_DIFF_MM } from './types.ts';
export type { BifilarInfo, BifilarResult } from './renderBifilar.ts';
export { renderBifilar, renderBifilarDetailed, hourLineRange, declinationArc } from './renderBifilar.ts';
export type { BifilarShadowState } from './simulate.ts';
export { simulateBifilar } from './simulate.ts';
export type { BifilarGeom } from './geometry.ts';
export { buildGeom, crossingAt, crossingFromG, crossingFromSunEnu, crossingFromSunPlane, hourCentre, sunFromPoint, footprintCrossing, classicalHourLineAngle, equalSpacingHeightRatio, sunEnuFromEquatorial, wireEnds } from './geometry.ts';
export { classicalBifilar } from './classical.ts';
export type { ClassicalOptions } from './classical.ts';
