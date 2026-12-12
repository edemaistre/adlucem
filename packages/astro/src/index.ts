// @gnomon/astro public API. Time is always an argument. See docs/conventions.md.
export type { Instant, SunEquatorial } from './types.ts';
export { julianDayUtc, julianCenturiesFromInstant } from './time.ts';
export { sunLowPrecision } from './sun-low.ts';
