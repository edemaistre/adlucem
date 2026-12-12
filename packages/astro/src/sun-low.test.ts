import { describe, expect, it } from 'vitest';
import * as Astronomy from 'astronomy-engine';
import { sunLowPrecision } from './index.ts';

describe('sunLowPrecision (skeleton) against astronomy-engine', () => {
  it('declination within 0.02 degrees over 2000-2050', () => {
    let worst = 0;
    for (let i = 0; i < 400; i++) {
      const t = Date.UTC(2000, 0, 1) + i * 45.7 * 86_400_000;
      const ours = sunLowPrecision(t);
      const ref = Astronomy.Equator('Sun' as Astronomy.Body, new Date(t), new Astronomy.Observer(0, 0, 0), true, true);
      worst = Math.max(worst, Math.abs((ours.declinationRad * 180) / Math.PI - ref.dec));
    }
    expect(worst).toBeLessThan(0.02);
  });
});
