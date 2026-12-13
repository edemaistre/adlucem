/**
 * The instruments of Phase 4 and 5 beyond the plane dial, one namespace each so that equal names (ParamError, resolveParams)
 * do not clash: `instruments.analemmatic.renderAnalemmatic`, `instruments.solver.solveOrientation`, and so on.
 */
export * as analemmatic from './analemmatic/index.ts';
export * as solver from './solver/index.ts';
export * as shepherd from './shepherd/index.ts';
export * as bifilar from './bifilar/index.ts';
export * as equatorialRing from './equatorialRing/index.ts';
