import { describe, expect, it } from 'vitest';
import { horizontalDialSkeleton } from './index.ts';

describe('horizontalDialSkeleton', () => {
  it('hour lines follow tan(theta) = sin(phi) tan(H) in the northern hemisphere', () => {
    const phi = 45;
    const { ir } = horizontalDialSkeleton({ latitudeDeg: phi, sizeMm: 200, nodusHeightMm: 50 });
    for (const e of ir.entities) {
      if (e.type !== 'polyline' || e.provenance.kind !== 'hour') continue;
      const H = (e.provenance.hourAngleDeg! * Math.PI) / 180;
      const [x, y] = e.points[1]!;
      expect(x / y).toBeCloseTo(Math.sin((phi * Math.PI) / 180) * Math.tan(H), 9);
    }
  });
  it('no shadow when the Sun is below the horizon', () => {
    const d = horizontalDialSkeleton({ latitudeDeg: 45, sizeMm: 200, nodusHeightMm: 50, sunDeclinationRad: 0, sunHourAngleRad: Math.PI });
    expect(d.shadowTip).toBeNull();
  });
});
