import { describe, expect, it } from 'vitest';
import { createDocument, PRESET_IDS, type DialDocument, type PresetId } from '@adlucem/document';
import { planeFrame, simulate } from '@adlucem/gnomonics';
import { sunDirectionEnu } from '@adlucem/astro';
import { enuToThree, outlinePolygon, sceneDescription, surfaceOf, type V3 } from './scene.ts';

const D2R = Math.PI / 180;
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): number => Math.hypot(a[0], a[1], a[2]);

function doc(preset: PresetId, lat = 45.76, lon = 4.84, extra: { wallDeclinationDeg?: number } = {}): DialDocument {
  return createDocument({ preset, place: { name: 'x', latitudeDeg: lat, longitudeDeg: lon, timeZone: 'Europe/Paris' }, epochYear: 2026, ...extra });
}

/** Nodus in ENU from the document, written from conventions.md sections 5 and 8 (independent of buildContext). */
function nodusEnu(d: DialDocument): V3 {
  const f = planeFrame(d.plane);
  const c = d.caster;
  let p: V3;
  if (c.kind === 'perpendicular') p = [c.footMm[0], c.footMm[1], c.heightMm];
  else if (c.kind === 'nodus') p = [c.positionMm[0], c.positionMm[1], c.positionMm[2]];
  else {
    const phi = d.place.latitudeDeg * D2R;
    const a: V3 = [0, Math.cos(phi), Math.sin(phi)];
    // style direction in drawing axes, pointing away from the surface when possible
    const ap: V3 = [dot(a, f.U), dot(a, f.V), dot(a, f.n)];
    const s = ap[2] < 0 ? -1 : 1;
    p = [c.footMm[0] + c.nodusAlongStyleMm * s * ap[0], c.footMm[1] + c.nodusAlongStyleMm * s * ap[1], c.standOffMm + c.nodusAlongStyleMm * s * ap[2]];
  }
  return [p[0] * f.U[0] + p[1] * f.V[0] + p[2] * f.n[0], p[0] * f.U[1] + p[1] * f.V[1] + p[2] * f.n[1], p[0] * f.U[2] + p[1] * f.V[2] + p[2] * f.n[2]];
}

describe('sceneDescription shadow tip', () => {
  const instants = [Date.UTC(2026, 5, 21, 8, 0, 0), Date.UTC(2026, 5, 21, 10, 30, 0), Date.UTC(2026, 2, 20, 12, 0, 0), Date.UTC(2026, 11, 21, 11, 0, 0), Date.UTC(2026, 8, 5, 15, 45, 0)];
  const places: [number, number][] = [[45.76, 4.84], [-33.87, 151.21], [20, -100]];

  it('equals simulate().shadowTipMm mapped through the plane frame, for every preset, place and instant', () => {
    let lit = 0;
    for (const preset of PRESET_IDS) {
      for (const [lat, lon] of places) {
        const d = doc(preset, lat, lon);
        const f = planeFrame(d.plane);
        for (const t of instants) {
          const sc = sceneDescription(d, t);
          const st = simulate(d, t);
          expect(sc.sunlit).toBe(st.sunlit);
          if (!st.shadowTipMm) {
            expect(sc.shadowTip).toBeNull();
            continue;
          }
          lit++;
          const [x, y] = st.shadowTipMm;
          const expected: V3 = [x * f.U[0] + y * f.V[0], x * f.U[1] + y * f.V[1], x * f.U[2] + y * f.V[2]];
          expect(sc.shadowTip).not.toBeNull();
          for (let k = 0; k < 3; k++) expect(sc.shadowTip![k]!).toBeCloseTo(expected[k]!, 8);
        }
      }
    }
    expect(lit).toBeGreaterThan(20);
  });

  it('is where the ray from the Sun through the nodus meets the plane (independent ray cast in ENU)', () => {
    for (const preset of PRESET_IDS) {
      const d = doc(preset);
      const f = planeFrame(d.plane);
      for (const t of instants) {
        const sc = sceneDescription(d, t);
        if (!sc.shadowTip) continue;
        const s = sunDirectionEnu(t, d.place.latitudeDeg * D2R, d.place.longitudeDeg * D2R);
        const nodus = nodusEnu(d);
        const k = dot(nodus, f.n) / dot(s, f.n);
        const tip: V3 = [nodus[0] - k * s[0], nodus[1] - k * s[1], nodus[2] - k * s[2]];
        for (let i = 0; i < 3; i++) expect(sc.shadowTip[i]!).toBeCloseTo(tip[i]!, 7);
        // On the plane, and on the line through the nodus along the Sun direction.
        expect(dot(sc.shadowTip, f.n)).toBeCloseTo(0, 8);
        const d2: V3 = [sc.shadowTip[0] - nodus[0], sc.shadowTip[1] - nodus[1], sc.shadowTip[2] - nodus[2]];
        expect(norm(cross(d2, s)) / Math.max(norm(d2), 1e-9)).toBeLessThan(1e-9);
        expect(sc.gnomon.nodus[0]).toBeCloseTo(nodus[0], 8);
        expect(sc.gnomon.nodus[2]).toBeCloseTo(nodus[2], 8);
      }
    }
  });

  it('has no shadow at night', () => {
    const sc = sceneDescription(doc('horizontal'), Date.UTC(2026, 5, 21, 0, 30, 0));
    expect(sc.sunlit).toBe(false);
    expect(sc.shadowTip).toBeNull();
    expect(sc.styleShadow).toBeNull();
    expect(sc.sunAltitudeDeg).toBeLessThan(0);
  });
});

