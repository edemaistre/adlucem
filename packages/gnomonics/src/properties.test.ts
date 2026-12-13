/** G2.3 property tests, seeded and deterministic. */
import { describe, expect, it } from 'vitest';
import { buildContext, closedFormCentre, closedFormNodus, declinationSampler, equivalentLocation, litHourAngles, litTanDeclination, nodusShadow, render, renderDetailed, sunPlane, shadowPoint } from './index.ts';
import { baseDoc, mulberry32 } from '../test/helpers.ts';
import type { Entity } from '@adlucem/drawing';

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

type P2 = [number, number];
/** Intersection of the lines (p1, p2) and (q1, q2); null when they are nearly parallel (angle under `minSin`). */
function meet(p1: P2, p2: P2, q1: P2, q2: P2, minSin: number): P2 | null {
  const d1: P2 = [p2[0] - p1[0], p2[1] - p1[1]];
  const d2: P2 = [q2[0] - q1[0], q2[1] - q1[1]];
  const l1 = Math.hypot(d1[0], d1[1]);
  const l2 = Math.hypot(d2[0], d2[1]);
  if (l1 < 1e-3 || l2 < 1e-3) return null;
  const den = d1[0] * d2[1] - d1[1] * d2[0];
  if (Math.abs(den) / (l1 * l2) < minSin) return null;
  const t = ((q1[0] - p1[0]) * d2[1] - (q1[1] - p1[1]) * d2[0]) / den;
  return [p1[0] + t * d1[0], p1[1] + t * d1[1]];
}

