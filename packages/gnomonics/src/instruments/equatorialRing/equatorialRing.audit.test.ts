/**
 * Skeptical-audit tests for the equatorial ring (docs/gates/EXTRAS-AUDIT.md). equatorialRing.test.ts compares the date lines with the
 * declination stored on the line itself and never reads the numerals, so a date line drawn for the wrong month, a wrong merge rule
 * or a wrong numeral passed. The date and merge rules are checked here against an independent low-precision Sun formula.
 */
import { describe, expect, it } from 'vitest';
import type { Entity } from '@adlucem/drawing';
import { renderEquatorialRing, type EquatorialRingParams } from './index.ts';

const D2R = Math.PI / 180;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Astronomical Almanac low-precision Sun declination (about 0.01 deg), independent of the astro package. */
function almanacDeclinationDeg(year: number, month: number, day: number): number {
  const n = (Date.UTC(year, month - 1, day, 12) - Date.UTC(2000, 0, 1, 12)) / 86400000;
  const L = 280.46 + 0.9856474 * n;
  const g = (357.528 + 0.9856003 * n) * D2R;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R;
  const eps = (23.439 - 0.0000004 * n) * D2R;
  return Math.asin(Math.sin(eps) * Math.sin(lam)) / D2R;
}

const pinhole: EquatorialRingParams = { latitudeDeg: 47, radiusMm: 60, widthMm: 150, reading: 'pinhole', apertureHourAngleDeg: 0, apertureHeightMm: 0, apertureDiameterMm: 1.5, year: 2026 };
const rod: EquatorialRingParams = { latitudeDeg: -35, radiusMm: 60, widthMm: 100, reading: 'rod', year: 2026 };

function dateLines(p: EquatorialRingParams): Map<string, { decDeg: number; months: string[] }> {
  const ir = renderEquatorialRing(p);
  const out = new Map<string, { decDeg: number; months: string[] }>();
  for (const e of ir.entities as Entity[]) {
    if (e.layer !== 'declination' || e.provenance.kind !== 'declination') continue;
    const months = [...e.provenance.label.matchAll(/21 (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/g)].map((m) => m[1]!);
    out.set(e.provenance.dateIso!, { decDeg: e.provenance.declinationDeg!, months });
  }
  return out;
}

describe('equatorial ring audit: date lines are the 21st of each month', () => {
  for (const [name, p] of [['pinhole, north', pinhole], ['rod, south', rod]] as const) {
    it(`${name}: each line carries the declination of the 21st of the months in its label (almanac formula, 0.3 deg), and the label months match dateIso`, () => {
      const lines = dateLines(p);
      expect(lines.size).toBeGreaterThanOrEqual(name.startsWith('pinhole') ? 6 : 3);
      for (const [iso, l] of lines) {
        expect(l.months.length).toBeGreaterThan(0);
        expect(iso).toBe(`2026-${String(MONTHS.indexOf(l.months[0]!) + 1).padStart(2, '0')}-21`);
        const decs = l.months.map((m) => almanacDeclinationDeg(2026, MONTHS.indexOf(m) + 1, 21));
        const mean = decs.reduce((s, x) => s + x, 0) / decs.length;
        expect(Math.abs(l.decDeg - mean)).toBeLessThan(0.3);
      }
    });
  }

  it('lines are merged only when their declinations are within 0.7 degree, and no two separate lines are that close', () => {
    const lines = [...dateLines(pinhole).values()];
    for (const l of lines) {
      const decs = l.months.map((m) => almanacDeclinationDeg(2026, MONTHS.indexOf(m) + 1, 21));
      expect(Math.max(...decs) - Math.min(...decs)).toBeLessThan(0.7 + 0.3);
    }
    const sorted = lines.map((l) => l.decDeg).sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i]! - sorted[i - 1]!).toBeGreaterThan(0.7 - 0.3);
    // all twelve months appear exactly once across the lines
    const all = lines.flatMap((l) => l.months).sort();
    expect(all).toEqual([...MONTHS].sort());
  });

  it('the solstice lines sit at the extreme declinations in the right place: summer at the bottom, winter at the top (both hemispheres)', () => {
    for (const p of [pinhole, rod, { ...pinhole, latitudeDeg: -47 }]) {
      const ir = renderEquatorialRing(p);
      const lines = ir.entities.filter((e): e is Extract<Entity, { type: 'polyline' }> => e.layer === 'declination' && e.type === 'polyline' && e.provenance.kind === 'declination');
      expect(lines.length).toBeGreaterThan(2);
      const meanY = (e: (typeof lines)[number]): number => e.points.reduce((s, q) => s + q[1], 0) / e.points.length;
      const hi = lines.reduce((a, b) => (a.provenance.declinationDeg! > b.provenance.declinationDeg! ? a : b));
      const lo = lines.reduce((a, b) => (a.provenance.declinationDeg! < b.provenance.declinationDeg! ? a : b));
      // higher declination (northern summer): lower on the pattern in the northern hemisphere, and the same visual rule "summer at the bottom"
      // holds in the southern hemisphere where the summer is the low declination
      const north = p.latitudeDeg >= 0;
      const summer = north ? hi : lo;
      const winter = north ? lo : hi;
      expect(meanY(summer)).toBeLessThan(meanY(winter));
    }
  });
});

describe('equatorial ring audit: numerals', () => {
  it('each numeral reads the hour of the mark it stands on (text = hour, x = x of that hour mark), rod and pinhole', () => {
    for (const p of [{ ...rod, latitudeDeg: 47 }, pinhole]) {
      const ir = renderEquatorialRing(p);
      const marks = ir.entities.filter((e): e is Extract<Entity, { type: 'polyline' }> => e.type === 'polyline' && e.provenance.kind === 'hour');
      const numerals = ir.entities.filter((e): e is Extract<Entity, { type: 'text' }> => e.type === 'text' && e.provenance.kind === 'numeral');
      expect(numerals.length).toBeGreaterThan(5);
      for (const n of numerals) {
        expect(n.text).toBe(String(n.provenance.hours));
        const mark = marks.find((m) => m.provenance.hours === n.provenance.hours)!;
        expect(mark).toBeDefined();
        expect(Math.abs(n.position[0] - mark.points[0]![0])).toBeLessThan(1e-9);
      }
    }
  });
});
