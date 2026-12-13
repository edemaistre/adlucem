/**
 * Vite plugin for offline use. After the build it
 *   1. writes asset-manifest.json in the output folder: { version, files }, where files lists every built file (paths relative to
 *      the output folder, without sw.js, the manifest itself and source maps) and version is a hash of their names and contents;
 *   2. stamps that version into dist/sw.js (the BUILD_ID constant), so the worker file changes byte for byte with every build and
 *      browsers install the new worker.
 * Wire it in vite.config.ts:  import { offlinePlugin } from './vite.offline-plugin.ts';  plugins: [react(), offlinePlugin()]
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';

export const MANIFEST_FILE = 'asset-manifest.json';
export const WORKER_FILE = 'sw.js';
const SKIP = new Set([WORKER_FILE, MANIFEST_FILE, '.DS_Store']);

export interface AssetManifest {
  version: string;
  files: string[];
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/** Manifest of a built folder. Deterministic: same files, same bytes, same version. */
export function buildAssetManifest(outDir: string): AssetManifest {
  const root = resolve(outDir);
  const files: string[] = [];
  const hash = createHash('sha256');
  for (const abs of walk(root)) {
    const rel = relative(root, abs).split(sep).join('/');
    if (SKIP.has(rel) || rel.endsWith('.map') || rel.split('/').some((s) => s === '.DS_Store')) continue;
    files.push(rel);
    hash.update(rel);
    hash.update('\0');
    hash.update(readFileSync(abs));
    hash.update('\0');
  }
  return { version: hash.digest('hex').slice(0, 12), files };
}

/** Writes asset-manifest.json and stamps the version into sw.js. Returns the manifest. */
export function writeOfflineFiles(outDir: string): AssetManifest {
  const root = resolve(outDir);
  const manifest = buildAssetManifest(root);
  writeFileSync(join(root, MANIFEST_FILE), JSON.stringify(manifest, null, 2) + '\n');
  const sw = join(root, WORKER_FILE);
  if (existsSync(sw)) {
    const src = readFileSync(sw, 'utf8');
    const stamped = src.replace(/const BUILD_ID = '[^']*';/, `const BUILD_ID = '${manifest.version}';`);
    if (stamped !== src) writeFileSync(sw, stamped);
  }
  return manifest;
}

export function offlinePlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'adlucem-offline-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle: {
      order: 'post',
      handler() {
        if (existsSync(outDir)) writeOfflineFiles(outDir);
      },
    },
  };
}
