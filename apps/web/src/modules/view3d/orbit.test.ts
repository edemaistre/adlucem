import { describe, expect, it } from 'vitest';
import { orbitFromDirection, orbitPosition, orbitRotate, orbitZoom, PHI_MIN, wheelZoomFactor } from './orbit.ts';

describe('orbit maths', () => {
  it('round-trips a direction', () => {
    const s = orbitFromDirection([1, 2, 3], [0.3, 0.8, 0.5], 10);
    const p = orbitPosition(s);
    const l = Math.hypot(0.3, 0.8, 0.5);
    expect(p[0] - 1).toBeCloseTo((10 * 0.3) / l, 10);
    expect(p[1] - 2).toBeCloseTo((10 * 0.8) / l, 10);
    expect(p[2] - 3).toBeCloseTo((10 * 0.5) / l, 10);
  });

  it('keeps the distance when rotating and clamps the pole', () => {
    let s = orbitFromDirection([0, 0, 0], [0, 1, 1], 5);
    s = orbitRotate(s, 120, -4000);
    expect(s.phi).toBeCloseTo(Math.PI - PHI_MIN, 12); // dragging up moves the camera down
    const p = orbitPosition(s);
    expect(Math.hypot(...p)).toBeCloseTo(5, 10);
    s = orbitRotate(s, 0, 100000);
    expect(s.phi).toBe(PHI_MIN);
  });

  it('zooms inside its limits', () => {
    let s = orbitFromDirection([0, 0, 0], [0, 0, 1], 10);
    s = orbitZoom(s, 0.0001);
    expect(s.radius).toBeCloseTo(1.5, 12);
    s = orbitZoom(s, 1e9);
    expect(s.radius).toBeCloseTo(60, 12);
    expect(wheelZoomFactor(100)).toBeGreaterThan(1);
    expect(wheelZoomFactor(-100)).toBeLessThan(1);
  });
});
