// Derives the app icons from apps/web/public/icon.svg into build/ (macOS .icns, Windows .ico, 1024 and 512 px PNG).
import { execFileSync } from 'node:child_process';
import { mkdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const svg = join(here, '..', 'web', 'public', 'icon.svg');
const out = join(here, 'build');
const set = join(out, 'icon.iconset');
mkdirSync(set, { recursive: true });
const png = (size, file) => execFileSync('magick', ['-background', 'none', '-density', String(Math.ceil(size * 72 / 512 * 2)), svg, '-resize', `${size}x${size}`, file]);
png(1024, join(out, 'icon.png'));
png(512, join(out, '512x512.png'));
for (const s of [16, 32, 128, 256, 512]) { png(s, join(set, `icon_${s}x${s}.png`)); png(s * 2, join(set, `icon_${s}x${s}@2x.png`)); }
execFileSync('iconutil', ['-c', 'icns', set, '-o', join(out, 'icon.icns')]);
const tmp = [16, 24, 32, 48, 64, 128, 256].map((s) => { const f = join(out, `ico-${s}.png`); png(s, f); return f; });
execFileSync('magick', [...tmp, join(out, 'icon.ico')]);
console.log('icons written to', out);
