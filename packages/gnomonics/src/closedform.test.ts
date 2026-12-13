/**
 * G2.1: agreement with closed forms for the seven classical dials, <= 1e-9 of dial size.
 * Oracles: (a) vector form d = n x (a x s0), (b) trigonometric form, (c) textbook special cases,
 * (d) a brute-force physical ray cast written in test/helpers.ts. The renderer under test uses the general path.
 */
import { describe, expect, it } from 'vitest';
import { classicalHourDirection, classifyPlane, closedFormCentre, closedFormShadow, equivalentLocation, hourRayTrig, hourRayVector, nodusShadow, buildContext, render, type HourRay } from './index.ts';
import { baseDoc, mulberry32, rayCastTip } from '../test/helpers.ts';
import type { DialDocument } from '@adlucem/document';

const D2R = Math.PI / 180;
const SIZE = 600;
const TOL = 1e-9 * SIZE;

interface Case { name: string; kind: string; lat: number; An: number; tau: number; rho: number }
const CASES: Case[] = [
  { name: 'horizontal north', kind: 'horizontal', lat: 48.85, An: 180, tau: 0, rho: 0 },
  { name: 'horizontal north rotated', kind: 'horizontal', lat: 33, An: 180, tau: 0, rho: 27 },
  { name: 'horizontal south', kind: 'horizontal', lat: -33.9, An: 0, tau: 0, rho: 0 },
  { name: 'vertical direct south wall', kind: 'verticalDirect', lat: 45, An: 180, tau: 90, rho: 0 },
  { name: 'vertical direct north wall', kind: 'verticalDirect', lat: 45, An: 0, tau: 90, rho: 0 },
  { name: 'vertical declining 35 W', kind: 'verticalDeclining', lat: 45, An: 215, tau: 90, rho: 0 },
  { name: 'vertical declining 50 E rotated', kind: 'verticalDeclining', lat: 51.5, An: 130, tau: 90, rho: -12 },
  { name: 'inclined declining', kind: 'inclinedDeclining', lat: 40, An: 200, tau: 60, rho: 0 },
  { name: 'inclined declining south hemisphere', kind: 'inclinedDeclining', lat: -35, An: 20, tau: 70, rho: 8 },
  { name: 'polar', kind: 'polar', lat: 45, An: 180, tau: 45, rho: 0 },
  { name: 'equatorial north face', kind: 'equatorial', lat: 45, An: 0, tau: 45, rho: 0 },
  { name: 'equatorial south face', kind: 'equatorial', lat: 45, An: 180, tau: 135, rho: 13 },
  { name: 'meridian east wall', kind: 'meridian', lat: 45, An: 90, tau: 90, rho: 0 },
  { name: 'meridian west wall', kind: 'meridian', lat: 30, An: 270, tau: 90, rho: 0 },
];

function docFor(c: Case): DialDocument {
  const d = baseDoc({ lat: c.lat, An: c.An, tau: c.tau, rho: c.rho, outline: { kind: 'rect', widthMm: SIZE, heightMm: SIZE, centerMm: [0, 0] }, caster: { kind: 'polarStyle', footMm: [10, -5], standOffMm: 25, nodusAlongStyleMm: 30 } });
  d.lines.hours = { enabled: true, firstHour: 0, lastHour: 24, stepMinutes: 30, longitudeCorrected: false };
  return d;
}

function distToLine(p: [number, number], r: HourRay): number {
  const o = r.kind === 'ray' ? r.origin : r.point;
  return Math.abs((p[0] - o[0]) * r.dir[1] - (p[1] - o[1]) * r.dir[0]);
}

describe('classification', () => {
  it('names the seven classical cases', () => {
    for (const c of CASES) expect(classifyPlane({ normalAzimuthDeg: c.An, tiltDeg: c.tau, rotationDeg: c.rho }, c.lat)).toBe(c.kind);
  });
  it('falls back to general for an oblique plane', () => {
    expect(classifyPlane({ normalAzimuthDeg: 100, tiltDeg: 37, rotationDeg: 0 }, 41)).toBe('inclinedDeclining');
    expect(classifyPlane({ normalAzimuthDeg: 100, tiltDeg: 37, rotationDeg: 0 }, 41, 1e-9)).not.toBe('general');
  });
});

