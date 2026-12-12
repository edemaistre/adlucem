/**
 * Calendar and Julian Date conversions (Meeus, Astronomical Algorithms, 2nd ed., chapter 7).
 * Astronomical year numbering: year 0 exists, 1 BC is year 0, 2 BC is year -1.
 * `gregorian` and `julian` are proleptic; `auto` switches at JD 2299160.5 (1582-10-15 Gregorian, 1582-10-04 Julian + 1 day).
 */

export type CalendarKind = 'gregorian' | 'julian' | 'auto';

export interface CalendarDate {
  year: number;
  /** 1 to 12 */
  month: number;
  /** 1 to 31 */
  day: number;
  /** Fraction of the day, in [0, 1) */
  dayFraction: number;
}

/** First Julian Date of the Gregorian calendar (1582-10-15 00:00). */
export const GREGORIAN_REFORM_JD = 2299160.5;

/** Julian Date at 0 h of a calendar date. `day` may carry a fraction. */
export function calendarToJd(year: number, month: number, day: number, calendar: CalendarKind = 'gregorian'): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const useGregorian = calendar === 'gregorian' || (calendar === 'auto' && isGregorianDate(year, month, day));
  let B = 0;
  if (useGregorian) {
    const A = Math.floor(y / 100);
    B = 2 - A + Math.floor(A / 4);
  }
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + B - 1524.5;
}

function isGregorianDate(year: number, month: number, day: number): boolean {
  if (year !== 1582) return year > 1582;
  if (month !== 10) return month > 10;
  return day >= 15;
}

/** Calendar date of a Julian Date. With `auto`, dates before JD 2299160.5 are Julian. */
export function jdToCalendar(jd: number, calendar: CalendarKind = 'gregorian'): CalendarDate {
  const J = jd + 0.5;
  const Z = Math.floor(J);
  const F = J - Z;
  let A = Z;
  const gregorian = calendar === 'gregorian' || (calendar === 'auto' && Z >= 2299161);
  if (gregorian) {
    const alpha = Math.floor((Z - 1867216.25) / 36524.25);
    A = Z + 1 + alpha - Math.floor(alpha / 4);
  }
  const B = A + 1524;
  const C = Math.floor((B - 122.1) / 365.25);
  const D = Math.floor(365.25 * C);
  const E = Math.floor((B - D) / 30.6001);
  const day = B - D - Math.floor(30.6001 * E);
  const month = E < 14 ? E - 1 : E - 13;
  const year = month > 2 ? C - 4716 : C - 4715;
  return { year, month, day, dayFraction: F };
}

/** True for leap years of the given calendar. */
export function isLeapYear(year: number, calendar: 'gregorian' | 'julian' = 'gregorian'): boolean {
  if (year % 4 !== 0) return false;
  if (calendar === 'julian') return true;
  return year % 100 !== 0 || year % 400 === 0;
}

/** Days in a month of the proleptic Gregorian or Julian calendar. */
export function daysInMonth(year: number, month: number, calendar: 'gregorian' | 'julian' = 'gregorian'): number {
  if (month === 2) return isLeapYear(year, calendar) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

const MS_PER_DAY = 86_400_000;
const JD_UNIX_EPOCH = 2440587.5;

/** Instant (ms, UTC convention of the kernel) of a proleptic Gregorian calendar date and time of day in hours. */
export function instantFromGregorian(year: number, month: number, day: number, hours = 0): number {
  return (calendarToJd(year, month, day, 'gregorian') - JD_UNIX_EPOCH) * MS_PER_DAY + hours * 3_600_000;
}

/** Proleptic Gregorian calendar date of an Instant. */
export function gregorianFromInstant(t: number): CalendarDate {
  return jdToCalendar(JD_UNIX_EPOCH + t / MS_PER_DAY, 'gregorian');
}
