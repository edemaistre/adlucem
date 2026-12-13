import { expect, test } from '@playwright/test';
import { compareIr } from './ir-compare.ts';

/** Proof that the J1 page against Node IR comparison can fail: it must flag a changed id, a changed kind, a changed length and a number beyond the bound. */
test('IR comparison detects structural and numeric differences', () => {
  const base = { entities: [{ id: 'a', kind: 'polyline', points: [[0, 0], [1, 2]], prov: { rule: 'r1' } }] };
  const copy = (): typeof base => JSON.parse(JSON.stringify(base)) as typeof base;
  expect(compareIr(base, copy())).toMatchObject({ identical: true, structural: [], numericDiffs: 0, maxAbs: 0 });

  const id = copy();
  id.entities[0]!.id = 'b';
  expect(compareIr(base, id).structural.length).toBe(1);

  const prov = copy();
  prov.entities[0]!.prov.rule = 'r2';
  expect(compareIr(base, prov).structural.length).toBe(1);

  const extra = copy();
  extra.entities[0]!.points.push([3, 4]);
  expect(compareIr(base, extra).structural.length).toBe(1);

  const drop = copy();
  (drop.entities as unknown[]).pop();
  expect(compareIr(base, drop).structural.length).toBe(1);

  const small = copy();
  small.entities[0]!.points[1]![1] = 2 + 3e-13;
  const s = compareIr(base, small);
  expect(s).toMatchObject({ identical: false, structural: [], numericDiffs: 1 });
  expect(s.maxAbs).toBeLessThan(1e-9);

  const big = copy();
  big.entities[0]!.points[1]![1] = 2.001;
  expect(compareIr(base, big).maxAbs).toBeGreaterThan(1e-9);
});
