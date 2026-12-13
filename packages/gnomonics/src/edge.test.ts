/** G2.4 edge-case matrix and G2.5 IR invariants and determinism. */
import { describe, expect, it } from 'vitest';
import { buildContext, nodusShadow, render, renderDetailed, outlineRegion, shadowPoint, simulate, LIT_EPS, litHourAngles, litTanDeclination } from './index.ts';
import { checkInvariants, pointInRegion, serializeIR } from '@adlucem/drawing';
import { declinationAndEotForDate } from '@adlucem/astro';
import type { DialDocument, OutlineSpec } from '@adlucem/document';
import { baseDoc, fullDoc, rayCastTip, sunEnuByAltAz } from '../test/helpers.ts';


const LATS = [0, 23.44, -23.44, 66.56, -66.56, 90, -90, 89.99, -89.99, 45, -34];
const PLANES: { name: string; An: (lat: number) => number; tau: (lat: number) => number }[] = [
  { name: 'horizontal', An: (l) => (l >= 0 ? 180 : 0), tau: () => 0 },
  { name: 'vertical south', An: () => 180, tau: () => 90 },
  { name: 'vertical declining', An: () => 215, tau: () => 90 },
  { name: 'inclined', An: () => 160, tau: () => 50 },
  { name: 'polar (parallel to axis)', An: () => 180, tau: (l) => Math.abs(l) },
  { name: 'meridian', An: () => 90, tau: () => 90 },
  { name: 'equatorial', An: (l) => (l >= 0 ? 0 : 180), tau: (l) => 90 - Math.abs(l) },
  { name: 'ceiling', An: () => 30, tau: () => 180 },
  { name: 'north wall', An: () => 0, tau: () => 90 },
];
const OUTLINES: OutlineSpec[] = [
  { kind: 'rect', widthMm: 300, heightMm: 200, centerMm: [10, -20] },
  { kind: 'circle', diameterMm: 260, centerMm: [0, 0] },
  { kind: 'ellipse', widthMm: 320, heightMm: 180, centerMm: [-15, 5] },
  { kind: 'polygon', pointsMm: [[-150, -120], [160, -100], [120, 140], [-140, 120]] },
  // Concave L shape.
  { kind: 'polygon', pointsMm: [[-150, -150], [150, -150], [150, 0], [0, 0], [0, 150], [-150, 150]] },
];