describe('G2.3 hour lines meet at the dial centre, from nodus traces independent of the ray origin', () => {
  it('lines through the nodus shadows of two declinations, for several hour angles, are concurrent at the closed-form dial centre', () => {
    const rand = mulberry32(11);
    let dials = 0;
    let worst = 0;
    for (let i = 0; i < 600; i++) {
      const p = randomPlane(rand);
      const size = 800;
      const kinds = i % 3;
      const caster = kinds === 0 ? { kind: 'polarStyle' as const, footMm: [(rand() - 0.5) * 60, (rand() - 0.5) * 60] as [number, number], standOffMm: 10 + rand() * 40, nodusAlongStyleMm: 20 + rand() * 60 } : kinds === 1 ? { kind: 'perpendicular' as const, footMm: [(rand() - 0.5) * 60, (rand() - 0.5) * 60] as [number, number], heightMm: 20 + rand() * 40 } : { kind: 'nodus' as const, positionMm: [(rand() - 0.5) * 60, (rand() - 0.5) * 60, 20 + rand() * 40] as [number, number, number] };
      const doc = baseDoc({ ...p, caster, outline: { kind: 'rect', widthMm: size, heightMm: size, centerMm: [0, 0] } });
      const ctx = buildContext(doc);
      // The reference centre comes from the closed form (own axes, nodus from the document), not from the ray origin of the renderer.
      const centre = closedFormCentre(doc.plane, ctx.latRad, closedFormNodus(doc.caster, doc.plane, ctx.latRad));
      if (!centre || Math.hypot(centre[0], centre[1]) > 20 * size) continue;
      // Hour lines from nodus traces: shadow of the nodus at two declinations, same hour angle, through the general path.
      const trace = (H: number): [P2, P2] | null => {
        const r = litTanDeclination(ctx, H, Math.tan(ctx.deltaMaxRad));
        if (!r || r[1] - r[0] < 0.05) return null;
        const a = nodusShadow(ctx, Math.atan(r[0] + 0.15 * (r[1] - r[0])), H);
        const b = nodusShadow(ctx, Math.atan(r[0] + 0.85 * (r[1] - r[0])), H);
        if (!a || !b || Math.hypot(a[0], a[1]) > 20 * size || Math.hypot(b[0], b[1]) > 20 * size) return null;
        return [a, b];
      };
      const lines: { H: number; l: [P2, P2] }[] = [];
      for (let k = 0; k < 40 && lines.length < 4; k++) {
        const H = (rand() * 2 - 1) * Math.PI;
        const l = trace(H);
        if (l) lines.push({ H, l });
      }
      if (lines.length < 3) continue;
      let used = 0;
      for (let a = 0; a < lines.length; a++) {
        for (let b = a + 1; b < lines.length; b++) {
          // Well conditioned pairs only: the lines cross at more than 5 degrees.
          const x = meet(lines[a]!.l[0], lines[a]!.l[1], lines[b]!.l[0], lines[b]!.l[1], Math.sin(5 * D2R));
          if (!x) continue;
          const e = Math.hypot(x[0] - centre[0], x[1] - centre[1]) / size;
          if (e > worst) worst = e;
          expect(e).toBeLessThanOrEqual(1e-8);
          used++;
        }
      }
      if (used > 0) dials++;
      // The renderer reports the same centre for a polar style.
      if (caster.kind === 'polarStyle') {
        const info = renderDetailed(doc).info;
        expect(info.centreMm).not.toBeNull();
        expect(Math.hypot(info.centreMm![0] - centre[0], info.centreMm![1] - centre[1]) / size).toBeLessThanOrEqual(1e-10);
      }
    }
    console.log(`G2.3 centre from nodus traces: ${dials} dials, worst distance to the closed-form centre ${worst.toExponential(2)} of size`);
    expect(dials).toBeGreaterThan(150);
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

/** Distance from a point to a polyline. */
function distToPolyline(q: [number, number], pts: [number, number][]): number {
  let best = Infinity;
  for (let k = 0; k + 1 < pts.length; k++) {
    const u = pts[k]!;
    const v = pts[k + 1]!;
    const dx = v[0] - u[0];
    const dy = v[1] - u[1];
    const l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((q[0] - u[0]) * dx + (q[1] - u[1]) * dy) / l2));
    best = Math.min(best, Math.hypot(q[0] - (u[0] + t * dx), q[1] - (u[1] + t * dy)));
  }
  return best;
}

/** Points of a polyline at equal fractions of its arc length, margin excluded at both ends (clipping moves the ends). */
function resample(pts: [number, number][], n: number, margin: number): [number, number][] {
  const cum = [0];
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1]! + Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]));
  const total = cum[cum.length - 1]!;
  const out: [number, number][] = [];
  if (total === 0) return [pts[0]!];
  let seg = 0;
  for (let i = 0; i < n; i++) {
    const s = total * (margin + ((1 - 2 * margin) * i) / (n - 1));
    while (seg + 2 < pts.length && cum[seg + 1]! < s) seg++;
    const f = cum[seg + 1]! === cum[seg]! ? 0 : (s - cum[seg]!) / (cum[seg + 1]! - cum[seg]!);
    out.push([pts[seg]![0] + f * (pts[seg + 1]![0] - pts[seg]![0]), pts[seg]![1] + f * (pts[seg + 1]![1] - pts[seg]![1])]);
  }
  return out;
}

