import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { PAPER_SIZES, planTiles, resolvePaper, type PaperName } from '../src/index.ts';

describe('paper sizes', () => {
  it('ISO sizes are exact and US sizes are inches times 25.4', () => {
    expect([PAPER_SIZES.A4.widthMm, PAPER_SIZES.A4.heightMm]).toEqual([210, 297]);
    expect([PAPER_SIZES.A3.widthMm, PAPER_SIZES.A3.heightMm]).toEqual([297, 420]);
    expect(PAPER_SIZES.Letter.widthMm).toBeCloseTo(215.9, 10);
    expect(PAPER_SIZES.Letter.heightMm).toBeCloseTo(279.4, 10);
  });
  it('rejects unknown names and bad custom sizes', () => {
    expect(() => resolvePaper('B7' as PaperName)).toThrow(RangeError);
    expect(() => resolvePaper({ name: 'x', widthMm: 0, heightMm: 100 })).toThrow(RangeError);
    expect(resolvePaper({ name: 'poster', widthMm: 500, heightMm: 700 }).widthMm).toBe(500);
  });
});

describe('planTiles', () => {
  it('matches a hand computation on A4 portrait', () => {
    // window 190 x 253 (297 - 20 - 24); step 180 x 243
    const p = planTiles([0, 0, 400, 300], 'A4', 10, { orientation: 'portrait' });
    expect(p.windowWidthMm).toBe(190);
    expect(p.windowHeightMm).toBe(253);
    expect(p.columns).toBe(3); // 190 + 2*180 = 550 >= 400 > 190 + 180
    expect(p.rows).toBe(2); // 253 + 243 = 496 >= 300 > 253
    expect(p.count).toBe(6);
    expect(p.tiles.map((t) => [t.index, t.column, t.row])).toEqual([
      [1, 1, 1],
      [2, 2, 1],
      [3, 3, 1],
      [4, 1, 2],
      [5, 2, 2],
      [6, 3, 2],
    ]);
    // grid is centred on the area: 550 x 496 around (200, 150)
    expect(p.gridMm[0]).toBeCloseTo(200 - 275, 9);
    expect(p.gridMm[2]).toBeCloseTo(200 + 275, 9);
    expect(p.gridMm[1]).toBeCloseTo(150 - 248, 9);
    // tile 2 starts one step right of tile 1, tile 4 one step below tile 1
    expect(p.tiles[1]!.windowMm[0] - p.tiles[0]!.windowMm[0]).toBeCloseTo(180, 9);
    expect(p.tiles[0]!.windowMm[3] - p.tiles[3]!.windowMm[3]).toBeCloseTo(243, 9);
  });

  it('uses one sheet when the area fits the window exactly', () => {
    expect(planTiles([0, 0, 190, 253], 'A4', 10, { orientation: 'portrait' }).count).toBe(1);
    expect(planTiles([0, 0, 190.01, 253], 'A4', 10, { orientation: 'portrait' }).count).toBe(2);
  });

  it('handles a zero-size area and picks the better orientation automatically', () => {
    expect(planTiles([5, 5, 5, 5], 'A4').count).toBe(1);
    const wide = planTiles([0, 0, 500, 150], 'A4', 10);
    expect(wide.orientation).toBe('landscape');
    const tall = planTiles([0, 0, 150, 500], 'A4', 10);
    expect(tall.orientation).toBe('portrait');
    expect(planTiles([0, 0, 100, 100], 'A4').orientation).toBe('portrait');
  });

  it('rejects impossible input', () => {
    expect(() => planTiles([0, 0, 10, 10], 'A4', 250, { orientation: 'portrait' })).toThrow(RangeError);
    expect(() => planTiles([0, 0, 10, 10], 'A4', -1)).toThrow(RangeError);
    expect(() => planTiles([10, 0, 0, 10], 'A4')).toThrow(RangeError);
    expect(() => planTiles([0, 0, Number.NaN, 10], 'A4')).toThrow(RangeError);
    expect(() => planTiles([0, 0, 10, 10], { name: 'tiny', widthMm: 100, heightMm: 100 })).toThrow(/narrow/);
    expect(() => planTiles([0, 0, 1e6, 1e6], 'A4')).toThrow(/sheets/);
    expect(() => planTiles([0, 0, 10, 10], 'A4', 10, { marginMm: 2 })).toThrow(RangeError);
  });

  it('covers the whole area with minimal overlap bookkeeping (property)', () => {
    const paperArb = fc.constantFrom<PaperName>('A5', 'A4', 'A3', 'Letter', 'Legal', 'Tabloid');
    fc.assert(
      fc.property(
        fc.double({ min: -5000, max: 5000, noNaN: true }),
        fc.double({ min: -5000, max: 5000, noNaN: true }),
        fc.double({ min: 0, max: 1500, noNaN: true }),
        fc.double({ min: 0, max: 1500, noNaN: true }),
        paperArb,
        fc.double({ min: 0, max: 60, noNaN: true }),
        fc.constantFrom('portrait', 'landscape', 'auto') as fc.Arbitrary<'portrait' | 'landscape' | 'auto'>,
        (x, y, w, h, paper, overlap, orientation) => {
          const area: [number, number, number, number] = [x, y, x + w, y + h];
          const p = planTiles(area, paper, overlap, { orientation, maxTiles: 10000 });
          expect(p.count).toBe(p.columns * p.rows);
          expect(p.tiles).toHaveLength(p.count);
          const eps = 1e-6;
          // union of windows covers the area
          const minX = Math.min(...p.tiles.map((t) => t.windowMm[0]));
          const maxX = Math.max(...p.tiles.map((t) => t.windowMm[2]));
          const minY = Math.min(...p.tiles.map((t) => t.windowMm[1]));
          const maxY = Math.max(...p.tiles.map((t) => t.windowMm[3]));
          expect(minX).toBeLessThanOrEqual(area[0] + eps);
          expect(maxX).toBeGreaterThanOrEqual(area[2] - eps);
          expect(minY).toBeLessThanOrEqual(area[1] + eps);
          expect(maxY).toBeGreaterThanOrEqual(area[3] - eps);
          // neighbours overlap by exactly the requested amount
          for (const t of p.tiles) {
            expect(t.windowMm[2] - t.windowMm[0]).toBeCloseTo(p.windowWidthMm, 6);
            expect(t.windowMm[3] - t.windowMm[1]).toBeCloseTo(p.windowHeightMm, 6);
            const right = p.tiles.find((u) => u.row === t.row && u.column === t.column + 1);
            if (right) expect(t.windowMm[2] - right.windowMm[0]).toBeCloseTo(overlap, 6);
            const below = p.tiles.find((u) => u.column === t.column && u.row === t.row + 1);
            if (below) expect(below.windowMm[3] - t.windowMm[1]).toBeCloseTo(overlap, 6);
          }
          // minimal: one column fewer cannot cover the width
          if (p.columns > 1) expect((p.columns - 1) * (p.windowWidthMm - overlap) + overlap).toBeLessThan(w + eps);
          if (p.rows > 1) expect((p.rows - 1) * (p.windowHeightMm - overlap) + overlap).toBeLessThan(h + eps);
          // indices are row-major from the top-left
          p.tiles.forEach((t, i) => {
            expect(t.index).toBe(i + 1);
            expect(t.index).toBe((t.row - 1) * p.columns + t.column);
          });
        },
      ),
      { numRuns: 300 },
    );
  });
});
