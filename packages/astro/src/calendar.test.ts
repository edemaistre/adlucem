import { describe, expect, it } from 'vitest';
import { calendarToJd, jdToCalendar, isLeapYear, daysInMonth, instantFromGregorian, gregorianFromInstant, GREGORIAN_REFORM_JD } from './index.ts';

describe('calendar and Julian Date', () => {
  it('J2000.0 is JD 2451545.0 at 2000-01-01 12:00 (definition)', () => {
    expect(calendarToJd(2000, 1, 1.5)).toBe(2451545.0);
  });
  it('the Unix epoch is JD 2440587.5 (definition)', () => {
    expect(calendarToJd(1970, 1, 1)).toBe(2440587.5);
    expect(instantFromGregorian(1970, 1, 1)).toBe(0);
    expect(instantFromGregorian(2000, 1, 1, 12)).toBe(946_728_000_000);
  });
  it('the Gregorian reform: 1582-10-04 Julian is followed by 1582-10-15 Gregorian, one day apart in JD', () => {
    expect(calendarToJd(1582, 10, 15, 'gregorian')).toBe(GREGORIAN_REFORM_JD);
    expect(calendarToJd(1582, 10, 4, 'julian')).toBe(GREGORIAN_REFORM_JD - 1);
    expect(calendarToJd(1582, 10, 4, 'auto')).toBe(GREGORIAN_REFORM_JD - 1);
    expect(calendarToJd(1582, 10, 15, 'auto')).toBe(GREGORIAN_REFORM_JD);
    expect(calendarToJd(1583, 1, 1, 'auto')).toBe(calendarToJd(1583, 1, 1, 'gregorian'));
    expect(calendarToJd(1581, 12, 31, 'auto')).toBe(calendarToJd(1581, 12, 31, 'julian'));
    expect(calendarToJd(1582, 9, 30, 'auto')).toBe(calendarToJd(1582, 9, 30, 'julian'));
    expect(calendarToJd(1582, 11, 1, 'auto')).toBe(calendarToJd(1582, 11, 1, 'gregorian'));
  });
  it('round trip with the same calendar, including year 0 and negative years', () => {
    for (const cal of ['gregorian', 'julian'] as const) {
      for (const [y, m, d] of [[2024, 2, 29], [1900, 3, 1], [0, 1, 1], [-4712, 1, 1], [-1000, 6, 15], [3000, 12, 31], [1582, 10, 4]]) {
        const jd = calendarToJd(y!, m!, d!, cal);
        const c = jdToCalendar(jd, cal);
        expect([c.year, c.month, c.day, c.dayFraction]).toEqual([y, m, d, 0]);
      }
    }
  });
  it('JD 0 is -4712-01-01 12:00 Julian calendar (definition of the Julian Day count)', () => {
    expect(calendarToJd(-4712, 1, 1.5, 'julian')).toBe(0);
    const c = jdToCalendar(0, 'julian');
    expect([c.year, c.month, c.day, c.dayFraction]).toEqual([-4712, 1, 1, 0.5]);
  });
  it('auto mode switches the inverse at the reform', () => {
    expect(jdToCalendar(GREGORIAN_REFORM_JD, 'auto')).toMatchObject({ year: 1582, month: 10, day: 15 });
    expect(jdToCalendar(GREGORIAN_REFORM_JD - 1, 'auto')).toMatchObject({ year: 1582, month: 10, day: 4 });
  });
  it('leap years and month lengths', () => {
    expect(isLeapYear(2000)).toBe(true);
    expect(isLeapYear(1900)).toBe(false);
    expect(isLeapYear(1900, 'julian')).toBe(true);
    expect(isLeapYear(2023)).toBe(false);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2023, 2)).toBe(28);
    expect(daysInMonth(2023, 4)).toBe(30);
    expect(daysInMonth(2023, 12)).toBe(31);
  });
  it('gregorianFromInstant inverts instantFromGregorian', () => {
    const c = gregorianFromInstant(instantFromGregorian(2026, 12, 12, 18));
    expect(c).toMatchObject({ year: 2026, month: 12, day: 12 });
    expect(c.dayFraction).toBeCloseTo(0.75, 12);
  });
});
