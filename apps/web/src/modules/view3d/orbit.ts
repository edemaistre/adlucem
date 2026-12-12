/** Orbit camera maths for the 3D view (three.js axes: x right, y up, z towards the viewer). Pure, no three.js import. */
export type V3 = [number, number, number];

export interface OrbitState {
  target: V3;
  /** Azimuth around the y axis, radians, from +z towards +x. */
  theta: number;
  /** Polar angle from +y, radians, clamped to [PHI_MIN, PI - PHI_MIN]. */
  phi: number;
  radius: number;
  minRadius: number;
  maxRadius: number;
}

export const PHI_MIN = 0.05;
export const ROTATE_RAD_PER_PX = 0.01;

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** Camera position of an orbit state. */
export function orbitPosition(s: OrbitState): V3 {
  const sp = Math.sin(s.phi);
  return [s.target[0] + s.radius * sp * Math.sin(s.theta), s.target[1] + s.radius * Math.cos(s.phi), s.target[2] + s.radius * sp * Math.cos(s.theta)];
}

/** Orbit state that looks at `target` from the direction `dir` (need not be unit) at the given distance. */
export function orbitFromDirection(target: V3, dir: V3, radius: number): OrbitState {
  const l = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const d: V3 = [dir[0] / l, dir[1] / l, dir[2] / l];
  return {
    target,
    theta: Math.atan2(d[0], d[2]),
    phi: clamp(Math.acos(clamp(d[1], -1, 1)), PHI_MIN, Math.PI - PHI_MIN),
    radius,
    minRadius: radius * 0.15,
    maxRadius: radius * 6,
  };
}

/** Rotate by a drag of (dx, dy) pixels. Dragging right turns the scene with the pointer, as in common orbit controls. */
export function orbitRotate(s: OrbitState, dxPx: number, dyPx: number): OrbitState {
  return { ...s, theta: s.theta - dxPx * ROTATE_RAD_PER_PX, phi: clamp(s.phi - dyPx * ROTATE_RAD_PER_PX, PHI_MIN, Math.PI - PHI_MIN) };
}

/** Multiply the distance by `factor` (below 1 zooms in), kept inside the limits. */
export function orbitZoom(s: OrbitState, factor: number): OrbitState {
  return { ...s, radius: clamp(s.radius * factor, s.minRadius, s.maxRadius) };
}

/** Wheel delta (pixels, deltaMode 0) to a zoom factor. */
export function wheelZoomFactor(deltaY: number): number {
  return Math.exp(clamp(deltaY, -300, 300) * 0.0015);
}
