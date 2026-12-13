import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createDocument, type DialDocument } from '@adlucem/document';
import { equationOfTimeSeconds, sunHourAngleRad, ut1MinusUtcSeconds } from '@adlucem/astro';
import { equationOfTimeTable, explainWatchDifference, formatSignedDuration } from './explain.ts';

const D2R = Math.PI / 180;
const DAY = 86_400;
const mod = (x: number, m: number): number => ((x % m) + m) % m;

/** Zones with their standard offset (minutes) written out by hand, so the oracle does not use the module's provider. */
const ZONES = [
  { zone: 'Europe/Paris', lat: 45.76, lon: 4.84, stdMin: 60 },
  { zone: 'Europe/London', lat: 51.5, lon: -0.12, stdMin: 0 },
  { zone: 'Asia/Kathmandu', lat: 27.7, lon: 85.32, stdMin: 345 },
  { zone: 'Australia/Adelaide', lat: -34.93, lon: 138.6, stdMin: 570 },
  { zone: 'Pacific/Chatham', lat: -43.95, lon: -176.55, stdMin: 765 },
  { zone: 'Australia/Sydney', lat: -33.87, lon: 151.21, stdMin: 600 },
  { zone: 'America/New_York', lat: 40.71, lon: -74.0, stdMin: -300 },
  { zone: 'America/Sao_Paulo', lat: -23.55, lon: -46.63, stdMin: -180 },
  { zone: 'Asia/Kolkata', lat: 28.61, lon: 77.2, stdMin: 330 },
  { zone: 'Africa/Johannesburg', lat: -26.2, lon: 28.04, stdMin: 120 },
];

function docFor(z: (typeof ZONES)[number]): DialDocument {
  return createDocument({
    preset: z.lat >= 0 ? 'horizontal' : 'horizontal',
    place: { name: z.zone, latitudeDeg: z.lat, longitudeDeg: z.lon, timeZone: z.zone },
    epochYear: 2026,
  });
}

