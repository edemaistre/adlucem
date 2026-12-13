import { describe, expect, it } from 'vitest';
import { createDocument, PRESET_IDS, type DialDocument, type PresetId } from '@adlucem/document';
import { planeFrame, render, simulate } from '@adlucem/gnomonics';
import { sunDirectionEnu } from '@adlucem/astro';
import { enuToThree, lineRole, outlinePolygon, sceneDescription, sunRays, surfaceOf, type V3 } from './scene.ts';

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
  const deg = (d: number): number => (d * Math.PI) / 180;
  it('is pavement for a flat plate, bricks for a standing one, and a free horizontal ground for anything tilted', () => {
    expect(surfaceOf([0, 0, 1])).toBe('ground');
    expect(surfaceOf([0, 0, -1])).toBe('ground');
    expect(surfaceOf([0, -1, 0])).toBe('wall');
    expect(surfaceOf([Math.sin(deg(4)), 0, Math.cos(deg(4))])).toBe('ground'); // 4 degrees from flat
    expect(surfaceOf([Math.sin(deg(6)), 0, Math.cos(deg(6))])).toBe('free'); // 6 degrees from flat
    expect(surfaceOf([Math.sin(deg(45)), 0, Math.cos(deg(45))])).toBe('free');
    expect(surfaceOf([Math.cos(deg(6)), 0, Math.sin(deg(6))])).toBe('free'); // 6 degrees from standing
    expect(surfaceOf([Math.cos(deg(4)), 0, Math.sin(deg(4))])).toBe('wall');
  });
  it('follows the preset: flat on the ground, vertical on a wall, tilted ones free above a horizontal ground', () => {
    expect(sceneDescription(doc('horizontal'), t0).surface).toBe('ground');
    expect(sceneDescription(doc('verticalDirect'), t0).surface).toBe('wall');
    expect(sceneDescription(doc('verticalDeclining', 45.76, 4.84, { wallDeclinationDeg: 30 }), t0).surface).toBe('wall');
    for (const preset of ['inclinedDeclining', 'polar', 'equatorial'] as const) {
      const s = sceneDescription(doc(preset), t0);
      expect(s.surface, preset).toBe('free');
      // The ground is horizontal (a height in ENU) and lies below every corner of the plate.
      expect(s.groundZMm, preset).not.toBeNull();
      expect(s.groundZMm!, preset).toBeLessThan(Math.min(...s.plate.vertices.map((v) => v[2])));
    }
    expect(sceneDescription(doc('horizontal'), t0).groundZMm).toBeNull();
  });
  it('the equatorial plate is flat only at a pole, so only there it lies on the ground', () => {
    expect(sceneDescription(doc('equatorial', 89.99), t0).surface).toBe('ground');
    expect(sceneDescription(doc('equatorial', 45.76), t0).surface).toBe('free');
  });
});

