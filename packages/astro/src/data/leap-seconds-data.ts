/**
 * TAI-UTC from the IANA leap-seconds.list. Each row is [unix ms at which the value takes effect, TAI-UTC in seconds].
 * The first row (1972-01-01) is 10 s: the start of the integer-leap-second UTC.
 *
 * Source:    https://data.iana.org/time-zones/tzdb/leap-seconds.list
 * Raw file:  tools/validation/raw/leap-seconds.list (sha256 db5a895f16853b03bfc865e8d68f9fc8710ef1740e3400c701cd46a5bbbc3433)
 * Licence:   public domain (IANA tz database)
 * Generated: tools/validation/scripts/generate-data.ts. Do not edit by hand.
 * File last updated (NTP seconds): 3992312697. Expiry (NTP seconds): 4023129600.
 */
export const LEAP_SECONDS: ReadonlyArray<readonly [number, number]> = [
  [63072000000, 10],
  [78796800000, 11],
  [94694400000, 12],
  [126230400000, 13],
  [157766400000, 14],
  [189302400000, 15],
  [220924800000, 16],
  [252460800000, 17],
  [283996800000, 18],
  [315532800000, 19],
  [362793600000, 20],
  [394329600000, 21],
  [425865600000, 22],
  [489024000000, 23],
  [567993600000, 24],
  [631152000000, 25],
  [662688000000, 26],
  [709948800000, 27],
  [741484800000, 28],
  [773020800000, 29],
  [820454400000, 30],
  [867715200000, 31],
  [915148800000, 32],
  [1136073600000, 33],
  [1230768000000, 34],
  [1341100800000, 35],
  [1435708800000, 36],
  [1483228800000, 37],
];
/** Unix ms after which the table is no longer guaranteed complete (the file's expiry date). */
export const LEAP_SECONDS_EXPIRY_MS = 1814140800000;