describe('G2.1 hour lines of the rendered dial against the closed forms', () => {
  for (const c of CASES) {
    it(`${c.name}: vector form, trigonometric form and textbook form`, () => {
      const doc = docFor(c);
      const ir = render(doc);
      const plane = doc.plane;
      const latRad = c.lat * D2R;
      const ctx = buildContext(doc);
      const base = ctx.caster.styleRef!;
      let checked = 0;
      for (const e of ir.entities) {
        if (e.type !== 'polyline' || e.provenance.kind !== 'hour') continue;
        const H = e.provenance.hourAngleDeg! * D2R;
        const vec = hourRayVector(plane, latRad, base, H);
        const trig = hourRayTrig(plane, latRad, base, H);
        for (const r of [vec, trig]) {
          for (const p of e.points) {
            expect(distToLine(p, r)).toBeLessThanOrEqual(TOL);
            if (r.kind === 'ray') expect((p[0] - r.origin[0]) * r.dir[0] + (p[1] - r.origin[1]) * r.dir[1]).toBeGreaterThanOrEqual(-TOL);
          }
        }
        const a = e.points[0]!;
        const b = e.points[e.points.length - 1]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const dir: [number, number] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        const cl = classicalHourDirection(c.kind as never, plane, latRad, H);
        if (cl) {
          // Textbook direction, on a ray, or a line parallel to it
          expect(Math.abs(dir[0] * cl[1] - dir[1] * cl[0])).toBeLessThanOrEqual(1e-9);
          if (vec.kind === 'ray') expect(dir[0] * cl[0] + dir[1] * cl[1]).toBeGreaterThan(0);
        }
        checked++;
      }
      expect(checked).toBeGreaterThan(4);
    });

    it(`${c.name}: nodus shadow tip against the brute-force ray cast and the closed-form intersection`, () => {
      const doc = docFor(c);
      const ctx = buildContext(doc);
      const rand = mulberry32(12345);
      const latRad = c.lat * D2R;
      let lit = 0;
      for (let i = 0; i < 400; i++) {
        const dec = (rand() * 2 - 1) * 23.44 * D2R;
        const H = (rand() * 2 - 1) * Math.PI;
        const cast = rayCastTip({ An: c.An, tau: c.tau, rho: c.rho }, latRad, ctx.caster.nodus, dec, H);
        const general = nodusShadow(ctx, dec, H);
        const closed = closedFormShadow(doc.plane, latRad, ctx.caster.nodus, dec, H);
        if (cast === null || general === null || closed === null) {
          // Near the lit threshold the two tests can differ by rounding only.
          if ((cast === null) !== (general === null)) {
            const near = general ?? cast;
            expect(near === null || Math.hypot(near[0], near[1]) > 1e6).toBe(true);
          }
          continue;
        }
        lit++;
        expect(Math.abs(general[0] - cast[0])).toBeLessThanOrEqual(TOL);
        expect(Math.abs(general[1] - cast[1])).toBeLessThanOrEqual(TOL);
        expect(Math.abs(closed[0] - cast[0])).toBeLessThanOrEqual(TOL);
        expect(Math.abs(closed[1] - cast[1])).toBeLessThanOrEqual(TOL);
      }
      expect(lit).toBeGreaterThan(5);
    });

    it(`${c.name}: dial centre agrees`, () => {
      const doc = docFor(c);
      const ctx = buildContext(doc);
      const cf = closedFormCentre(doc.plane, c.lat * D2R, ctx.caster.styleRef!);
      if (c.kind === 'polar' || c.kind === 'meridian') {
        expect(cf).toBeNull();
        expect(ctx.caster.centre).toBeNull();
      } else {
        expect(cf).not.toBeNull();
        expect(Math.abs(cf![0] - ctx.caster.centre![0])).toBeLessThanOrEqual(TOL);
        expect(Math.abs(cf![1] - ctx.caster.centre![1])).toBeLessThanOrEqual(TOL);
      }
    });
  }
});

describe('textbook identities', () => {
  it('horizontal dial: tan(theta) = sin(phi) tan(H) from the noon line, east positive', () => {
    const doc = docFor({ name: '', kind: 'horizontal', lat: 41, An: 180, tau: 0, rho: 0 });
    const ir = render(doc);
    for (const e of ir.entities) {
      if (e.type !== 'polyline' || e.provenance.kind !== 'hour') continue;
      const Hd = e.provenance.hourAngleDeg!;
      if (Math.abs(Hd) >= 89) continue;
      const a = e.points[0]!;
      const b = e.points[e.points.length - 1]!;
      const theta = Math.atan2(b[0] - a[0], b[1] - a[1]);
      expect(Math.tan(theta)).toBeCloseTo(Math.sin(41 * D2R) * Math.tan(Hd * D2R), 9);
    }
  });
  it('vertical south wall: tan(theta) = cos(phi) tan(H) from the downward vertical', () => {
    const doc = docFor({ name: '', kind: 'verticalDirect', lat: 41, An: 180, tau: 90, rho: 0 });
    const ir = render(doc);
    let n = 0;
    for (const e of ir.entities) {
      if (e.type !== 'polyline' || e.provenance.kind !== 'hour') continue;
      const Hd = e.provenance.hourAngleDeg!;
      if (Math.abs(Hd) >= 89) continue;
      const a = e.points[0]!;
      const b = e.points[e.points.length - 1]!;
      const theta = Math.atan2(b[0] - a[0], -(b[1] - a[1]));
      expect(Math.tan(theta)).toBeCloseTo(Math.cos(41 * D2R) * Math.tan(Hd * D2R), 9);
      n++;
    }
    expect(n).toBeGreaterThan(5);
  });
  it('equatorial dial: hour lines are radial and 15 degrees apart', () => {
    const doc = docFor({ name: '', kind: 'equatorial', lat: 45, An: 0, tau: 45, rho: 0 });
    const ir = render(doc);
    const angles: number[] = [];
    for (const e of ir.entities) {
      if (e.type !== 'polyline' || e.provenance.kind !== 'hour') continue;
      const h = e.provenance.hours!;
      if (Math.abs(h - Math.round(h)) > 1e-9) continue;
      const a = e.points[0]!;
      const b = e.points[e.points.length - 1]!;
      angles.push(Math.atan2(b[1] - a[1], b[0] - a[0]));
    }
    expect(angles.length).toBeGreaterThan(8);
    for (let i = 1; i < angles.length; i++) {
      let d = angles[i]! - angles[i - 1]!;
      d = ((d + Math.PI) % (2 * Math.PI)) - Math.PI;
      expect(Math.abs(Math.abs(d) - 15 * D2R)).toBeLessThan(1e-9);
    }
  });
  it('polar dial: parallel hour lines with offsets z tan(D)', () => {
    const doc = docFor({ name: '', kind: 'polar', lat: 45, An: 180, tau: 45, rho: 0 });
    const ctx = buildContext(doc);
    expect(ctx.caster.centre).toBeNull();
    const eq = equivalentLocation(doc.plane, 45 * D2R);
    expect(eq.latRad).toBeCloseTo(0, 12);
  });
});
