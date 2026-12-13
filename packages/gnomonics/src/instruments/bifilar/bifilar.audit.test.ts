/**
 * Skeptical-audit tests for the bifilar dial (docs/gates/EXTRAS-AUDIT.md). bifilar.oracle.test.ts reads the hour angle of every
 * hour line from the entity's own provenance, so a wrong hour-to-angle mapping written consistently in the renderer was invisible;
 * the zodiac declination list, the documented defaults and the numerals were never pinned either.
 */
import { describe, expect, it } from 'vitest';
import type { Entity } from '@adlucem/drawing';
import { buildGeom, classicalBifilar, declinationArc, renderBifilar, resolveBifilar, zodiacDeclinationsDeg, type BifilarParams } from './index.ts';
import { D2R, oracleBackCast, oracleCrossing, type OraclePlate, type P2 } from './oracle.ts';

type Poly = Extract<Entity, { type: 'polyline' }>;
const polys = (ir: { entities: Entity[] }, layer: string): Poly[] => ir.entities.filter((e): e is Poly => e.type === 'polyline' && e.layer === layer);
const oraclePlate = (p: BifilarParams): OraclePlate => {
  const r = resolveBifilar(p);
  return { latDeg: r.latitudeDeg, normalAzimuthDeg: r.normalAzimuthDeg, rotationDeg: r.rotationDeg, wires: [r.wires[0], r.wires[1]] };
};
const dist = (a: P2, b: P2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('bifilar audit: the hour an entity claims is the hour it reads', () => {
  const cases: BifilarParams[] = [
    classicalBifilar({ latitudeDeg: 45, longitudeDeg: 5 }),
    classicalBifilar({ latitudeDeg: -33.9, longitudeDeg: 18.4 }),
    { ...classicalBifilar({ latitudeDeg: 52, longitudeDeg: 0 }), hours: { first: 5, last: 19, stepMinutes: 30 } },
  ];

  it('hourAngleDeg = (hours - 12) * 15 on every hour line and numeral, the label carries the same clock time, and the vertices equal the physical crossing at that hour', () => {
    let lines = 0;
    for (const p of cases) {
      const O = oraclePlate(p);
      const ir = renderBifilar(p);
      for (const e of polys(ir, 'hours')) {
        const hours = e.provenance.hours!;
        expect(e.provenance.hourAngleDeg).toBeCloseTo((hours - 12) * 15, 9);
        const total = Math.round(hours * 60);
        const hhmm = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
        expect(e.provenance.label.startsWith(hhmm)).toBe(true);
        const H = (hours - 12) * 15 * D2R; // from the stated hour, not from the angle stored on the entity
        for (const v of e.points) {
          const b = oracleBackCast(O, v)!;
          const fwd = oracleCrossing(O, b.dec, H);
          expect(fwd).not.toBeNull();
          expect(dist(fwd!, v)).toBeLessThanOrEqual(1e-9 * 300);
        }
        lines++;
      }
      const numerals = ir.entities.filter((e) => e.provenance.kind === 'numeral');
      expect(numerals.length).toBeGreaterThan(3);
      for (const n of numerals) {
        if (n.type !== 'text') throw new Error('text');
        expect(n.text).toBe(String(n.provenance.hours));
        expect(Number.isInteger(n.provenance.hours)).toBe(true);
        expect(n.provenance.hourAngleDeg).toBeCloseTo((n.provenance.hours! - 12) * 15, 9);
      }
    }
    expect(lines).toBeGreaterThan(30);
  });

  it('the noon hour line of a classical dial is the meridian (east coordinate 0), and an afternoon line lies on the east side of it at lat 45 north', () => {
    const p = classicalBifilar({ latitudeDeg: 45, longitudeDeg: 5 });
    const r = resolveBifilar(p);
    // classical plates face north (rotation 0): plate x = East in this arrangement, wire 1 east-west
    const ir = renderBifilar(p);
    const noon = polys(ir, 'hours').find((e) => e.provenance.hours === 12)!;
    const xs = noon.points.map((q) => q[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(1e-9 * 300);
    const O = oraclePlate(p);
    // physical: afternoon Sun is in the west, so the shadows of the wires fall to the east
    const aft = polys(ir, 'hours').find((e) => e.provenance.hours === 15)!;
    const b = oracleBackCast(O, aft.points[0]!)!;
    expect(b.H).toBeCloseTo(45 * D2R, 6);
    expect(r.latitudeDeg).toBe(45);
  });
});

describe('bifilar audit: documented defaults and declination set', () => {
  it('the default declination lines are the zodiac set -23.44, -20.151, -11.4723, 0, 11.4723, 20.151, 23.44 (hand computed from asin(sin(23.44) sin(L)), L = 0, 30, 60, 90)', () => {
    const z = zodiacDeclinationsDeg(23.44);
    const want = [-23.44, -20.151, -11.4723, 0, 11.4723, 20.151, 23.44];
    expect(z.length).toBe(7);
    z.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 3));
    const ir = renderBifilar(classicalBifilar({ latitudeDeg: 40, longitudeDeg: 0 }));
    const drawn = [...new Set(polys(ir, 'declination').map((e) => Math.round(e.provenance.declinationDeg! * 1000) / 1000))].sort((a, b) => a - b);
    expect(drawn.length).toBe(7);
    drawn.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 3));
  });

  it('defaults of the README: minimum Sun altitude 0.5 degree, and the hour-angle limit of a declination line is acos(sin(0.5 deg) / cos(lat)) at the equinox', () => {
    const p = classicalBifilar({ latitudeDeg: 45, longitudeDeg: 0 });
    expect(resolveBifilar(p).minAltitudeDeg).toBe(0.5);
    const G = buildGeom(resolveBifilar(p));
    const arc = declinationArc(G, 0, 0.5 * D2R) as number;
    // sin(alt) = cos(lat) cos(H) at declination 0
    expect(arc).toBeCloseTo(Math.acos(Math.sin(0.5 * D2R) / Math.cos(45 * D2R)), 12);
    expect(arc / D2R).toBeGreaterThan(89); // the equinox Sun is above 0.5 degree until nearly 6 h and 18 h, not above 6 degrees
  });

  it('classicalBifilar: wire 1 east-west and wire 2 north-south, heights follow the documented ratios (|sin lat| for equal spacing, 0.7 otherwise), height of wire 2 = 0.2 x size', () => {
    const a = classicalBifilar({ latitudeDeg: 30, longitudeDeg: 0, sizeMm: 400 });
    expect(a.wires[0].bearingDeg).toBe(0);
    expect(a.wires[1].bearingDeg).toBe(90);
    expect(a.wires[1].heightMm).toBeCloseTo(80, 9);
    expect(a.wires[0].heightMm).toBeCloseTo(80 * 0.5, 9); // sin 30 = 0.5
    const b = classicalBifilar({ latitudeDeg: 30, longitudeDeg: 0, sizeMm: 400, equalSpacing: false });
    expect(b.wires[0].heightMm).toBeCloseTo(80 * 0.7, 9);
    const c = classicalBifilar({ latitudeDeg: -60, longitudeDeg: 0, heightMm: 100 });
    expect(c.wires[0].heightMm).toBeCloseTo(100 * Math.sin(60 * D2R), 9);
  });
});