describe('G2.3 small parameter changes move lines continuously', () => {
  // Lipschitz reasoning. The shadow of a point at height z for a Sun direction s (unit vector, plane axes) is P = x - z s_xy / s_z.
  // A change of one angle parameter (latitude, wall azimuth, tilt) by d radians turns s relative to the plane by at most d, so
  // |dP| <= z (|ds_xy| s_z + |s_xy| |ds_z|) / s_z^2 <= z (1 + |s_xy| / s_z) d / s_z = (z + |P - x|) d / s_z. A tip inside the plate
  // satisfies |P - x| <= R + |x| and s_z = z / ... : from |P - x| = z |s_xy| / s_z and |s_xy|^2 + s_z^2 = 1 we get s_z >= z / (z + R + |x|)
  // for any tip within R + |x| of the foot. Hence |dP| <= (z + R + |x|)^2 / z * d. The in-plane rotation moves a point at distance R by exactly R d.
  // The stand-off enters as a change of z by d mm, which moves a tip by at most (R + |x|) / z * d.
  // A hour or declination line of the polar-style dial is made of such tips (the line of the style reads the shadow of a style point
  // at height z >= stand-off), so the same bound applies. Rendering uses a 1e-3 mm sampling tolerance so that the polylines are
  // within 1e-3 mm of the exact curves, and the comparison is by resampling both polylines at equal fractions of the arc length
  // (point counts may differ) and taking the distance to the other polyline, which ignores the along-the-line shift of clipped ends.
  const R = Math.hypot(250, 250);
  const Z = 20;
  const XN = 0;
  const lipAngle = (R + Z + XN) ** 2 / Z; // mm per radian
  // Bound on the displacement of a line for a perturbation d (degrees for angles, mm for the stand-off), before any sampling term.
  const lip = (which: number, d: number): number => (which === 3 ? R * d * D2R : which === 4 ? ((R + XN) / Z) * d : lipAngle * d * D2R);
  const run = (delta: number, sampling: number, requireCountChange: boolean): { compared: number; changed: number; worst: Record<string, number> } => {
    const rand = mulberry32(5);
    let compared = 0;
    let changed = 0;
    const worst: Record<string, number> = { hour: 0, declination: 0 };
    for (let i = 0; i < 60; i++) {
      const p = { lat: 15 + rand() * 50, An: 150 + rand() * 60, tau: 60 + rand() * 40, rho: (rand() * 2 - 1) * 30 };
      const make = (d: number, which: number) => {
        const q = { ...p };
        if (which === 0) q.lat += d;
        if (which === 1) q.An += d;
        if (which === 2) q.tau += d;
        if (which === 3) q.rho += d;
        const doc = baseDoc({ ...q, outline: { kind: 'rect', widthMm: 500, heightMm: 500, centerMm: [0, 0] }, caster: { kind: 'polarStyle', footMm: [0, 0], standOffMm: Z + (which === 4 ? d : 0), nodusAlongStyleMm: 40 } });
        doc.lines.declination = { enabled: true, sets: ['solstices', 'equinoxes'] };
        return render(doc, { toleranceMm: sampling });
      };
      for (let which = 0; which < 5; which++) {
        const a = make(0, which);
        const b = make(delta, which);
        const mapB = new Map(b.entities.map((e) => [e.id, e]));
        for (const e of a.entities) {
          const f = mapB.get(e.id);
          if (!f || e.type !== 'polyline' || f.type !== 'polyline' || (e.provenance.kind !== 'hour' && e.provenance.kind !== 'declination')) continue;
          if (e.points.length !== f.points.length) changed++;
          // Straight hour lines carry no sampling error; a sampled declination polyline is within `sampling` of its exact curve.
          const bound = lip(which, delta) + (e.provenance.kind === 'declination' ? 2 * sampling : 1e-9);
          const pa = e.points as [number, number][];
          const pb = f.points as [number, number][];
          for (const q of resample(pb, 40, 0.03)) {
            const dist = distToPolyline(q, pa);
            worst[e.provenance.kind] = Math.max(worst[e.provenance.kind]!, dist / bound);
            expect(dist).toBeLessThanOrEqual(bound);
          }
          for (const q of resample(pa, 40, 0.03)) expect(distToPolyline(q, pb)).toBeLessThanOrEqual(bound);
          compared++;
        }
      }
    }
    if (requireCountChange) expect(changed).toBeGreaterThan(5);
    return { compared, changed, worst };
  };

  it('perturbing latitude, azimuth, tilt, rotation and stand-off by 1e-6 moves hour and declination lines by no more than the Lipschitz bound (plus 2 x 1e-4 mm of sampling for sampled curves)', () => {
    const r = run(1e-6, 1e-4, false);
    console.log(`G2.3 continuity: ${r.compared} polylines compared (${r.changed} with a different point count), Lipschitz constant ${lipAngle.toFixed(0)} mm/rad (angle bound ${(lip(0, 1e-6)).toExponential(2)} mm), worst ratio to the bound: hour lines ${r.worst.hour!.toFixed(3)}, declination lines ${r.worst.declination!.toFixed(3)}`);
    expect(r.compared).toBeGreaterThan(500);
  });

  it('polylines whose point count changes are compared too (default 0.02 mm sampling, perturbation 0.01)', () => {
    const r = run(1e-2, 0.02, true);
    console.log(`G2.3 continuity with the default sampling: ${r.compared} polylines compared (${r.changed} with a different point count), worst ratio ${JSON.stringify(r.worst)}`);
    expect(r.compared).toBeGreaterThan(500);
  });
});
