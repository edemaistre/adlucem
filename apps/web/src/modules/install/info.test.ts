import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createDocument, wallToPlane, type DialDocument, type PresetId } from '@adlucem/document';
import { buildInstallSheetPdfDetailed } from '@adlucem/exporters';
import { equationOfTimeSeconds, sunHourAngleRad } from '@adlucem/astro';
import { buildInstallInfo, styleAngleDeg } from './info.ts';
import { localApparentNoon } from './noon.ts';
import { installCatalog } from './catalog.ts';
import { zoneOffsetSeconds } from '../watch/explain.ts';

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

function doc(preset: PresetId, lat: number, lon: number, zone: string, extra: { wallDeclinationDeg?: number; reclinationDeg?: number } = {}): DialDocument {
  return createDocument({ preset, place: { name: 'Test place', latitudeDeg: lat, longitudeDeg: lon, timeZone: zone }, epochYear: 2026, ...extra });
}

describe('styleAngleDeg', () => {
  it('equals the absolute latitude on a horizontal dial and 90 degrees minus it on a direct vertical wall', () => {
    for (const lat of [-60, -33.87, -10, 0.5, 20, 45.76, 66]) {
      expect(styleAngleDeg(doc('horizontal', lat, 4, 'Europe/Paris'))).toBeCloseTo(Math.abs(lat), 9);
      expect(styleAngleDeg(doc('verticalDirect', lat, 4, 'Europe/Paris'))).toBeCloseTo(90 - Math.abs(lat), 9);
    }
  });

  it('equals the angle between the plane and the axis for any plane, against an independent trigonometric form', () => {
    // sin(style angle) = |cos(phi) sin(tau) cos(A) + sin(phi) cos(tau)|, derived from n = (sin tau sin A, sin tau cos A, cos tau), a = (0, cos phi, sin phi).
    fc.assert(
      fc.property(fc.double({ min: -89, max: 89, noNaN: true }), fc.double({ min: 0, max: 359.99, noNaN: true }), fc.double({ min: 0, max: 180, noNaN: true }), (lat, az, tilt) => {
        const d = doc('horizontal', lat, 10, 'Europe/Paris');
        d.plane = { normalAzimuthDeg: az, tiltDeg: tilt, rotationDeg: 0 };
        const s = Math.abs(Math.cos(lat * D2R) * Math.sin(tilt * D2R) * Math.cos(az * D2R) + Math.sin(lat * D2R) * Math.cos(tilt * D2R));
        expect(styleAngleDeg(d)).toBeCloseTo(Math.asin(Math.min(1, s)) * R2D, 8);
      }),
      { numRuns: 300, seed: 7 },
    );
  });

  it('declining wall: sin(style angle) = cos(latitude) cos(declination) (classical formula)', () => {
    for (const dec of [0, 15, 30, 45, -40, 80]) {
      const d = doc('verticalDeclining', 45.76, 4.84, 'Europe/Paris', { wallDeclinationDeg: dec });
      expect(wallToPlane(dec).normalAzimuthDeg).toBeCloseTo(d.plane.normalAzimuthDeg, 9);
      expect(Math.sin(styleAngleDeg(d) * D2R)).toBeCloseTo(Math.cos(45.76 * D2R) * Math.cos(dec * D2R), 9);
    }
  });
});

/** Independent oracle: scan the civil day for the sign change of the hour angle from negative to positive and bisect it. */
function noonByBisection(lon: number, zone: string, instantMs: number): number {
  const off = zoneOffsetSeconds(zone, instantMs);
  const day = new Date(instantMs + off * 1000);
  const start = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) - off * 1000;
  let prevT = start;
  let prevH = sunHourAngleRad(prevT, lon * D2R);
  for (let t = start + 600_000; t <= start + 86_400_000; t += 600_000) {
    const h = sunHourAngleRad(t, lon * D2R);
    if (prevH < 0 && h >= 0 && Math.abs(h - prevH) < 1) {
      let lo = prevT;
      let hi = t;
      for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        if (sunHourAngleRad(mid, lon * D2R) < 0) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    }
    prevT = t;
    prevH = h;
  }
  throw new Error('no noon found');
}

