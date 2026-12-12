export type { Layer, Provenance, Style, Entity, PolylineEntity, TextEntity, CircleEntity, DrawingIR } from './ir.ts';
export { emptyIR } from './ir.ts';
export type { Pt, ClipRegion } from './clip.ts';
export { regionBounds, pointInRegion, segmentIntervals, clipPolyline, clipPolygonToConvex } from './clip.ts';
export type { SampleOptions } from './sampling.ts';
export { sampleCurve } from './sampling.ts';
export type { Violation, InvariantOptions } from './invariants.ts';
export { checkInvariants } from './invariants.ts';
export { canonicalStringify, serializeIR } from './serialize.ts';