describe('G2.4 edge-case matrix: every latitude class, plane class and outline shape', () => {
  for (const lat of LATS) {
    it(`latitude ${lat}: all plane classes and all outline shapes render with invariants intact`, () => {
      for (const pl of PLANES) {
        for (const outline of OUTLINES) {
          const doc = fullDoc({ lat, An: pl.An(lat), tau: pl.tau(lat), rho: 17, outline });
          doc.lines.sidereal.enabled = true;
          doc.lines.analemmas.branches = lat > 0 ? 'halfYear' : 'full';
          const ir = render(doc);
          const v = checkInvariants(ir, outlineRegion(outline));
          expect(v, `${pl.name} ${outline.kind} ${lat}: ${JSON.stringify(v.slice(0, 2))}`).toEqual([]);
          expect(ir.entities.length).toBeGreaterThan(0);
        }
      }
    });
  }

  it('a plane parallel to the polar axis has no dial centre and parallel hour lines', () => {
    const doc = baseDoc({ lat: 45, An: 180, tau: 45 });
    doc.lines.furniture = { centreMark: true, substyleLine: true, nodusFoot: true, styleOutline: true };
    const { ir, info } = renderDetailed(doc);
    expect(info.centreMm).toBeNull();
    expect(ir.entities.some((e) => e.provenance.kind === 'centre')).toBe(false);
    const dirs = ir.entities.filter((e) => e.type === 'polyline' && e.provenance.kind === 'hour').map((e) => {
      const p = (e as { points: [number, number][] }).points;
      const a = p[0]!;
      const b = p[p.length - 1]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    });
    expect(dirs.length).toBeGreaterThan(5);
    for (const d of dirs) expect(Math.abs(d[0]! * dirs[0]![1]! - d[1]! * dirs[0]![0]!)).toBeLessThan(1e-9);
  });

  it('a plane in the meridian is lit in the morning (east wall) or the afternoon (west wall) only', () => {
    for (const [An, morning] of [[90, true], [270, false]] as const) {
      const doc = baseDoc({ lat: 45, An, tau: 90 });
      const ir = render(doc);
      const hours = ir.entities.filter((e) => e.provenance.kind === 'hour').map((e) => e.provenance.hours!);
      expect(hours.length).toBeGreaterThan(3);
      for (const h of hours) expect(morning ? h <= 12 : h >= 12).toBe(true);
    }
  });

  it('the Sun grazing the plane gives no shadow below the threshold and a finite one above it', () => {
    const p: [number, number, number] = [0, 0, 40];
    expect(shadowPoint(p, [0.6, 0.8, LIT_EPS / 2])).toBeNull();
    expect(shadowPoint(p, [0.6, 0.8, 0])).toBeNull();
    expect(shadowPoint(p, [0.6, 0.8, -0.1])).toBeNull();
    const tip = shadowPoint(p, [0.6, 0.8, 1e-6])!;
    expect(Number.isFinite(tip[0]) && Number.isFinite(tip[1])).toBe(true);
    const ctx = buildContext(baseDoc({ lat: 0, An: 180, tau: 0, caster: { kind: 'perpendicular', footMm: [0, 0], heightMm: 40 } }));
    // Sun at the horizon on the equator: altitude 0 gives no shadow, a Sun a hair above gives a very long one
    expect(nodusShadow(ctx, 0, Math.PI / 2)).toBeNull();
    const long = nodusShadow(ctx, 0, Math.PI / 2 - 1e-6)!;
    expect(Math.hypot(long[0], long[1])).toBeGreaterThan(1e6);
  });

  it('lit-domain helpers on degenerate input', () => {
    const ctx = buildContext(baseDoc({ lat: 90, An: 180, tau: 0 }));
    expect(litHourAngles(ctx, 0.2)).toEqual([[-Math.PI, Math.PI]]);
    expect(litHourAngles(ctx, -0.2)).toEqual([]);
    expect(litTanDeclination(ctx, 0.3, 0.43)).not.toBeNull();
    const south = buildContext(baseDoc({ lat: -90, An: 0, tau: 0 }));
    const r = litTanDeclination(south, 0.3, 0.43)!;
    expect(r[1]).toBeLessThanOrEqual(0);
    expect(litHourAngles(south, 0.2)).toEqual([]);
    // A plane that never sees the Sun: horizontal at the north pole in the southern half of the year
    expect(litTanDeclination(buildContext(baseDoc({ lat: 90, An: 180, tau: 0 })), 0, -0.1)).toBeNull();
  });

  it('simulate never returns non-finite values over a day at extreme latitudes', () => {
    for (const lat of [0, 66.56, -66.56, 90, -90]) {
      const doc = baseDoc({ lat, An: lat >= 0 ? 180 : 0, tau: 0, caster: { kind: 'perpendicular', footMm: [0, 0], heightMm: 40 } });
      for (let m = 0; m < 24 * 60; m += 7) {
        const s = simulate(doc, Date.UTC(2026, 5, 21, 0, m));
        for (const x of [s.sunAzimuthDeg, s.sunAltitudeDeg, s.hourAngleDeg, s.declinationDeg, s.apparentTimeHours, s.meanTimeHours, s.civilTimeHours]) expect(Number.isFinite(x)).toBe(true);
        if (s.shadowTipMm) expect(s.shadowTipMm.every(Number.isFinite)).toBe(true);
        expect(s.sunlit === (s.shadowTipMm !== null)).toBe(true);
      }
    }
  });
});

// ---------------------------------------------------------------- content of the matrix

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