/** Independent UTC offset in minutes: parse Intl "longOffset" text (a different code path from formatToParts arithmetic). */
function longOffsetMinutes(zone: string, t: number): number {
  const text = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(new Date(t)).find((p) => p.type === 'timeZoneName')!.value;
  if (text === 'GMT') return 0;
  const m = /^GMT([+-])(\d{2}):(\d{2})$/.exec(text)!;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

/**
 * Oracle written from conventions.md section 3: civil = apparent - EoT - (lambda - lambda_z)/15 h + DST - (UT1 - UTC), seconds of day.
 * The last term exists because the Sun follows Earth rotation (UT1) and the clock follows UTC; it is at most 0.9 s.
 */
function expectedCivilSeconds(z: (typeof ZONES)[number], t: number): number {
  const H = sunHourAngleRad(t, z.lon * D2R);
  const apparent = DAY / 2 + (H / D2R) * 240;
  const eot = equationOfTimeSeconds(t);
  const zoneMeridian = (z.stdMin / 60) * 15;
  const dstMin = longOffsetMinutes(z.zone, t) - z.stdMin;
  // The longitude difference is taken on the shortest way round the globe.
  const dLon = mod(z.lon - zoneMeridian + 180, 360) - 180;
  return mod(apparent - eot - dLon * 240 + dstMin * 60 - ut1MinusUtcSeconds(t), DAY);
}

/** Direct clock: UTC seconds of day plus the offset in force. */
function directCivilSeconds(z: (typeof ZONES)[number], t: number): number {
  return mod(t / 1000 + longOffsetMinutes(z.zone, t) * 60, DAY);
}

const circDiff = (a: number, b: number): number => Math.abs(mod(a - b + DAY / 2, DAY) - DAY / 2);

describe('explainWatchDifference identity', () => {
  it('civil clock = apparent - EoT - longitude correction + DST, to the second, over many dates and zones', () => {
    const t0 = Date.UTC(2000, 0, 1);
    const t1 = Date.UTC(2040, 0, 1);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: ZONES.length - 1 }), fc.integer({ min: t0, max: t1 }), (zi, t) => {
        const z = ZONES[zi]!;
        const e = explainWatchDifference(docFor(z), t);
        // The identity of conventions.md section 3, evaluated by the test.
        expect(circDiff(e.civilClockTime.seconds, expectedCivilSeconds(z, t))).toBeLessThan(0.01);
        // The same civil time read straight from UTC and the zone offset.
        expect(circDiff(e.civilClockTime.seconds, directCivilSeconds(z, t))).toBeLessThan(1e-6);
        // The parts add up to the difference.
        const sum = e.parts.reduce((s, p) => s + p.seconds, 0) - ut1MinusUtcSeconds(t);
        expect(Math.abs(e.differenceSeconds - sum)).toBeLessThan(0.01);
        expect(Math.abs(e.residualSeconds)).toBeLessThan(0.01);
        // Each part against its own closed form.
        const eotPart = e.parts.find((p) => p.kind === 'equationOfTime')!;
        expect(eotPart.seconds).toBeCloseTo(-equationOfTimeSeconds(t), 9);
        const lonPart = e.parts.find((p) => p.kind === 'longitude')!;
        expect(lonPart.seconds).toBeCloseTo(-(mod(z.lon - (z.stdMin / 60) * 15 + 180, 360) - 180) * 240, 9);
        const dstPart = e.parts.find((p) => p.kind === 'daylightSaving')!;
        expect(dstPart.seconds).toBe((longOffsetMinutes(z.zone, t) - z.stdMin) * 60);
      }),
      { numRuns: 400, seed: 20261212 },
    );
  });

  it('handles a zone whose offset is not a whole hour (Nepal +5:45, Chatham +12:45)', () => {
    const nepal = ZONES.find((z) => z.zone === 'Asia/Kathmandu')!;
    const t = Date.UTC(2026, 5, 21, 6, 0, 0);
    const e = explainWatchDifference(docFor(nepal), t);
    expect(e.details.zoneMeridianDeg).toBeCloseTo(86.25, 12);
    expect(e.details.standardOffsetMinutes).toBe(345);
    const lon = e.parts.find((p) => p.kind === 'longitude')!;
    // Place at 85.32 E, meridian 86.25 E: the place is west of its meridian, its Sun is late, the dial reads earlier than the watch.
    expect(lon.seconds).toBeCloseTo((86.25 - 85.32) * 240, 9);
    expect(lon.explanationKey).toBe('watch.part.longitude.dialEarlier');
    expect(e.parts.find((p) => p.kind === 'daylightSaving')!.seconds).toBe(0);
  });

  it('southern hemisphere with daylight saving in January (Sydney) and none in July', () => {
    const syd = ZONES.find((z) => z.zone === 'Australia/Sydney')!;
    const jan = explainWatchDifference(docFor(syd), Date.UTC(2026, 0, 15, 2, 0, 0));
    expect(jan.details.daylightSavingMinutes).toBe(60);
    expect(jan.parts.find((p) => p.kind === 'daylightSaving')!.explanationKey).toBe('watch.part.daylightSaving.on');
    const jul = explainWatchDifference(docFor(syd), Date.UTC(2026, 6, 15, 2, 0, 0));
    expect(jul.details.daylightSavingMinutes).toBe(0);
    expect(jul.parts.find((p) => p.kind === 'daylightSaving')!.explanationKey).toBe('watch.part.daylightSaving.off');
    for (const e of [jan, jul]) expect(Math.abs(e.residualSeconds)).toBeLessThan(0.01);
  });

  it('jumps by exactly one hour across the daylight-saving transitions (Paris 2026-03-29 and 2026-10-25, Sydney 2026-04-05)', () => {
    const cases: { zone: string; at: number; before: number; after: number }[] = [
      { zone: 'Europe/Paris', at: Date.UTC(2026, 2, 29, 1, 0, 0), before: 0, after: 60 },
      { zone: 'Europe/Paris', at: Date.UTC(2026, 9, 25, 1, 0, 0), before: 60, after: 0 },
      { zone: 'Australia/Sydney', at: Date.UTC(2026, 3, 4, 16, 0, 0), before: 60, after: 0 },
      { zone: 'America/New_York', at: Date.UTC(2026, 2, 8, 7, 0, 0), before: 0, after: 60 },
    ];
    for (const c of cases) {
      const z = ZONES.find((x) => x.zone === c.zone)!;
      const a = explainWatchDifference(docFor(z), c.at - 1000);
      const b = explainWatchDifference(docFor(z), c.at);
      expect(a.details.daylightSavingMinutes).toBe(c.before);
      expect(b.details.daylightSavingMinutes).toBe(c.after);
      // One second apart: the apparent time moved by one second, the watch by one second plus the transition.
      const jump = mod(b.civilClockTime.seconds - a.civilClockTime.seconds + DAY / 2, DAY) - DAY / 2;
      expect(jump).toBeCloseTo(1 + (c.after - c.before) * 60, 6);
      for (const e of [a, b]) expect(Math.abs(e.residualSeconds)).toBeLessThan(0.01);
    }
  });

  it('November: the Sun is about 16 minutes ahead, so the equation part is negative (dial reads later)', () => {
    const paris = ZONES[0]!;
    const e = explainWatchDifference(docFor(paris), Date.UTC(2026, 10, 3, 11, 0, 0));
    const eot = e.parts.find((p) => p.kind === 'equationOfTime')!;
    expect(eot.seconds / 60).toBeGreaterThan(-17);
    expect(eot.seconds / 60).toBeLessThan(-15.5);
    expect(eot.explanationKey).toBe('watch.part.equationOfTime.dialLater');
  });

  it('reports a rounding part for a historical offset that is not a whole minute', () => {
    // Paris Mean Time was UTC+0:09:21 until 1911-03-11: the provider rounds to minutes, Intl keeps the seconds.
    const e = explainWatchDifference(docFor(ZONES[0]!), Date.UTC(1900, 5, 1, 12, 0, 0));
    expect(e.details.offsetSeconds % 60).not.toBe(0);
    expect(e.parts.some((p) => p.kind === 'zoneOffsetRounding')).toBe(true);
    expect(Math.abs(e.residualSeconds)).toBeLessThan(0.01);
  });
});

