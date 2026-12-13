/**
 * Zodiac and sidereal lines use the exact apparent place of the Sun from the astronomy kernel
 * (ecliptic longitude crossing, true obliquity, apparent right ascension), checked here against two independent computations:
 *  - the textbook ecliptic to equatorial relation  sin(dec) = sin(beta) cos(eps) + cos(beta) sin(eps) sin(lambda)  evaluated with
 *    the kernel's own longitude, latitude and true obliquity at the solved ingress instant;
 *  - the astronomy-engine package (VSOP87, an independent implementation), with a threshold of 1 arcminute (the order's rule for
 *    that package as the only reference).
 */
import { describe, expect, it } from 'vitest';
import * as Astronomy from 'astronomy-engine';
import { sunApparent, sunLongitudeCrossing } from '@adlucem/astro';
import { render } from './index.ts';
import { siderealRows, zodiacDeclinations } from './tables.ts';
import { baseDoc, mulberry32, rayCastTip } from '../test/helpers.ts';
import type { DialDocument } from '@adlucem/document';

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const ARCMIN_DEG = 1 / 60;

function zodiacDoc(): DialDocument {
  const d = baseDoc({ lat: 45, An: 180, tau: 0, caster: { kind: 'nodus', positionMm: [0, 0, 60] }, outline: { kind: 'rect', widthMm: 900, heightMm: 900, centerMm: [0, 0] } });
  d.lines.hours.enabled = false;
  d.lines.declination = { enabled: true, sets: ['zodiac'] };
  return d;
}

const declinationLinesDeg = (doc: DialDocument): number[] => {
  const out = new Set<number>();
  for (const e of render(doc).entities) if (e.type === 'polyline' && e.provenance.kind === 'declination' && e.provenance.declinationDeg !== undefined) out.add(e.provenance.declinationDeg);
  return [...out].sort((a, b) => a - b);
};

describe('zodiac lines: exact apparent declination at each ecliptic longitude crossing', () => {
  it('matches the ecliptic to equatorial relation at the solved ingress instant (1e-9 rad), every year of a cycle', () => {
    let worst = 0;
    for (const year of [2024, 2026, 2031, 1900, 2100]) {
      for (let k = 0; k < 12; k++) {
        const t = sunLongitudeCrossing(year, k * 30 * D2R);
        const s = sunApparent(t);
        // The crossing is solved to under a millisecond: the longitude at t is the target within 1e-8 rad.
        const dl = Math.atan2(Math.sin(s.eclipticLongitudeRad - k * 30 * D2R), Math.cos(s.eclipticLongitudeRad - k * 30 * D2R));
        expect(Math.abs(dl)).toBeLessThan(1e-8);
        const sinDec = Math.sin(s.eclipticLatitudeRad) * Math.cos(s.trueObliquityRad) + Math.cos(s.eclipticLatitudeRad) * Math.sin(s.trueObliquityRad) * Math.sin(s.eclipticLongitudeRad);
        const e = Math.abs(Math.asin(sinDec) - s.declinationRad);
        if (e > worst) worst = e;
        expect(e).toBeLessThan(1e-9);
      }
    }
    console.log(`zodiac: worst |dec(relation) - dec(kernel)| ${worst.toExponential(2)} rad`);
  });

  it('table values agree with astronomy-engine within 1 arcminute (measured worst reported)', () => {
    let worst = 0;
    for (const year of [2026, 2030]) {
      const dec = zodiacDeclinations(year, false);
      let start = Astronomy.MakeTime(new Date(Date.UTC(year, 0, 1)));
      for (let k = 0; k < 12; k++) {
        const lon = (k * 30) % 360;
        const t = Astronomy.SearchSunLongitude(lon, start, 400)!;
        expect(t).not.toBeNull();
        start = Astronomy.MakeTime(new Date(t.date.getTime() - 25 * 86_400_000));
        const eq = Astronomy.Equator(Astronomy.Body.Sun, t, new Astronomy.Observer(0, 0, 0), true, true);
        const e = Math.abs(dec[k]! * R2D - eq.dec);
        if (e > worst) worst = e;
        expect(e).toBeLessThan(ARCMIN_DEG);
      }
    }
    console.log(`zodiac: worst |dec(kernel) - dec(astronomy-engine)| ${(worst * 3600).toFixed(2)} arcsec`);
  });

  it('the rendered document has the seven classical lines, each at the exact declination (mean of the symmetric pair)', () => {
    const doc = zodiacDoc();
    const lines = declinationLinesDeg(doc);
    expect(lines.length).toBe(7);
    const dec = zodiacDeclinations(doc.time.epochYear, doc.time.leapCycleMean).map((x) => x * R2D);
    // Independent grouping by symmetry: lambda and 180 - lambda share a declination; lambda and 360 - lambda are opposite.
    const expected = [(dec[3]! + 0) , (dec[2]! + dec[4]!) / 2, (dec[1]! + dec[5]!) / 2, (dec[0]! + dec[6]!) / 2, (dec[7]! + dec[11]!) / 2, (dec[8]! + dec[10]!) / 2, dec[9]!].sort((a, b) => a - b);
    for (let i = 0; i < 7; i++) expect(Math.abs(lines[i]! - expected[i]!)).toBeLessThan(1e-9);
    // And against the textbook values to 0.002 degree: 0, +-11.4715, +-20.1493, +-23.4379.
    const text = [-23.4375, -20.1491, -11.4713, 0, 11.4715, 20.1493, 23.4379];
    for (let i = 0; i < 7; i++) expect(Math.abs(lines[i]! - text[i]!)).toBeLessThan(0.002);
  });

  it('with the leap-cycle mean the lines are the mean of the four years', () => {
    const doc = zodiacDoc();
    doc.time = { ...doc.time, leapCycleMean: true };
    const mean = zodiacDeclinations(2026, true);
    const single = [0, 1, 2, 3].map((y) => zodiacDeclinations(2026 + y, false));
    for (let k = 0; k < 12; k++) expect(Math.abs(mean[k]! - single.reduce((s, row) => s + row[k]!, 0) / 4)).toBeLessThan(1e-12);
    expect(declinationLinesDeg(doc).length).toBe(7);
  });
});

