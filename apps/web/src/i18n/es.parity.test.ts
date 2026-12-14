import { describe, expect, it } from 'vitest';
import { en } from './en.ts';
import { enFoundation } from './en.foundation.ts';
import { enShell } from './en.shell.ts';
import { enGuided } from './en.guided.ts';
import { enDial } from './en.dial.ts';
import { installCatalog } from '../modules/install/catalog.ts';
import { view3dCatalog } from '../modules/view3d/catalog.ts';
import { watchCatalog } from '../modules/watch/catalog.ts';

/** Spanish catalogues: same keys and same placeholders as English, no empty value, no em dash. Each file is checked on its own so a missing file fails alone. */
const placeholders = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

function check(name: string, enTable: Record<string, string>, esTable: Record<string, string> | undefined): void {
  expect(esTable, `${name} is missing`).toBeDefined();
  const es = esTable!;
  const missing = Object.keys(enTable).filter((k) => !(k in es));
  const extra = Object.keys(es).filter((k) => !(k in enTable));
  expect({ missing, extra }, name).toEqual({ missing: [], extra: [] });
  for (const [k, v] of Object.entries(enTable)) {
    expect(es[k]!.trim().length, `${name}.${k} is empty`).toBeGreaterThan(0);
    expect(placeholders(es[k]!), `${name}.${k} placeholders`).toEqual(placeholders(v));
    expect(es[k]!.includes('—'), `${name}.${k} has an em dash`).toBe(false);
  }
}

const load = async (file: string, name: string): Promise<Record<string, string> | undefined> => {
  const mods = import.meta.glob<Record<string, Record<string, string>>>('./es*.ts', { eager: true });
  const m = mods[`./${file}.ts`];
  return m?.[name];
};

describe('Spanish catalogues', () => {
  it('es.ts (core)', async () => check('es', en, await load('es', 'es')));
  it('es.foundation.ts', async () => check('esFoundation', enFoundation, await load('es.foundation', 'esFoundation')));
  it('es.shell.ts', async () => check('esShell', enShell, await load('es.shell', 'esShell')));
  it('es.guided.ts', async () => check('esGuided', enGuided, await load('es.guided', 'esGuided')));
  it('es.dial.ts', async () => check('esDial', enDial, await load('es.dial', 'esDial')));
  it.each([['install', installCatalog], ['view3d', view3dCatalog], ['watch', watchCatalog]] as const)('module catalogue %s has an es table', (n, frag) => {
    check(`${n}.es`, frag.en as Record<string, string>, (frag as unknown as { es?: Record<string, string> }).es);
  });
});
