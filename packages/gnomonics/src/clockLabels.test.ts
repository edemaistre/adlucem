/**
 * FIX-DST: with civil time and daylight saving the numerals and subdivision labels of the straight hour lines carry the civil clock hour
 * (conventions.md section 7, "Civil clock labels"). Oracle: bisection on the astronomy kernel's topocentric hour angle of a Paris July
 * day finds the instant at which the dial reads apparent hour t; the clock is then UTC plus the offset of the astro time zone provider
 * (cross-checked with Intl). Nothing of the renderer's label arithmetic is reused.
 */
import { describe, expect, it } from 'vitest';
import { createDocument, type DialDocument } from '@adlucem/document';
import type { Entity } from '@adlucem/drawing';
import { createIntlTimeZoneProvider, sunTopocentric } from '@adlucem/astro';
import { renderDetailed } from './index.ts';

type Text = Extract<Entity, { type: 'text' }>;
type Poly = Extract<Entity, { type: 'polyline' }>;
const RAD = Math.PI / 180;
const tz = createIntlTimeZoneProvider();
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI', 'XXII'];

const LAT = 45.76;
const LON = 4.84;
const ZONE = 'Europe/Paris';

function paris(extra: (d: DialDocument) => void): DialDocument {
  const d = createDocument({ preset: 'horizontal', place: { latitudeDeg: LAT, longitudeDeg: LON, timeZone: ZONE }, epochYear: 2026 });
  d.time = { ...d.time, basis: 'civil' };
  extra(d);
  return d;
}

/** Instant (ms) on the given UTC day at which the Sun's hour angle at the place is `hDeg` (bisection, the hour angle increases through the day). */
function instantOfHourAngle(year: number, month: number, day: number, hDeg: number): number {
  const target = hDeg * RAD;
  const wrap = (x: number): number => Math.atan2(Math.sin(x), Math.cos(x));
  // The hour angle runs from about -150 deg at 02 UTC to about +150 deg at 22 UTC at this longitude: it increases through the window.
  let lo = Date.UTC(year, month - 1, day, 2);
  let hi = Date.UTC(year, month - 1, day, 22);
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const h = sunTopocentric(mid, LAT * RAD, LON * RAD, { polarMotionArcsec: false }).hourAngleRad;
    if (wrap(h - target) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Watch reading in hours at an instant, from the astro time zone provider. */
const clockHours = (t: number): number => {
  const off = tz.utcOffsetMinutes(ZONE, t);
  const local = new Date(t + off * 60000);
  return local.getUTCHours() + local.getUTCMinutes() / 60 + local.getUTCSeconds() / 3600;
};

/** Same reading through Intl formatting, a second method. */
function clockHoursIntl(t: number): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t));
  const g = (k: string): number => Number(parts.find((p) => p.type === k)!.value);
  return g('hour') + g('minute') / 60 + g('second') / 3600;
}

const numeralByHour = (d: DialDocument): Map<number, string> => {
  const { ir } = renderDetailed(d);
  return new Map(ir.entities.filter((e): e is Text => e.type === 'text' && e.provenance.kind === 'numeral').map((t) => [t.provenance.hours!, t.text]));
};

