// @adlucem/gnomonics public API. Pure functions; time is always an argument. See README.md and docs/conventions.md.
/** @deprecated Use render(doc) and simulate(doc, instant). */
export { horizontalDialSkeleton } from './skeleton.ts';
export type { SkeletonDial } from './skeleton.ts';
export { planeFrame, toPlane, fromPlane, isSunlit, LIT_EPS } from './frames.ts';
export type { PlaneFrame } from './frames.ts';
export { buildContext, solsticeBand, PARALLEL_EPS } from './context.ts';
export type { DialContext, CasterGeom } from './context.ts';
export { sunPlane, shadowPoint, nodusShadow, nodusShadowEnu, nodusShadowAzAlt, litHourAngles, litTanDeclination, litTanDeclinationBand, clipHourToSolsticeBand, generalHourLine, generalHourLines, styleSideVector, readingEdgeThickness, sunsetHourAngle, declinationSampler } from './general.ts';
export type { HourGeom, ReadingLine, SolsticeBand } from './general.ts';
export { classifyPlane, equivalentLocation, closedFormCentre, hourRayVector, hourRayTrig, classicalHourDirection, closedFormShadow, classicalShadowTip, closedFormNodus, closedFormStyleRef, closedFormSun, s0 } from './closedform.ts';
export type { ClassicalKind, HourRay } from './closedform.ts';
export { render, renderDetailed, outlineRegion } from './render.ts';
export type { RenderOptions, RenderResult, RenderInfo, NumeralAnchor } from './render.ts';
export { simulate } from './simulate.ts';
export type { ShadowState } from './simulate.ts';
export * as instruments from './instruments/index.ts';