describe('the lettering of the drawing in the scene', () => {
  const t0 = Date.UTC(2026, 5, 21, 10, 0, 0);
  /** Oracle written from conventions.md: a point (x, y) of the drawing is x U + y V; a baseline at angle a is cos a U + sin a V. */
  const along = (f: { U: V3; V: V3 }, x: number, y: number): V3 => [x * f.U[0] + y * f.V[0], x * f.U[1] + y * f.V[1], x * f.U[2] + y * f.V[2]];

  function withFrame(d: DialDocument): DialDocument {
    d.layout.frames.push({ id: 'tilted', text: 'Lyon 45.76 N', positionMm: [12, -20], heightMm: 7, angleDeg: 30, anchor: 'start' });
    d.layout.frames.push({ id: 'right', text: 'right', positionMm: [-15, -30], heightMm: 5, angleDeg: -90, anchor: 'end' });
    return d;
  }

  it('carries every text entity of the IR, with its layer, text, height and anchor, in the order of the IR', () => {
    for (const preset of PRESET_IDS) {
      const d = withFrame(doc(preset));
      const expected = render(d).entities.filter((e) => e.type === 'text');
      const sc = sceneDescription(d, t0);
      expect(sc.texts.map((x) => x.id)).toEqual(expected.map((e) => e.id));
      expect(sc.texts.length).toBeGreaterThan(0);
      sc.texts.forEach((x, i) => {
        const e = expected[i]!;
        if (e.type !== 'text') throw new Error('not text');
        expect(x.text).toBe(e.text);
        expect(x.layer).toBe(e.layer);
        expect(x.heightMm).toBe(e.heightMm);
        expect(x.anchor).toBe(e.anchor ?? 'middle');
        expect(x.angleDeg).toBe(e.angleDeg ?? 0);
        expect(x.position).toEqual([e.position[0], e.position[1]]);
      });
    }
  });

  it('puts the anchor, the baseline and the up vector where the plane frame says, for flat, declining and inclined planes', () => {
    const docs = [doc('horizontal'), doc('verticalDeclining', 45.76, 4.84, { wallDeclinationDeg: 30 }), doc('inclinedDeclining', 48.86, 2.35, { wallDeclinationDeg: -25 }), doc('verticalDirect')].map(withFrame);
    let tilted = 0;
    for (const d of docs) {
      const f = planeFrame(d.plane);
      const sc = sceneDescription(d, t0);
      for (const x of sc.texts) {
        const a = (x.angleDeg * D2R);
        const pos = along(f, x.position[0], x.position[1]);
        const base = along(f, Math.cos(a), Math.sin(a));
        const up = along(f, -Math.sin(a), Math.cos(a));
        for (let k = 0; k < 3; k++) {
          expect(x.positionEnu[k]!).toBeCloseTo(pos[k]!, 9);
          expect(x.baselineEnu[k]!).toBeCloseTo(base[k]!, 9);
          expect(x.upEnu[k]!).toBeCloseTo(up[k]!, 9);
        }
        // On the plane, orthonormal, and right way round seen from the front: baseline x up points along the outward normal.
        expect(dot(x.positionEnu, f.n)).toBeCloseTo(0, 9);
        expect(norm(x.baselineEnu)).toBeCloseTo(1, 12);
        expect(dot(x.baselineEnu, x.upEnu)).toBeCloseTo(0, 12);
        const c = cross(x.baselineEnu, x.upEnu);
        for (let k = 0; k < 3; k++) expect(c[k]!).toBeCloseTo(f.n[k]!, 9);
        if (x.angleDeg !== 0) tilted++;
      }
    }
    expect(tilted).toBeGreaterThanOrEqual(docs.length * 2);
  });

  it('keeps a text frame hidden in 2D hidden here too: the text layer carries the layer name the 2D layer chips use', () => {
    const sc = sceneDescription(withFrame(doc('horizontal')), t0);
    expect(new Set(sc.texts.map((x) => x.layer))).toEqual(new Set(['text']));
  });
});

describe('line roles', () => {
  it('follow the 2D classes: ink hour lines, light half hours, declination blue, construction grey', () => {
    expect(lineRole('hours', 'ink', 0.5)).toBe('hour');
    expect(lineRole('hours', 'muted', 0.5)).toBe('half');
    expect(lineRole('hours', undefined, 0.2)).toBe('half');
    expect(lineRole('declination', 'accent', undefined)).toBe('decl');
    expect(lineRole('analemma', 'accent', undefined)).toBe('decl');
    expect(lineRole('construction', undefined, undefined)).toBe('mark');
    expect(lineRole('furniture', 'muted', undefined)).toBe('mark');
    expect(lineRole('furniture', 'ink', undefined)).toBe('hour');
    expect(lineRole('cut', undefined, undefined)).toBe('cut');
    expect(lineRole('engrave', undefined, undefined)).toBe('engrave');
  });
  it('every line of the scene has a role and the hour family has ink and light lines', () => {
    const sc = sceneDescription(doc('horizontal'), Date.UTC(2026, 5, 21, 10, 0, 0));
    expect(sc.lines.every((l) => ['cut', 'engrave', 'hour', 'half', 'decl', 'mark'].includes(l.role))).toBe(true);
    const roles = new Set(sc.lines.map((l) => l.role));
    expect(roles.has('hour')).toBe(true);
    expect(roles.has('decl')).toBe(true);
  });
});

