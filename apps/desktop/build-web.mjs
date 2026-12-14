// Copies the final web build into app-dist (the folder packed into every desktop artifact).
import { cpSync, existsSync, mkdirSync, renameSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'web', 'dist');
const dest = join(here, 'app-dist');
if (!existsSync(join(src, 'index.html'))) throw new Error('apps/web/dist is missing: run "pnpm -s build" at the repo root first.');
if (existsSync(dest) && readdirSync(dest).length) {
  const arch = join(here, 'archive');
  mkdirSync(arch, { recursive: true });
  renameSync(dest, join(arch, `app-dist-${Date.now()}`));
}
cpSync(src, dest, { recursive: true });
console.log('web build copied to', dest);