describe('equationOfTimeTable', () => {
  it('starts on 1 January, steps by whole days and matches the kernel at 12:00 UTC', () => {
    const rows = equationOfTimeTable(2026, 10);
    expect(rows[0]!.dateIso).toBe('2026-01-01');
    expect(rows[1]!.dateIso).toBe('2026-01-11');
    expect(rows).toHaveLength(Math.ceil(365 / 10));
    for (const r of rows) {
      const t = Date.UTC(r.year, r.month - 1, r.day, 12, 0, 0);
      expect(r.equationOfTimeSeconds).toBeCloseTo(equationOfTimeSeconds(t), 6);
    }
  });

  it('has the known shape of the curve: minimum near 11 February, maximum near 3 November', () => {
    const rows = equationOfTimeTable(2026, 1);
    const min = rows.reduce((a, b) => (b.equationOfTimeSeconds < a.equationOfTimeSeconds ? b : a));
    const max = rows.reduce((a, b) => (b.equationOfTimeSeconds > a.equationOfTimeSeconds ? b : a));
    expect(min.dateIso).toMatch(/^2026-02-(1[0-3])$/);
    expect(max.dateIso).toMatch(/^2026-11-0[1-4]$/);
    expect(min.equationOfTimeSeconds / 60).toBeLessThan(-14);
    expect(max.equationOfTimeSeconds / 60).toBeGreaterThan(16);
  });

  it('rejects a bad step', () => {
    expect(() => equationOfTimeTable(2026, 0)).toThrow(RangeError);
  });
});

describe('formatSignedDuration', () => {
  it('formats minutes and hours with an explicit sign', () => {
    expect(formatSignedDuration(-984)).toBe('-16:24');
    expect(formatSignedDuration(3600, { plus: true })).toBe('+1:00:00');
    expect(formatSignedDuration(0, { plus: true })).toBe('0:00');
  });
});
