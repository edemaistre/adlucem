import { describe, expect, it } from 'vitest';
import type { DrawingIR, Entity } from '@adlucem/drawing';
import { CSV_CORE_COLUMNS, csvField, exportCsv, hourLineAngles, hourLineAnglesCsv } from '../src/index.ts';
import { syntheticIr } from './helpers/synthetic.ts';

/** Minimal RFC 4180 reader used only by tests. */
function readCsv(s: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = '';
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          f += '"';
          i++;
        } else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(f);
      f = '';
    } else if (c === '\r' && s[i + 1] === '\n') {
      row.push(f);
      rows.push(row);
      row = [];
      f = '';
      i++;
    } else f += c;
  }
  return rows;
}

describe('E.3 CSV writer', () => {
  const ir = syntheticIr(5);
  const rows = readCsv(exportCsv(ir));

  it('has the documented header and one row per vertex', () => {
    expect(rows[0]!.slice(0, 7)).toEqual([...CSV_CORE_COLUMNS]);
    const verts = ir.entities.reduce((n, e) => n + (e.type === 'polyline' ? e.points.length : 1), 0);
    expect(rows.length - 1).toBe(verts);
  });

  it('row values equal the IR within the written precision', () => {
    const body = rows.slice(1);
    let k = 0;
    for (const e of ir.entities) {
      if (e.type === 'polyline') {
        e.points.forEach((p, i) => {
          const r = body[k++]!;
          expect(r[0]).toBe(e.id);
          expect(r[1]).toBe(e.layer);
          expect(r[2]).toBe(e.provenance.kind);
          expect(r[3]).toBe(e.provenance.label);
          expect(Number(r[4])).toBe(i);
          expect(Math.abs(Number(r[5]) - p[0])).toBeLessThan(1e-6);
          expect(Math.abs(Number(r[6]) - p[1])).toBeLessThan(1e-6);
          expect(r[7]).toBe('polyline');
        });
      } else if (e.type === 'circle') {
        const r = body[k++]!;
        expect(Number(r[5])).toBeCloseTo(e.center[0], 6);
        expect(Number(r[8])).toBeCloseTo(e.radiusMm, 6);
        expect(r[7]).toBe('circle');
      } else {
        const r = body[k++]!;
        expect(r[9]).toBe(e.text);
        expect(r[7]).toBe('text');
      }
    }
  });

  it('quotes commas, quotes and line breaks and uses CRLF', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    const e: Entity = { id: 'x,1', type: 'text', layer: 'text', position: [1, 2], text: 'two\nlines, "q"', heightMm: 3, provenance: { kind: 'k', label: 'l,m' } };
    const s = exportCsv({ version: 1, bounds: [0, 0, 1, 1], entities: [e] });
    const r = readCsv(s);
    expect(r[1]![0]).toBe('x,1');
    expect(r[1]![3]).toBe('l,m');
    expect(r[1]![9]).toBe('two\nlines, "q"');
    expect(s.endsWith('\r\n')).toBe(true);
  });

  it('can omit the extended columns', () => {
    const r = readCsv(exportCsv(ir, { extended: false }));
    expect(r[0]).toHaveLength(7);
  });
});

describe('hour-line angle table', () => {
  const ray = (id: string, a: number, hour: number, from = 0): Entity => ({
    id,
    type: 'polyline',
    layer: 'hours',
    points: [
      [from * Math.cos((a * Math.PI) / 180), from * Math.sin((a * Math.PI) / 180)],
      [100 * Math.cos((a * Math.PI) / 180), 100 * Math.sin((a * Math.PI) / 180)],
    ],
    provenance: { kind: 'hour', label: `h${hour}`, hourAngleDeg: hour * 15 },
  });
  const ir: DrawingIR = {
    version: 1,
    bounds: [-100, -100, 100, 100],
    entities: [
      ray('r1', 90, 0),
      ray('r2', 60, 1, 10),
      ray('r3', 135, -3),
      { id: 'arc', type: 'polyline', layer: 'hours', points: [[0, 0], [50, 10], [100, 0]], provenance: { kind: 'hour', label: 'curved' } },
      { id: 'off', type: 'polyline', layer: 'hours', points: [[10, 0], [10, 50]], provenance: { kind: 'hour', label: 'misses centre' } },
      { ...ray('other', 10, 0), provenance: { kind: 'declination', label: 'not an hour' } },
    ],
  };

  it('returns the direction of each ray from the centre, and lists what it skipped', () => {
    const { rows, skipped } = hourLineAngles(ir);
    expect(rows.map((r) => r.id)).toEqual(['r1', 'r2', 'r3']);
    expect(rows[0]!.angleFromXDeg).toBeCloseTo(90, 9);
    expect(rows[0]!.angleFromUpClockwiseDeg).toBeCloseTo(0, 9);
    expect(rows[1]!.angleFromXDeg).toBeCloseTo(60, 9);
    expect(rows[1]!.angleFromUpClockwiseDeg).toBeCloseTo(30, 9);
    expect(rows[2]!.angleFromUpClockwiseDeg).toBeCloseTo(315, 9);
    expect(rows[2]!.hourAngleDeg).toBe(-45);
    expect(rows[1]!.lengthMm).toBeCloseTo(100, 9);
    expect(skipped).toEqual(['arc', 'off']);
  });

  it('honours a different centre and writes a CSV', () => {
    const shifted: DrawingIR = { ...ir, entities: ir.entities.slice(0, 1).map((e) => (e.type === 'polyline' ? { ...e, points: e.points.map(([x, y]) => [x + 5, y - 3] as [number, number]) } : e)) };
    expect(hourLineAngles(shifted).rows).toHaveLength(0);
    expect(hourLineAngles(shifted, { centre: [5, -3] }).rows).toHaveLength(1);
    const csv = hourLineAnglesCsv(ir);
    expect(csv.split('\r\n')[0]).toBe('entity_id,label,hour_angle_deg,angle_from_x_ccw_deg,angle_from_up_cw_deg,length_mm');
    expect(csv.split('\r\n')).toHaveLength(5);
  });
});