describe('civil time with daylight saving: numerals carry the civil clock hour', () => {
  // Summer dates of the epoch year. The mean Sun differs from the Sun of a date by the equation of time (between -6.6 and +3.6 minutes from
  // mid May to mid September), far from the half hour at which the numeral rounding changes, so every one of these dates gives the same numerals.
  const DATES: [number, number][] = [[6, 1], [7, 15], [8, 20]];

  it('not longitude corrected: numeral of the line at apparent hour t is the watch hour at that instant, rounded', () => {
    const d = paris((x) => {
      x.time.daylightSaving = true;
    });
    const nums = numeralByHour(d);
    expect(nums.size).toBeGreaterThanOrEqual(13);
    for (const [month, day] of DATES) {
      for (const [t, text] of nums) {
        const instant = instantOfHourAngle(2026, month, day, (t - 12) * 15);
        const watch = clockHours(instant);
        expect(Math.abs(watch - clockHoursIntl(instant)), 'provider and Intl agree').toBeLessThan(1e-9);
        expect(text, `${month}/${day} apparent hour ${t}, watch ${watch.toFixed(2)}`).toBe(ROMAN[Math.round(watch)]);
      }
    }
    // Paris is at 4.84 east of the 15 east zone meridian and on summer time: apparent noon is about 13:41 on the watch, so XII is labelled XIV.
    expect(nums.get(12)).toBe('XIV');
    expect(nums.get(8)).toBe('X');
  });

  it('longitude corrected: the line shifted to civil standard hour t is labelled t + 1', () => {
    const d = paris((x) => {
      x.time.daylightSaving = true;
      x.lines.hours.longitudeCorrected = true;
    });
    const nums = numeralByHour(d);
    const lonShiftDeg = LON - 15;
    for (const [month, day] of DATES) {
      for (const [t, text] of nums) {
        const instant = instantOfHourAngle(2026, month, day, (t - 12) * 15 + lonShiftDeg);
        expect(text, `${month}/${day} hour ${t}`).toBe(ROMAN[Math.round(clockHours(instant))]);
        expect(text).toBe(ROMAN[t + 1]);
      }
    }
  });

  it('subdivision labels carry the clock time to the minute', () => {
    const d = paris((x) => {
      x.time.daylightSaving = true;
    });
    const { ir } = renderDetailed(d);
    const half = ir.entities.find((e): e is Poly => e.type === 'polyline' && e.provenance.kind === 'hour' && e.provenance.hours === 12.5)!;
    const m = /civil clock (\d\d):(\d\d)/.exec(half.provenance.label)!;
    expect(m).not.toBeNull();
    const labelled = Number(m[1]) + Number(m[2]) / 60;
    const instant = instantOfHourAngle(2026, 7, 15, 7.5);
    // The label is for the mean Sun: it differs from the watch on a given day by the equation of time (under 17 minutes).
    expect(Math.abs(labelled - clockHours(instant))).toBeLessThan(17 / 60);
    expect(half.provenance.label).toContain('12:30 apparent solar time');
  });

  it('daylight saving off, apparent or mean basis, or a zone without summer time: the numerals stay the apparent hours', () => {
    const base = numeralByHour(paris(() => undefined));
    for (let t = 5; t <= 19; t++) if (base.has(t)) expect(base.get(t)).toBe(ROMAN[t]);
    const apparent = paris((x) => {
      x.time = { ...x.time, basis: 'apparent', daylightSaving: true };
    });
    expect(numeralByHour(apparent)).toEqual(base);
    const mean = paris((x) => {
      x.time = { ...x.time, basis: 'mean', daylightSaving: true };
    });
    expect(numeralByHour(mean)).toEqual(base);
    const noDst = createDocument({ preset: 'horizontal', place: { latitudeDeg: 19.07, longitudeDeg: 72.88, timeZone: 'Asia/Kolkata' }, epochYear: 2026 });
    noDst.time = { ...noDst.time, basis: 'civil', daylightSaving: true };
    const off = createDocument({ preset: 'horizontal', place: { latitudeDeg: 19.07, longitudeDeg: 72.88, timeZone: 'Asia/Kolkata' }, epochYear: 2026 });
    off.time = { ...off.time, basis: 'civil', daylightSaving: false };
    expect(numeralByHour(noDst)).toEqual(numeralByHour(off));
  });

  it('southern hemisphere zone with summer time in January (Australia/Sydney): the shift is the zone summer shift', () => {
    const d = createDocument({ preset: 'horizontal', place: { latitudeDeg: -33.87, longitudeDeg: 151.21, timeZone: 'Australia/Sydney' }, epochYear: 2026 });
    d.time = { ...d.time, basis: 'civil', daylightSaving: true };
    d.lines.hours.longitudeCorrected = true;
    const nums = numeralByHour(d);
    expect(nums.get(12)).toBe('XIII');
  });

  it('the positions of the straight lines do not change with daylight saving', () => {
    const geom = (d: DialDocument): string => JSON.stringify(renderDetailed(d).ir.entities.filter((e) => e.provenance.kind === 'hour').map((e) => (e as Poly).points));
    expect(geom(paris((x) => { x.time.daylightSaving = true; }))).toBe(geom(paris(() => undefined)));
  });
});