describe('staticKey', () => {
  const instants = [Date.UTC(2026, 5, 21, 8, 0, 0), Date.UTC(2026, 5, 21, 14, 0, 0), Date.UTC(2026, 11, 21, 11, 0, 0)];
  it('does not change with the instant, so scrubbing the time keeps the static meshes', () => {
    const d = doc('verticalDeclining', 45.76, 4.84, { wallDeclinationDeg: 20 });
    const keys = new Set(instants.map((t) => sceneDescription(d, t).staticKey));
    expect(keys.size).toBe(1);
  });
  it('changes when the drawing changes: outline, plane, text, lines', () => {
    const t = instants[0]!;
    const base = sceneDescription(doc('horizontal'), t).staticKey;
    const bigger = doc('horizontal');
    if (bigger.outline.kind === 'rect') bigger.outline = { ...bigger.outline, widthMm: bigger.outline.widthMm + 10 };
    expect(sceneDescription(bigger, t).staticKey).not.toBe(base);
    expect(sceneDescription(doc('verticalDirect'), t).staticKey).not.toBe(base);
    const texty = doc('horizontal');
    texty.layout.frames.push({ id: 'k', text: 'hello', positionMm: [0, -30], heightMm: 5, angleDeg: 0, anchor: 'middle' });
    expect(sceneDescription(texty, t).staticKey).not.toBe(base);
    const nolines = doc('horizontal');
    nolines.lines.declination.enabled = false;
    expect(sceneDescription(nolines, t).staticKey).not.toBe(base);
  });
});

