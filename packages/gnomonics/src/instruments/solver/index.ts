// Public API of the shadow-point orientation solver. See README.md in this folder.
export { solveOrientation, observationSuns, OUTLIER_RULE_TEXT } from './solve.ts';
export { validateSolverParams, MAX_OBSERVATIONS, MAX_HEIGHT_MM } from './validate.ts';
export { renderSolver, simulateSolver, SOLVER_LAYERS } from './render.ts';
export { predictTipKernel } from './model.ts';
export { chi2Quantile, chi2Cdf } from './linalg.ts';
export type {
  SolverPlace, SolverObservation, SolverOptions, SolverDrawingOptions, SolverParams, ValidationError, SolverWarning, OrientationEstimate,
  ResidualInfo, AlternativeSolution, ConfidenceEllipse, SolverSuccess, SolverFailure, SolverResult, SolverShadowState,
} from './types.ts';
