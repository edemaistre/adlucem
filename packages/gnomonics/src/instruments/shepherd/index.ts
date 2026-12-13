export type { ShepherdParams, ShepherdDatePosition, ResolvedShepherd, ShepherdValidation, ShepherdShadowState } from './shepherd.ts';
export {
  validateShepherd,
  renderShepherd,
  simulateShepherd,
  defaultDatePositions,
  hourMark,
  hourAngleFromShadowHeight,
  shepherdHours,
  sinAltitude,
  unrollToCylinder,
  cylinderToUnroll,
  pegAzimuth,
  cylinderAzimuthFacingSun,
} from './shepherd.ts';
