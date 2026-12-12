/** G2.3 property tests, seeded and deterministic. */
import { describe, expect, it } from 'vitest';
import { buildContext, declinationSampler, equivalentLocation, litHourAngles, nodusShadow, render, renderDetailed, sunPlane, shadowPoint } from './index.ts';
import { baseDoc, mulberry32 } from '../test/helpers.ts';
import type { Entity } from '@gnomon/drawing';

const D2R = Math.PI / 180;

function randomPlane(rand: () => number): { lat: number; An: number; tau: number; rho: number } {
  return { lat: (rand() * 2 - 1) * 80, An: rand() * 360, tau: 20 + rand() * 140, rho: (rand() * 2 - 1) * 90 };
}

const hourLines = (es: Entity[]): Extract<Entity, { type: 'polyline' }>[] => es.filter((e): e is Extract<Entity, { type: 'polyline' }> => e.type === 'polyline' && e.provenance.kind === 'hour');

describe('G2.3 hour lines of a polar-style dial meet at the dial centre', () => {
  it('on 300 random dials every hour line passes through the centre', () => {
    const rand = mulberry32(1);
    let tested = 0;
    for (let i = 0; i < 300; i++) {
      const p = randomPlane(rand);
      const doc = baseDoc({ ...p, outline: { kind: 'rect', widthMm: 800, heightMm: 800, centerMm: [0, 0] } });
      doc.lines.hours.stepMinutes = 30;
      const { ir, info } = renderDetailed(doc);
      if (!info.centreMm) continue;
      const [cx, cy] = info.centreMm;
      const lines = hourLines(ir.entities);
      for (const e of lines) {
        const a = e.points[0]!;
        const b = e.points[e.points.length - 1]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 1) continue;
        const gap = Math.abs((cx - a[0]) * (b[1] - a[1]) - (cy - a[1]) * (b[0] - a[0])) / len;
        expect(gap).toBeLessThanOrEqual(1e-9 * 800 * Math.max(1, Math.hypot(cx, cy) / 800));
        tested++;
      }
    }
    expect(tested).toBeGreaterThan(1000);
  });
});

describe('G2.3 the equinox line is straight', () => {
  it('on 200 random dials the declination 0 curve is one straight line', () => {
    const rand = mulberry32(2);
    let tested = 0;
    for (let i = 0; i < 200; i++) {
      const p = randomPlane(rand);
      const doc = baseDoc({ ...p, outline: { kind: 'rect', widthMm: 600, heightMm: 600, centerMm: [0, 0] }, caster: { kind: rand() < 0.5 ? 'perpendicular' : 'nodus', ...(rand() < 0.5 ? { footMm: [10, 20], heightMm: 40 } : { positionMm: [10, 20, 40] }) } as never });
      doc.caster = i % 2 === 0 ? { kind: 'perpendicular', footMm: [10, 20], heightMm: 40 } : { kind: 'nodus', positionMm: [-15, 5, 50] };
      doc.lines.hours.enabled = false;
      doc.lines.declination = { enabled: true, sets: ['equinoxes'] };
      const ir = render(doc);
      for (const e of ir.entities) {
        if (e.type !== 'polyline' || e.provenance.kind !== 'declination') continue;
        const a = e.points[0]!;
        const b = e.points[e.points.length - 1]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 5) continue;
        for (const q of e.points) expect(Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / len).toBeLessThanOrEqual(1e-9 * 600);
        tested++;
      }
    }
    expect(tested).toBeGreaterThan(100);
  });
});

describe('G2.3 any plane dial equals the horizontal dial of its equivalent location', () => {
  it('shadow tips of a perpendicular gnomon match a horizontal dial at the equivalent latitude, up to one rotation', () => {
    const rand = mulberry32(3);
    let planes = 0;
    for (let i = 0; i < 200; i++) {
      const p = randomPlane(rand);
      const doc = baseDoc({ ...p, rho: 0, caster: { kind: 'perpendicular', footMm: [0, 0], heightMm: 50 } });
      const ctx = buildContext(doc);
      const eq = equivalentLocation(doc.plane, ctx.latRad);
      if (Math.abs(Math.abs(eq.latRad) - Math.PI / 2) < 0.02 || Math.abs(eq.latRad) < 0.02) continue;
      const hdoc = baseDoc({ lat: eq.latRad / D2R, An: eq.latRad >= 0 ? 180 : 0, tau: 0, rho: 0, caster: { kind: 'perpendicular', footMm: [0, 0], heightMm: 50 } });
      const hctx = buildContext(hdoc);
      let psi: number | null = null;
      for (let k = 0; k < 60; k++) {
        const dec = (rand() * 2 - 1) * 23.44 * D2R;
        const H = (rand() * 2 - 1) * Math.PI;
        // Geometry only (the real horizon is not part of the plane's own dial): shadow of the nodus for the plane, for the equivalent horizontal dial.
        const P = shadowPoint(ctx.caster.nodus, sunPlane(ctx, dec, H));
        const Q = nodusShadow(hctx, dec, H - eq.noonHourAngleRad) ;
        if (P === null || Q === null) {
          // Lit sets agree: the plane is lit exactly when the equivalent horizontal plane is lit (the equivalent horizon needs the Sun above ITS horizon)
          expect((P === null) === (Q === null) || Math.hypot(...(P ?? Q!)) > 1e5).toBe(true);
          continue;
        }
        const mag = Math.hypot(P[0], P[1]);
        if (mag > 1e4) continue;
        expect(Math.abs(mag - Math.hypot(Q[0], Q[1]))).toBeLessThan(1e-9 * Math.max(mag, 50));
        const ang = Math.atan2(P[1], P[0]) - Math.atan2(Q[1], Q[0]);
        if (psi === null) psi = ang;
        else {
          const d = Math.atan2(Math.sin(ang - psi), Math.cos(ang - psi));
          if (Math.hypot(Q[0], Q[1]) > 1e-3) expect(Math.abs(d)).toBeLessThan(1e-9);
        }
      }
      planes++;
    }
    expect(planes).toBeGreaterThan(150);
  });
});