/** Plane axes in ENU written from the conventions (n, then u = v x n, then the drawing rotation), for the expectations below only. */
function axesOf(An: number, tau: number, rho: number): { n: number[]; X: number[]; Y: number[] } {
  const A = An * D2R;
  const t = tau * D2R;
  const r = rho * D2R;
  const n = [Math.sin(t) * Math.sin(A), Math.sin(t) * Math.cos(A), Math.cos(t)];
  const v = [-Math.cos(t) * Math.sin(A), -Math.cos(t) * Math.cos(A), Math.sin(t)];
  const u = [v[1]! * n[2]! - v[2]! * n[1]!, v[2]! * n[0]! - v[0]! * n[2]!, v[0]! * n[1]! - v[1]! * n[0]!];
  return { n, X: [0, 1, 2].map((i) => Math.cos(r) * u[i]! - Math.sin(r) * v[i]!), Y: [0, 1, 2].map((i) => Math.sin(r) * u[i]! + Math.cos(r) * v[i]!) };
}
const dotN = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/**
 * Best margin min(sin h, n . s) of the Sun over the declination band (plus or minus the obliquity) at an hour angle, or over all
 * hour angles for one declination. Positive: lit with room to spare. Negative: unlit with room to spare. Near zero: not asserted.
 */
function litMargin(lat: number, n: number[], decs: number[], Hs: number[]): number {
  let best = -Infinity;
  for (const dec of decs) {
    for (const H of Hs) {
      const s = sunEnuByAltAz(lat * D2R, dec, H);
      best = Math.max(best, Math.min(s[2], dotN(n, s)));
    }
  }
  return best;
}

const MARGIN = 1e-5;
const OBLIQUITY = 23.438 * D2R;
const DEC_BAND = Array.from({ length: 201 }, (_, i) => (-1 + (2 * i) / 200) * OBLIQUITY);
const H_GRID = Array.from({ length: 1440 }, (_, i) => -Math.PI + ((i + 0.5) * 2 * Math.PI) / 1440);
const CONTENT_OUTLINES: OutlineSpec[] = [
  { kind: 'rect', widthMm: 300, heightMm: 200, centerMm: [0, 0] },
  { kind: 'circle', diameterMm: 260, centerMm: [0, 0] },
];

interface ContentCase { doc: DialDocument; n: number[]; parallel: boolean; nodus: [number, number, number] }

/** Polar-style dial with its centre at the plate centre (foot at the point where the style meets the plane), so every hour line crosses the plate. */
function contentCase(lat: number, An: number, tau: number, outline: OutlineSpec): ContentCase {
  const rho = 17;
  const ax = axesOf(An, tau, rho);
  const a = [0, Math.cos(lat * D2R), Math.sin(lat * D2R)];
  const az = dotN(a, ax.n);
  const ax2 = dotN(a, ax.X);
  const ay2 = dotN(a, ax.Y);
  const parallel = Math.abs(az) < 1e-9;
  const z = 20;
  const foot: [number, number] = parallel ? [0, 0] : [(z * ax2) / az, (z * ay2) / az];
  const along = 40;
  const up = az < -1e-9 ? -1 : 1;
  const nodus: [number, number, number] = [foot[0] + along * up * ax2, foot[1] + along * up * ay2, z + along * up * az];
  const doc = baseDoc({ lat, An, tau, rho, outline, caster: { kind: 'polarStyle', footMm: foot, standOffMm: z, nodusAlongStyleMm: along } });
  doc.lines.hours = { enabled: true, firstHour: 4, lastHour: 20, stepMinutes: 60, longitudeCorrected: false };
  doc.lines.declination = { enabled: true, sets: ['solstices', 'equinoxes'] };
  doc.lines.furniture = { centreMark: true, substyleLine: false, nodusFoot: false, styleOutline: false };
  return { doc, n: ax.n, parallel, nodus };
}