describe('sidereal lines: exact right ascension and declination of the Sun', () => {
  it('daily table: right ascension and declination equal sunApparent and increase through the year', () => {
    const rows = siderealRows(2026, false);
    expect(rows.length).toBe(366);
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.ra).toBeGreaterThan(rows[i - 1]!.ra);
    expect(rows[365]!.ra - rows[0]!.ra).toBeCloseTo(2 * Math.PI, 12);
    const t = Date.UTC(2026, 6, 15, 12);
    const s = sunApparent(t);
    const r = rows[31 + 28 + 31 + 30 + 31 + 30 + 14]!;
    expect(r.dec).toBeCloseTo(s.declinationRad, 12);
    expect(((r.ra % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)).toBeCloseTo(s.rightAscensionRad, 12);
  });

  it('rendered sidereal curves pass through the ray-cast shadow of the Sun placed by astronomy-engine (declination and right ascension)', () => {
    const rand = mulberry32(31);
    const doc = baseDoc({ lat: 47, An: 200, tau: 90, caster: { kind: 'nodus', positionMm: [0, 0, 60] }, outline: { kind: 'rect', widthMm: 1200, heightMm: 1200, centerMm: [0, 0] } });
    doc.lines.hours.enabled = false;
    doc.lines.sidereal.enabled = true;
    const ir = render(doc, { toleranceMm: 0.002 });
    let checked = 0;
    let worst = 0;
    for (let i = 0; i < 400 && checked < 60; i++) {
      const dayOfYear = Math.floor(rand() * 364);
      const date = new Date(Date.UTC(2026, 0, 1 + dayOfYear, 12));
      const eq = Astronomy.Equator(Astronomy.Body.Sun, Astronomy.MakeTime(date), new Astronomy.Observer(0, 0, 0), true, true);
      const k = Math.floor(rand() * 24);
      const H = k * 15 * D2R - eq.ra * 15 * D2R;
      const tip = rayCastTip({ An: 200, tau: 90, rho: 0 }, 47 * D2R, [0, 0, 60], eq.dec * D2R, H);
      if (!tip || Math.abs(tip[0]) > 590 || Math.abs(tip[1]) > 590) continue;
      const poly = ir.entities.find((e) => e.id === `sidereal-${k}` && e.type === 'polyline');
      if (!poly || poly.type !== 'polyline') continue;
      let best = Infinity;
      for (let j = 0; j + 1 < poly.points.length; j++) {
        const u = poly.points[j]!;
        const v = poly.points[j + 1]!;
        const dx = v[0] - u[0];
        const dy = v[1] - u[1];
        const l2 = dx * dx + dy * dy;
        const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((tip[0] - u[0]) * dx + (tip[1] - u[1]) * dy) / l2));
        best = Math.min(best, Math.hypot(tip[0] - (u[0] + t * dx), tip[1] - (u[1] + t * dy)));
      }
      if (best > worst) worst = best;
      checked++;
      // Measured agreement of the two Sun places is a few arcseconds (see the zodiac test): on a 60 mm nodus that is about 0.03 mm at the plate edge.
      expect(best).toBeLessThan(0.1);
    }
    console.log(`sidereal: ${checked} (date, hour) pairs, worst distance to the rendered curve ${worst.toFixed(4)} mm`);
    expect(checked).toBeGreaterThan(30);
  });
});
