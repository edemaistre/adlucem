import type { SolverParams, ValidationError } from './types.ts';

const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

export const MAX_OBSERVATIONS = 500;
export const MAX_HEIGHT_MM = 100_000;

/** Structural validation. Never throws: returns the list of problems (empty when the parameters are usable). The Sun-above-horizon check needs the astronomy kernel and lives in solveOrientation. */
export function validateSolverParams(params: unknown): ValidationError[] {
  const errors: ValidationError[] = [];
  const err = (code: ValidationError['code'], field: string, message: string): void => {
    errors.push({ code, field, message });
  };
  if (typeof params !== 'object' || params === null) {
    err('observations', '', 'parameters must be an object');
    return errors;
  }
  const p = params as Partial<SolverParams>;
  const place = p.place as Partial<SolverParams['place']> | undefined;
  if (typeof place !== 'object' || place === null) err('place', 'place', 'place is required');
  else {
    if (!fin(place.latitudeDeg) || place.latitudeDeg < -90 || place.latitudeDeg > 90) err('place', 'place.latitudeDeg', 'latitude must be a number in [-90, 90]');
    if (!fin(place.longitudeDeg) || place.longitudeDeg < -180 || place.longitudeDeg > 180) err('place', 'place.longitudeDeg', 'longitude must be a number in [-180, 180]');
    if (place.timeZone !== undefined && (typeof place.timeZone !== 'string' || place.timeZone.length === 0)) err('place', 'place.timeZone', 'time zone must be a non-empty string when given');
  }
  const h = p.gnomonHeightMm;
  if (h !== undefined && h !== null && (!fin(h) || h <= 0 || h > MAX_HEIGHT_MM)) err('height', 'gnomonHeightMm', `gnomon height must be a number in (0, ${MAX_HEIGHT_MM}] mm, or omitted when unknown`);
  const obs = p.observations;
  if (!Array.isArray(obs)) err('observations', 'observations', 'observations must be an array');
  else {
    if (obs.length < 2) err('observations', 'observations', 'at least two timed shadow-tip observations are needed');
    if (obs.length > MAX_OBSERVATIONS) err('observations', 'observations', `at most ${MAX_OBSERVATIONS} observations are accepted`);
    obs.slice(0, MAX_OBSERVATIONS).forEach((o, i) => {
      if (typeof o !== 'object' || o === null) {
        err('observation', `observations[${i}]`, 'observation must be an object');
        return;
      }
      if (!fin(o.instantMs)) err('observation', `observations[${i}].instantMs`, 'instantMs must be a finite number (UTC milliseconds)');
      if (!fin(o.xMm)) err('observation', `observations[${i}].xMm`, 'xMm must be a finite number');
      if (!fin(o.yMm)) err('observation', `observations[${i}].yMm`, 'yMm must be a finite number');
      if (o.sigmaMm !== undefined && (!fin(o.sigmaMm) || o.sigmaMm <= 0)) err('sigma', `observations[${i}].sigmaMm`, 'sigmaMm must be a positive number when given');
    });
  }
  const o = p.options;
  if (o !== undefined) {
    if (typeof o !== 'object' || o === null) err('options', 'options', 'options must be an object');
    else {
      if (o.defaultSigmaMm !== undefined && (!fin(o.defaultSigmaMm) || o.defaultSigmaMm <= 0)) err('options', 'options.defaultSigmaMm', 'defaultSigmaMm must be positive');
      if (o.outlierProbability !== undefined && (!fin(o.outlierProbability) || o.outlierProbability <= 0.5 || o.outlierProbability >= 1)) err('options', 'options.outlierProbability', 'outlierProbability must be in (0.5, 1)');
      if (o.maxIterations !== undefined && (!fin(o.maxIterations) || o.maxIterations < 1 || o.maxIterations > 10_000)) err('options', 'options.maxIterations', 'maxIterations must be in [1, 10000]');
    }
  }
  return errors;
}
