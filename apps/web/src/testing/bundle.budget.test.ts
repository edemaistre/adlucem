import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Performance budget: the JavaScript needed for the first screen, gzipped, stays at or under 350 kB, and three.js and the
 * offline code live in chunks that the first screen does not load. The test builds the application into a private folder
 * and reads the real files, the same ones `pnpm --filter @adlucem/web build` writes into dist/.
 */
const WEB = join(process.cwd(), 'apps/web');
const OUT = process.env['ADLUCEM_BUDGET_DIST'] ?? join(WEB, 'node_modules/.cache/adlucem-budget');
const BUDGET_BYTES = 350 * 1000;

function initialFiles(html: string): string[] {
  const seen = new Set<string>();
  const queue: string[] = [];
  for (const m of html.matchAll(/(?:src|href)="\/?(assets\/[^"]+\.js)"/g)) queue.push(m[1]!);
  while (queue.length > 0) {
    const f = queue.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    const text = readFileSync(join(OUT, f), 'utf8');
    // static imports only: a dynamic import() is a lazy chunk and is not part of the first screen
    for (const m of text.matchAll(/(?:^|[;}\s])(?:import|export)\s*(?:[^'"()]*?\sfrom\s*)?["']\.\/([^"']+\.js)["']/g)) queue.push(`assets/${m[1]!}`);
  }
  return [...seen];
}

describe('bundle budget', () => {
  let initial: string[] = [];
  let all: string[] = [];
  beforeAll(() => {
    // vitest sets NODE_ENV=test, which would build the development flavour of React: build as production
    if (!process.env['ADLUCEM_BUDGET_DIST']) {
      execFileSync('pnpm', ['exec', 'vite', 'build', '--outDir', OUT, '--emptyOutDir'], { cwd: WEB, stdio: 'pipe', env: { ...process.env, NODE_ENV: 'production' } });
    }
    expect(existsSync(join(OUT, 'index.html'))).toBe(true);
    initial = initialFiles(readFileSync(join(OUT, 'index.html'), 'utf8'));
    all = readdirSync(join(OUT, 'assets')).filter((f) => f.endsWith('.js')).map((f) => `assets/${f}`);
  }, 180_000);

  it('initial JavaScript is at most 350 kB gzipped', () => {
    const sizes = initial.map((f) => ({ f, gz: gzipSync(readFileSync(join(OUT, f))).length, raw: statSync(join(OUT, f)).size }));
    const total = sizes.reduce((a, s) => a + s.gz, 0);
    console.info(`[budget] initial JS: ${sizes.map((s) => `${s.f} ${(s.gz / 1000).toFixed(1)} kB gz (${(s.raw / 1000).toFixed(0)} kB raw)`).join(', ')}; total ${(total / 1000).toFixed(1)} kB gzipped, budget 350 kB`);
    expect(initial.length).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(BUDGET_BYTES);
  });

  it('three.js is in a lazy chunk and not in the initial graph', () => {
    const threeMarkers = ['WebGLRenderer', 'PerspectiveCamera', 'BufferGeometry'];
    const hasThree = (f: string): boolean => {
      const t = readFileSync(join(OUT, f), 'utf8');
      return threeMarkers.every((m) => t.includes(m));
    };
    const lazyWithThree = all.filter((f) => !initial.includes(f) && hasThree(f));
    expect(lazyWithThree.length).toBeGreaterThan(0);
    expect(initial.filter(hasThree)).toEqual([]);
  });

  it('the 3D and offline modules are separate chunks that the first screen does not preload', () => {
    const html = readFileSync(join(OUT, 'index.html'), 'utf8');
    const lazy = all.filter((f) => !initial.includes(f));
    expect(lazy.length).toBeGreaterThanOrEqual(2);
    for (const f of lazy) expect(html.includes(f.replace('assets/', ''))).toBe(false);
  });

  it('no external origin is referenced by the page or the styles (no CDN fonts, no analytics)', () => {
    const files = [join(OUT, 'index.html'), ...readdirSync(join(OUT, 'assets')).filter((f) => f.endsWith('.css')).map((f) => join(OUT, 'assets', f))];
    for (const f of files) expect(readFileSync(f, 'utf8')).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
  });
});
