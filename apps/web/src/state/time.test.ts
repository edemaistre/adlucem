import { describe, expect, it } from 'vitest';
import { isoDateInZone, nominalZoneForLongitude, parseIsoDate, secondsOfDay, zonedParts, zonedToInstant, isValidTimeZone, detectTimeZone, listTimeZones } from './time.ts';

describe('zoned time', () => {
  it('reads wall-clock parts in a zone (Paris is UTC+1 in winter, UTC+2 in summer)', () => {
    expect(zonedParts(Date.UTC(2026, 0, 15, 11, 0, 0), 'Europe/Paris')).toMatchObject({ year: 2026, month: 1, day: 15, hour: 12 });
    expect(zonedParts(Date.UTC(2026, 6, 15, 11, 0, 0), 'Europe/Paris')).toMatchObject({ hour: 13 });
  });
  it('converts wall-clock time back to the instant', () => {
    expect(zonedToInstant(2026, 7, 15, 13, 0, 0, 'Europe/Paris')).toBe(Date.UTC(2026, 6, 15, 11, 0, 0));
    expect(zonedToInstant(2026, 1, 15, 12, 0, 0, 'Europe/Paris')).toBe(Date.UTC(2026, 0, 15, 11, 0, 0));
    expect(zonedToInstant(2026, 3, 1, 9, 30, 0, 'Asia/Kolkata')).toBe(Date.UTC(2026, 2, 1, 4, 0, 0));
  });
  it('round trips on random instants in several zones', () => {
    const zones = ['Europe/Paris', 'America/New_York', 'Australia/Sydney', 'Asia/Kolkata', 'Pacific/Auckland', 'UTC'];
    for (let i = 0; i < 300; i++) {
      const inst = Date.UTC(2020, 0, 1) + Math.floor(((i * 7919) % 2400) * 86_400_000 * 0.9) + (i % 24) * 3_600_000;
      const z = zones[i % zones.length]!;
      const p = zonedParts(inst, z);
      const back = zonedToInstant(p.year, p.month, p.day, p.hour, p.minute, p.second, z);
      // in a repeated hour the conversion may pick either instant: the wall clock must still agree
      expect(zonedParts(back, z)).toEqual(p);
    }
  });
  it('handles the spring-forward gap without looping', () => {
    const t = zonedToInstant(2026, 3, 29, 2, 30, 0, 'Europe/Paris');
    expect(Number.isFinite(t)).toBe(true);
    expect(Math.abs(t - Date.UTC(2026, 2, 29, 1, 30, 0))).toBeLessThanOrEqual(3_600_000);
  });
  it('isoDateInZone and secondsOfDay use the zone, not UTC', () => {
    const t = Date.UTC(2026, 5, 21, 22, 30, 0);
    expect(isoDateInZone(t, 'Europe/Paris')).toBe('2026-06-22');
    expect(secondsOfDay(t, 'Europe/Paris')).toBe(30 * 60);
  });
  it('parseIsoDate rejects impossible dates', () => {
    expect(parseIsoDate('2026-02-28')).toEqual({ year: 2026, month: 2, day: 28 });
    expect(parseIsoDate('2026-02-30')).toBeNull();
    expect(parseIsoDate('2026-13-01')).toBeNull();
    expect(parseIsoDate('26-1-1')).toBeNull();
  });
  it('nominal zone of a longitude uses the inverted IANA sign', () => {
    expect(nominalZoneForLongitude(4.84)).toBe('UTC');
    expect(nominalZoneForLongitude(30)).toBe('Etc/GMT-2');
    expect(nominalZoneForLongitude(-75)).toBe('Etc/GMT+5');
    expect(isValidTimeZone(nominalZoneForLongitude(150))).toBe(true);
  });
  it('detects a valid browser zone and lists zones', () => {
    expect(isValidTimeZone(detectTimeZone())).toBe(true);
    expect(isValidTimeZone('Not/AZone')).toBe(false);
    const zones = listTimeZones();
    expect(zones).toContain('UTC');
    expect(zones).toContain('Europe/Paris');
  });
});