describe('sceneDescription geometry', () => {
  it('maps the outline through an orthonormal right-handed frame onto the plane', () => {
    const d = doc('verticalDeclining', 45.76, 4.84, { wallDeclinationDeg: 30 });
    const sc = sceneDescription(d, Date.UTC(2026, 5, 21, 10, 0, 0));
    const { U, V, n } = sc.frame;
    expect(norm(U)).toBeCloseTo(1, 12);
    expect(norm(V)).toBeCloseTo(1, 12);
    expect(dot(U, V)).toBeCloseTo(0, 12);
    const c = cross(U, V);
    for (let i = 0; i < 3; i++) expect(c[i]!).toBeCloseTo(n[i]!, 12);
    expect(sc.plate.vertices).toHaveLength(4);
    for (const v of sc.plate.vertices) expect(dot(v, n)).toBeCloseTo(0, 9);
    const o = d.outline;
    expect(o.kind).toBe('rect');
    if (o.kind === 'rect') {
      const [cx, cy] = o.centerMm;
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [cx + (sx! * o.widthMm) / 2, cy + (sy! * o.heightMm) / 2] as const);
      expect(sc.plate.radiusMm).toBeCloseTo(Math.max(...corners.map((c) => Math.hypot(c[0], c[1]))), 9);
    }
  });

  it('draws the polar style parallel to the polar axis, with the length from the document', () => {
    const d = doc('horizontal', 45.76, 4.84);
    const sc = sceneDescription(d, Date.UTC(2026, 5, 21, 10, 0, 0));
    const dir: V3 = [sc.gnomon.to[0] - sc.gnomon.from[0], sc.gnomon.to[1] - sc.gnomon.from[1], sc.gnomon.to[2] - sc.gnomon.from[2]];
    const phi = 45.76 * D2R;
    expect(norm(cross(dir, [0, Math.cos(phi), Math.sin(phi)])) / norm(dir)).toBeLessThan(1e-9);
    expect(dot(dir, [0, Math.cos(phi), Math.sin(phi)])).toBeGreaterThan(0); // free end rises to the north
    if (d.caster.kind === 'polarStyle') expect(norm(dir)).toBeCloseTo(d.caster.lengthMm ?? d.caster.nodusAlongStyleMm, 6);
  });

  it('puts every hour line point on the plane and returns lines for the hour family', () => {
    const d = doc('horizontal');
    const sc = sceneDescription(d, Date.UTC(2026, 5, 21, 10, 0, 0));
    expect(sc.lines.filter((l) => l.layer === 'hours').length).toBeGreaterThan(10);
    for (const l of sc.lines) {
      expect(l.pointsEnu).toHaveLength(l.points.length);
      for (const p of l.pointsEnu) expect(Math.abs(dot(p, sc.frame.n))).toBeLessThan(1e-9);
    }
  });

  it('is deterministic', () => {
    const d = doc('inclinedDeclining');
    const t = Date.UTC(2026, 9, 3, 13, 0, 0);
    expect(JSON.stringify(sceneDescription(d, t))).toBe(JSON.stringify(sceneDescription(d, t)));
  });

  it('samples circular and elliptical outlines', () => {
    const d = doc('horizontal');
    d.outline = { kind: 'circle', diameterMm: 200, centerMm: [0, 0] };
    const poly = outlinePolygon(d);
    expect(poly.length).toBeGreaterThanOrEqual(32);
    for (const p of poly) expect(Math.hypot(p[0], p[1])).toBeCloseTo(100, 9);
  });

  it('converts ENU to three.js axes (East right, Up up, South towards the viewer)', () => {
    expect(enuToThree([1, 0, 0]).map((x) => x + 0)).toEqual([1, 0, 0]);
    expect(enuToThree([0, 1, 0]).map((x) => x + 0)).toEqual([0, 0, -1]);
    expect(enuToThree([0, 0, 1]).map((x) => x + 0)).toEqual([0, 1, 0]);
  });
});

describe('the surface under the plate', () => {
  const t0 = Date.UTC(2026, 5, 21, 10, 0, 0);
  it('is the ground for a flat plane, up or down, and a wall for a standing one', () => {
    expect(surfaceOf([0, 0, 1])).toBe('ground');
    expect(surfaceOf([0, 0, -1])).toBe('ground');
    expect(surfaceOf([0, -1, 0])).toBe('wall');
    expect(surfaceOf([Math.sqrt(0.5), 0, Math.sqrt(0.5)])).toBe('ground'); // 45 degrees from the vertical: the ground side of the limit
    expect(surfaceOf([Math.sqrt(0.75), 0, 0.5])).toBe('ground');
    expect(surfaceOf([Math.sqrt(0.76), 0, 0.49])).toBe('wall');
  });
  it('follows the preset: horizontal dials lie on the ground, vertical ones hang on a wall', () => {
    expect(sceneDescription(doc('horizontal'), t0).surface).toBe('ground');
    expect(sceneDescription(doc('verticalDirect'), t0).surface).toBe('wall');
    expect(sceneDescription(doc('verticalDeclining', 45.76, 4.84, { wallDeclinationDeg: 30 }), t0).surface).toBe('wall');
  });
});