describe('sunRays: the bundle of parallel rays from the Sun to the plate', () => {
  const instants = [Date.UTC(2026, 5, 21, 8, 0, 0), Date.UTC(2026, 5, 21, 10, 30, 0), Date.UTC(2026, 2, 20, 12, 0, 0), Date.UTC(2026, 11, 21, 11, 0, 0), Date.UTC(2026, 8, 5, 15, 45, 0), Date.UTC(2026, 5, 21, 0, 30, 0), Date.UTC(2026, 5, 21, 18, 0, 0)];
  const cases: DialDocument[] = [
    doc('horizontal'),
    doc('verticalDirect'),
    doc('verticalDeclining', 45.76, 4.84, { wallDeclinationDeg: 30 }),
    doc('verticalDeclining', 45.76, 4.84, { wallDeclinationDeg: -65 }),
    doc('inclinedDeclining', 48.86, 2.35, { wallDeclinationDeg: 25 }),
    doc('horizontal', -33.87, 151.21),
  ];

  /** Distance from a point to the infinite line through `a` along unit `u`. */
  const distToLine = (p: V3, a: V3, u: V3): number => norm(cross([p[0] - a[0], p[1] - a[1], p[2] - a[2]], u));

  it('runs every ray along minus the true Sun direction (independent direction from the astronomy kernel)', () => {
    let n = 0;
    for (const d of cases) {
      for (const t of instants) {
        const sc = sceneDescription(d, t);
        const s = sunDirectionEnu(t, d.place.latitudeDeg * D2R, d.place.longitudeDeg * D2R);
        const b = sunRays(sc);
        expect(b.direction[0]).toBeCloseTo(-s[0], 9);
        expect(b.direction[1]).toBeCloseTo(-s[1], 9);
        expect(b.direction[2]).toBeCloseTo(-s[2], 9);
        for (const r of b.rays) {
          const seg: V3 = [r.to[0] - r.from[0], r.to[1] - r.from[1], r.to[2] - r.from[2]];
          // Parallel, same sense as the travel direction, length as recorded.
          expect(norm(cross(seg, s)) / norm(seg)).toBeLessThan(1e-9);
          expect(dot(seg, s)).toBeLessThan(0);
          expect(norm(seg)).toBeCloseTo(r.lengthMm, 6);
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(400);
  });

  it('makes the central ray pass through the nodus, and the segment contains the nodus when the plate faces the Sun', () => {
    for (const d of cases) {
      const nodus = nodusEnu(d);
      for (const t of instants) {
        const sc = sceneDescription(d, t);
        const s = sunDirectionEnu(t, d.place.latitudeDeg * D2R, d.place.longitudeDeg * D2R);
        const b = sunRays(sc);
        const central = b.rays.filter((r) => r.central);
        expect(central).toHaveLength(1);
        const c = central[0]!;
        expect(distToLine(nodus, c.from, s)).toBeLessThan(1e-7);
        expect(b.facing).toBe(dot(s, planeFrame(d.plane).n) > 0);
        if (b.facing && c.reachesPlane) {
          // The nodus is between the start and the end of the segment, at distance `distanceMm` from the start.
          const toNodus = norm([nodus[0] - c.from[0], nodus[1] - c.from[1], nodus[2] - c.from[2]]);
          expect(toNodus).toBeCloseTo(b.distanceMm, 6);
          expect(toNodus).toBeLessThan(c.lengthMm);
        }
      }
    }
  });

  it('ends the central ray at the kernel shadow tip when the face is lit, and every reaching ray on the plane of the plate', () => {
    let checked = 0;
    for (const d of cases) {
      const f = planeFrame(d.plane);
      for (const t of instants) {
        const sc = sceneDescription(d, t);
        const b = sunRays(sc);
        for (const r of b.rays) if (r.reachesPlane) expect(Math.abs(dot(r.to, f.n))).toBeLessThan(1e-6);
        const c = b.rays.find((r) => r.central)!;
        if (sc.shadowTip && c.reachesPlane) {
          for (let k = 0; k < 3; k++) expect(c.to[k]!).toBeCloseTo(sc.shadowTip[k]!, 5);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(15);
  });

  it('orders the rays by rank along then across, spreads them over the plate width, and gives them the lengths the geometry demands', () => {
    const d = doc('verticalDeclining', 45.76, 4.84, { wallDeclinationDeg: 30 });
    const t = Date.UTC(2026, 5, 21, 13, 0, 0);
    const sc = sceneDescription(d, t);
    const f = planeFrame(d.plane);
    const s = sunDirectionEnu(t, d.place.latitudeDeg * D2R, d.place.longitudeDeg * D2R);
    const b = sunRays(sc, { columns: 7, rows: 3 });
    expect(b.rays).toHaveLength(21);
    // Ordering: rank along (rows) ascending, then rank across (columns) ascending, the central ray in the middle.
    const ranks = b.rays.map((r) => r.rank);
    const sorted = [...ranks].sort((p, q) => p[1] - q[1] || p[0] - q[0]);
    expect(ranks).toEqual(sorted);
    expect(b.rays[10]!.central).toBe(true);
    expect(ranks[0]).toEqual([-3, -1]);
    expect(ranks[20]).toEqual([3, 1]);
    // The axes are unit, perpendicular to the Sun, and `across` lies in the plate plane.
    expect(norm(b.axes.across)).toBeCloseTo(1, 12);
    expect(norm(b.axes.along)).toBeCloseTo(1, 12);
    expect(dot(b.axes.across, s)).toBeCloseTo(0, 9);
    expect(dot(b.axes.along, s)).toBeCloseTo(0, 9);
    expect(dot(b.axes.across, f.n)).toBeCloseTo(0, 9);
    // Spread: the outer columns are 0.9 plate radii from the centre on each side, i.e. they cover the plate width.
    const R = sc.plate.radiusMm;
    const across = b.rays.map((r) => r.offsetMm[0]);
    expect(Math.max(...across)).toBeCloseTo(0.9 * R, 6);
    expect(Math.min(...across)).toBeCloseTo(-0.9 * R, 6);
    // Offsets are real: start points differ from the central start by exactly offset along the axes.
    const c = b.rays[10]!;
    for (const r of b.rays) {
      for (let k = 0; k < 3; k++) expect(r.from[k]! - c.from[k]!).toBeCloseTo(r.offsetMm[0] * b.axes.across[k]! + r.offsetMm[1] * b.axes.along[k]!, 6);
    }
    // Lengths: equal along a row (the offset is parallel to the plate), and strictly monotone from row to row, by the geometry
    // t = n . from / (n . s) computed here from the start points.
    const sn = dot(s, f.n);
    for (const r of b.rays) expect(r.lengthMm).toBeCloseTo(dot(r.from, f.n) / sn, 5);
    for (let row = 0; row < 3; row++) {
      const rowRays = b.rays.slice(row * 7, row * 7 + 7);
      for (const r of rowRays) expect(r.lengthMm).toBeCloseTo(rowRays[0]!.lengthMm, 6);
    }
    const rowLen = [0, 1, 2].map((row) => b.rays[row * 7]!.lengthMm);
    const dir = Math.sign(rowLen[1]! - rowLen[0]!);
    expect(dir).not.toBe(0);
    expect(Math.sign(rowLen[2]! - rowLen[1]!)).toBe(dir);
  });

  it('draws the rays dimmed (facing false) when the Sun is behind the plate, and flags the Sun below the horizon', () => {
    const wall = doc('verticalDirect'); // faces South: the Sun is behind it in the morning
    const morning = sunRays(sceneDescription(wall, Date.UTC(2026, 5, 21, 5, 0, 0)));
    expect(morning.aboveHorizon).toBe(true);
    expect(morning.facing).toBe(false);
    expect(morning.rays.length).toBeGreaterThan(0);
    const midday = sunRays(sceneDescription(wall, Date.UTC(2026, 5, 21, 10, 30, 0)));
    expect(midday.facing).toBe(true);
    const night = sunRays(sceneDescription(doc('horizontal'), Date.UTC(2026, 5, 21, 0, 30, 0)));
    expect(night.aboveHorizon).toBe(false);
  });

  it('places the glyph on the line through the nodus, towards the Sun, and handles a Sun on the plane normal', () => {
    const d = doc('horizontal');
    const t = Date.UTC(2026, 5, 21, 10, 30, 0);
    const sc = sceneDescription(d, t);
    const b = sunRays(sc, { distanceMm: 321 });
    const nodus = nodusEnu(d);
    expect(norm([b.sunPosition[0] - nodus[0], b.sunPosition[1] - nodus[1], b.sunPosition[2] - nodus[2]])).toBeCloseTo(321, 6);
    const s = sunDirectionEnu(t, d.place.latitudeDeg * D2R, d.place.longitudeDeg * D2R);
    expect(distToLine(b.sunPosition, nodus, s)).toBeLessThan(1e-7);
    // Sun exactly along the normal: the axes stay finite and perpendicular to the Sun.
    const flat = { ...sc, sunDirection: [...sc.frame.n] as V3 };
    const nb = sunRays(flat);
    expect(Number.isFinite(nb.axes.across[0])).toBe(true);
    expect(dot(nb.axes.across, flat.sunDirection)).toBeCloseTo(0, 9);
    for (const r of nb.rays) expect(Number.isFinite(r.lengthMm)).toBe(true);
    // A grazing Sun (on the plane): rays are capped, not infinite.
    const graze = { ...sc, sunDirection: [...sc.frame.U] as V3 };
    for (const r of sunRays(graze).rays) {
      expect(r.reachesPlane).toBe(false);
      expect(Number.isFinite(r.lengthMm)).toBe(true);
    }
  });
});