describe('localApparentNoon', () => {
  const cases = [
    { zone: 'Europe/Paris', lon: 4.84 },
    { zone: 'Asia/Kathmandu', lon: 85.32 },
    { zone: 'Australia/Sydney', lon: 151.21 },
    { zone: 'America/New_York', lon: -74.0 },
    { zone: 'America/Sao_Paulo', lon: -46.63 },
    { zone: 'Pacific/Chatham', lon: -176.55 },
    { zone: 'Africa/Johannesburg', lon: 28.04 },
  ];
  it('is the instant where the hour angle crosses zero (bisection on sunHourAngleRad), within 20 ms', () => {
    for (const c of cases) {
      for (const [mo, d] of [[0, 3], [2, 29], [5, 21], [8, 22], [9, 25], [10, 3], [11, 21]] as const) {
        const t = Date.UTC(2026, mo, d, 9, 30, 0);
        const noon = localApparentNoon(c.lon, c.zone, t);
        const ref = noonByBisection(c.lon, c.zone, t);
        expect(Math.abs(noon.instantMs - ref), `${c.zone} ${mo + 1}/${d}`).toBeLessThan(20);
        expect(Math.abs(sunHourAngleRad(noon.instantMs, c.lon * D2R))).toBeLessThan(1e-6);
      }
    }
  });

  it('reports the civil clock reading of that instant, with daylight saving', () => {
    // Lyon, 21 June 2026: apparent noon is at about 12:00 UTC - 4.84 deg x 4 min - EoT(~ -1.8 min) = 11:40:50 UTC, i.e. 13:40:50 CEST.
    const n = localApparentNoon(4.84, 'Europe/Paris', Date.UTC(2026, 5, 21, 9, 0, 0));
    expect(n.dateIso).toBe('2026-06-21');
    expect(n.offsetSeconds).toBe(7200);
    const [h, m, s] = n.clock.split(':').map(Number) as [number, number, number];
    const independent = 12 * 3600 - 4.84 * 240 - equationOfTimeSeconds(n.instantMs) + 7200;
    expect(Math.abs(h * 3600 + m * 60 + s - independent)).toBeLessThan(1.1);
  });
});