describe('G2.4 edge-case matrix content: which families are present or absent for each class and latitude', () => {
  const sol6 = declinationAndEotForDate(2026, 6, 21).declinationRad;
  const sol12 = declinationAndEotForDate(2026, 12, 21).declinationRad;
  const decs = [sol6, sol12, 0];
  let hourPresent = 0;
  let hourAbsent = 0;
  let declPresent = 0;
  let declAbsent = 0;

  for (const lat of LATS) {
    it(`latitude ${lat}: hour lines, declination lines and the centre mark follow the sunlit domain, for every plane class and two outlines`, () => {
      for (const pl of PLANES) {
        for (const outline of CONTENT_OUTLINES) {
          const { doc, n, parallel, nodus } = contentCase(lat, pl.An(lat), pl.tau(lat), outline);
          const region = outlineRegion(outline);
          const { ir, info } = renderDetailed(doc);
          const tag = `${pl.name} ${outline.kind} lat ${lat}`;
          // Dial centre: present exactly when the style is not parallel to the plane.
          expect(info.centreMm === null, tag).toBe(parallel);
          expect(ir.entities.some((e) => e.provenance.kind === 'centre'), `${tag} centre mark`).toBe(!parallel);
          // Hour lines: an hour line exists when the Sun is above the horizon and in front of the plane for some declination of the year.
          const present = new Set(ir.entities.filter((e) => e.type === 'polyline' && e.provenance.kind === 'hour').map((e) => e.provenance.hours!));
          for (let t = 4; t <= 20; t++) {
            const m = litMargin(lat, n, DEC_BAND, [(t - 12) * 15 * D2R]);
            if (m < -MARGIN) {
              expect(present.has(t), `${tag}: hour ${t} must be absent (margin ${m.toExponential(1)})`).toBe(false);
              hourAbsent++;
            } else if (m > MARGIN && !parallel) {
              // With the centre inside the plate the ray from the centre always crosses the outline.
              expect(present.has(t), `${tag}: hour ${t} must be present (margin ${m.toExponential(1)})`).toBe(true);
              hourPresent++;
            }
          }
          // Declination lines: absent when the Sun is never lit at that declination; present when an independently ray-cast tip falls inside the plate.
          for (const dec of decs) {
            const lines = ir.entities.filter((e) => e.type === 'polyline' && e.provenance.kind === 'declination' && Math.abs(e.provenance.declinationDeg! - dec * R2D) < 1e-6);
            const m = litMargin(lat, n, [dec], H_GRID);
            if (m < -MARGIN) {
              expect(lines.length, `${tag}: declination ${(dec * R2D).toFixed(2)} must be absent`).toBe(0);
              declAbsent++;
              continue;
            }
            let inside = false;
            for (const H of H_GRID) {
              const q = rayCastTip({ An: pl.An(lat), tau: pl.tau(lat), rho: 17 }, lat * D2R, nodus, dec, H);
              if (q && pointInRegion(q, region, -1) ) {
                inside = true;
                break;
              }
            }
            if (inside && m > MARGIN) {
              expect(lines.length, `${tag}: declination ${(dec * R2D).toFixed(2)} must be present`).toBeGreaterThan(0);
              declPresent++;
            }
          }
        }
      }
    });
  }

  it('reports the number of content assertions and that both directions were exercised', () => {
    console.log(`G2.4 content: ${hourPresent} hour lines asserted present, ${hourAbsent} absent, ${declPresent} declination lines present, ${declAbsent} absent`);
    expect(hourPresent).toBeGreaterThan(1000);
    expect(hourAbsent).toBeGreaterThan(300);
    expect(declPresent).toBeGreaterThan(200);
    expect(declAbsent).toBeGreaterThan(20);
  });

  it('named cases: horizontal dial at 45 N has hours 5 to 19 and not 4 or 20; polar day and night at the pole; plane parallel to the axis', () => {
    const hours = (doc: DialDocument): number[] => [...new Set(render(doc).entities.filter((e) => e.type === 'polyline' && e.provenance.kind === 'hour').map((e) => e.provenance.hours!))].sort((a, b) => a - b);
    expect(hours(contentCase(45, 180, 0, CONTENT_OUTLINES[0]!).doc)).toEqual(Array.from({ length: 15 }, (_, i) => 5 + i));
    // Equator, horizontal: the Sun is on the horizon at 6:00 and 18:00 for every declination (sin h = cos dec cos H = 0), so the hour lines are 7 to 17.
    expect(hours(contentCase(0, 180, 0, CONTENT_OUTLINES[0]!).doc)).toEqual(Array.from({ length: 11 }, (_, i) => 7 + i));
    // North pole, horizontal plate: the Sun is up all day in summer, so every hour line exists; the winter and equinox declination lines do not.
    const pole = contentCase(90, 180, 0, CONTENT_OUTLINES[0]!).doc;
    expect(hours(pole)).toEqual(Array.from({ length: 17 }, (_, i) => 4 + i));
    const polarDecl = render(pole).entities.filter((e) => e.type === 'polyline' && e.provenance.kind === 'declination').map((e) => e.provenance.declinationDeg!);
    expect(polarDecl.every((d) => d > 20)).toBe(true);
    expect(polarDecl.length).toBeGreaterThan(0);
    // A vertical wall at the pole is parallel to the axis: no centre; summer declination line present, equinox and winter lines absent (Sun at or below the horizon).
    const wall = contentCase(90, 180, 90, CONTENT_OUTLINES[0]!);
    expect(wall.parallel).toBe(true);
    const wallDecl = render(wall.doc).entities.filter((e) => e.type === 'polyline' && e.provenance.kind === 'declination').map((e) => e.provenance.declinationDeg!);
    expect(wallDecl.length).toBeGreaterThan(0);
    expect(wallDecl.every((d) => d > 20)).toBe(true);
    expect(render(wall.doc).entities.some((e) => e.provenance.kind === 'centre')).toBe(false);
  });
});

