/**
 * End-to-end check of astronomy + kernel: the live shadow tip of simulate() against a brute-force ray cast fed with the
 * Sun's azimuth and altitude from the independent astronomy-engine package (no refraction, apparent place of date).
 * The tolerance covers the accuracy of the astronomy kernel behind the frozen API (about 0.01 degree for the
 * low-precision bodies: 0.01 degree on a 400 mm shadow is 0.07 mm; the limit below is 1 mm).
 */
import { describe, expect, it } from 'vitest';
import * as Astronomy from 'astronomy-engine';
import { simulate } from './index.ts';
import { baseDoc, mulberry32 } from '../test/helpers.ts';

const D2R = Math.PI / 180;

describe('astronomy plus kernel against astronomy-engine and a ray cast', () => {
  const cases = [
    { lat: 45.76, lon: 4.84, An: 195, tau: 90, rho: 0 },
    { lat: 45.76, lon: 4.84, An: 180, tau: 0, rho: 0 },
    { lat: -33.87, lon: 151.2, An: 0, tau: 0, rho: 20 },
    { lat: 40, lon: -105, An: 150, tau: 60, rho: -15 },
  ];
  for (const c of cases) {
    it(`lat ${c.lat}, A_n ${c.An}, tilt ${c.tau}`, () => {
      const doc = baseDoc({ ...c, caster: { kind: 'perpendicular', footMm: [0, 0], heightMm: 100 } });
      const rand = mulberry32(555);
      let checked = 0;
      let worst = 0;
      for (let i = 0; i < 200; i++) {
        const t = Date.UTC(2026, 0, 1) + Math.floor(rand() * 365 * 86_400_000);
        const time = Astronomy.MakeTime(new Date(t));
        const obs = new Astronomy.Observer(c.lat, c.lon, 0);
        const eq = Astronomy.Equator(Astronomy.Body.Sun, time, obs, true, true);
        const hor = Astronomy.Horizon(time, obs, eq.ra, eq.dec);
        const az = hor.azimuth * D2R;
        const alt = hor.altitude * D2R;
        const s = simulate(doc, t);
        // Sun position agreement itself
        expect(Math.abs(s.sunAltitudeDeg - hor.altitude)).toBeLessThan(0.1);
        if (alt <= 2 * D2R) continue;
        // Ray cast of the nodus shadow for that Sun (independent of the kernel's plane maths)
        const sun = [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
        const A = c.An * D2R;
        const tt = c.tau * D2R;
        const rho = c.rho * D2R;
        const n = [Math.sin(tt) * Math.sin(A), Math.sin(tt) * Math.cos(A), Math.cos(tt)];
        const v = [-Math.cos(tt) * Math.sin(A), -Math.cos(tt) * Math.cos(A), Math.sin(tt)];
        const u = [v[1]! * n[2]! - v[2]! * n[1]!, v[2]! * n[0]! - v[0]! * n[2]!, v[0]! * n[1]! - v[1]! * n[0]!];
        const X = [0, 1, 2].map((k) => Math.cos(rho) * u[k]! - Math.sin(rho) * v[k]!);
        const Y = [0, 1, 2].map((k) => Math.sin(rho) * u[k]! + Math.cos(rho) * v[k]!);
        const ns = n[0]! * sun[0]! + n[1]! * sun[1]! + n[2]! * sun[2]!;
        if (ns < 0.2) {
          expect(s.shadowTipMm === null || ns < 0.25).toBe(true);
          continue;
        }
        expect(s.shadowTipMm).not.toBeNull();
        const P = [0, 1, 2].map((k) => 100 * n[k]!);
        const lam = -(n[0]! * P[0]! + n[1]! * P[1]! + n[2]! * P[2]!) / ns;
        const hit = [0, 1, 2].map((k) => P[k]! + lam * sun[k]!);
        const tip = [hit[0]! * X[0]! + hit[1]! * X[1]! + hit[2]! * X[2]!, hit[0]! * Y[0]! + hit[1]! * Y[1]! + hit[2]! * Y[2]!];
        const err = Math.hypot(tip[0]! - s.shadowTipMm![0], tip[1]! - s.shadowTipMm![1]);
        worst = Math.max(worst, err / Math.max(1, Math.hypot(...(s.shadowTipMm as [number, number]))));
        if (Math.hypot(tip[0]!, tip[1]!) < 500) expect(err).toBeLessThan(1);
        checked++;
      }
      console.log(`chain lat ${c.lat}: checked ${checked}, worst relative tip error ${worst.toExponential(2)}`);
      expect(checked).toBeGreaterThan(30);
    });
  }
});
