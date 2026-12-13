/** Public types of the shadow-point orientation solver (docs/conventions.md sections 5 and 7). */

export interface SolverPlace {
  /** Degrees, north positive, in [-90, 90]. */
  latitudeDeg: number;
  /** Degrees, east positive, in [-180, 180]. */
  longitudeDeg: number;
  /** IANA zone name. Label only: every instant below is UTC milliseconds, so the zone never enters the numbers. */
  timeZone?: string;
}

export interface SolverObservation {
  /** UTC instant of the observation, milliseconds since 1970-01-01T00:00:00Z. */
  instantMs: number;
  /** Shadow tip of the gnomon, millimetres, measured from the gnomon foot along u (horizontal line in the plane, to the right for a viewer facing the plane). */
  xMm: number;
  /** Shadow tip of the gnomon, millimetres, measured from the gnomon foot along v (steepest ascent: the direction a drop of water would run backwards, "up the slope" or "up the wall"). */
  yMm: number;
  /** One standard deviation of the tip position, millimetres, per coordinate. Optional. */
  sigmaMm?: number;
}

export interface SolverOptions {
  /** Standard deviation (mm) used for observations that carry no sigmaMm. When absent, the common scale is estimated from the residuals (or 1 mm is assumed when there are no residual degrees of freedom). */
  defaultSigmaMm?: number;
  /** Probability level of the leave-one-out outlier test. Default 0.9973. */
  outlierProbability?: number;
  /** Refit once without the flagged observations (when at least two remain). Default false: they are only flagged. */
  excludeOutliers?: boolean;
  /** Skip the leave-one-out outlier test (faster). Default false. */
  skipOutlierTest?: boolean;
  /** Maximum Levenberg-Marquardt iterations per start. Default 200. */
  maxIterations?: number;
}

export interface SolverDrawingOptions {
  /** Padding around the data on the sheet, mm. Default 40. */
  marginMm?: number;
  /** Time step of the predicted day path, minutes. Default 10. */
  dayPathStepMinutes?: number;
}

export interface SolverParams {
  place: SolverPlace;
  /** Height of the temporary perpendicular gnomon above the surface, mm. Omit (or null) when unknown: it is then estimated. */
  gnomonHeightMm?: number | null;
  observations: SolverObservation[];
  options?: SolverOptions;
  drawing?: SolverDrawingOptions;
}

export interface ValidationError {
  code: 'place' | 'height' | 'observations' | 'observation' | 'sigma' | 'options' | 'sun' | 'solve';
  /** Dotted field path, e.g. "observations[2].xMm". */
  field: string;
  message: string;
}

export interface SolverWarning {
  code:
    | 'TIME_SPAN_SHORT'
    | 'ILL_CONDITIONED'
    | 'SIGMA_ASSUMED'
    | 'SIGMA_ESTIMATED'
    | 'AMBIGUOUS'
    | 'TILT_AT_BOUND'
    | 'OUTLIERS'
    | 'OUTLIER_TEST_UNAVAILABLE'
    | 'NOT_CONVERGED'
    | 'DUPLICATE_INSTANTS';
  message: string;
}

export interface OrientationEstimate {
  /** Azimuth of the outward normal, degrees from North clockwise, in [0, 360). */
  normalAzimuthDeg: number;
  /** Tilt from the horizontal, degrees in [0, 180]. */
  tiltDeg: number;
  /** Gnomon height, mm: the given value, or the estimate when it was unknown. */
  heightMm: number;
}

export interface ResidualInfo {
  index: number;
  instantMs: number;
  /** Predicted tip for the estimate, mm (kernel nodus shadow). */
  predictedXMm: number;
  predictedYMm: number;
  /** Observed minus predicted, mm. */
  dxMm: number;
  dyMm: number;
  /** Length of the residual, mm. */
  normMm: number;
  /** Squared Mahalanobis distance of the leave-one-out prediction error (chi-squared with 2 degrees of freedom under the model), or null when the test is unavailable. */
  leaveOneOutD2: number | null;
  /** Flagged by the leave-one-out rule (see SolverResult.outlierRule). */
  outlier: boolean;
  /** True when this observation was left out of the final fit (excludeOutliers). */
  excluded: boolean;
}

export interface AlternativeSolution {
  normalAzimuthDeg: number;
  tiltDeg: number;
  heightMm: number;
  chiSquared: number;
  /** Chi-squared of this solution minus that of the primary one. */
  deltaChiSquared: number;
}

export interface ConfidenceEllipse {
  /** Semi-axes of the 95 percent region in (normal azimuth, tilt), degrees. */
  semiMajorDeg: number;
  semiMinorDeg: number;
  /** Direction of the major axis, degrees from the azimuth axis towards the tilt axis. */
  angleDeg: number;
}

export interface SolverSuccess {
  ok: true;
  estimate: OrientationEstimate;
  heightEstimated: boolean;
  /** Covariance in the order [normal azimuth (deg), tilt (deg), height (mm, only when estimated)]: units deg^2, deg*mm, mm^2. Null when the normal equations are singular. */
  covariance: number[][] | null;
  standardErrors: { normalAzimuthDeg: number; tiltDeg: number; heightMm?: number } | null;
  confidence95: ConfidenceEllipse | null;
  /** Equivalent wall declination and reclination (conventions.md section 6) via the document package. */
  wall: { declinationDeg: number; reclinationDeg: number } | null;
  residuals: ResidualInfo[];
  /** Weighted sum of squares of the residuals (sigma included). */
  chiSquared: number;
  degreesOfFreedom: number;
  /** Per-coordinate scale of the tip noise used for the covariance, mm (common to all observations whose sigmaMm is absent). */
  sigmaUsedMm: number;
  sigmaAssumed: boolean;
  sigmaEstimated: boolean;
  rmsResidualMm: number;
  /** Other local minima within deltaChiSquared of 4. Empty when the solution is unique. */
  alternatives: AlternativeSolution[];
  /** True when alternatives is not empty: the data do not single out one orientation. */
  ambiguous: boolean;
  conditioning: { conditionNumber: number; timeSpanMinutes: number; wellConditioned: boolean };
  warnings: SolverWarning[];
  /** Plain statement of the outlier rule used. */
  outlierRule: string;
  iterations: number;
  converged: boolean;
}

export interface SolverFailure {
  ok: false;
  errors: ValidationError[];
}

export type SolverResult = SolverSuccess | SolverFailure;

export interface SolverShadowState {
  instantMs: number;
  sunlit: boolean;
  sunAzimuthDeg: number;
  sunAltitudeDeg: number;
  hourAngleDeg: number;
  declinationDeg: number;
  /** Predicted tip of the gnomon shadow on the plane, mm, or null when the plane is not lit. */
  shadowTipMm: [number, number] | null;
}