describe('G2.5 IR invariants and determinism', () => {
  it('every entity is finite, inside the outline, with provenance and a unique id', () => {
    for (const outline of OUTLINES) {
      const doc = fullDoc({ outline });
      doc.layout.frames = [
        { id: 'a', text: 'inside', positionMm: [0, 0], heightMm: 5, angleDeg: 10, anchor: 'start' },
        { id: 'b', text: 'outside', positionMm: [9999, 0], heightMm: 5, angleDeg: 0, anchor: 'middle' },
        { id: 'c', text: '', positionMm: [0, 0], heightMm: 5, angleDeg: 0, anchor: 'middle' },
      ];
      const ir = render(doc);
      expect(checkInvariants(ir, outlineRegion(outline))).toEqual([]);
      expect(ir.entities.some((e) => e.id === 'text-a')).toBe(true);
      expect(ir.entities.some((e) => e.id === 'text-b')).toBe(false);
      expect(ir.entities.some((e) => e.id === 'text-c')).toBe(false);
    }
  });

  it('is byte-identical for identical input, in one run and across a JSON round trip of the document', () => {
    const doc = fullDoc({ lat: 33, An: 200, tau: 70, rho: 5 });
    const a = serializeIR(render(doc));
    const b = serializeIR(render(doc));
    const c = serializeIR(render(JSON.parse(JSON.stringify(doc)) as DialDocument));
    expect(b).toBe(a);
    expect(c).toBe(a);
    const x = render(doc);
    const y = render(doc);
    expect(x).toEqual(y);
    expect(a.length).toBeGreaterThan(10_000);
  });

  it('does not mutate the document', () => {
    const doc = fullDoc();
    const before = JSON.stringify(doc);
    render(doc);
    simulate(doc, Date.UTC(2026, 5, 21, 10));
    expect(JSON.stringify(doc)).toBe(before);
  });
});

describe('G2.5 determinism across processes', () => {
  it('a separate Node process produces the byte-identical canonical serialisation', async () => {
    const { execFileSync } = await import('node:child_process');
    const { createHash } = await import('node:crypto');
    const { fileURLToPath } = await import('node:url');
    const { fixedDoc } = await import('../test/hash.ts');
    const here = createHash('sha256').update(serializeIR(render(fixedDoc()))).digest('hex');
    const script = fileURLToPath(new URL('../test/hash.ts', import.meta.url));
    const other = execFileSync(process.execPath, ['--import', 'tsx', script], { encoding: 'utf8', cwd: fileURLToPath(new URL('..', import.meta.url)) });
    expect(other.trim()).toBe(here);
  });
});