describe('G2.3 northern and southern hemispheres mirror with the seasons swapped', () => {
  it('nodus shadows: south (lat -phi, dec -d) is the north shadow mirrored in x', () => {
    const rand = mulberry32(4);
    for (let i = 0; i < 300; i++) {
      const lat = 5 + rand() * 80;
      const north = buildContext(baseDoc({ lat, An: 180, tau: 0 }));
      const south = buildContext(baseDoc({ lat: -lat, An: 0, tau: 0 }));
      const dec = (rand() * 2 - 1) * 23.44 * D2R;
      const H = (rand() * 2 - 1) * Math.PI;
      const a = nodusShadow(north, dec, H);
      const b = nodusShadow(south, -dec, H);
      expect(a === null).toBe(b === null);
      if (a && b) {
        expect(b[0]).toBeCloseTo(-a[0], 9);
        expect(b[1]).toBeCloseTo(a[1], 9);
      }
    }
  });
  it('declination curves: same lit intervals, mirrored points', () => {
    const lat = 47;
    const north = buildContext(baseDoc({ lat, An: 180, tau: 0 }));
    const south = buildContext(baseDoc({ lat: -lat, An: 0, tau: 0 }));
    for (const decDeg of [-23.4, -10, 0, 12, 23.4]) {
      const dec = decDeg * D2R;
      const iN = litHourAngles(north, dec);
      const iS = litHourAngles(south, -dec);
      expect(iS).toEqual(iN);
      const fN = declinationSampler(north, dec, 1e9);
      const fS = declinationSampler(south, -dec, 1e9);
      for (const [lo, hi] of iN) {
        for (let k = 1; k < 20; k++) {
          const H = lo + ((hi - lo) * k) / 20;
          const a = fN(H);
          const b = fS(H);
          expect(a === null).toBe(b === null);
          if (a && b) {
            expect(b[0]).toBeCloseTo(-a[0], 8);
            expect(b[1]).toBeCloseTo(a[1], 8);
          }
        }
      }
    }
  });
  it('hour lines of the rendered dials mirror', () => {
    const n = render(baseDoc({ lat: 40, An: 180, tau: 0 }));
    const s = render(baseDoc({ lat: -40, An: 0, tau: 0 }));
    const hn = hourLines(n.entities);
    const hs = hourLines(s.entities);
    expect(hs.length).toBe(hn.length);
    for (const e of hn) {
      const m = hs.find((x) => x.id === e.id)!;
      expect(m).toBeDefined();
      const a = e.points[e.points.length - 1]!;
      const b = m.points[m.points.length - 1]!;
      expect(b[0]).toBeCloseTo(-a[0], 8);
      expect(b[1]).toBeCloseTo(a[1], 8);
    }
  });
});

describe('G2.3 small parameter changes move lines continuously', () => {
  it('perturbing latitude, azimuth, tilt, rotation and gnomon by 1e-6 moves hour lines and declination lines by less than 1e-4 of the dial size', () => {
    const rand = mulberry32(5);
    let compared = 0;
    for (let i = 0; i < 60; i++) {
      const p = { lat: 15 + rand() * 50, An: 150 + rand() * 60, tau: 60 + rand() * 40, rho: (rand() * 2 - 1) * 30 };
      const make = (d: number, which: number) => {
        const q = { ...p };
        if (which === 0) q.lat += d;
        if (which === 1) q.An += d;
        if (which === 2) q.tau += d;
        if (which === 3) q.rho += d;
        const doc = baseDoc({ ...q, outline: { kind: 'rect', widthMm: 500, heightMm: 500, centerMm: [0, 0] }, caster: { kind: 'polarStyle', footMm: [0, 0], standOffMm: 20 + (which === 4 ? d * 1000 : 0), nodusAlongStyleMm: 40 } });
        doc.lines.declination = { enabled: true, sets: ['solstices', 'equinoxes'] };
        return render(doc);
      };
      for (let which = 0; which < 5; which++) {
        const a = make(0, which);
        const b = make(1e-6, which);
        const mapB = new Map(b.entities.map((e) => [e.id, e]));
        for (const e of a.entities) {
          const f = mapB.get(e.id);
          if (!f || e.type !== 'polyline' || f.type !== 'polyline' || e.provenance.kind === 'outline') continue;
          if (e.points.length !== f.points.length && e.provenance.kind === 'declination') continue;
          // Compare the polylines through their end points (clipping moves them along the lines) via distance of b's points to a's polyline.
          for (const q of f.points) {
            let best = Infinity;
            for (let k = 0; k + 1 < e.points.length; k++) {
              const u = e.points[k]!;
              const v = e.points[k + 1]!;
              const dx = v[0] - u[0];
              const dy = v[1] - u[1];
              const l2 = dx * dx + dy * dy;
              const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((q[0] - u[0]) * dx + (q[1] - u[1]) * dy) / l2));
              best = Math.min(best, Math.hypot(q[0] - (u[0] + t * dx), q[1] - (u[1] + t * dy)));
            }
            expect(best).toBeLessThanOrEqual(1e-4 * 500);
          }
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(500);
  });
});
