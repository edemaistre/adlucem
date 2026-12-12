/** G2.4 edge-case matrix and G2.5 IR invariants and determinism. */
import { describe, expect, it } from 'vitest';
import { buildContext, nodusShadow, render, renderDetailed, outlineRegion, shadowPoint, simulate, LIT_EPS, litHourAngles, litTanDeclination } from './index.ts';
import { checkInvariants, serializeIR } from '@gnomon/drawing';
import type { DialDocument, OutlineSpec } from '@gnomon/document';
import { baseDoc, fullDoc } from '../test/helpers.ts';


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