describe('buildInstallInfo', () => {
  const instant = Date.UTC(2026, 5, 21, 9, 0, 0);

  it('horizontal dial: level, north by the computed noon time, style direction, in English', () => {
    const d = doc('horizontal', 45.76, 4.84, 'Europe/Paris');
    const info = buildInstallInfo(d, { language: 'en', instantMs: instant });
    const noon = localApparentNoon(4.84, 'Europe/Paris', instant);
    expect(info.alignment.steps).toHaveLength(4);
    expect(info.alignment.steps[0]).toContain('Level the plate');
    expect(info.alignment.steps.join(' ')).toContain(noon.clock);
    expect(info.alignment.steps.join(' ')).toContain('2026-06-21');
    expect(info.styleAngle.value).toBe(`${styleAngleDeg(d).toFixed(2)} degrees`);
    expect(info.styleAngle.value).toBe('45.76 degrees');
    // Free end of the style points north, elevation = latitude.
    expect(info.alignment.steps.join(' ')).toContain('azimuth 0.0 degrees (N) and 45.8 degrees above the horizon');
    expect(info.orientation.value).toContain('Horizontal');
    expect(info.place.value).toContain('45.760° N');
    expect(info.place.value).toContain('4.840° E');
  });

  it('vertical declining wall: plumb, declination, and the noon check, in French', () => {
    const d = doc('verticalDeclining', 45.76, 4.84, 'Europe/Paris', { wallDeclinationDeg: 30 });
    const info = buildInstallInfo(d, { language: 'fr', instantMs: instant });
    const text = info.alignment.steps.join(' ');
    expect(info.alignment.steps[0]).toContain('aplomb');
    expect(info.orientation.value).toContain('30,0 degrés à l’ouest du sud');
    expect(info.orientation.value).toContain('210,0 degrés (SO)');
    // At noon the Sun is due south: the angle with the wall normal (azimuth 210) is 30 degrees.
    expect(text).toContain('plein sud');
    expect(text).toContain('angle de 30,0 degrés');
    expect(text).toContain('Au midi vrai local');
  });

  it('southern hemisphere horizontal dial: the style free end points south, elevation = |latitude|', () => {
    const d = doc('horizontal', -33.87, 151.21, 'Australia/Sydney');
    const info = buildInstallInfo(d, { language: 'en', instantMs: Date.UTC(2026, 11, 21, 0, 0, 0) });
    expect(info.alignment.steps.join(' ')).toContain('azimuth 180.0 degrees (S) and 33.9 degrees above the horizon');
    expect(info.styleAngle.value).toBe('33.87 degrees');
  });

  it('equation of time table matches the kernel at 12:00 UTC and the last column is the sum of the parts', () => {
    const d = doc('horizontal', 45.76, 4.84, 'Europe/Paris');
    const info = buildInstallInfo(d, { language: 'en', instantMs: instant, tableStepDays: 15 });
    const rows = info.equationOfTime.rows;
    expect(rows[0]![0]).toBe('2026-01-01');
    expect(rows).toHaveLength(Math.ceil(365 / 15));
    const parse = (s: string): number => {
      const sign = s.startsWith('-') ? -1 : 1;
      const parts = s.replace(/^[+-]/, '').split(':').map(Number);
      return sign * parts.reduce((a, b) => a * 60 + b, 0);
    };
    const lonCorr = (4.84 - 15) * 240; // place west of the zone meridian: Sun late
    for (const r of rows) {
      const [y, m, day] = r[0]!.split('-').map(Number) as [number, number, number];
      const eot = equationOfTimeSeconds(Date.UTC(y, m - 1, day, 12));
      expect(Math.abs(parse(r[1]!) - eot)).toBeLessThanOrEqual(0.5 + 1e-9);
      expect(Math.abs(parse(r[2]!) - (-eot - lonCorr))).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('dimensions come from the document', () => {
    const d = doc('horizontal', 45.76, 4.84, 'Europe/Paris');
    const info = buildInstallInfo(d, { language: 'en', instantMs: instant });
    const rows = Object.fromEntries(info.dimensions.rows.map((r) => [r.label, r.value]));
    expect(rows['Plate']).toBe('300.0 x 300.0 mm, rectangle');
    expect(d.caster.kind).toBe('polarStyle');
    if (d.caster.kind === 'polarStyle') expect(rows['Nodus, distance along the style from its foot']).toBe(`${d.caster.nodusAlongStyleMm.toFixed(1)} mm`);
  });

  for (const preset of ['horizontal', 'verticalDirect', 'verticalDeclining', 'inclinedDeclining', 'polar', 'equatorial', 'meridian'] as PresetId[]) {
    for (const language of ['en', 'fr', 'es', 'de', 'it'] as const) {
      it(`${preset} / ${language}: text has no unresolved placeholder or em dash, and the sheet builds as a PDF without warnings`, () => {
        const d = doc(preset, 45.76, 4.84, 'Europe/Paris');
        const info = buildInstallInfo(d, { language, instantMs: instant });
        const all = JSON.stringify(info);
        expect(all.replace(/\{pages?\}/g, '')).not.toMatch(/\{\w+\}/);
        expect(all).not.toMatch(/install\.[a-z]/);
        expect(all).not.toContain('—');
        const pdf = buildInstallSheetPdfDetailed(info, { creationDate: '2026-12-12T00:00:00Z' });
        expect(pdf.warnings).toEqual([]);
        expect(pdf.pages).toBeGreaterThanOrEqual(1);
        expect(Buffer.from(pdf.data.slice(0, 5)).toString('latin1')).toBe('%PDF-');
      });
    }
  }
});

describe('installCatalog', () => {
  it('has the same keys and the same placeholders in English and French', () => {
    expect(Object.keys(installCatalog.fr).sort()).toEqual(Object.keys(installCatalog.en).sort());
    expect(Object.keys(installCatalog.es).sort()).toEqual(Object.keys(installCatalog.en).sort());
    expect(Object.keys(installCatalog.de).sort()).toEqual(Object.keys(installCatalog.en).sort());
    expect(Object.keys(installCatalog.it).sort()).toEqual(Object.keys(installCatalog.en).sort());
    const ph = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
    for (const k of Object.keys(installCatalog.en)) {
      expect(ph(installCatalog.fr[k]!), k).toEqual(ph(installCatalog.en[k]!));
      expect(ph(installCatalog.es[k]!), k).toEqual(ph(installCatalog.en[k]!));
      expect(ph(installCatalog.de[k]!), k).toEqual(ph(installCatalog.en[k]!));
      expect(ph(installCatalog.it[k]!), k).toEqual(ph(installCatalog.en[k]!));
      expect(installCatalog.de[k], k).not.toContain('—');
      expect(installCatalog.it[k], k).not.toContain('—');
      expect(installCatalog.es[k], k).not.toContain('—');
      expect(installCatalog.en[k], k).not.toContain('—');
      expect(installCatalog.fr[k], k).not.toContain('—');
    }
  });
});

